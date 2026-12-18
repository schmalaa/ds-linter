# AGENTS.md — `@ds-linter/benchmarks`

> Phase 1 Agent-Readiness Benchmark corpus, BYOK providers, runner (`npx tsx benchmarks/src/runner.ts`), leaderboard generators, and OSS submission validator.

## File Map

- `src/corpus.ts` — 8 target OSS design systems + validated offline fixture `ComponentContract`s + baseline/compiled context snippets + 5 enterprise UI tasks (`BENCHMARK_TASKS`).
- `src/providers.ts` — Zero-dep Node 22 `fetch` adapters (`AnthropicProvider`, `GeminiProvider`, `OpenAIProvider`) + deterministic `MockModelProvider`.
- `src/runner.ts` — `runBenchmark` (defaults to `@ds-linter/eval`'s `gradeCode`), CLI flag parser (`--dry-run`, `--mode`, `--systems`, `--tasks`, `--format`, `--out`).
- `src/leaderboard.ts` — Publication-ready Markdown & JSON leaderboard renderers.
- `src/submissions.ts` — Zero-dep strict validator (`parseLeaderboardSubmission`), `mergeLeaderboardSubmissions`, and Markdown renderer (used by `.github/workflows/leaderboard-submit.yml`).

## Critical Invariants & Pitfalls

1. **Zero false positives on compiled dry-run:** `npm run benchmark:dry-run` (and `benchmark.test.ts`) must score `100/100 (A)` across all compiled fixture runs via the real `gradeCode` pipeline.
2. **Strict submission validation:** `submissions.ts` enforces slug regex `^[a-z0-9-]+$`, HTTPS GitHub/GitLab URLs without credentials, and `[0, 100]` bounded scores.

## Fast Verification

```bash
npx vitest run benchmarks
npm run benchmark:dry-run
```
