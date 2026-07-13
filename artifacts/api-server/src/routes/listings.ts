import { Router } from "express";
import type { Request, Response } from "express";
import { randomUUID } from "crypto";
import { eq, and } from "drizzle-orm";
import { db, listingsTable } from "@workspace/db";
import {
  GetListingsQueryParams,
  GetListingParams,
  CreateListingBody,
} from "@workspace/api-zod";

const router = Router();

// GET /listings
router.get("/", async (req: Request, res: Response) => {
  const parsed = GetListingsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { openForTrade, category, sellerWallet } = parsed.data;

  try {
    let rows = await db.select().from(listingsTable);

    // Apply filters
    rows = rows.filter((r) => r.status === "active");
    if (openForTrade !== undefined) {
      rows = rows.filter((r) => r.openForTrade === openForTrade);
    }
    if (category) {
      rows = rows.filter((r) => r.category === category);
    }
    if (sellerWallet) {
      rows = rows.filter((r) => r.sellerWallet.toLowerCase() === sellerWallet.toLowerCase());
    }

    const result = rows.map((r) => ({
      ...r,
      attributes: r.attributes ? JSON.parse(r.attributes) : [],
      createdAt: r.createdAt.toISOString(),
    }));
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch listings");
    res.status(500).json({ error: "Failed to fetch listings" });
  }
});

// POST /listings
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

    res.status(201).json({
      ...row,
      attributes: row.attributes ? JSON.parse(row.attributes) : [],
      createdAt: row.createdAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to create listing");
    res.status(500).json({ error: "Failed to create listing" });
  }
});

// GET /listings/:id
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

    res.json({
      ...row,
      attributes: row.attributes ? JSON.parse(row.attributes) : [],
      createdAt: row.createdAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch listing");
    res.status(500).json({ error: "Failed to fetch listing" });
  }
});

export default router;
