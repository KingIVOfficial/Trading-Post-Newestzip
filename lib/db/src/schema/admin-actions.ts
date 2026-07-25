import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Audit log for every admin action taken.
 */
export const adminActionsTable = pgTable("admin_actions", {
  id: text("id").primaryKey(),
  adminEmail: text("admin_email").notNull(),
  // remove_listing | remove_trade | ban_wallet | ban_email | unban | note
  type: text("type").notNull(),
  targetListingId: text("target_listing_id"),
  targetTradeId: text("target_trade_id"),
  targetWallet: text("target_wallet"),
  targetEmail: text("target_email"),
  reason: text("reason"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertAdminActionSchema = createInsertSchema(adminActionsTable).omit({
  createdAt: true,
});

export type InsertAdminAction = z.infer<typeof insertAdminActionSchema>;
export type AdminAction = typeof adminActionsTable.$inferSelect;
