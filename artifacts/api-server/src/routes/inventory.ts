import { Router } from "express";
import type { Request, Response } from "express";
import { ethers } from "ethers";
import { GetInventoryQueryParams } from "@workspace/api-zod";

const router = Router();

// Contract addresses and categories
const ERC721_CONTRACTS: Record<string, string> = {
  "0x23ef7410de229c0de688cff3af0a1e9ec615275e": "fallen",
  "0x918da69d9abde0a93906c9f64d821193e9731c1f": "fallen",
  "0x4c605d861f86038ec42dd5863e9cede5a181550e": "fallen",
  "0x502042347a577732704b8a16570d808ebbbb58d6": "fallen",
  "0xf7237dd1abb9d0dde32f070a5cd0673d0005b430": "fallen",
  "0x866fd3556a2c714af32945a0c69a7c6f70fe25be": "fallen",
  "0x50051304a13eebf1fa62d22858e8f62fac47d91f": "armor",
};

const ERC1155_CONTRACTS: Record<string, string> = {
  "0x96fc7d0d7d1b39eeefec13f8fcc351d1bc3bdd51": "weapon",
  "0xb789d2fdab55cf95cbdc2a1a39d7ff146355e68b": "booster",
};

const ERC721_ABI = [
  "function tokenURI(uint256 tokenId) view returns (string)",
];

const ERC1155_ABI = [
  "function uri(uint256 tokenId) view returns (string)",
  "function balanceOf(address account, uint256 id) view returns (uint256)",
];

// Minimal ERC721 enumerable / indexer fallback ABI
const INDEXER_BASE = "https://indexer.sequence.app";

async function fetchTokenIdsForERC721(wallet: string, contractAddress: string): Promise<string[]> {
  const apiKey = process.env.INDEXER_API_KEY;
  const url = `${INDEXER_BASE}/mainnet/tokens/balances`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers["X-Access-Key"] = apiKey;

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        accountAddress: wallet,
        contractAddress,
        includeMetadata: false,
      }),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { balances?: { tokenID: string }[] };
    return (data.balances ?? []).map((b) => b.tokenID);
  } catch {
    return [];
  }
}

async function fetchMetadataJSON(uri: string): Promise<Record<string, unknown>> {
  try {
    // Handle IPFS URIs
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

router.get("/", async (req: Request, res: Response) => {
  const parsed = GetInventoryQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "wallet query param is required" });
    return;
  }

  const { wallet } = parsed.data;
  if (!wallet.match(/^0x[0-9a-fA-F]{40}$/)) {
    res.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) {
    res.status(503).json({ error: "RPC_URL is not configured" });
    return;
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const items: unknown[] = [];

  // ── ERC-721 contracts ──────────────────────────────────────────────────
  await Promise.allSettled(
    Object.entries(ERC721_CONTRACTS).map(async ([contractAddress, category]) => {
      const tokenIds = await fetchTokenIdsForERC721(wallet, contractAddress);
      const contract = new ethers.Contract(contractAddress, ERC721_ABI, provider);

      await Promise.allSettled(
        tokenIds.map(async (tokenId) => {
          try {
            let tokenUri: string = await contract.tokenURI(BigInt(tokenId));
            // Handle base64-encoded data URIs
            if (tokenUri.startsWith("data:application/json;base64,")) {
              const json = Buffer.from(tokenUri.split(",")[1], "base64").toString("utf8");
              const meta = JSON.parse(json) as Record<string, unknown>;
              items.push({
                contractAddress,
                tokenId,
                category,
                name: meta.name ?? `Token #${tokenId}`,
                description: meta.description ?? "",
                image: meta.image ?? "",
                attributes: meta.attributes ?? [],
                quantity: 1,
              });
              return;
            }
            if (tokenUri.startsWith("ipfs://")) {
              tokenUri = `https://cloudflare-ipfs.com/ipfs/${tokenUri.slice(7)}`;
            }
            const meta = await fetchMetadataJSON(tokenUri);
            items.push({
              contractAddress,
              tokenId,
              category,
              name: meta.name ?? `Token #${tokenId}`,
              description: meta.description ?? "",
              image: meta.image ?? "",
              attributes: meta.attributes ?? [],
              quantity: 1,
            });
          } catch {
            // skip tokens that fail
          }
        })
      );
    })
  );

  // ── ERC-1155 contracts ─────────────────────────────────────────────────
  // For ERC-1155 we use the indexer to find token IDs with balance > 0
  await Promise.allSettled(
    Object.entries(ERC1155_CONTRACTS).map(async ([contractAddress, category]) => {
      const apiKey = process.env.INDEXER_API_KEY;
      const url = `${INDEXER_BASE}/mainnet/tokens/balances`;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey) headers["X-Access-Key"] = apiKey;

      let tokenIds: { id: string; qty: string }[] = [];
      try {
        const resp = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            accountAddress: wallet,
            contractAddress,
            includeMetadata: false,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { balances?: { tokenID: string; balance: string }[] };
          tokenIds = (data.balances ?? [])
            .filter((b) => BigInt(b.balance) > 0n)
            .map((b) => ({ id: b.tokenID, qty: b.balance }));
        }
      } catch {
        // skip
      }

      const contract = new ethers.Contract(contractAddress, ERC1155_ABI, provider);
      await Promise.allSettled(
        tokenIds.map(async ({ id: tokenId, qty }) => {
          try {
            let tokenUri: string = await contract.uri(BigInt(tokenId));
            // ERC-1155 URIs may contain {id} placeholder
            tokenUri = tokenUri.replace("{id}", tokenId.padStart(64, "0"));
            const meta = await fetchMetadataJSON(tokenUri);
            items.push({
              contractAddress,
              tokenId,
              category,
              name: meta.name ?? `Token #${tokenId}`,
              description: meta.description ?? "",
              image: meta.image ?? "",
              attributes: meta.attributes ?? [],
              quantity: Number(qty),
            });
          } catch {
            // skip
          }
        })
      );
    })
  );

  res.json(items);
});

export default router;
