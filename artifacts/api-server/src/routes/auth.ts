import { Router, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { LoginBody } from "@workspace/api-zod";

const router = Router();

function getJwtSecret(): string {
  return (
    process.env.JWT_SECRET ??
    process.env.SESSION_SECRET ??
    "olderfall-dev-secret-change-in-prod"
  );
}

// ─── POST /auth/login ─────────────────────────────────────────────────────────
// Body: { wallet: string }
// Returns: { token: string, wallet: string }
//
// Accepts any pasted external wallet address and immediately issues a signed
// JWT for it. No OTP, no email delivery, no external identity provider —
// the wallet address itself is the identity.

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

  const token = jwt.sign({ wallet }, getJwtSecret(), { expiresIn: "7d" });
  res.json({ token, wallet });
});

export default router;
