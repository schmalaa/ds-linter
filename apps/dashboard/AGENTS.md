# AGENTS.md — `@ds-linter/dashboard`

> Lightweight Agent-Readiness SaaS dashboard, REST API, live SVG badges, and Stripe per-repo checkout. Zero external deps beyond `@ds-linter/core` and Node 22 built-ins.

## File Map

- `src/store.ts` — `DashboardStore` repository interface (swap-ready for Postgres/Supabase/Prisma), `MemoryDashboardStore`, atomic `JsonFileDashboardStore`, and `seedDemoDashboardData`.
- `src/billing.ts` — `PRICING_PLANS` (`$0` / `$99/mo` / `$499+/mo`) and `createCheckoutSession` (live Stripe REST via native `fetch` when `stripeSecretKey` + `priceId` set; deterministic mock session otherwise).
- `src/server.ts` — `createDashboardServer` (`node:http`) with REST routes, Bearer auth (`timingSafeEqual`), `ds-lint eval` report ingestion (`parseDashboardRunPayload`), `@ds-linter/core` SVG badge endpoint, and path-traversal-safe static serving for `public/`.
- `src/index.ts` — Re-exports + standalone entrypoint (`PORT ?? 4174`, `npm run dashboard:dev`).
- `public/` — Zero-build SPA (`index.html`, `styles.css`, `dashboard.js`).

## Critical Invariants & Pitfalls

1. **Dual `POST /api/runs` ingestion:** `parseDashboardRunPayload` must stay compatible with both direct `DashboardRunInput` and `ds-lint eval --upload-url` (`--report-out`) payloads.
2. **URL-encoded repo IDs:** Routes like `/api/repos/:repoId/runs` and `/api/badge/:repoId.svg` receive URL-encoded slugs (e.g. `acme%2Freact-ui`); decode safely and reject invalid encodings with `400`.
3. **Static security:** Keep strict `resolve(publicDir, ...)` containment check (`403` on traversal).
4. **Tests:** Always bind ephemeral port `0` on `127.0.0.1` and close the server in `afterEach`.

## Fast Verification

```bash
npx vitest run apps/dashboard
npx tsc -b apps/dashboard && npx biome check apps/dashboard
```
