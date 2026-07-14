---
name: Olderfall project architecture
description: Key layout, ports, paths, and wiring decisions for the Olderfall NFT marketplace monorepo
---

## Services
- `artifacts/olderfall` — React+Vite frontend, port 21020, previewPath `/`, BASE_PATH `/`
- `artifacts/api-server` — Express 5 + Drizzle, port 8080, previewPath `/api`
- `artifacts/exchange` — empty React scaffold (moved off root), port 22780, previewPath `/exchange/`

## Key decisions
- DB: Replit PostgreSQL (not Supabase). Schema: listings, offers, sales tables.
- Auth: in-memory nonce store + jsonwebtoken (SESSION_SECRET env var). No DB for sessions.
- Fees: 2% marketplace, $0.02 trading post flat fee. FEE_WALLET_ADDRESS env var.
- Inventory: multi-chain via Etherscan + ownerOf (polygon/moonbeam/arbitrum_nova) + RPC Transfer log scan (skale).
- OpenAPI codegen: `pnpm --filter @workspace/api-spec run codegen` → generates hooks in lib/api-client-react + zod in lib/api-zod.

## Routes added beyond original scaffold
- POST /api/auth/challenge — nonce generation
- POST /api/auth/verify — signature verify → JWT
- GET /api/stats — listing counts by status/category
- PATCH /api/listings/:id/cancel — seller cancels active listing
- POST /api/listings/:id/execute — mark sold, record sale + fee

**Why:** spec required wallet-based auth, fee tracking, and seller self-service cancel.
