import { pgTable, text, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Cached on-chain inventory per wallet.
 * Primary identity: (ownerWallet + contractAddress + tokenId).
 * quantity only meaningful for ERC1155; ERC721 = 1.
 */
export const inventoryItemsTable = pgTable("inventory_items", {
  id: text("id").primaryKey(),
  ownerWallet: text("owner_wallet").notNull(),
  contractAddress: text("contract_address").notNull(),
  tokenId: text("token_id").notNull(),
  tokenStandard: text("token_standard").notNull(), // ERC721 | ERC1155
  quantity: integer("quantity").notNull().default(1),
  type: text("type").notNull(), // fallen | armor | weapon | booster
  chain: text("chain").notNull(), // polygon | moonbeam | arbitrum_nova | skale
  chainId: integer("chain_id").notNull(),
  metadata: text("metadata"), // JSON: { rarity, name, image }
  isLocked: boolean("is_locked").notNull().default(false),
  identityHash: text("identity_hash").notNull(), // sha256(contractAddress+tokenId+type)
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertInventoryItemSchema = createInsertSchema(inventoryItemsTable).omit({
  createdAt: true,
  updatedAt: true,
});

export type InsertInventoryItem = z.infer<typeof insertInventoryItemSchema>;
export type InventoryItem = typeof inventoryItemsTable.$inferSelect;
