# AGENTS.md — Engineering Guide for `ds-linter`

> **Purpose:** Single source of truth for AI coding agents and human contributors working on `ds-linter` (an Agent-Readiness CI/CD Suite & Eval Harness for Design Systems). Keep this file concise, accurate, and aligned with the codebase.

---

## 1. Repository Architecture

This is an **npm workspaces** TypeScript monorepo (ESM, Node `>=22`, `tsc -b` project references):

| Workspace | Package Name | Responsibility |
| :--- | :--- | :--- |
| `packages/core` | `@ds-linter/core` | Canonical `ComponentContract` Zod v4 schema (`v1.0.0`), source ingestors (`custom-elements.json`, React/TS, W3C DTCG & CSS tokens), the 5 deterministic grading rules + 4 static drift rules, and exact `0–100` scoring formulas. |
| `packages/eval` | `@ds-linter/eval` | AST/HTML/CSS code extractors (`typescript`, `parse5`, `postcss`), deterministic `tsc` compilation gate, PR diff scoping, multi-model BYOK eval runner + hash cache, and GitHub PR comment/API reporters. |
| `packages/cli` | `@ds-linter/cli` | Open-core `ds-lint` CLI (`init`, `check`, `compile`, `eval`, `schema`, `rules`) with `--format json` agent-friendly output. |
| `action` | — | Composite GitHub Action (`action/action.yml`) executing `ds-lint eval` inside the consumer's own CI runner with PR comment reporting and step summaries. |
| `benchmarks` | `@ds-linter/benchmarks` | Phase 1 Agent-Readiness Benchmark corpus, BYOK model adapters, dry-run/live runner, and Markdown/JSON leaderboard generator. |
| `apps/web` | — | Zero-dependency promotional & educational website (`index.html`, `styles.css`, `app.js`, `server.mjs`) with interactive rules, CLI, scoring, and leaderboard demos. |
| `docs/spec.md` | — | Normative specification for `ComponentContract`, grading rules, and scoring formulas. |
| `plan.md` | — | Product strategy, roadmap, risk guardrails, and live phase checklist. |

---

## 2. Essential Commands

Run all commands from the repository root:

```bash
npm run build        # Compile all workspaces in dependency order via `tsc -b`
npm run typecheck    # Typecheck all workspaces without emit (`tsc -b --noEmit`)
npm run lint         # Run Biome lint + format check across the repo
npm run lint:fix     # Auto-fix formatting and safe lint issues with Biome
npm test             # Run all Vitest unit tests (`vitest run`)
npm run clean        # Remove TypeScript build outputs (`tsc -b --clean`)
```

**Definition of Done for any code change:**
1. `npm run build` exits `0`
2. `npm run typecheck` exits `0`
3. `npm run lint` exits `0` (zero errors or formatting diffs)
4. `npm test` exits `0` with unit tests covering new behavior and edge cases

---

## 3. Coding Conventions & Guardrails

### TypeScript & ESM
- **NodeNext ESM imports:** Always use explicit `.js` extensions on relative imports (e.g. `import { foo } from './foo.js';`), even though source files are `.ts`.
- **Strict mode:** `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, and `types: ["node"]` are enabled in `tsconfig.base.json`.
- **No `any` or non-null assertions (`!`):** Biome enforces `noNonNullAssertion` and recommended rules. Use type narrowing, `unknown` + Zod parsing, or safe defaults (`??`).
- **Workspace imports:** Packages import sibling packages by package name (`@ds-linter/core`, `@ds-linter/eval`), never via relative paths across package boundaries.

### Zod v4 Schema Discipline
- `@ds-linter/core` uses **Zod v4** (`zod@^4.0.0`).
- JSON Schema export uses Zod v4's native `z.toJSONSchema(...)`.
- Never add volatile fields (timestamps, random IDs) to `computeContractHash` — hashing must remain deterministic and order-independent.

### Formatting & Linting (Biome)
- 2 spaces, single quotes, semicolons always, trailing commas everywhere, 100-char line width.
- Run `npm run lint:fix` after edits if formatting drifts.

### Testing (Vitest)
- Place tests in `src/__tests__/*.test.ts` inside the owning package.
- Never make real network calls in unit tests; use deterministic fixtures and mock providers.
- Every new parser, ingestor, extractor, or rule must test both **happy paths** and **false-positive avoidance** (e.g., native HTML elements, `aria-*`/`data-*`, CSS `var(--...)`, `0px`/`1px` hairline borders).

---

## 4. Domain Invariants (Do Not Break)

1. **`ComponentContract` is the sole intermediate representation.** Ingestors (`cem`, `react-ts`, `tokens`) produce `ComponentContract` (or fragments thereof); validators, compilers, and graders consume `ComponentContract` only. Never couple grading rules directly to `custom-elements.json` or React AST internals.
2. **Deterministic grading only — no LLM-as-a-judge.** Every diagnostic must trace back to a concrete rule in `packages/core/src/rules/registry.ts` (`behavioral/*` or `drift/*`) with actionable `message`, `symbol`, `expected`, `actual`, and `suggestion` fields.
3. **Preserve the 5 canonical behavioral rules:**
   - `behavioral/hallucinated-prop`
   - `behavioral/invalid-enum-value`
   - `behavioral/missing-required-prop`
   - `behavioral/invalid-slot-or-event`
   - `behavioral/raw-style-bypass`
4. **Scoring formulas stay transparent and bounded `[0, 100]`:** See `docs/spec.md` and `packages/core/src/scoring/` before altering any weights or thresholds.
5. **Agent-friendly CLI output:** Every user-facing CLI command should support `--format json` with structured, parseable payloads.

---

## 5. Multi-Agent Coordination Rules

When delegating parallel tasks to subagents:
- **Strict file ownership:** Assign non-overlapping directories per agent (e.g. `packages/core/src/ingestors/` vs. `packages/eval/src/` vs. `benchmarks/src/`).
- **Contract-first integration:** Agree on exported TypeScript types in `@ds-linter/core` before fanning out implementation work.
- **Keep `plan.md` updated:** Check off completed items in `plan.md` only after build, lint, and tests pass.
