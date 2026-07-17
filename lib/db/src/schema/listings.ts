import { pgTable, text, boolean, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const listingsTable = pgTable("listings", {
  id: text("id").primaryKey(),
  sellerWallet: text("seller_wallet").notNull(),
  contractAddress: text("contract_address").notNull(),
  tokenId: text("token_id").notNull(),
  category: text("category").notNull(), // elf_fallen | vamp_fallen | armor | weapon | moonbeam_fallen | n3mus_fallen | booster | nova_fallen | olderfall_fallen
  subCategory: text("sub_category"), // for fallen items: the specific fallen subtype; null for non-fallen
  name: text("name").notNull(),
  description: text("description"),
  image: text("image").notNull(),
  attributes: text("attributes"), // JSON string
  quantity: integer("quantity").notNull().default(1),
  price: text("price"),
  currency: text("currency"),
  sellNowPrice: text("sell_now_price"),
  openForTrade: boolean("open_for_trade").notNull().default(false),
  seeking: text("seeking"),
  tradeNotes: text("trade_notes"),
  status: text("status").notNull().default("active"), // active | completed | cancelled
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertListingSchema = createInsertSchema(listingsTable).omit({
  createdAt: true,
});

export type InsertListing = z.infer<typeof insertListingSchema>;
export type Listing = typeof listingsTable.$inferSelect;
