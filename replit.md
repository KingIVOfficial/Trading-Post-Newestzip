# Trading Post

A marketplace API for trading NFT/digital assets (listings, offers, inventory) built on Express 5 + PostgreSQL.

## Run & Operate

- Three workflows run the project on Replit (each backs an artifact):
  - `artifacts/api-server: API Server` — `pnpm --filter @workspace/api-server run dev` (port 8080, preview `/api`)
  - `artifacts/olderfall: web` — `pnpm --filter @workspace/olderfall run dev` (port 21020, preview `/`)
  - `artifacts/mockup-sandbox: Component Preview Server` — `pnpm --filter @workspace/mockup-sandbox run dev` (port 8081, preview `/__mockup`, design/canvas sandbox)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` (runtime-managed by Replit, already provisioned)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/api-server/src/routes/` — API route handlers (listings, offers, inventory, health)
- `lib/db/src/schema/` — Drizzle schema (source of truth for DB shape)
- `lib/api-zod/src/generated/` — generated Zod types from OpenAPI spec

## Architecture decisions

- pnpm workspaces monorepo: `artifacts/*` for runnable services, `lib/*` for shared packages
- API types generated from OpenAPI spec via Orval — edit the spec, then run codegen
- Drizzle push (not migrations) used for dev schema changes; Replit Publish handles prod schema diffs

## Product

A backend API for a digital-asset trading post: sellers can list NFTs/items, buyers can browse inventory and make offers.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- The API server requires `PORT` env var; set to 5000 in Replit shared env
- `DATABASE_URL` is runtime-managed by Replit — do not set it manually
- Run `pnpm --filter @workspace/db run push` after any schema changes in `lib/db/src/schema/`

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
