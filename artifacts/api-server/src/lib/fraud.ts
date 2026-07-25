import { createHash } from "crypto";
import { eq, and } from "drizzle-orm";
import { db, bannedIdentitiesTable } from "@workspace/db";

// ─── Identity hash ────────────────────────────────────────────────────────────

/**
 * Deterministic identity hash for an item.
 * Used to detect duplicate listings/trades for the same token.
 */
export function computeIdentityHash(
  contractAddress: string,
  tokenId: string,
  category: string,
): string {
  const input = `${contractAddress.toLowerCase()}:${tokenId}:${category}`;
  return createHash("sha256").update(input).digest("hex");
}

// ─── Ban checks ───────────────────────────────────────────────────────────────

export async function isBanned(
  identifier: string,
  type: "wallet" | "email",
): Promise<boolean> {
  const [record] = await db
    .select()
    .from(bannedIdentitiesTable)
    .where(
      and(
        eq(bannedIdentitiesTable.identifier, identifier.toLowerCase()),
        eq(bannedIdentitiesTable.type, type),
      ),
    );
  return !!record;
}

export async function getBanRecord(identifier: string) {
  const [record] = await db
    .select()
    .from(bannedIdentitiesTable)
    .where(eq(bannedIdentitiesTable.identifier, identifier.toLowerCase()));
  return record ?? null;
}
