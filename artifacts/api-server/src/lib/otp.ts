import { createHash, randomInt } from "crypto";
import { randomUUID } from "crypto";
import { eq, and, gt } from "drizzle-orm";
import { db, otpRecordsTable } from "@workspace/db";
import { logger } from "./logger.js";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

// ─── OTP generation ───────────────────────────────────────────────────────────

export function generateOtp(): string {
  return String(randomInt(100000, 999999));
}

export function hashOtp(otp: string): string {
  return createHash("sha256").update(otp).digest("hex");
}

// ─── Storage ──────────────────────────────────────────────────────────────────

export async function storeOtp(
  email: string,
  otp: string,
  ipAddress?: string,
): Promise<void> {
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  await db.insert(otpRecordsTable).values({
    id: randomUUID(),
    email: email.toLowerCase(),
    otpHash: hashOtp(otp),
    expiresAt,
    ipAddress: ipAddress ?? null,
  });
}

export async function verifyOtp(
  email: string,
  otp: string,
): Promise<{ valid: boolean; reason?: string }> {
  const now = new Date();
  const [record] = await db
    .select()
    .from(otpRecordsTable)
    .where(
      and(
        eq(otpRecordsTable.email, email.toLowerCase()),
        eq(otpRecordsTable.otpHash, hashOtp(otp)),
        gt(otpRecordsTable.expiresAt, now),
      ),
    );

  if (!record) return { valid: false, reason: "Invalid or expired OTP" };
  if (record.usedAt) return { valid: false, reason: "OTP already used" };

  // Mark as used
  await db
    .update(otpRecordsTable)
    .set({ usedAt: now })
    .where(eq(otpRecordsTable.id, record.id));

  return { valid: true };
}

// ─── Email delivery ───────────────────────────────────────────────────────────

export async function sendOtpEmail(email: string, otp: string): Promise<void> {
  const apiKey = process.env.OTP_EMAIL_API_KEY;

  if (!apiKey) {
    // Dev mode — log OTP to console instead of emailing
    logger.warn({ email, otp }, "OTP_EMAIL_API_KEY not set — OTP logged (dev mode only)");
    return;
  }

  // Lazy import to avoid startup cost when key is missing
  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);

  await resend.emails.send({
    from: "Olderfall Exchange <noreply@olderfall.exchange>",
    to: email,
    subject: "Your Olderfall login code",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color: #daa520;">Olderfall Exchange</h2>
        <p>Your one-time login code is:</p>
        <p style="font-size: 36px; font-weight: bold; letter-spacing: 8px; color: #daa520;">${otp}</p>
        <p style="color: #666; font-size: 13px;">This code expires in 10 minutes. Never share it with anyone.</p>
      </div>
    `,
  });
}
