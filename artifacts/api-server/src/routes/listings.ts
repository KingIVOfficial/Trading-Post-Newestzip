import { Router } from "express";
import type { Request, Response } from "express";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, listingsTable, salesTable, transactionLogsTable } from "@workspace/db";
import {
  GetListingsQueryParams,
  GetListingParams,
  CreateListingBody,
  CancelListingParams,
  CancelListingBody,
  ExecuteListingParams,
  ExecuteListingBody,
} from "@workspace/api-zod";
import { CONTRACT_REGISTRY } from "../lib/chains.js";
import { rateLimit } from "../middlewares/rate-limit.js";
import { computeIdentityHash } from "../lib/fraud.js";

const router = Router();

// ─── Response serializer ──────────────────────────────────────────────────────

function serializeListing(row: typeof listingsTable.$inferSelect) {
  const contractInfo = CONTRACT_REGISTRY[row.contractAddress.toLowerCase()];
  return {
    ...row,
    chain: contractInfo?.chain ?? "unknown",
    tokenStandard: contractInfo?.standard ?? "ERC721",
    subCategory: row.subCategory ?? contractInfo?.subCategory ?? null,
    listingType: row.openForTrade ? "trade" : "market",
    isTrade: row.openForTrade,
    identityHash: computeIdentityHash(row.contractAddress, row.tokenId, row.category),
    attributes: row.attributes ? (JSON.parse(row.attributes) as unknown[]) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

// ─── USDC fee calculator ──────────────────────────────────────────────────────

const MARKETPLACE_FEE_PERCENT = 0.02; // 2%
const TRADING_POST_FLAT_FEE = "0.02";

function calcFee(row: typeof listingsTable.$inferSelect) {
  if (row.openForTrade) return { feeAmount: TRADING_POST_FLAT_FEE, sellerAmount: null };
  const price = parseFloat(row.sellNowPrice ?? row.price ?? "0");
  const fee = price * MARKETPLACE_FEE_PERCENT;
  return {
    feeAmount: fee.toFixed(6),
    sellerAmount: (price - fee).toFixed(6),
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
    if (openForTrade !== undefined) rows = rows.filter((r) => r.openForTrade === openForTrade);
    if (category) rows = rows.filter((r) => r.category === category);
    if (sellerWallet)
      rows = rows.filter((r) => r.sellerWallet.toLowerCase() === sellerWallet.toLowerCase());
    res.json(rows.map(serializeListing));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch listings");
    res.status(500).json({ error: "Failed to fetch listings" });
  }
});

// ─── GET /listings/active ─────────────────────────────────────────────────────
// Paginated active-only endpoint.

router.get("/active", async (req: Request, res: Response) => {
  const page  = Math.max(1, parseInt((req.query["page"]  as string) ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt((req.query["limit"] as string) ?? "20", 10)));
  const skip  = (page - 1) * limit;

  try {
    const all = (await db.select().from(listingsTable)).filter(
      (r) => r.status === "active" && !r.openForTrade,
    );
    const items = all.slice(skip, skip + limit).map(serializeListing);
    res.json({ items, total: all.length, page, limit, pages: Math.ceil(all.length / limit) });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch active listings");
    res.status(500).json({ error: "Failed to fetch active listings" });
  }
});

// ─── GET /listings/search ─────────────────────────────────────────────────────

router.get("/search", async (req: Request, res: Response) => {
  const q        = ((req.query["q"] as string) ?? "").toLowerCase().trim();
  const category = req.query["category"] as string | undefined;
  const chain    = req.query["chain"]    as string | undefined;
  const trade    = req.query["trade"]    as string | undefined; // "true"|"false"
  const page  = Math.max(1, parseInt((req.query["page"]  as string) ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt((req.query["limit"] as string) ?? "20", 10)));

  try {
    let rows = (await db.select().from(listingsTable)).filter((r) => r.status === "active");

    if (q) {
      rows = rows.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.description?.toLowerCase().includes(q) ||
          r.tokenId.toLowerCase().includes(q),
      );
    }
    if (category) rows = rows.filter((r) => r.category === category);
    if (chain) {
      rows = rows.filter((r) => {
        const info = CONTRACT_REGISTRY[r.contractAddress.toLowerCase()];
        return info?.chain === chain;
      });
    }
    if (trade !== undefined) {
      const wantTrade = trade === "true";
      rows = rows.filter((r) => r.openForTrade === wantTrade);
    }

    const total = rows.length;
    const items = rows.slice((page - 1) * limit, (page - 1) * limit + limit).map(serializeListing);
    res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
  } catch (err) {
    req.log.error({ err }, "Failed to search listings");
    res.status(500).json({ error: "Failed to search listings" });
  }
});

// ─── GET /listings/user/:wallet ───────────────────────────────────────────────

router.get("/user/:wallet", async (req: Request, res: Response) => {
  const wallet = req.params["wallet"]!;
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }
  try {
    const rows = (await db.select().from(listingsTable)).filter(
      (r) => r.sellerWallet.toLowerCase() === wallet.toLowerCase(),
    );
    res.json(rows.map(serializeListing));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch user listings");
    res.status(500).json({ error: "Failed to fetch user listings" });
  }
});

// ─── POST /listings ───────────────────────────────────────────────────────────

router.post(
  "/",
  rateLimit("listing", (req) => (req.body?.sellerWallet as string | undefined) ?? req.ip ?? "unknown"),
  async (req: Request, res: Response) => {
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
  },
);

// ─── GET /listings/:id ────────────────────────────────────────────────────────

router.get("/:id", async (req: Request, res: Response) => {
  const parsed = GetListingParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }
  try {
    const [row] = await db.select().from(listingsTable).where(eq(listingsTable.id, parsed.data.id));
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

// ─── GET /listings/:id/history ────────────────────────────────────────────────

router.get("/:id/history", async (req: Request, res: Response) => {
  const [listing] = await db
    .select()
    .from(listingsTable)
    .where(eq(listingsTable.id, req.params["id"]!));
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  // Pull associated sales / transaction logs
  const [sale] = await db
    .select()
    .from(salesTable)
    .where(eq(salesTable.listingId, listing.id));

  const txLogs = await db
    .select()
    .from(transactionLogsTable)
    .where(eq(transactionLogsTable.listingId, listing.id));

  res.json({
    listing: serializeListing(listing),
    sale: sale ?? null,
    transactionLogs: txLogs,
  });
});

// ─── GET /listings/:id/simulate-payment ──────────────────────────────────────

router.get("/:id/simulate-payment", async (req: Request, res: Response) => {
  const [row] = await db
    .select()
    .from(listingsTable)
    .where(eq(listingsTable.id, req.params["id"]!));
  if (!row) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  if (row.status !== "active") {
    res.status(400).json({ error: "Listing is not active" });
    return;
  }

  const { feeAmount, sellerAmount } = calcFee(row);
  const price = row.sellNowPrice ?? row.price ?? "0";
  const feeWallet = process.env.FEE_WALLET_ADDRESS ?? "";

  res.json({
    listingId: row.id,
    price,
    currency: row.currency ?? "USDC",
    feeAmount,
    sellerAmount,
    feeWallet,
    feePercent: row.openForTrade ? null : MARKETPLACE_FEE_PERCENT * 100,
    flatFee: row.openForTrade ? TRADING_POST_FLAT_FEE : null,
    note: "Buyer must approve this contract to spend their USDC before calling /execute.",
  });
});

// ─── PATCH /listings/:id/cancel ───────────────────────────────────────────────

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

    const { feeAmount, sellerAmount } = calcFee(listing);

    await db
      .update(listingsTable)
      .set({ status: "completed" })
      .where(eq(listingsTable.id, paramsParsed.data.id));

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

    // Transaction log
    await db.insert(transactionLogsTable).values({
      id: randomUUID(),
      listingId: listing.id,
      buyer: buyerWallet.toLowerCase(),
      seller: listing.sellerWallet,
      txHash,
      price: listing.sellNowPrice ?? listing.price ?? null,
      feeAmount,
      sellerAmount: sellerAmount ?? null,
      chain: CONTRACT_REGISTRY[listing.contractAddress.toLowerCase()]?.chain ?? null,
      item: JSON.stringify({
        contractAddress: listing.contractAddress,
        tokenId: listing.tokenId,
        quantity: listing.quantity,
        type: listing.category,
      }),
      type: "sale",
    });

    res.json({
      listingId: listing.id,
      sellerWallet: listing.sellerWallet,
      buyerWallet: buyerWallet.toLowerCase(),
      txHash,
      feeAmount,
      sellerAmount,
      feeWallet,
      status: "completed",
    });
  } catch (err) {
    req.log.error({ err }, "Failed to execute listing");
    res.status(500).json({ error: "Failed to execute listing" });
  }
});

export default router;
