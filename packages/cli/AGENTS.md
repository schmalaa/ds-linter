# AGENTS.md — `@ds-linter/cli`

> Open-core `ds-lint` CLI (`bin: ./dist/index.js`). Zero runtime deps outside `@ds-linter/core`, `@ds-linter/eval`, and Node 22 built-ins.

## File Map

- `src/index.ts` — Async CLI router (`runCliAsync`) + sync builtins (`runCli`: `help`, `schema`, `rules`, `--version`).
- `src/config.ts` — Zero-dep strict validator (`parseDsLintConfig`), `loadDsLintConfig`, `detectProjectConfig` (checks root + `dist/custom-elements.json`, POSIX path normalization).
- `src/loader.ts` — Glob resolver, `loadProjectContract` (dedupes + SHA-256 source metadata), `loadProject`.
- `src/commands/` — `init.ts`, `check.ts`, `compile.ts`, `eval.ts`, `badge.ts`.

## Critical Invariants & Pitfalls

1. **`action/action.yml` flag & JSON output parity:** `action/action.yml` invokes `ds-lint eval --ci` with `--dir`, `--mode`, `--config`, `--base-ref`, `--dry-run`, `--fail-on-drift` / `--no-fail-on-drift`, `--fail-on-regression`, `--pass-threshold`, `--cache-dir`, `--post-comment` / `--no-post-comment`, `--report-out`, and `--summary-out`, and reads `report.drift.{healthScore,errorCount}`, `report.behavioral.score`, and `report.scopedComponents`. Never rename these flags or JSON keys without updating `action/action.yml`.
2. **Fresh-repo `init -> compile -> check` flow (`loader.ts`):** When `config.context.files` is empty, `loadProject` falls back to `[config.compile.output]` so newly compiled `AGENTS.md` is immediately picked up.
3. **Agent-friendly JSON:** Every command supports `--format json` emitting valid single-object JSON to `stdout` (even on handled errors).
4. **Cross-platform paths:** Always normalize relative config/output paths with `normalizePosixPath` (`/`).

## Fast Verification

```bash
npx vitest run packages/cli
npx tsc -b packages/cli && npx biome check packages/cli/src
```
