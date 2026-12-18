---
name: dogfood-and-benchmark
description: How to run the ds-lint CLI, Phase 1 dry-run/live benchmarks, and local web/dashboard preview servers cleanly.
---

# Dogfooding, Benchmarks & Local Previews

## CLI Dogfooding (Against Any Target Repo)
```bash
npm run build
node packages/cli/dist/index.js init --dir <repo>
node packages/cli/dist/index.js check --dir <repo> --format json
node packages/cli/dist/index.js compile --dir <repo> --dry-run
node packages/cli/dist/index.js eval --dir <repo> --dry-run --mode scoped --format json
node packages/cli/dist/index.js badge --dir <repo> --out agent-readiness-badge.svg
```

## Phase 1 Benchmark
```bash
npm run benchmark:dry-run                                        # Offline deterministic verification
npx tsx benchmarks/src/runner.ts --mode both --out leaderboard.md # Live BYOK (ANTHROPIC/GEMINI/OPENAI keys)
```

## Local Web & Dashboard Previews
- Marketing & Educational Site: `npm run web:dev` (`http://localhost:4173`)
- SaaS Dashboard & REST API: `npm run dashboard:dev` (`http://localhost:4174`, auto-seeds demo repos)
- Note on Windows sandbox: to smoke-test a local server, start it, probe it with `Invoke-WebRequest` / `curl`, and stop it inside the **same** command.
