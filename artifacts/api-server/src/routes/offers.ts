import { Router } from "express";
import type { Request, Response } from "express";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db, offersTable, listingsTable } from "@workspace/db";
import {
  GetOffersQueryParams,
  AcceptOfferParams,
  AcceptOfferBody,
  CreateOfferBody,
} from "@workspace/api-zod";

const router = Router();

// GET /offers?listingId=...&requesterWallet=...
router.get("/", async (req: Request, res: Response) => {
  const parsed = GetOffersQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { listingId, requesterWallet } = parsed.data;

  try {
    // Verify that requesterWallet is the seller
    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listingId));

    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    if (listing.sellerWallet.toLowerCase() !== requesterWallet.toLowerCase()) {
      res.status(403).json({ error: "Only the listing seller can view offers" });
      return;
    }

    const rows = await db
      .select()
      .from(offersTable)
      .where(eq(offersTable.listingId, listingId));

    const result = rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    }));
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch offers");
    res.status(500).json({ error: "Failed to fetch offers" });
  }
});

// POST /offers
router.post("/", async (req: Request, res: Response) => {
  const parsed = CreateOfferBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const input = parsed.data;

  try {
    // Verify listing exists and is active
    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, input.listingId));

    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    if (listing.status !== "active") {
      res.status(400).json({ error: "Listing is no longer active" });
      return;
    }

    const id = randomUUID();
    const [row] = await db
      .insert(offersTable)
      .values({
        id,
        listingId: input.listingId,
        offererWallet: input.offererWallet,
        offerText: input.offerText ?? null,
        offerItems: input.offerItems ?? null,
        offerPrice: input.offerPrice ?? null,
        status: "pending",
      })
      .returning();

    res.status(201).json({
      ...row,
      createdAt: row.createdAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to create offer");
    res.status(500).json({ error: "Failed to create offer" });
  }
});

// PATCH /offers/:id/accept
router.patch("/:id/accept", async (req: Request, res: Response) => {
  const paramsParsed = AcceptOfferParams.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: "Invalid offer id" });
    return;
  }

  const bodyParsed = AcceptOfferBody.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.error.message });
    return;
  }
  const { sellerWallet } = bodyParsed.data;

  try {
    // Find the offer
    const [offer] = await db
      .select()
      .from(offersTable)
      .where(eq(offersTable.id, paramsParsed.data.id));

    if (!offer) {
      res.status(404).json({ error: "Offer not found" });
      return;
    }

    // Find the listing and verify caller is the seller
    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, offer.listingId));

    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    if (listing.sellerWallet.toLowerCase() !== sellerWallet.toLowerCase()) {
      res.status(403).json({ error: "Only the listing seller can accept offers" });
      return;
    }

    // Mark the offer as accepted and the listing as completed
    const [updatedOffer] = await db
      .update(offersTable)
      .set({ status: "accepted" })
      .where(eq(offersTable.id, paramsParsed.data.id))
      .returning();

    await db
      .update(listingsTable)
      .set({ status: "completed" })
      .where(eq(listingsTable.id, offer.listingId));

    res.json({
      ...updatedOffer,
      createdAt: updatedOffer.createdAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to accept offer");
    res.status(500).json({ error: "Failed to accept offer" });
  }
});

export default router;
