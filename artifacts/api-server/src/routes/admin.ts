import { Router, type Request, type Response } from "express";
import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  listingsTable,
  tradesTable,
  userSessionsTable,
  adminActionsTable,
  bannedIdentitiesTable,
  transactionLogsTable,
  rateLimitRecordsTable,
} from "@workspace/db";
import { requireAdmin } from "../middlewares/admin-auth.js";

const router = Router();

// All admin routes require admin JWT role
router.use(requireAdmin);

// ─── Schemas ──────────────────────────────────────────────────────────────────

const BanWalletBody = z.object({ wallet: z.string(), reason: z.string().optional() });
const BanEmailBody  = z.object({ email: z.string().email(), reason: z.string().optional() });
const RemoveBody    = z.object({ reason: z.string().optional() });

// ─── Helper: record admin action ─────────────────────────────────────────────

async function logAdminAction(
  adminEmail: string,
  type: string,
  opts: {
    targetListingId?: string;
    targetTradeId?: string;
    targetWallet?: string;
    targetEmail?: string;
    reason?: string;
  },
) {
  await db.insert(adminActionsTable).values({
    id: randomUUID(),
    adminEmail,
    type,
    targetListingId: opts.targetListingId ?? null,
    targetTradeId:   opts.targetTradeId ?? null,
    targetWallet:    opts.targetWallet ?? null,
    targetEmail:     opts.targetEmail ?? null,
    reason:          opts.reason ?? null,
  });
}

// ─── GET /admin/stats ─────────────────────────────────────────────────────────

router.get("/stats", async (req: Request, res: Response) => {
  try {
    const [listings, trades, sessions, bans, txLogs] = await Promise.all([
      db.select().from(listingsTable),
      db.select().from(tradesTable),
      db.select().from(userSessionsTable),
      db.select().from(bannedIdentitiesTable),
      db.select().from(transactionLogsTable),
    ]);

    res.json({
      listings: {
        total: listings.length,
        active: listings.filter((l) => l.status === "active").length,
        completed: listings.filter((l) => l.status === "completed").length,
        cancelled: listings.filter((l) => l.status === "cancelled").length,
      },
      trades: {
        total: trades.length,
        open: trades.filter((t) => t.status === "open").length,
        completed: trades.filter((t) => t.status === "completed").length,
        cancelled: trades.filter((t) => t.status === "cancelled").length,
      },
      sessions: { total: sessions.length },
      bans: {
        total: bans.length,
        wallets: bans.filter((b) => b.type === "wallet").length,
        emails:  bans.filter((b) => b.type === "email").length,
      },
      transactions: { total: txLogs.length },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch admin stats");
    res.status(500).json({ error: "Failed to fetch admin stats" });
  }
});

// ─── GET /admin/listings/all ──────────────────────────────────────────────────

router.get("/listings/all", async (req: Request, res: Response) => {
  const rows = await db.select().from(listingsTable);
  res.json(rows);
});

// ─── DELETE /admin/listings/:id ───────────────────────────────────────────────

router.delete("/listings/:id", async (req: Request, res: Response) => {
  const parsed = RemoveBody.safeParse(req.body);
  const [row] = await db
    .select()
    .from(listingsTable)
    .where(eq(listingsTable.id, req.params["id"]!));

  if (!row) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  await db
    .update(listingsTable)
    .set({ status: "cancelled" })
    .where(eq(listingsTable.id, row.id));

  await logAdminAction(req.auth!.email ?? req.auth!.wallet, "remove_listing", {
    targetListingId: row.id,
    reason: parsed.success ? parsed.data.reason : undefined,
  });

  res.json({ ok: true, id: row.id });
});

// ─── GET /admin/trades/all ────────────────────────────────────────────────────

router.get("/trades/all", async (req: Request, res: Response) => {
  const rows = await db.select().from(tradesTable);
  res.json(rows);
});

// ─── DELETE /admin/trades/:id ─────────────────────────────────────────────────

router.delete("/trades/:id", async (req: Request, res: Response) => {
  const parsed = RemoveBody.safeParse(req.body);
  const [row] = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.id, req.params["id"]!));

  if (!row) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }

  const now = new Date();
  await db
    .update(tradesTable)
    .set({ status: "removed", updatedAt: now })
    .where(eq(tradesTable.id, row.id));

  await logAdminAction(req.auth!.email ?? req.auth!.wallet, "remove_trade", {
    targetTradeId: row.id,
    reason: parsed.success ? parsed.data.reason : undefined,
  });

  res.json({ ok: true, id: row.id });
});

// ─── GET /admin/users/all ─────────────────────────────────────────────────────

router.get("/users/all", async (req: Request, res: Response) => {
  const rows = await db.select().from(userSessionsTable);
  // Omit sensitive fields
  const safe = rows.map(({ ipAddress: _ip, userAgent: _ua, ...rest }) => rest);
  res.json(safe);
});

// ─── GET /admin/inventory/:wallet ─────────────────────────────────────────────
// Proxy to the inventory route for admin inspection

router.get("/inventory/:wallet", async (req: Request, res: Response) => {
  const wallet = req.params["wallet"]!;
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }
  // Forward internally via fetch to the inventory endpoint
  try {
    const devDomain = process.env.REPLIT_DEV_DOMAIN;
    const baseUrl = devDomain
      ? `https://${devDomain}`
      : `http://localhost:${process.env.PORT ?? 8080}`;
    const resp = await fetch(`${baseUrl}/api/inventory?wallet=${wallet}`);
    const data = await resp.json() as unknown;
    res.json(data);
  } catch {
    res.status(502).json({ error: "Failed to fetch inventory" });
  }
});

// ─── POST /admin/ban/wallet ───────────────────────────────────────────────────

router.post("/ban/wallet", async (req: Request, res: Response) => {
  const parsed = BanWalletBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "wallet is required" });
    return;
  }
  const wallet = parsed.data.wallet.toLowerCase();

  await db.insert(bannedIdentitiesTable).values({
    id: randomUUID(),
    identifier: wallet,
    type: "wallet",
    reason: parsed.data.reason ?? null,
    bannedBy: req.auth!.email ?? req.auth!.wallet,
  });

  await logAdminAction(req.auth!.email ?? req.auth!.wallet, "ban_wallet", {
    targetWallet: wallet,
    reason: parsed.data.reason,
  });

  res.json({ ok: true, wallet });
});

// ─── POST /admin/ban/email ────────────────────────────────────────────────────

router.post("/ban/email", async (req: Request, res: Response) => {
  const parsed = BanEmailBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid email is required" });
    return;
  }
  const email = parsed.data.email.toLowerCase();

  await db.insert(bannedIdentitiesTable).values({
    id: randomUUID(),
    identifier: email,
    type: "email",
    reason: parsed.data.reason ?? null,
    bannedBy: req.auth!.email ?? req.auth!.wallet,
  });

  await logAdminAction(req.auth!.email ?? req.auth!.wallet, "ban_email", {
    targetEmail: email,
    reason: parsed.data.reason,
  });

  res.json({ ok: true, email });
});

// ─── GET /admin/banned ────────────────────────────────────────────────────────

router.get("/banned", async (_req: Request, res: Response) => {
  const rows = await db.select().from(bannedIdentitiesTable);
  res.json(rows);
});

// ─── GET /admin/logs ──────────────────────────────────────────────────────────

router.get("/logs", async (req: Request, res: Response) => {
  try {
    const [actions, txLogs, rateLimits] = await Promise.all([
      db.select().from(adminActionsTable),
      db.select().from(transactionLogsTable),
      db.select().from(rateLimitRecordsTable),
    ]);
    res.json({ adminActions: actions, transactionLogs: txLogs, rateLimits });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch admin logs");
    res.status(500).json({ error: "Failed to fetch logs" });
  }
});

export default router;
