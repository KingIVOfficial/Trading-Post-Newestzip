import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ─── OTP records ──────────────────────────────────────────────────────────────

export const otpRecordsTable = pgTable("otp_records", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  otpHash: text("otp_hash").notNull(), // sha256 of the OTP — never store raw
  walletAddress: text("wallet_address"),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── User sessions ────────────────────────────────────────────────────────────

export const userSessionsTable = pgTable("user_sessions", {
  id: text("id").primaryKey(), // sessionId (UUID)
  email: text("email").notNull(),
  walletAddress: text("wallet_address").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  revokedAt: timestamp("revoked_at"),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertSessionSchema = createInsertSchema(userSessionsTable).omit({
  createdAt: true,
  updatedAt: true,
});

export type InsertSession = z.infer<typeof insertSessionSchema>;
export type UserSession = typeof userSessionsTable.$inferSelect;
