---
name: Olderfall project architecture
description: Monorepo layout and auth model for the Olderfall trading post app
---

Monorepo: olderfall frontend at `/`, api-server at `/api`, exchange scaffold at `/exchange/`.

## Auth model (as of 2026-07-14)
OTP/Sequence email verification was removed entirely. Login is now: paste any external
wallet address → `POST /auth/login` → backend immediately signs and returns a JWT for
that address, no verification step at all.

**Why:** user explicitly rejected Sequence-managed wallets, OTP, and email sending —
wallet address itself is treated as the identity.

**How to apply:** the auth surface lives in `lib/api-spec/openapi.yaml` (`/auth/login`,
`LoginInput`, `AuthSession`) — edit the spec and run `pnpm --filter @workspace/api-spec
run codegen` to regenerate `lib/api-zod` and `lib/api-client-react`, never hand-edit the
generated files. Backend handler is `artifacts/api-server/src/routes/auth.ts`. Inventory/
listings/offers endpoints intentionally do NOT decode the JWT server-side — they take
`wallet` as a plain param, matching how the frontend already called them before this
change; the JWT is stored client-side but no `setAuthTokenGetter` is wired up, so it
isn't attached as an Authorization header anywhere yet. Keep it this way unless asked
to add real server-side auth enforcement.
