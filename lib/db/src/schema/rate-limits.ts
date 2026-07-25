import { pgTable, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Per-identity, per-action sliding-window rate limit tracking.
 * identifier: email address or wallet address
 * action: otp | listing | trade | inventory_refresh
 */
export const rateLimitRecordsTable = pgTable("rate_limit_records", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(), // email or walletAddress
  action: text("action").notNull(), // otp | listing | trade | inventory_refresh
  count: integer("count").notNull().default(1),
  windowStart: timestamp("window_start").notNull(),
  lastActionAt: timestamp("last_action_at").notNull().defaultNow(),
});

export const insertRateLimitSchema = createInsertSchema(rateLimitRecordsTable).omit({
  lastActionAt: true,
});

export type InsertRateLimit = z.infer<typeof insertRateLimitSchema>;
export type RateLimitRecord = typeof rateLimitRecordsTable.$inferSelect;

/**
 * Banned wallets and emails — checked on every auth and action.
 */
export const bannedIdentitiesTable = pgTable("banned_identities", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(), // wallet or email
  type: text("type").notNull(), // wallet | email
  reason: text("reason"),
  bannedBy: text("banned_by").notNull(), // admin email
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertBannedIdentitySchema = createInsertSchema(bannedIdentitiesTable).omit({
  createdAt: true,
});

export type InsertBannedIdentity = z.infer<typeof insertBannedIdentitySchema>;
export type BannedIdentity = typeof bannedIdentitiesTable.$inferSelect;
