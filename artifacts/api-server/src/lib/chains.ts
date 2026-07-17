import { ethers } from "ethers";

// ─── Chain definitions ────────────────────────────────────────────────────────

export type ChainId = "polygon" | "moonbeam" | "arbitrum_nova" | "skale";

export interface ChainConfig {
  id: ChainId;
  chainId: number; // EVM chain ID (used by Etherscan API v2)
  rpcUrl: string;
  useIndexer: boolean; // false → RPC-only (SKALE)
}

export const CHAINS: Record<ChainId, ChainConfig> = {
  polygon: {
    id: "polygon",
    chainId: 137,
    // polygon-rpc.com now returns 401 (tenant disabled) — switched to a
    // working public RPC. Etherscan indexer calls are unaffected either way;
    // this URL is only used for on-chain tokenURI()/uri() metadata lookups.
    rpcUrl: "https://polygon-bor-rpc.publicnode.com",
    useIndexer: true,
  },
  moonbeam: {
    id: "moonbeam",
    chainId: 1284,
    rpcUrl: "https://rpc.api.moonbeam.network",
    useIndexer: true,
  },
  arbitrum_nova: {
    id: "arbitrum_nova",
    chainId: 42170,
    rpcUrl: "https://nova.arbitrum.io/rpc",
    // Etherscan's unified v2 API does not support Arbitrum Nova (chainid
    // 42170 is rejected as "unsupported"), so this chain must fall back to
    // direct RPC event scanning, same as SKALE.
    useIndexer: false,
  },
  skale: {
    id: "skale",
    chainId: 1482601649,
    // The SKALE Nebula Gaming Hub node was renamed from green-giddy-ghost to
    // green-giddy-denebola — confirmed working 2026-07-15.
    rpcUrl: "https://mainnet.skalenodes.com/v1/green-giddy-denebola",
    useIndexer: false, // RPC-only — no Etherscan support for SKALE
  },
};

// ─── Item categories ──────────────────────────────────────────────────────────

/** Top-level item category — what goes into item.category. */
export type ItemCategory = "weapon" | "armor" | "booster" | "fallen";

/** Fallen subtype — what goes into item.subCategory for fallen items. */
export type FallenSubCategory =
  | "elf_fallen"
  | "vamp_fallen"
  | "moonbeam_fallen"
  | "n3mus_fallen"
  | "nova_fallen"
  | "olderfall_fallen";

export type TokenStandard = "ERC721" | "ERC1155";

export interface ContractConfig {
  /** Top-level category: "weapon" | "armor" | "booster" | "fallen" */
  category: ItemCategory;
  /** For fallen items: the specific fallen subtype. Absent for non-fallen. */
  subCategory?: FallenSubCategory;
  standard: TokenStandard;
  chain: ChainId;
  /**
   * Per-contract override for whether to use the Etherscan indexer.
   * When set, overrides the chain-level `useIndexer` setting.
   * Set to false to force RPC Transfer-event scanning for this contract.
   */
  useIndexer?: boolean;
}

// ─── Contract registry ────────────────────────────────────────────────────────
// All keys are lowercase to match Ethereum address normalisation.

export const CONTRACT_REGISTRY: Record<string, ContractConfig> = {
  // ── Polygon ────────────────────────────────────────────────────────────────
  "0x918da69d9abde0a93906c9f64d821193e9731c1f": {
    category: "fallen",
    subCategory: "elf_fallen",
    standard: "ERC721",
    chain: "polygon",
  },
  "0x4c605d861f86038ec42dd5863e9cede5a181550e": {
    category: "fallen",
    subCategory: "vamp_fallen",
    standard: "ERC721",
    chain: "polygon",
  },
  "0x50051304a13eebf1fa62d22858e8f62fac47d91f": {
    category: "armor",
    standard: "ERC721",
    chain: "polygon",
    // Override: use RPC Transfer-event scan so armor loads without an Etherscan
    // API key. The chain-level default is useIndexer:true for Polygon, but this
    // contract's ERC-721 transfer history is small enough to scan via RPC.
    useIndexer: false,
  },
  "0x96fc7d0d7d1b39eeefec13f8fcc351d1bc3bdd51": {
    category: "weapon",
    standard: "ERC1155",
    chain: "polygon",
  },

  // ── Moonbeam ───────────────────────────────────────────────────────────────
  "0x502042347a577732704b8a16570d808ebbbb58d6": {
    category: "fallen",
    subCategory: "moonbeam_fallen",
    standard: "ERC721",
    chain: "moonbeam",
  },
  "0x23ef7410de229c0de688cff3af0a1e9ec615275e": {
    category: "fallen",
    subCategory: "n3mus_fallen",
    standard: "ERC721",
    chain: "moonbeam",
  },
  "0xb789d2fdab55cf95cbdc2a1a39d7ff146355e68b": {
    category: "booster",
    standard: "ERC1155",
    chain: "moonbeam",
  },

  // ── Arbitrum Nova ──────────────────────────────────────────────────────────
  "0xf7237dd1abb9d0dde32f070a5cd0673d0005b430": {
    category: "fallen",
    subCategory: "nova_fallen",
    standard: "ERC721",
    chain: "arbitrum_nova",
  },

  // ── SKALE Nebula Gaming ────────────────────────────────────────────────────
  // Collection name on-chain: "Olderfall Fallens"
  "0x866fd3556a2c714af32945a0c69a7c6f70fe25be": {
    category: "fallen",
    subCategory: "olderfall_fallen",
    standard: "ERC721",
    chain: "skale",
  },
};

// ─── Shared provider cache ────────────────────────────────────────────────────
// One JsonRpcProvider per chain, reused across requests.

const _providers = new Map<ChainId, ethers.JsonRpcProvider>();

export function getProvider(chainId: ChainId): ethers.JsonRpcProvider {
  if (!_providers.has(chainId)) {
    _providers.set(
      chainId,
      new ethers.JsonRpcProvider(CHAINS[chainId].rpcUrl),
    );
  }
  return _providers.get(chainId)!;
}
