---
name: SKALE RPC node rename
description: SKALE Nebula Hub node was renamed; the old URL returns 404.
---

## SKALE Nebula Gaming Hub — correct RPC

| | Value |
|---|---|
| Chain ID | 1482601649 |
| Old (dead) URL | `https://mainnet.skalenodes.com/v1/green-giddy-ghost` → 404 |
| Current URL | `https://mainnet.skalenodes.com/v1/green-giddy-denebola` → confirmed working 2026-07-15 |
| Source | ethereum-lists/chains eip155-1482601649.json (canonical registry) |

## SKALE Fallen contract

- Address: `0x866fd3556a2c714af32945a0c69a7c6f70fe25be`
- totalSupply: 4,232 tokens as of 2026-07-15
- Category: `skale_fallen`, chain: `skale`, standard: ERC721

## Implementation

- `chains.ts`: RPC URL updated to `green-giddy-denebola`
- Dedicated route `GET /api/inventory/skale-fallens/:wallet` added to `inventory.ts` (additive, uses `fetchERC721ViaRpc`)
- Frontend `Inventory.tsx` merges via `useQuery`, deduplicates by `contractAddress-tokenId`

**Why:** The old node name appeared in all project docs/configs but the chain migrated. Check ethereum-lists/chains for canonical RPC before assuming a SKALE URL is permanent.
