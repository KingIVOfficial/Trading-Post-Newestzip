import type { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { eq, and } from "drizzle-orm";
import { db, rateLimitRecordsTable } from "@workspace/db";

// ─── Limits table ─────────────────────────────────────────────────────────────

const LIMITS: Record<string, { max: number; windowMs: number }> = {
  otp:               { max: 5,  windowMs: 60 * 60 * 1000 },       // 5/hr
  listing:           { max: 10, windowMs: 60 * 60 * 1000 },       // 10/hr
  trade:             { max: 10, windowMs: 60 * 60 * 1000 },       // 10/hr
  inventory_refresh: { max: 1,  windowMs: 5 * 1000 },             // 1 per 5s
};

// ─── Core check-and-increment ─────────────────────────────────────────────────

export async function checkRateLimit(
  identifier: string,
  action: string,
): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
  const limit = LIMITS[action];
  if (!limit) return { allowed: true, remaining: 999, resetAt: new Date() };

  const now = new Date();
  const windowStart = new Date(now.getTime() - limit.windowMs);

  const [record] = await db
    .select()
    .from(rateLimitRecordsTable)
    .where(
      and(
        eq(rateLimitRecordsTable.identifier, identifier),
        eq(rateLimitRecordsTable.action, action),
      ),
    );

  if (!record || record.windowStart < windowStart) {
    // No record or window expired — reset
    if (record) {
      await db
        .update(rateLimitRecordsTable)
        .set({ count: 1, windowStart: now, lastActionAt: now })
        .where(eq(rateLimitRecordsTable.id, record.id));
    } else {
      await db.insert(rateLimitRecordsTable).values({
        id: randomUUID(),
        identifier,
        action,
        count: 1,
        windowStart: now,
        lastActionAt: now,
      });
    }
    const resetAt = new Date(now.getTime() + limit.windowMs);
    return { allowed: true, remaining: limit.max - 1, resetAt };
  }

  if (record.count >= limit.max) {
    const resetAt = new Date(record.windowStart.getTime() + limit.windowMs);
    return { allowed: false, remaining: 0, resetAt };
  }

  await db
    .update(rateLimitRecordsTable)
    .set({ count: record.count + 1, lastActionAt: now })
    .where(eq(rateLimitRecordsTable.id, record.id));

  const resetAt = new Date(record.windowStart.getTime() + limit.windowMs);
  return { allowed: true, remaining: limit.max - record.count - 1, resetAt };
}

// ─── Express middleware factory ───────────────────────────────────────────────

export function rateLimit(action: string, getIdentifier?: (req: Request) => string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const identifier = getIdentifier
      ? getIdentifier(req)
      : (req.body?.email as string) ||
        (req.auth?.wallet as string) ||
        req.ip ||
        "unknown";

    try {
      const result = await checkRateLimit(identifier, action);
      res.setHeader("X-RateLimit-Limit", LIMITS[action]?.max ?? 0);
      res.setHeader("X-RateLimit-Remaining", result.remaining);
      res.setHeader("X-RateLimit-Reset", result.resetAt.toISOString());

      if (!result.allowed) {
        res.status(429).json({
          error: "Rate limit exceeded",
          resetAt: result.resetAt.toISOString(),
        });
        return;
      }
    } catch {
      // On DB error, fail open (don't block legitimate traffic)
    }
    next();
  };
}
