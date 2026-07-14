import { Router, type Request, type Response } from "express";
import { ethers } from "ethers";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { RequestAuthChallengeBody, VerifyAuthSignatureBody } from "@workspace/api-zod";

const router = Router();

// ─── In-memory nonce store (keyed by lowercase wallet) ───────────────────────
// Each entry expires after 5 minutes.

const NONCE_TTL_MS = 5 * 60 * 1000;
const nonceStore = new Map<string, { nonce: string; expiresAt: number }>();

function getJwtSecret(): string {
  return process.env.SESSION_SECRET ?? "olderfall-dev-secret-change-in-prod";
}

// ─── POST /auth/challenge ─────────────────────────────────────────────────────

router.post("/challenge", (req: Request, res: Response) => {
  const parsed = RequestAuthChallengeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const wallet = parsed.data.wallet.toLowerCase();
  const nonce = randomBytes(16).toString("hex");
  const expiresAt = Date.now() + NONCE_TTL_MS;

  nonceStore.set(wallet, { nonce, expiresAt });

  const message =
    `Welcome to Olderfall Exchange!\n\n` +
    `Sign this message to verify you own this wallet.\n\n` +
    `Nonce: ${nonce}\n` +
    `Wallet: ${wallet}`;

  res.json({ nonce, message });
});

// ─── POST /auth/verify ────────────────────────────────────────────────────────

router.post("/verify", async (req: Request, res: Response) => {
  const parsed = VerifyAuthSignatureBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { wallet, signature } = parsed.data;
  const walletLc = wallet.toLowerCase();
  const entry = nonceStore.get(walletLc);

  if (!entry || Date.now() > entry.expiresAt) {
    res.status(401).json({ error: "Challenge expired or not found. Request a new challenge." });
    return;
  }

  const message =
    `Welcome to Olderfall Exchange!\n\n` +
    `Sign this message to verify you own this wallet.\n\n` +
    `Nonce: ${entry.nonce}\n` +
    `Wallet: ${walletLc}`;

  try {
    const recoveredAddress = ethers.verifyMessage(message, signature);
    if (recoveredAddress.toLowerCase() !== walletLc) {
      res.status(401).json({ error: "Signature does not match wallet address." });
      return;
    }
  } catch {
    res.status(401).json({ error: "Invalid signature." });
    return;
  }

  // Consume nonce (one-time use)
  nonceStore.delete(walletLc);

  const token = jwt.sign({ wallet: walletLc }, getJwtSecret(), { expiresIn: "7d" });

  res.json({ token, wallet: walletLc });
});

export default router;
