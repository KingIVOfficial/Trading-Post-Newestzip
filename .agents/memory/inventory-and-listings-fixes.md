---
name: Inventory and listings fixes
description: Root causes and resolutions for category system, cross-contamination, and inventory loading
---

## Category system (as of July 2026)

- `item.category` is ALWAYS the top-level value: `"weapon" | "armor" | "booster" | "fallen"`
- `item.subCategory` carries the specific fallen type: `"elf_fallen" | "vamp_fallen" | "moonbeam_fallen" | "n3mus_fallen" | "nova_fallen" | "olderfall_fallen"`
- Non-fallen items (weapon/armor/booster) have `subCategory: null`
- Badge variant and label use `subCategory || category` so fallen subtypes still show their specific color/name
- `getCategoriesForSlug('fallens')` returns `['fallen']` — matches on top-level category

**Why:** The spec required top-level category for uniform filtering; subCategory provides the fine-grained display data.

## Inventory loading — direct contract routes

Six ERC-721 Enumerable direct-pull routes exist as resilience fallbacks:
- `/api/inventory/elf-direct/:wallet` (Polygon, elf_fallen)
- `/api/inventory/vamp-direct/:wallet` (Polygon, vamp_fallen)
- `/api/inventory/moonbeam-direct/:wallet` (Moonbeam, moonbeam_fallen)
- `/api/inventory/n3mus-direct/:wallet` (Moonbeam, n3mus_fallen)
- `/api/inventory/nova-direct/:wallet` (Arbitrum Nova, nova_fallen)
- `/api/inventory/skale-direct/:wallet` (SKALE, olderfall_fallen)
- `/api/inventory/skale-fallens/:wallet` (backward-compat alias for skale-direct)

These use `balanceOf + tokenOfOwnerByIndex + tokenURI` (ERC721Enumerable), not Transfer events or Etherscan.

**Why:** Etherscan requires an API key and may not support all chains (Arbitrum Nova, SKALE). Direct enumerable pull always works.

Inventory.tsx and CreateFromInventoryModal both fetch all 6 routes in parallel and deduplicate by `contractAddress-tokenId`.

## Marketplace vs Trading Post separation

- API server filters by `openForTrade` query param (server-side)
- Listing serializer adds `listingType: "market"|"trade"` and `isTrade: boolean`
- Client filters by `listingType` as a second safety layer
- `openForTrade: false` → marketplace, `openForTrade: true` → trading post

**Why:** Belt-and-suspenders; client-side filter guards against any cached stale listings leaking across views.

## CreateListingBody Zod category enum

The server-side `CreateListingBody` category enum must match `['weapon', 'armor', 'booster', 'fallen']`. If you see 400 errors when creating listings from fallen items, this is the first thing to check.
