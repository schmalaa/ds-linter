# AGENTS.md — `@ds-linter/core`

> Canonical schema, source ingestors, 5+4 deterministic rules, `0–100` scoring, SVG badges, and Markdown context drift/compiler. Zero dependency on `@ds-linter/eval` or `@ds-linter/cli`.

## File Map

- `src/schema/component-contract.ts` — Zod v4 `ComponentContractSchema` (`v1.0.0`), `exportComponentContractJsonSchema()` (`z.toJSONSchema`), `computeContractHash()` (order-independent SHA-256 across components, tokens, and sorted member arrays).
- `src/ingestors/` — `type-parser.ts` (union/enum parser), `cem.ts` (`custom-elements.json`), `react-ts.ts` (TS Compiler API), `tokens.ts` (W3C DTCG JSON + PostCSS `--*`).
- `src/rules/` — `types.ts`, `registry.ts` (5 `behavioral/*` + `typecheck-error` + 4 `drift/*`), `validators.ts` (`evaluateDeterministicRules`).
- `src/scoring/` — `health-score.ts`, `compliance-score.ts`, `badge.ts` (`renderAgentReadinessBadgeSvg`).
- `src/context/` — `parser.ts` (Markdown headings/tables/fences/tokens), `drift.ts` (`checkContextDrift`), `compiler.ts` (`compileContractToMarkdown`, `applyCompiledMarkdown`).

## Critical Invariants & Pitfalls

1. **Contract-first prop lookup (`validators.ts`):** Always check `findProp(component, propName)` *before* `isAllowedGlobalProp` / `component.events` / `allowedNativeEvents` so explicit required props named `title` or `onClose` are counted and validated.
2. **Open-ended TS unions (`type-parser.ts`):** Omit `values` for open unions like `'auto' | string` or `MantineSize | (string & {})` to prevent false-positive `invalid-enum-value`.
3. **CSS `:root` precedence (`tokens.ts`):** Ignore `:root`/`:host` nested inside `@media` at-rules so unnested `:root` canonical defaults win.
4. **No circular dependency on `@ds-linter/eval`:** `checkContextDrift` accepts `validateCodeExample` as a callback.
5. **Round-trip invariant (`context.test.ts`):** `checkContextDrift` on `compileContractToMarkdown(contract)` must score `100/100 (A)` with `0` diagnostics.
6. **Zero prose false positives (`parser.ts`):** Never extract arbitrary prose words as prop names; only inspect fenced code blocks, structured API tables/bullets under component headings, explicit `<Tag>`/`<custom-el>`, and `--css-vars`.

## Fast Verification

```bash
npx vitest run packages/core
npx tsc -b packages/core && npx biome check packages/core/src
```
