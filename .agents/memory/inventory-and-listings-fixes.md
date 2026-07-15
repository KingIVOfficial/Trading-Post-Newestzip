---
name: Inventory and Listings Root Cause Fixes
description: Confirmed root causes and fixes for weapons/armor/fallens not loading, ghost listings, and Marketplace/Trading Post cross-contamination.
---

## Root causes found and fixed (2026-07-15)

### 1. Etherscan rate limit (3/sec) broken by 8 concurrent calls
- CONTRACT_REGISTRY has 8 indexer-backed contracts; all fired simultaneously via Promise.allSettled
- Etherscan plan allows 3 req/sec; concurrent calls get "Max calls per sec rate limit reached" → status "0" → silently return []
- **Fix**: promise-chain serializer in `inventory.ts` (`withEtherscanRateLimit`) gates each call 400ms apart (~2.5/sec)

### 2. Polygon RPC dead (polygon-rpc.com → 401)
- Used for on-chain tokenURI()/uri() calls after Etherscan token ID lookup
- **Fix**: switched to `https://polygon-bor-rpc.publicnode.com` in `chains.ts`

### 3. Arbitrum Nova not in Etherscan v2 chainlist
- chainId 42170 returns "Missing or unsupported chainid parameter"
- **Fix**: set `useIndexer: false` in chains.ts for arbitrum_nova; routes to RPC event scanning (same path as SKALE)

### 4. SKALE RPC dead (green-giddy-ghost 404)
- No working public replacement found; gracefully returns [] via try/catch in fetchERC721ViaRpc
- Function renamed from fetchSkaleERC721 → fetchERC721ViaRpc (generic for all non-indexer chains)

### 5. Attribute value coercion
- NFT metadata often has numeric values: `{"trait_type":"HP","value":6343}`
- `CreateListingBody` Zod schema requires `value: zod.string()` → listing creation POST returns 400
- **Fix**: `buildItem()` in inventory.ts coerces all attribute values to String() before emitting

### 6. Boolean coercion bug in GetListingsQueryParams
- `zod.coerce.boolean()` converts string "false" → Boolean("false") → `true`
- GET /listings?openForTrade=false parsed as openForTrade=true → Marketplace showed trade listings
- **Fix**: `lib/api-zod/src/generated/api.ts` line 77: replaced with `zod.preprocess(v => v==='true'?true:v==='false'?false:v, zod.boolean()).optional()`
- api-zod has no build step (exports TS source directly via `"exports":{".":"./src/index.ts"}`); edit takes effect immediately

### 7. CreateListingModal locked to correct mode
- Old modal had a toggle switch so user could accidentally create a trade listing from Marketplace or vice versa
- **Fix**: `defaultTradeMode` prop now locks the form — two separate form schemas, one per mode, no toggle switch

**Why:** Silent failures (catch blocks swallowing errors, wrong boolean parsing) made multiple categories appear missing even though the API + contracts were fine.

**How to apply:** If inventory categories go missing again — check rate limiting first (concurrent calls), then RPC liveness, then attribute value types, then Zod schema strictness.
