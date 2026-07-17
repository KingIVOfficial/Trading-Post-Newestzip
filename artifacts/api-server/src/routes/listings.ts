import { Router } from "express";
import type { Request, Response } from "express";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, listingsTable, salesTable } from "@workspace/db";
import {
  GetListingsQueryParams,
  GetListingParams,
  CreateListingBody,
  CancelListingParams,
  CancelListingBody,
  ExecuteListingParams,
  ExecuteListingBody,
} from "@workspace/api-zod";
import { CONTRACT_REGISTRY } from "../lib/chains";

const router = Router();

// ─── Response serializer ──────────────────────────────────────────────────────

/**
 * Converts a raw DB row into a full API response object.
 * Derives `chain` and `tokenStandard` from the CONTRACT_REGISTRY so they
 * are always present without requiring a DB schema migration.
 */
function serializeListing(row: typeof listingsTable.$inferSelect) {
  const contractInfo = CONTRACT_REGISTRY[row.contractAddress.toLowerCase()];
  return {
    ...row,
    chain: contractInfo?.chain ?? "unknown",
    tokenStandard: contractInfo?.standard ?? "ERC721",
    // subCategory: prefer DB value (set at listing-creation time), fall back to registry
    subCategory: row.subCategory ?? contractInfo?.subCategory ?? null,
    // listingType/isTrade: derived from openForTrade for Marketplace vs Trading Post separation
    listingType: row.openForTrade ? "trade" : "market",
    isTrade: row.openForTrade,
    attributes: row.attributes ? (JSON.parse(row.attributes) as unknown[]) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

// ─── GET /listings ────────────────────────────────────────────────────────────

router.get("/", async (req: Request, res: Response) => {
  const parsed = GetListingsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { openForTrade, category, sellerWallet } = parsed.data;

  try {
    let rows = await db.select().from(listingsTable);

    rows = rows.filter((r) => r.status === "active");
    if (openForTrade !== undefined) {
      rows = rows.filter((r) => r.openForTrade === openForTrade);
    }
    if (category) {
      rows = rows.filter((r) => r.category === category);
    }
    if (sellerWallet) {
      rows = rows.filter(
        (r) => r.sellerWallet.toLowerCase() === sellerWallet.toLowerCase(),
      );
    }

    res.json(rows.map(serializeListing));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch listings");
    res.status(500).json({ error: "Failed to fetch listings" });
  }
});

// ─── POST /listings ───────────────────────────────────────────────────────────

router.post("/", async (req: Request, res: Response) => {
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const input = parsed.data;

  try {
    const id = randomUUID();
    const [row] = await db
      .insert(listingsTable)
      .values({
        id,
        sellerWallet: input.sellerWallet,
        contractAddress: input.contractAddress,
        tokenId: input.tokenId,
        category: input.category,
        subCategory: input.subCategory ?? null,
        name: input.name,
        description: input.description ?? null,
        image: input.image,
        attributes: input.attributes ? JSON.stringify(input.attributes) : null,
        quantity: input.quantity,
        price: input.price ?? null,
        currency: input.currency ?? null,
        sellNowPrice: input.sellNowPrice ?? null,
        openForTrade: input.openForTrade,
        seeking: input.seeking ?? null,
        tradeNotes: input.tradeNotes ?? null,
        status: "active",
      })
      .returning();

    res.status(201).json(serializeListing(row));
  } catch (err) {
    req.log.error({ err }, "Failed to create listing");
    res.status(500).json({ error: "Failed to create listing" });
  }
});

// ─── GET /listings/:id ────────────────────────────────────────────────────────

router.get("/:id", async (req: Request, res: Response) => {
  const parsed = GetListingParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }

  try {
    const [row] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, parsed.data.id));

    if (!row) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }

    res.json(serializeListing(row));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch listing");
    res.status(500).json({ error: "Failed to fetch listing" });
  }
});

// ─── PATCH /listings/:id/cancel ──────────────────────────────────────────────

router.patch("/:id/cancel", async (req: Request, res: Response) => {
  const paramsParsed = CancelListingParams.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }

  const bodyParsed = CancelListingBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.error.message });
    return;
  }

  try {
    const [row] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, paramsParsed.data.id));

    if (!row) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    if (row.sellerWallet.toLowerCase() !== bodyParsed.data.sellerWallet.toLowerCase()) {
      res.status(403).json({ error: "Only the listing seller can cancel" });
      return;
    }
    if (row.status !== "active") {
      res.status(400).json({ error: "Listing is not active" });
      return;
    }

    const [updated] = await db
      .update(listingsTable)
      .set({ status: "cancelled" })
      .where(eq(listingsTable.id, paramsParsed.data.id))
      .returning();

    res.json(serializeListing(updated));
  } catch (err) {
    req.log.error({ err }, "Failed to cancel listing");
    res.status(500).json({ error: "Failed to cancel listing" });
  }
});

// ─── POST /listings/:id/execute ───────────────────────────────────────────────
// Records an on-chain sale: marks listing sold, persists fee record.

const MARKETPLACE_FEE_PERCENT = 0.02; // 2%
const TRADING_POST_FLAT_FEE = "0.02"; // $0.02 equivalent

router.post("/:id/execute", async (req: Request, res: Response) => {
  const paramsParsed = ExecuteListingParams.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }

  const bodyParsed = ExecuteListingBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.error.message });
    return;
  }

  const { buyerWallet, txHash } = bodyParsed.data;
  const feeWallet = process.env.FEE_WALLET_ADDRESS ?? "";

  try {
    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, paramsParsed.data.id));

    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    if (listing.status !== "active") {
      res.status(400).json({ error: "Listing is not active" });
      return;
    }

    // Calculate fee
    let feeAmount: string;
    if (listing.openForTrade) {
      feeAmount = TRADING_POST_FLAT_FEE;
    } else {
      const price = parseFloat(listing.sellNowPrice ?? listing.price ?? "0");
      feeAmount = (price * MARKETPLACE_FEE_PERCENT).toFixed(6);
    }

    // Mark listing as completed
    await db
      .update(listingsTable)
      .set({ status: "completed" })
      .where(eq(listingsTable.id, paramsParsed.data.id));

    // Record the sale
    const saleId = randomUUID();
    await db.insert(salesTable).values({
      id: saleId,
      listingId: listing.id,
      sellerWallet: listing.sellerWallet,
      buyerWallet: buyerWallet.toLowerCase(),
      txHash,
      feeAmount,
      feeWallet,
      status: "completed",
    });

    res.json({
      listingId: listing.id,
      sellerWallet: listing.sellerWallet,
      buyerWallet: buyerWallet.toLowerCase(),
      txHash,
      feeAmount,
      feeWallet,
      status: "completed",
    });
  } catch (err) {
    req.log.error({ err }, "Failed to execute listing");
    res.status(500).json({ error: "Failed to execute listing" });
  }
});

export default router;
