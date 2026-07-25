import { Router, type Request, type Response } from "express";
import { randomUUID } from "crypto";
import { eq, and } from "drizzle-orm";
import { z } from "zod/v4";
import { db, userSessionsTable } from "@workspace/db";
import { LoginBody } from "@workspace/api-zod";
import { signToken, attachAuth, requireAuth } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rate-limit.js";
import { generateOtp, storeOtp, verifyOtp, sendOtpEmail } from "../lib/otp.js";
import { isBanned } from "../lib/fraud.js";

const router = Router();

// ─── Inline schemas for OTP endpoints (not yet in generated api-zod) ─────────

const SendOtpBody = z.object({
  email: z.string().email(),
});

const VerifyOtpBody = z.object({
  email: z.string().email(),
  otp: z.string().min(4).max(8),
  walletAddress: z.string().optional(),
});

// ─── POST /auth/login ──────────────────────────────────────────────────────────
// Legacy wallet-only login — kept for backward compatibility.

router.post("/login", (req: Request, res: Response) => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const wallet = parsed.data.wallet.toLowerCase();
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    res.status(400).json({ error: "Must be a valid 0x wallet address (42 characters)." });
    return;
  }

  const token = signToken({ wallet });
  res.json({ token, wallet });
});

// ─── POST /auth/send-otp ──────────────────────────────────────────────────────

router.post(
  "/send-otp",
  rateLimit("otp", (req) => (req.body?.email as string | undefined)?.toLowerCase() ?? req.ip ?? "unknown"),
  async (req: Request, res: Response) => {
    const parsed = SendOtpBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Valid email is required" });
      return;
    }

    const email = parsed.data.email.toLowerCase();

    if (await isBanned(email, "email")) {
      // Don't reveal ban status — return success anyway
      res.json({ sent: true });
      return;
    }

    try {
      const otp = generateOtp();
      await storeOtp(email, otp, req.ip ?? undefined);
      await sendOtpEmail(email, otp);
      res.json({ sent: true });
    } catch (err) {
      req.log.error({ err }, "Failed to send OTP");
      res.status(500).json({ error: "Failed to send OTP" });
    }
  },
);

// ─── POST /auth/verify-otp ────────────────────────────────────────────────────

router.post("/verify-otp", async (req: Request, res: Response) => {
  const parsed = VerifyOtpBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "email and otp are required" });
    return;
  }

  const { email, otp, walletAddress } = parsed.data;
  const emailLc = email.toLowerCase();

  const walletLc = walletAddress?.toLowerCase();
  if (walletLc && !/^0x[0-9a-fA-F]{40}$/.test(walletLc)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  if (walletLc && (await isBanned(walletLc, "wallet"))) {
    res.status(403).json({ error: "This wallet has been suspended" });
    return;
  }
  if (await isBanned(emailLc, "email")) {
    res.status(403).json({ error: "This account has been suspended" });
    return;
  }

  try {
    const result = await verifyOtp(emailLc, otp);
    if (!result.valid) {
      res.status(401).json({ error: result.reason });
      return;
    }

    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await db.insert(userSessionsTable).values({
      id: sessionId,
      email: emailLc,
      walletAddress: walletLc ?? "",
      ipAddress: req.ip ?? null,
      userAgent: req.headers["user-agent"] ?? null,
      expiresAt,
    });

    const token = signToken({
      wallet: walletLc ?? "",
      email: emailLc,
      sessionId,
    });

    res.json({ token, email: emailLc, wallet: walletLc ?? "", sessionId });
  } catch (err) {
    req.log.error({ err }, "Failed to verify OTP");
    res.status(500).json({ error: "Failed to verify OTP" });
  }
});

// ─── GET /auth/me ─────────────────────────────────────────────────────────────

router.get("/me", attachAuth, requireAuth, async (req: Request, res: Response) => {
  const { sessionId, email, wallet } = req.auth!;

  if (sessionId) {
    const [session] = await db
      .select()
      .from(userSessionsTable)
      .where(eq(userSessionsTable.id, sessionId));

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      res.status(401).json({ error: "Session expired or revoked" });
      return;
    }

    res.json({
      email: session.email,
      wallet: session.walletAddress,
      sessionId: session.id,
      expiresAt: session.expiresAt.toISOString(),
    });
    return;
  }

  // Legacy wallet-only token
  res.json({ wallet, email: email ?? null, sessionId: null });
});

// ─── POST /auth/logout ────────────────────────────────────────────────────────

router.post("/logout", attachAuth, requireAuth, async (req: Request, res: Response) => {
  const { sessionId } = req.auth!;
  if (sessionId) {
    await db
      .update(userSessionsTable)
      .set({ revokedAt: new Date() })
      .where(eq(userSessionsTable.id, sessionId));
  }
  res.json({ ok: true });
});

// ─── POST /auth/refresh-token ─────────────────────────────────────────────────

router.post("/refresh-token", attachAuth, requireAuth, async (req: Request, res: Response) => {
  const { sessionId, email, wallet } = req.auth!;
  if (!sessionId) {
    res.status(400).json({ error: "Refresh requires an OTP session" });
    return;
  }

  const [session] = await db
    .select()
    .from(userSessionsTable)
    .where(and(eq(userSessionsTable.id, sessionId)));

  if (!session || session.revokedAt) {
    res.status(401).json({ error: "Session is revoked" });
    return;
  }

  const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db
    .update(userSessionsTable)
    .set({ expiresAt: newExpiry, updatedAt: new Date() })
    .where(eq(userSessionsTable.id, sessionId));

  const newToken = signToken({ wallet: wallet!, email, sessionId });
  res.json({ token: newToken, expiresAt: newExpiry.toISOString() });
});

// ─── DELETE /auth/revoke-session ──────────────────────────────────────────────

router.delete("/revoke-session", attachAuth, requireAuth, async (req: Request, res: Response) => {
  const { sessionId } = req.auth!;
  if (!sessionId) {
    res.status(400).json({ error: "No session to revoke" });
    return;
  }
  await db
    .update(userSessionsTable)
    .set({ revokedAt: new Date() })
    .where(eq(userSessionsTable.id, sessionId));
  res.json({ ok: true });
});

export default router;
