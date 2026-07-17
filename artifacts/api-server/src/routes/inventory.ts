import { Router } from "express";
import type { Request, Response } from "express";
import { ethers } from "ethers";
import { GetInventoryQueryParams } from "@workspace/api-zod";
import { CHAINS, CONTRACT_REGISTRY, getProvider } from "../lib/chains";

const router = Router();

const ETHERSCAN_V2 = "https://api.etherscan.io/v2/api";

// ─── ABIs ─────────────────────────────────────────────────────────────────────

const ERC721_ABI = [
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
];

const ERC1155_ABI = [
  "function uri(uint256 tokenId) view returns (string)",
];

// ─── Etherscan rate limiter ───────────────────────────────────────────────────
// The Etherscan API plan allows 3 requests/sec. With 8 concurrent contract
// queries all firing at once, most fail with "Max calls per sec rate limit
// reached".  This simple promise-chain serializer gates every Etherscan call
// so they start at most one per 400 ms (~2.5/sec), staying safely under the
// limit without requiring a true token-bucket.

let _etherscanChain: Promise<void> = Promise.resolve();

function withEtherscanRateLimit<T>(fn: () => Promise<T>): Promise<T> {
  const result = _etherscanChain.then(() => fn());
  // Advance the shared chain by 400 ms after each call begins (success or fail).
  _etherscanChain = result.then(
    () => new Promise<void>((r) => setTimeout(r, 400)),
    () => new Promise<void>((r) => setTimeout(r, 400)),
  );
  return result;
}

// ─── Etherscan API v2 helpers ─────────────────────────────────────────────────

/**
 * Fetch ERC-721 token IDs currently owned by `wallet` for a given contract.
 * Uses Etherscan API v2 transfer history; the last transfer per tokenId
 * determines current ownership.
 */
async function fetchERC721ViaEtherscan(
  wallet: string,
  contractAddress: string,
  chainId: number,
  apiKey: string,
): Promise<string[]> {
  return withEtherscanRateLimit(async () => {
    try {
      const url = new URL(ETHERSCAN_V2);
      url.searchParams.set("chainid", String(chainId));
      url.searchParams.set("module", "account");
      url.searchParams.set("action", "tokennfttx");
      url.searchParams.set("contractaddress", contractAddress);
      url.searchParams.set("address", wallet);
      url.searchParams.set("sort", "asc");
      url.searchParams.set("apikey", apiKey);

      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
      if (!resp.ok) return [];

      const data = (await resp.json()) as {
        status: string;
        result: { from: string; to: string; tokenID: string }[] | string;
      };

      if (data.status !== "1" || !Array.isArray(data.result)) return [];

      // The result is sorted ascending; the last entry per tokenId is the
      // authoritative owner record.
      const lastTo = new Map<string, string>();
      for (const tx of data.result) {
        lastTo.set(tx.tokenID, tx.to.toLowerCase());
      }

      const walletLc = wallet.toLowerCase();
      return Array.from(lastTo.entries())
        .filter(([, to]) => to === walletLc)
        .map(([tokenId]) => tokenId);
    } catch {
      return [];
    }
  });
}

/**
 * Fetch ERC-1155 token balances for `wallet` via Etherscan API v2.
 * Computes net balance = Σ(received) − Σ(sent) per tokenId.
 */
async function fetchERC1155ViaEtherscan(
  wallet: string,
  contractAddress: string,
  chainId: number,
  apiKey: string,
): Promise<{ tokenId: string; balance: bigint }[]> {
  return withEtherscanRateLimit(async () => {
    try {
      const url = new URL(ETHERSCAN_V2);
      url.searchParams.set("chainid", String(chainId));
      url.searchParams.set("module", "account");
      url.searchParams.set("action", "token1155tx");
      url.searchParams.set("contractaddress", contractAddress);
      url.searchParams.set("address", wallet);
      url.searchParams.set("sort", "asc");
      url.searchParams.set("apikey", apiKey);

      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
      if (!resp.ok) return [];

      const data = (await resp.json()) as {
        status: string;
        result:
          | { from: string; to: string; tokenID: string; tokenValue: string }[]
          | string;
      };

      if (data.status !== "1" || !Array.isArray(data.result)) return [];

      const balances = new Map<string, bigint>();
      const walletLc = wallet.toLowerCase();

      for (const tx of data.result) {
        const prev = balances.get(tx.tokenID) ?? 0n;
        const qty = BigInt(tx.tokenValue || "0");
        if (tx.to.toLowerCase() === walletLc) {
          balances.set(tx.tokenID, prev + qty);
        } else if (tx.from.toLowerCase() === walletLc) {
          balances.set(tx.tokenID, prev - qty);
        }
      }

      return Array.from(balances.entries())
        .filter(([, bal]) => bal > 0n)
        .map(([tokenId, balance]) => ({ tokenId, balance }));
    } catch {
      return [];
    }
  });
}

// ─── RPC-only ERC-721 helper (SKALE, Arbitrum Nova) ──────────────────────────

/**
 * Used for chains without Etherscan v2 support (SKALE, Arbitrum Nova).
 *   1. Query all Transfer(*, wallet, *) events on-chain.
 *   2. Verify current ownership via ownerOf() to exclude transferred tokens.
 */
async function fetchERC721ViaRpc(
  wallet: string,
  contractAddress: string,
  provider: ethers.JsonRpcProvider,
): Promise<string[]> {
  try {
    const contract = new ethers.Contract(contractAddress, ERC721_ABI, provider);

    const filter = contract.filters.Transfer(null, wallet);
    const events = await contract.queryFilter(filter);

    const candidates = new Set<string>();
    for (const evt of events) {
      candidates.add((evt as ethers.EventLog).args[2].toString());
    }

    const owned: string[] = [];
    await Promise.allSettled(
      Array.from(candidates).map(async (tokenId) => {
        try {
          const owner: string = await contract.ownerOf(BigInt(tokenId));
          if (owner.toLowerCase() === wallet.toLowerCase()) owned.push(tokenId);
        } catch {
          // Token may have been burned or further transferred — skip.
        }
      }),
    );
    return owned;
  } catch {
    return [];
  }
}

// ─── Metadata helper ──────────────────────────────────────────────────────────

/**
 * Fetch and parse JSON metadata from a URI.
 * Handles IPFS gateway rewriting. Returns {} on any failure so callers
 * can fall back to placeholder values.
 */
async function fetchMeta(uri: string): Promise<Record<string, unknown>> {
  try {
    const url = uri.startsWith("ipfs://")
      ? `https://cloudflare-ipfs.com/ipfs/${uri.slice(7)}`
      : uri;
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!resp.ok) return {};
    return (await resp.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// ─── SKALE Fallens dedicated route ───────────────────────────────────────────
// GET /inventory/skale-fallens/:wallet
//
// Additive route — only queries the SKALE Fallen contract.
// Normalises metadata to the canonical fallen shape so the frontend can merge
// results with the main inventory without Zod errors on listing creation.

const SKALE_FALLEN_CONTRACT = "0x866fd3556a2c714af32945a0c69a7c6f70fe25be";

router.get("/skale-fallens/:wallet", async (req: Request, res: Response) => {
  const wallet = req.params["wallet"] as string;
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  try {
    const provider = getProvider("skale");
    const tokenIds = await fetchERC721ViaRpc(wallet, SKALE_FALLEN_CONTRACT, provider);

    const contract = new ethers.Contract(SKALE_FALLEN_CONTRACT, ERC721_ABI, provider);
    const items: unknown[] = [];

    await Promise.allSettled(
      tokenIds.map(async (tokenId) => {
        try {
          const rawUri: string = await contract.tokenURI(BigInt(tokenId));

          let meta: Record<string, unknown> = {};
          if (rawUri.startsWith("data:application/json;base64,")) {
            const json = Buffer.from(rawUri.split(",")[1], "base64").toString("utf8");
            meta = JSON.parse(json) as Record<string, unknown>;
          } else {
            meta = await fetchMeta(rawUri);
          }

          // Normalise attributes — coerce all values to strings.
          const rawAttrs = meta.attributes as unknown[] | undefined;
          const attributes = (rawAttrs ?? [])
            .filter((a) => a && typeof a === "object")
            .map((a) => {
              const attr = a as Record<string, unknown>;
              return {
                trait_type: String(attr.trait_type ?? attr.key ?? ""),
                value: String(attr.value ?? ""),
              };
            });

          items.push({
            contractAddress: SKALE_FALLEN_CONTRACT,
            tokenId: String(tokenId),
            category: "olderfall_fallen",
            subCategory: "olderfall_fallen",
            collection: "Olderfall Fallens",
            chain: "skale",
            tokenStandard: "ERC721",
            metadataURI: rawUri,
            edition: "Skale Edition",
            name: (meta.name as string | undefined) ?? `Fallen #${tokenId}`,
            description: (meta.description as string | undefined) ?? "",
            image:
              (meta.image as string | undefined) ??
              "https://placehold.co/400x400/1a1a1a/daa520?text=SKALE+Fallen",
            attributes,
            quantity: 1,
          });
        } catch {
          // Metadata unavailable — skip rather than surface a broken entry.
        }
      }),
    );

    res.json({ items });
  } catch {
    // Provider or event-scan failure — return empty rather than 500.
    res.json({ items: [] });
  }
});

// ─── Route ────────────────────────────────────────────────────────────────────

router.get("/", async (req: Request, res: Response) => {
  const parsed = GetInventoryQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "wallet query param is required" });
    return;
  }

  const { wallet } = parsed.data;
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  const apiKey = process.env.INDEXER_API_KEY ?? "";
  const items: unknown[] = [];

  await Promise.allSettled(
    Object.entries(CONTRACT_REGISTRY).map(
      async ([contractAddress, config]) => {
        const chain = CHAINS[config.chain];
        const provider = getProvider(config.chain);

        // ── ERC-721 ────────────────────────────────────────────────────────
        if (config.standard === "ERC721") {
          const tokenIds = chain.useIndexer
            ? await fetchERC721ViaEtherscan(
                wallet,
                contractAddress,
                chain.chainId,
                apiKey,
              )
            : await fetchERC721ViaRpc(wallet, contractAddress, provider);

          if (tokenIds.length === 0) return;

          const contract = new ethers.Contract(contractAddress, ERC721_ABI, provider);

          await Promise.allSettled(
            tokenIds.map(async (tokenId) => {
              try {
                const rawUri: string = await contract.tokenURI(BigInt(tokenId));

                // Handle base64-encoded data URIs (no external fetch needed)
                if (rawUri.startsWith("data:application/json;base64,")) {
                  const json = Buffer.from(
                    rawUri.split(",")[1],
                    "base64",
                  ).toString("utf8");
                  const meta = JSON.parse(json) as Record<string, unknown>;
                  items.push(buildItem(contractAddress, tokenId, config, meta, 1, rawUri));
                  return;
                }

                const meta = await fetchMeta(rawUri);
                items.push(buildItem(contractAddress, tokenId, config, meta, 1, rawUri));
              } catch {
                // Metadata unavailable — skip token rather than surfacing a broken entry.
              }
            }),
          );
        }

        // ── ERC-1155 ───────────────────────────────────────────────────────
        else {
          // ERC-1155 only exists on indexer-backed chains (Polygon, Moonbeam).
          const balances = await fetchERC1155ViaEtherscan(
            wallet,
            contractAddress,
            chain.chainId,
            apiKey,
          );

          if (balances.length === 0) return;

          const contract = new ethers.Contract(contractAddress, ERC1155_ABI, provider);

          await Promise.allSettled(
            balances.map(async ({ tokenId, balance }) => {
              try {
                let rawUri: string = await contract.uri(BigInt(tokenId));
                // ERC-1155 URIs may contain {id} placeholder (EIP-1155 §metadata)
                rawUri = rawUri.replace("{id}", tokenId.padStart(64, "0"));
                const meta = await fetchMeta(rawUri);
                items.push(
                  buildItem(contractAddress, tokenId, config, meta, Number(balance), rawUri),
                );
              } catch {
                // Metadata unavailable — skip.
              }
            }),
          );
        }
      },
    ),
  );

  res.json(items);
});

// ─── Item serializer ──────────────────────────────────────────────────────────

/**
 * Normalizes raw NFT metadata into a consistent inventory item.
 *
 * Key normalizations applied:
 * - attributes[].value is always coerced to string (NFT metadata often returns
 *   numbers for HP, strength, etc.; leaving them numeric causes Zod to reject
 *   the item when the frontend tries to create a listing from it).
 * - image falls back to a placeholder if missing.
 * - Handles both {trait_type, value} (OpenSea standard) and {key, value}
 *   attribute shapes.
 */
function buildItem(
  contractAddress: string,
  tokenId: string,
  config: { category: string; subCategory?: string; chain: string; standard: string },
  meta: Record<string, unknown>,
  quantity: number,
  metadataURI: string,
) {
  // Normalize attributes — ensure every value is a string so downstream
  // Zod validators (CreateListingBody) never reject the item.
  const rawAttrs = meta.attributes as unknown[] | undefined;
  const attributes = (rawAttrs ?? [])
    .filter((a) => a && typeof a === "object")
    .map((a) => {
      const attr = a as Record<string, unknown>;
      return {
        trait_type: String(attr.trait_type ?? attr.key ?? ""),
        value: String(attr.value ?? ""),
      };
    });

  return {
    contractAddress,
    tokenId,
    category: config.category,
    // subCategory is present for fallen items; null for non-fallen (weapon/armor/booster).
    subCategory: config.subCategory ?? null,
    chain: config.chain,
    tokenStandard: config.standard,
    metadataURI,
    name: (meta.name as string | undefined) ?? `Token #${tokenId}`,
    description: (meta.description as string | undefined) ?? "",
    image:
      (meta.image as string | undefined) ??
      "https://placehold.co/400x400/1a1a1a/daa520?text=Relic",
    attributes,
    quantity,
  };
}

export default router;
