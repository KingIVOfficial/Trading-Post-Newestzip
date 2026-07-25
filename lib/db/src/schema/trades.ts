import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Structured trade between two wallets.
 *
 * itemsOffered / itemsRequested: JSON arrays of item identity objects
 *   [{ contractAddress, tokenId, tokenStandard, chain, type, quantity }]
 *
 * simulation: JSON { summary: string, itemsOffered: [...], itemsRequested: [...] }
 * history: JSON [{ status, timestamp, note }]
 */
export const tradesTable = pgTable("trades", {
  id: text("id").primaryKey(),
  ownerEmail: text("owner_email"),
  ownerWallet: text("owner_wallet").notNull(),
  fromWallet: text("from_wallet").notNull(),
  toWallet: text("to_wallet"),
  itemsOffered: text("items_offered").notNull(), // JSON
  itemsRequested: text("items_requested").notNull(), // JSON
  // open | locked | completed | cancelled | removed | expired
  status: text("status").notNull().default("open"),
  simulation: text("simulation"), // JSON
  history: text("history").notNull().default("[]"), // JSON []
  txHash: text("tx_hash"), // populated when completed
  notes: text("notes"),
  expiresAt: timestamp("expires_at"),
  lockedAt: timestamp("locked_at"),
  completedAt: timestamp("completed_at"),
  cancelledAt: timestamp("cancelled_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertTradeSchema = createInsertSchema(tradesTable).omit({
  createdAt: true,
  updatedAt: true,
});

export type InsertTrade = z.infer<typeof insertTradeSchema>;
export type Trade = typeof tradesTable.$inferSelect;
