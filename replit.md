# Olderfall Trading Post

A blockchain-enabled NFT trading post and marketplace built on Express 5 + React 19 + PostgreSQL.

## First-time setup

```bash
pnpm install                              # install all workspace dependencies
pnpm --filter @workspace/db run push     # push Drizzle schema to the database
```

The three Replit workflows start automatically after install:
- **`artifacts/olderfall: web`** — React frontend (preview `/`)
- **`artifacts/api-server: API Server`** — Express API (preview `/api`)
- **`artifacts/mockup-sandbox: Component Preview Server`** — design sandbox (preview `/__mockup`)

## Required environment variables

| Key | Type | Notes |
|-----|------|-------|
| `DATABASE_URL` | Runtime-managed | Set automatically by Replit — do not set manually |
| `SESSION_SECRET` | Secret | Required for session signing |
| `JWT_SECRET` | Secret | Required for auth token signing |
| `INDEXER_API_KEY` | Secret | Blockchain indexer API key (NFT inventory lookups) |
| `FEE_WALLET_ADDRESS` | Env var | Wallet address that receives marketplace fees |

Set secrets via the Replit Secrets panel. The app starts without them but inventory and auth flows degrade silently.

## Common commands

```bash
pnpm run typecheck                                  # full typecheck across all packages
pnpm run build                                      # typecheck + build all packages
pnpm --filter @workspace/api-spec run codegen       # regenerate API hooks/Zod from OpenAPI spec
pnpm --filter @workspace/db run push               # push schema changes (dev only)
```

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React 19, Vite, Tailwind CSS 4, Wouter, TanStack Query, Radix UI, Framer Motion
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Blockchain: Ethers.js, 0xsequence
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild

## Where things live

- `artifacts/api-server/src/routes/` — API route handlers (listings, offers, inventory, auth, health)
- `artifacts/olderfall/src/` — React frontend pages and components
- `lib/db/src/schema/` — Drizzle schema (source of truth for DB shape)
- `lib/api-zod/src/generated/` — generated Zod types from OpenAPI spec

## Architecture decisions

- pnpm workspaces monorepo: `artifacts/*` for runnable services, `lib/*` for shared packages
- API types generated from OpenAPI spec via Orval — edit the spec, then run codegen
- Drizzle push (not migrations) for dev schema changes; Replit Publish handles prod schema diffs
- `DATABASE_URL` is runtime-managed by Replit — never set it manually

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._
