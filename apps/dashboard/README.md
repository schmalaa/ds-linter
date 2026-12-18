# `@ds-linter/dashboard`

Lightweight **Agent-Readiness SaaS Dashboard**, historical PR trendline UI, REST API, live SVG README badge generator, and Stripe per-repository billing layer for `ds-linter`.

Designed with **zero external runtime dependencies** beyond `@ds-linter/core` and Node 22 built-ins (`node:http`, `node:fs/promises`, `node:crypto`, native `fetch`), while keeping storage behind a clean `DashboardStore` interface ready for Postgres, Supabase, or Prisma.

## Quick Start

```bash
# Build workspace
npm run build -w @ds-linter/dashboard

# Start the local dashboard (auto-seeds 2 demo repos on first boot)
npm run start -w @ds-linter/dashboard
# -> http://localhost:4174
```

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4174` | HTTP listening port |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` in containers) |
| `DS_LINTER_DASHBOARD_DATA` | `.ds-linter-dashboard/store.json` | Atomic JSON persistence file path |
| `DS_LINTER_DASHBOARD_MEMORY` | `0` | Set to `1` to run in memory-only mode |
| `DS_LINTER_SEED_DEMO` | `1` | Set to `0` to disable demo repo seeding when empty |
| `DS_LINTER_API_TOKEN` | _(unset)_ | Optional Bearer token required for `POST /api/runs` |
| `STRIPE_SECRET_KEY` | _(unset)_ | Stripe secret key (`sk_live_...` / `sk_test_...`); falls back to deterministic mock mode when omitted |
| `STRIPE_TEAM_PRICE_ID` | _(unset)_ | Stripe Price ID for the Team `$99/mo` per-repo plan |
| `STRIPE_ENTERPRISE_PRICE_ID` | _(unset)_ | Stripe Price ID for Enterprise subscriptions |

## REST API

- `GET /api/health` — Service health check (`{ status: 'ok', version: '0.0.1' }`)
- `GET /api/repos` — Connected repositories with latest scores, plan tier, and PR trend deltas
- `GET /api/repos/:repoId/runs` — Chronological PR evaluation runs (supports URL-encoded repo IDs like `acme%2Freact-ui`)
- `POST /api/runs` — Ingest a direct run payload or the exact JSON emitted by `ds-lint eval --report-out` (protected by `Authorization: Bearer <token>` when `DS_LINTER_API_TOKEN` is set)
- `GET /api/badge/:repoId.svg` — Live `image/svg+xml` Agent-Readiness badge (`Cache-Control: no-cache`)
- `GET /api/billing/plans` — Available per-repository pricing tiers (`free`, `team`, `enterprise`)
- `POST /api/billing/checkout` — Creates a Stripe Checkout session via Stripe's REST API (or deterministic mock session locally)

## Uploading CI Eval Reports

```bash
npx ds-lint eval \
  --report-out .ds-lint/eval-report.json \
  --upload-url http://localhost:4174/api/runs
```

Or post the generated JSON artifact directly with `curl`:

```bash
curl -X POST http://localhost:4174/api/runs \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DS_LINTER_API_TOKEN" \
  --data @.ds-lint/eval-report.json
```

## Replacing Persistence (Postgres / Supabase / Prisma)

Implement the `DashboardStore` interface from `src/store.ts` (`listRepos`, `getRepoRuns`, `recordRun`, `updateRepoPlan`) and pass it to `createDashboardServer({ store })`.
