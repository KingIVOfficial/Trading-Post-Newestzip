import { Router, type Request, type Response } from "express";
import { db, listingsTable } from "@workspace/db";

const router = Router();

router.get("/", async (req: Request, res: Response) => {
  try {
    const allListings = await db.select().from(listingsTable);

    const totalActive = allListings.filter((r) => r.status === "active" && !r.openForTrade).length;
    const totalTrades = allListings.filter((r) => r.status === "active" && r.openForTrade).length;
    const totalSold = allListings.filter((r) => r.status === "completed").length;

    // Count active listings per category
    const categoryMap = new Map<string, number>();
    for (const row of allListings) {
      if (row.status === "active") {
        categoryMap.set(row.category, (categoryMap.get(row.category) ?? 0) + 1);
      }
    }

    const byCategory = Array.from(categoryMap.entries()).map(([category, count]) => ({
      category,
      count,
    }));

    res.json({ totalActive, totalTrades, totalSold, byCategory });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch stats");
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});

export default router;
