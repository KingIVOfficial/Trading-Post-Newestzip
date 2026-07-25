import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Immutable record of every completed payment or trade transfer.
 * item: JSON { contractAddress, tokenId, quantity, type }
 */
export const transactionLogsTable = pgTable("transaction_logs", {
  id: text("id").primaryKey(),
  listingId: text("listing_id"),
  tradeId: text("trade_id"),
  buyer: text("buyer"),
  seller: text("seller"),
  item: text("item"), // JSON
  price: text("price"),
  feeAmount: text("fee_amount"),
  sellerAmount: text("seller_amount"),
  txHash: text("tx_hash"),
  chain: text("chain"),
  type: text("type").notNull().default("sale"), // sale | trade | fee
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertTransactionLogSchema = createInsertSchema(transactionLogsTable).omit({
  createdAt: true,
});

export type InsertTransactionLog = z.infer<typeof insertTransactionLogSchema>;
export type TransactionLog = typeof transactionLogsTable.$inferSelect;
