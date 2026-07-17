import { Router } from "express";
import type { Request, Response } from "express";
import { ethers } from "ethers";
import { GetInventoryQueryParams } from "@workspace/api-zod";
import { CHAINS, CONTRACT_REGISTRY, getProvider, type ChainId } from "../lib/chains";

const router = Router();

const ETHERSCAN_V2 = "https://api.etherscan.io/v2/api";

// ─── ABIs ─────────────────────────────────────────────────────────────────────

const ERC721_ABI = [
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
];

// ERC-721 Enumerable — used by direct-pull routes (balanceOf + tokenOfOwnerByIndex).
const ERC721_ENUM_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function tokenOfOwnerByIndex(address owner, uint256 index) view returns (uint256)",
  "function tokenURI(uint256 tokenId) view returns (string)",
];

const ERC1155_ABI = [
  "function uri(uint256 tokenId) view returns (string)",
];

// ─── Etherscan rate limiter ───────────────────────────────────────────────────
// The Etherscan API plan allows 3 requests/sec. Gate every Etherscan call to
// start at most one per 400 ms (~2.5/sec), staying safely under the limit.

let _etherscanChain: Promise<void> = Promise.resolve();

function withEtherscanRateLimit<T>(fn: () => Promise<T>): Promise<T> {
  const result = _etherscanChain.then(() => fn());
  _etherscanChain = result.then(
    () => new Promise<void>((r) => setTimeout(r, 400)),
    () => new Promise<void>((r) => setTimeout(r, 400)),
  );
  return result;
}

// ─── Etherscan API v2 helpers ─────────────────────────────────────────────────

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

// ─── RPC-only ERC-721 helper (Transfer events) ────────────────────────────────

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

// ─── Item serializer ──────────────────────────────────────────────────────────

/**
 * Normalizes raw NFT metadata into a consistent inventory item.
 *
 * category is ALWAYS the top-level value: "weapon" | "armor" | "booster" | "fallen".
 * subCategory carries the specific fallen subtype for fallen items (e.g. "elf_fallen"),
 * and is null for non-fallen items.
 */
function buildItem(
  contractAddress: string,
  tokenId: string,
  config: { category: string; subCategory?: string; chain: string; standard: string },
  meta: Record<string, unknown>,
  quantity: number,
  metadataURI: string,
) {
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

  // When subCategory is set (fallen item), emit top-level category "fallen".
  // For non-fallen (weapon/armor/booster) config.subCategory is absent, so
  // category passes through unchanged.
  const topCategory = config.subCategory ? "fallen" : config.category;

  return {
    contractAddress,
    tokenId: String(tokenId),
    category: topCategory,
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

// ─── Direct Fallen route helper ───────────────────────────────────────────────
// Uses ERC-721 Enumerable (balanceOf + tokenOfOwnerByIndex) for a reliable
// direct contract pull without needing an Etherscan API key.

interface FallenDirectConfig {
  contractAddress: string;
  chain: ChainId;
  subCategory: string;
  collection: string;
  placeholderText: string;
}

async function fetchFallenDirect(
  wallet: string,
  config: FallenDirectConfig,
): Promise<unknown[]> {
  const provider = getProvider(config.chain);
  const contract = new ethers.Contract(config.contractAddress, ERC721_ENUM_ABI, provider);

  let balance: bigint;
  try {
    balance = BigInt(await contract.balanceOf(wallet));
  } catch {
    return [];
  }

  if (balance === 0n) return [];

  const items: unknown[] = [];
  const indices = Array.from({ length: Number(balance) }, (_, i) => BigInt(i));

  await Promise.allSettled(
    indices.map(async (index) => {
      try {
        const tokenId: bigint = await contract.tokenOfOwnerByIndex(wallet, index);
        const tokenIdStr = tokenId.toString();
        const rawUri: string = await contract.tokenURI(tokenId);

        let meta: Record<string, unknown> = {};
        if (rawUri.startsWith("data:application/json;base64,")) {
          const json = Buffer.from(rawUri.split(",")[1], "base64").toString("utf8");
          meta = JSON.parse(json) as Record<string, unknown>;
        } else {
          meta = await fetchMeta(rawUri);
        }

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
          contractAddress: config.contractAddress,
          tokenId: tokenIdStr,
          category: "fallen",
          subCategory: config.subCategory,
          collection: config.collection,
          chain: config.chain,
          tokenStandard: "ERC721",
          metadataURI: rawUri,
          name: (meta.name as string | undefined) ?? `Fallen #${tokenIdStr}`,
          description: (meta.description as string | undefined) ?? "",
          image:
            (meta.image as string | undefined) ??
            `https://placehold.co/400x400/1a1a1a/daa520?text=${config.placeholderText}`,
          attributes,
          quantity: 1,
        });
      } catch {
        // Skip tokens that fail to resolve.
      }
    }),
  );

  return items;
}

// ─── Direct Fallen route factory ──────────────────────────────────────────────

function makeFallenDirectRoute(config: FallenDirectConfig) {
  return async (req: Request, res: Response) => {
    const wallet = req.params["wallet"] as string;
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
      res.status(400).json({ error: "Invalid wallet address" });
      return;
    }
    try {
      const items = await fetchFallenDirect(wallet, config);
      res.json({ items });
    } catch {
      res.json({ items: [] });
    }
  };
}

// ─── Fallen contract configs ──────────────────────────────────────────────────

const ELF_CONFIG: FallenDirectConfig = {
  contractAddress: "0x918da69d9abde0a93906c9f64d821193e9731c1f",
  chain: "polygon",
  subCategory: "elf_fallen",
  collection: "Elf Fallens",
  placeholderText: "Elf+Fallen",
};

const VAMP_CONFIG: FallenDirectConfig = {
  contractAddress: "0x4c605d861f86038ec42dd5863e9cede5a181550e",
  chain: "polygon",
  subCategory: "vamp_fallen",
  collection: "Vamp Fallens",
  placeholderText: "Vamp+Fallen",
};

const MOONBEAM_CONFIG: FallenDirectConfig = {
  contractAddress: "0x502042347a577732704b8a16570d808ebbbb58d6",
  chain: "moonbeam",
  subCategory: "moonbeam_fallen",
  collection: "Moonbeam Fallens",
  placeholderText: "Moonbeam+Fallen",
};

const N3MUS_CONFIG: FallenDirectConfig = {
  contractAddress: "0x23ef7410de229c0de688cff3af0a1e9ec615275e",
  chain: "moonbeam",
  subCategory: "n3mus_fallen",
  collection: "N3mus Fallens",
  placeholderText: "N3mus+Fallen",
};

const NOVA_CONFIG: FallenDirectConfig = {
  contractAddress: "0xf7237dd1abb9d0dde32f070a5cd0673d0005b430",
  chain: "arbitrum_nova",
  subCategory: "nova_fallen",
  collection: "Nova Fallens",
  placeholderText: "Nova+Fallen",
};

const SKALE_CONFIG: FallenDirectConfig = {
  contractAddress: "0x866fd3556a2c714af32945a0c69a7c6f70fe25be",
  chain: "skale",
  subCategory: "olderfall_fallen",
  collection: "Olderfall Fallens",
  placeholderText: "Olderfall+Fallen",
};

// ─── Direct Fallen routes ─────────────────────────────────────────────────────
// Each route pulls directly from the contract using ERC-721 Enumerable,
// bypassing Etherscan. Useful as a resilience fallback and for wallets that
// have not indexed transfers yet.

router.get("/elf-direct/:wallet", makeFallenDirectRoute(ELF_CONFIG));
router.get("/vamp-direct/:wallet", makeFallenDirectRoute(VAMP_CONFIG));
router.get("/moonbeam-direct/:wallet", makeFallenDirectRoute(MOONBEAM_CONFIG));
router.get("/n3mus-direct/:wallet", makeFallenDirectRoute(N3MUS_CONFIG));
router.get("/nova-direct/:wallet", makeFallenDirectRoute(NOVA_CONFIG));
router.get("/skale-direct/:wallet", makeFallenDirectRoute(SKALE_CONFIG));
// Backward-compat alias kept so any cached frontend requests still work.
router.get("/skale-fallens/:wallet", makeFallenDirectRoute(SKALE_CONFIG));

// ─── Main inventory route ─────────────────────────────────────────────────────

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
          // Per-contract useIndexer overrides the chain-level default.
          const useIndexer = config.useIndexer !== undefined ? config.useIndexer : chain.useIndexer;
          const tokenIds = useIndexer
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
                // Metadata unavailable — skip token.
              }
            }),
          );
        }

        // ── ERC-1155 ───────────────────────────────────────────────────────
        else {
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

  // Bucket items by top-level category so the client can consume them
  // directly without re-filtering a flat array.
  const bucketed = {
    weapons:  (items as { category: string }[]).filter(i => i.category === "weapon"),
    armor:    (items as { category: string }[]).filter(i => i.category === "armor"),
    boosters: (items as { category: string }[]).filter(i => i.category === "booster"),
    fallens:  (items as { category: string }[]).filter(i => i.category === "fallen"),
  };

  res.json(bucketed);
});

export default router;
