import { Router, type Request, type Response } from "express";
import { randomUUID } from "crypto";
import { eq, and } from "drizzle-orm";
import { z } from "zod/v4";
import { db, tradesTable, transactionLogsTable } from "@workspace/db";
import { attachAuth } from "../middlewares/auth.js";
import { rateLimit } from "../middlewares/rate-limit.js";
import { computeIdentityHash } from "../lib/fraud.js";

const router = Router();

// ─── Schemas ──────────────────────────────────────────────────────────────────

const TradeItemSchema = z.object({
  contractAddress: z.string(),
  tokenId: z.string(),
  tokenStandard: z.enum(["ERC721", "ERC1155"]).default("ERC721"),
  chain: z.string(),
  type: z.enum(["fallen", "armor", "weapon", "booster"]),
  quantity: z.number().int().min(1).default(1),
});

const CreateTradeBody = z.object({
  fromWallet: z.string(),
  toWallet: z.string().optional(),
  itemsOffered: z.array(TradeItemSchema).min(1),
  itemsRequested: z.array(TradeItemSchema).min(1),
  notes: z.string().optional(),
  expiresInHours: z.number().int().min(1).max(168).optional().default(72),
});

const AcceptTradeBody = z.object({
  accepterWallet: z.string(),
  txHash: z.string(),
});

const CancelTradeBody = z.object({
  wallet: z.string(),
});

const SimulateTradeBody = z.object({
  fromWallet: z.string(),
  itemsOffered: z.array(TradeItemSchema).min(1),
  itemsRequested: z.array(TradeItemSchema).min(1),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function serializeTrade(row: typeof tradesTable.$inferSelect) {
  return {
    ...row,
    itemsOffered: JSON.parse(row.itemsOffered) as unknown[],
    itemsRequested: JSON.parse(row.itemsRequested) as unknown[],
    simulation: row.simulation ? (JSON.parse(row.simulation) as unknown) : null,
    history: JSON.parse(row.history) as unknown[],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lockedAt: row.lockedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  };
}

function appendHistory(
  existing: string,
  status: string,
  note?: string,
): string {
  const history = JSON.parse(existing) as { status: string; timestamp: string; note?: string }[];
  history.push({ status, timestamp: new Date().toISOString(), note });
  return JSON.stringify(history);
}

function buildSimulation(
  itemsOffered: z.infer<typeof TradeItemSchema>[],
  itemsRequested: z.infer<typeof TradeItemSchema>[],
) {
  return {
    summary: `You give ${itemsOffered.length} item(s) and receive ${itemsRequested.length} item(s).`,
    itemsOffered: itemsOffered.map((i) => ({
      ...i,
      identityHash: computeIdentityHash(i.contractAddress, i.tokenId, i.type),
    })),
    itemsRequested: itemsRequested.map((i) => ({
      ...i,
      identityHash: computeIdentityHash(i.contractAddress, i.tokenId, i.type),
    })),
  };
}

// ─── POST /trades/simulate ────────────────────────────────────────────────────

router.post("/simulate", async (req: Request, res: Response) => {
  const parsed = SimulateTradeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { itemsOffered, itemsRequested } = parsed.data;
  res.json(buildSimulation(itemsOffered, itemsRequested));
});

// ─── GET /trades ──────────────────────────────────────────────────────────────

router.get("/", async (req: Request, res: Response) => {
  const wallet = req.query["wallet"] as string | undefined;
  const status = req.query["status"] as string | undefined;

  try {
    let rows = await db.select().from(tradesTable);

    if (wallet) {
      const wl = wallet.toLowerCase();
      rows = rows.filter(
        (r) => r.fromWallet.toLowerCase() === wl || r.ownerWallet.toLowerCase() === wl,
      );
    }
    if (status) {
      rows = rows.filter((r) => r.status === status);
    }

    res.json(rows.map(serializeTrade));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch trades");
    res.status(500).json({ error: "Failed to fetch trades" });
  }
});

// ─── POST /trades ─────────────────────────────────────────────────────────────

router.post(
  "/",
  attachAuth,
  rateLimit("trade", (req) => (req.body?.fromWallet as string | undefined) ?? req.ip ?? "unknown"),
  async (req: Request, res: Response) => {
    const parsed = CreateTradeBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const input = parsed.data;

    // Reject duplicate items in offered list
    const offeredHashes = input.itemsOffered.map((i) =>
      computeIdentityHash(i.contractAddress, i.tokenId, i.type),
    );
    if (new Set(offeredHashes).size !== offeredHashes.length) {
      res.status(400).json({ error: "Duplicate items in itemsOffered" });
      return;
    }

    const expiresAt = new Date(
      Date.now() + (input.expiresInHours ?? 72) * 60 * 60 * 1000,
    );

    const simulation = buildSimulation(input.itemsOffered, input.itemsRequested);

    try {
      const id = randomUUID();
      const now = new Date();
      const [row] = await db
        .insert(tradesTable)
        .values({
          id,
          ownerWallet: input.fromWallet.toLowerCase(),
          fromWallet: input.fromWallet.toLowerCase(),
          toWallet: input.toWallet?.toLowerCase() ?? null,
          itemsOffered: JSON.stringify(input.itemsOffered),
          itemsRequested: JSON.stringify(input.itemsRequested),
          status: "open",
          simulation: JSON.stringify(simulation),
          history: JSON.stringify([
            { status: "open", timestamp: now.toISOString(), note: "Trade created" },
          ]),
          notes: input.notes ?? null,
          expiresAt,
          updatedAt: now,
        })
        .returning();

      res.status(201).json(serializeTrade(row));
    } catch (err) {
      req.log.error({ err }, "Failed to create trade");
      res.status(500).json({ error: "Failed to create trade" });
    }
  },
);

// ─── GET /trades/:id ──────────────────────────────────────────────────────────

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const [row] = await db
      .select()
      .from(tradesTable)
      .where(eq(tradesTable.id, req.params["id"]!));
    if (!row) {
      res.status(404).json({ error: "Trade not found" });
      return;
    }
    res.json(serializeTrade(row));
  } catch (err) {
    req.log.error({ err }, "Failed to fetch trade");
    res.status(500).json({ error: "Failed to fetch trade" });
  }
});

// ─── GET /trades/:id/preview ──────────────────────────────────────────────────

router.get("/:id/preview", async (req: Request, res: Response) => {
  const [row] = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.id, req.params["id"]!));
  if (!row) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }
  const simulation = row.simulation ? (JSON.parse(row.simulation) as unknown) : null;
  res.json({
    id: row.id,
    status: row.status,
    fromWallet: row.fromWallet,
    toWallet: row.toWallet,
    simulation,
    expiresAt: row.expiresAt?.toISOString() ?? null,
  });
});

// ─── GET /trades/:id/history ──────────────────────────────────────────────────

router.get("/:id/history", async (req: Request, res: Response) => {
  const [row] = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.id, req.params["id"]!));
  if (!row) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }
  res.json({ id: row.id, history: JSON.parse(row.history) });
});

// ─── PATCH /trades/:id/cancel ─────────────────────────────────────────────────

router.patch("/:id/cancel", async (req: Request, res: Response) => {
  const parsed = CancelTradeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "wallet is required" });
    return;
  }

  const [row] = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.id, req.params["id"]!));

  if (!row) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }
  if (row.fromWallet.toLowerCase() !== parsed.data.wallet.toLowerCase()) {
    res.status(403).json({ error: "Only the trade creator can cancel" });
    return;
  }
  if (!["open", "locked"].includes(row.status)) {
    res.status(400).json({ error: `Trade cannot be cancelled (status: ${row.status})` });
    return;
  }

  const now = new Date();
  const [updated] = await db
    .update(tradesTable)
    .set({
      status: "cancelled",
      cancelledAt: now,
      updatedAt: now,
      history: appendHistory(row.history, "cancelled", "Cancelled by owner"),
    })
    .where(eq(tradesTable.id, row.id))
    .returning();

  res.json(serializeTrade(updated));
});

// ─── PATCH /trades/:id/accept ─────────────────────────────────────────────────
// The accepter provides proof of on-chain execution (txHash).

router.patch("/:id/accept", async (req: Request, res: Response) => {
  const parsed = AcceptTradeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { accepterWallet, txHash } = parsed.data;

  const [row] = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.id, req.params["id"]!));

  if (!row) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }

  // Check expiry
  if (row.expiresAt && row.expiresAt < new Date()) {
    await db
      .update(tradesTable)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(tradesTable.id, row.id));
    res.status(400).json({ error: "Trade has expired" });
    return;
  }

  if (row.status !== "open") {
    res.status(400).json({ error: `Trade is not open (status: ${row.status})` });
    return;
  }

  // If toWallet is set, enforce it
  if (row.toWallet && row.toWallet.toLowerCase() !== accepterWallet.toLowerCase()) {
    res.status(403).json({ error: "This trade is not addressed to your wallet" });
    return;
  }

  const now = new Date();

  const [completed] = await db
    .update(tradesTable)
    .set({
      status: "completed",
      txHash,
      completedAt: now,
      updatedAt: now,
      history: appendHistory(row.history, "completed", `Accepted by ${accepterWallet}`),
    })
    .where(eq(tradesTable.id, row.id))
    .returning();

  // Log the transaction
  await db.insert(transactionLogsTable).values({
    id: randomUUID(),
    tradeId: row.id,
    seller: row.fromWallet,
    buyer: accepterWallet.toLowerCase(),
    txHash,
    type: "trade",
    item: row.itemsOffered,
    chain: "multi",
  });

  res.json(serializeTrade(completed));
});

export default router;
