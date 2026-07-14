import { pgTable, text, timestamp, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const salesTable = pgTable("sales", {
  id: text("id").primaryKey(),
  listingId: text("listing_id").notNull(),
  sellerWallet: text("seller_wallet").notNull(),
  buyerWallet: text("buyer_wallet").notNull(),
  txHash: text("tx_hash").notNull(),
  feeAmount: numeric("fee_amount").notNull(),
  feeWallet: text("fee_wallet").notNull(),
  status: text("status").notNull().default("completed"), // completed
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertSaleSchema = createInsertSchema(salesTable).omit({
  createdAt: true,
});

export type InsertSale = z.infer<typeof insertSaleSchema>;
export type Sale = typeof salesTable.$inferSelect;
