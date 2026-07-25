import { Router, type Request, type Response } from "express";
import { eq } from "drizzle-orm";
import { db, bannedIdentitiesTable, rateLimitRecordsTable, listingsTable, tradesTable } from "@workspace/db";
import { computeIdentityHash } from "../lib/fraud.js";
import { requireAdmin } from "../middlewares/admin-auth.js";

const router = Router();

// ─── GET /fraud/logs — admin only ─────────────────────────────────────────────

router.get("/logs", requireAdmin, async (req: Request, res: Response) => {
  try {
    const [bans, limits] = await Promise.all([
      db.select().from(bannedIdentitiesTable),
      db.select().from(rateLimitRecordsTable),
    ]);
    res.json({ bans, rateLimits: limits });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch fraud logs");
    res.status(500).json({ error: "Failed to fetch fraud logs" });
  }
});

// ─── GET /fraud/check/:wallet ─────────────────────────────────────────────────

router.get("/check/:wallet", requireAdmin, async (req: Request, res: Response) => {
  const wallet = req.params["wallet"]!.toLowerCase();

  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  const [ban, listings, trades, rateLimits] = await Promise.all([
    db.select().from(bannedIdentitiesTable).where(eq(bannedIdentitiesTable.identifier, wallet)),
    db.select().from(listingsTable).where(eq(listingsTable.sellerWallet, wallet)),
    db.select().from(tradesTable).where(eq(tradesTable.fromWallet, wallet)),
    db.select().from(rateLimitRecordsTable).where(eq(rateLimitRecordsTable.identifier, wallet)),
  ]);

  // Detect duplicate listings: same (contractAddress, tokenId) listed more than once
  const identityMap = new Map<string, number>();
  for (const l of listings) {
    const hash = computeIdentityHash(l.contractAddress, l.tokenId, l.category);
    identityMap.set(hash, (identityMap.get(hash) ?? 0) + 1);
  }
  const duplicateListings = [...identityMap.entries()]
    .filter(([, count]) => count > 1)
    .map(([hash]) => hash);

  res.json({
    wallet,
    isBanned: ban.length > 0,
    banRecord: ban[0] ?? null,
    listingCount: listings.length,
    tradeCount: trades.length,
    duplicateListingHashes: duplicateListings,
    hasDuplicates: duplicateListings.length > 0,
    rateLimits,
  });
});

// ─── GET /fraud/check/:email ──────────────────────────────────────────────────

router.get("/check/email/:email", requireAdmin, async (req: Request, res: Response) => {
  const email = decodeURIComponent(req.params["email"]!).toLowerCase();

  const [ban, limits] = await Promise.all([
    db.select().from(bannedIdentitiesTable).where(eq(bannedIdentitiesTable.identifier, email)),
    db.select().from(rateLimitRecordsTable).where(eq(rateLimitRecordsTable.identifier, email)),
  ]);

  res.json({
    email,
    isBanned: ban.length > 0,
    banRecord: ban[0] ?? null,
    rateLimits: limits,
  });
});

export default router;
