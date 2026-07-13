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
 * Fetch ERC-721 token IDs currently owned by `wallet` for a given contract
 * by processing the full transfer history from Etherscan API v2.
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

    // Track the most-recent transfer per tokenId — if `to` == wallet, we own it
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
 * Fetch ERC-1155 token balances for `wallet` from Etherscan API v2.
 * Computes net balance = sum(received) − sum(sent).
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
 * For SKALE (no Etherscan): scan Transfer events to `wallet` then verify
 * current ownership via ownerOf() to exclude already-transferred tokens.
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
          // token may have been burned or transferred — skip
        }
      }),
    );
    return owned;
  } catch {
    return [];
  }
}

// ─── Metadata helper ──────────────────────────────────────────────────────────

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
          const tokenIds =
            chain.useIndexer
              ? await fetchERC721ViaEtherscan(
                  wallet,
                  contractAddress,
                  chain.chainId,
                  apiKey,
                )
              : await fetchSkaleERC721(wallet, contractAddress, provider);

          if (tokenIds.length === 0) return;

          const contract = new ethers.Contract(
            contractAddress,
            ERC721_ABI,
            provider,
          );

          await Promise.allSettled(
            tokenIds.map(async (tokenId) => {
              try {
                let tokenUri: string = await contract.tokenURI(BigInt(tokenId));

                // Handle base64-encoded data URIs inline
                if (tokenUri.startsWith("data:application/json;base64,")) {
                  const json = Buffer.from(
                    tokenUri.split(",")[1],
                    "base64",
                  ).toString("utf8");
                  const meta = JSON.parse(json) as Record<string, unknown>;
                  items.push(buildItem(contractAddress, tokenId, config, meta, 1));
                  return;
                }

                const meta = await fetchMeta(tokenUri);
                items.push(buildItem(contractAddress, tokenId, config, meta, 1));
              } catch {
                // skip tokens whose metadata is unavailable
              }
            }),
          );
        }

        // ── ERC-1155 ───────────────────────────────────────────────────────
        else {
          // ERC-1155 only exists on indexer-backed chains (Polygon, Moonbeam)
          const balances = await fetchERC1155ViaEtherscan(
            wallet,
            contractAddress,
            chain.chainId,
            apiKey,
          );

          if (balances.length === 0) return;

          const contract = new ethers.Contract(
            contractAddress,
            ERC1155_ABI,
            provider,
          );

          await Promise.allSettled(
            balances.map(async ({ tokenId, balance }) => {
              try {
                let tokenUri: string = await contract.uri(BigInt(tokenId));
                // ERC-1155 URIs may contain {id} placeholder
                tokenUri = tokenUri.replace("{id}", tokenId.padStart(64, "0"));
                const meta = await fetchMeta(tokenUri);
                items.push(
                  buildItem(contractAddress, tokenId, config, meta, Number(balance)),
                );
              } catch {
                // skip
              }
            }),
          );
        }
      },
    ),
  );

  res.json(items);
});

// ─── Shared item builder ──────────────────────────────────────────────────────

function buildItem(
  contractAddress: string,
  tokenId: string,
  config: { category: string; chain: string },
  meta: Record<string, unknown>,
  quantity: number,
) {
  return {
    contractAddress,
    tokenId,
    category: config.category,
    chain: config.chain,
    name: meta.name ?? `Token #${tokenId}`,
    description: meta.description ?? "",
    image: meta.image ?? "",
    attributes: meta.attributes ?? [],
    quantity,
  };
}

export default router;
