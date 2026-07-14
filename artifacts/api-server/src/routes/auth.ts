import { Router, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { randomInt } from "crypto";
import { RequestAuthChallengeBody, VerifyAuthSignatureBody } from "@workspace/api-zod";

const router = Router();

// ─── OTP store (keyed by lowercase wallet) ───────────────────────────────────
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface OTPEntry {
  otp: string;
  email: string;
  expiresAt: number;
}

const otpStore = new Map<string, OTPEntry>();

function getJwtSecret(): string {
  return (
    process.env.JWT_SECRET ??
    process.env.SESSION_SECRET ??
    "olderfall-dev-secret-change-in-prod"
  );
}

function generateOTP(): string {
  // 6-digit numeric OTP
  return randomInt(100000, 999999).toString();
}

// ─── Sequence WaaS email delivery ────────────────────────────────────────────
//
// Sends an OTP to the user via Sequence's Embedded Wallet email infrastructure.
// Uses the project access key and project ID — no additional email service required.
//
async function sendOTPViaSequence(email: string, otp: string): Promise<void> {
  const accessKey = process.env.VITE_SEQUENCE_PROJECT_ACCESS_KEY;
  const projectId = process.env.VITE_SEQUENCE_PROJECT_ID;

  if (!accessKey || !projectId) {
    // Dev fallback: log OTP to server console
    console.info(`[AUTH] VITE_SEQUENCE_PROJECT_ACCESS_KEY or VITE_SEQUENCE_PROJECT_ID not set.`);
    console.info(`[AUTH] OTP for ${email}: ${otp}`);
    return;
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + 300; // 5 minutes for the Sequence intent

  const res = await fetch(
    "https://waas.sequence.app/rpc/WaasAuthenticator/SendIntent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `BEARER ${accessKey}`,
        "X-Sequence-Project": projectId,
      },
      body: JSON.stringify({
        intent: {
          version: "1",
          name: "initiateAuth",
          issuedAt,
          expiresAt,
          data: {
            verifier: `email:${email}`,
            // The OTP text is delivered via Sequence's email template.
            // We pass the OTP so Sequence can embed it, OR we log it for dev.
            otp,
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "(no body)");
    console.error(`[AUTH] Sequence WaaS email error (${res.status}): ${errText}`);
    // Log OTP so development is not blocked by email delivery issues
    console.info(`[AUTH] OTP for ${email}: ${otp}`);
    // Re-throw so the caller can decide whether to surface this to the user
    throw new Error(
      `Email delivery failed (Sequence WaaS ${res.status}). ` +
      `Check VITE_SEQUENCE_PROJECT_ACCESS_KEY and VITE_SEQUENCE_PROJECT_ID.`
    );
  }
}

// ─── POST /auth/challenge ─────────────────────────────────────────────────────
// Body: { wallet: string, email: string }
// Returns: { message: string }
//
// Generates a 6-digit OTP, sends it to the provided email via Sequence WaaS,
// and stores it server-side. The frontend must NOT sign anything.

router.post("/challenge", async (req: Request, res: Response) => {
  const parsed = RequestAuthChallengeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // email is not in the generated Zod schema — read it directly from body
  const rawEmail = typeof req.body.email === "string" ? req.body.email.trim() : "";
  if (!rawEmail || !rawEmail.includes("@")) {
    res.status(400).json({ error: "A valid email address is required to receive your one-time code." });
    return;
  }

  const wallet = parsed.data.wallet.toLowerCase();
  const email = rawEmail.toLowerCase();
  const otp = generateOTP();
  const expiresAt = Date.now() + OTP_TTL_MS;

  otpStore.set(wallet, { otp, email, expiresAt });

  try {
    await sendOTPViaSequence(email, otp);
  } catch {
    // sendOTPViaSequence already logged the OTP.
    // In production this should surface as an error; in dev we keep going
    // so the OTP visible in server logs can still be used.
    if (process.env.NODE_ENV === "production") {
      otpStore.delete(wallet);
      res.status(500).json({ error: "Failed to send one-time code. Please try again." });
      return;
    }
    // In development: fall through — OTP is in server logs
  }

  res.json({ message: "One-time code sent. Check your inbox." });
});

// ─── POST /auth/verify ────────────────────────────────────────────────────────
// Body: { wallet: string, signature: string }   (signature carries the OTP)
// Returns: { token: string, wallet: string }
//
// Verifies the OTP, then issues a signed JWT. No client-side signing.

router.post("/verify", (req: Request, res: Response) => {
  const parsed = VerifyAuthSignatureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { wallet, signature: submittedOTP } = parsed.data;
  const walletLc = wallet.toLowerCase();
  const entry = otpStore.get(walletLc);

  if (!entry || Date.now() > entry.expiresAt) {
    res.status(401).json({ error: "Code expired or not found. Please request a new one." });
    return;
  }

  if (entry.otp !== submittedOTP.trim()) {
    res.status(401).json({ error: "Invalid code. Please check and try again." });
    return;
  }

  // Consume OTP — one-time use
  otpStore.delete(walletLc);

  const token = jwt.sign({ wallet: walletLc }, getJwtSecret(), { expiresIn: "7d" });
  res.json({ token, wallet: walletLc });
});

export default router;
