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
}

// ─── SKALE RPC-only helper ────────────────────────────────────────────────────

/**
 * SKALE has no Etherscan indexer. Instead we:
 *   1. Query all Transfer(*, wallet, *) events on-chain.
 *   2. Verify current ownership via ownerOf() to exclude transferred tokens.
 *
 * This is safe because SKALE is a newer chain with a shorter history.
 */
async function fetchSkaleERC721(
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
            : await fetchSkaleERC721(wallet, contractAddress, provider);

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
 * Builds a normalized inventory item from on-chain data and fetched metadata.
 * Every field that the OpenAPI spec marks as required is always present.
 */
function buildItem(
  contractAddress: string,
  tokenId: string,
  config: { category: string; chain: string; standard: string },
  meta: Record<string, unknown>,
  quantity: number,
  metadataURI: string,
) {
  return {
    contractAddress,
    tokenId,
    category: config.category,
    chain: config.chain,
    tokenStandard: config.standard,
    metadataURI,
    name: (meta.name as string | undefined) ?? `Token #${tokenId}`,
    description: (meta.description as string | undefined) ?? "",
    image: (meta.image as string | undefined) ?? "",
    attributes: (meta.attributes as unknown[]) ?? [],
    quantity,
  };
}

export default router;
