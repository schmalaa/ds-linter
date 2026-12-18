# AGENTS.md — `ds-linter` Engineering Guide

> **Token discipline:** This root file is intentionally lean (~900 tokens). Read the scoped `AGENTS.md` inside the workspace you are editing for file maps, invariants, and targeted test commands.

## 1. Workspace Map & Scoped Guides

npm workspaces TypeScript monorepo (ESM, Node `>=22`, `tsc -b` project references):

| Path | Package | Scope | Local Guide |
| :--- | :--- | :--- | :--- |
| `packages/core` | `@ds-linter/core` | `ComponentContract` Zod v4 schema, ingestors, 5+4 rules, scoring, badges, context drift/compiler | [packages/core/AGENTS.md](packages/core/AGENTS.md) |
| `packages/eval` | `@ds-linter/eval` | TSX/HTML/CSS extractors, `tsc` gate, PR diff scoping, BYOK runner + cache, PR reporter | [packages/eval/AGENTS.md](packages/eval/AGENTS.md) |
| `packages/cli` | `@ds-linter/cli` | `ds-lint` CLI (`init`, `check`, `compile`, `eval`, `badge`, `schema`, `rules`) | [packages/cli/AGENTS.md](packages/cli/AGENTS.md) |
| `action` | — | Composite GitHub Action (`action/action.yml`) invoking `ds-lint eval --ci` | [action/README.md](action/README.md) |
| `benchmarks` | `@ds-linter/benchmarks` | Phase 1 benchmark corpus, BYOK providers, leaderboard & OSS submission pipeline | [benchmarks/AGENTS.md](benchmarks/AGENTS.md) |
| `apps/web` | — | Zero-dep promotional & educational site (`npm run web:dev`, port `4173`) | [apps/web/AGENTS.md](apps/web/AGENTS.md) |
| `apps/dashboard` | `@ds-linter/dashboard` | Trendline UI, REST API (`POST /api/runs`), live SVG badges, Stripe checkout (`npm run dashboard:dev`, port `4174`) | [apps/dashboard/AGENTS.md](apps/dashboard/AGENTS.md) |

Normative specs & strategy: [docs/spec.md](docs/spec.md) · [plan.md](plan.md) · On-demand procedures: `.agent/skills/*/SKILL.md`.

## 2. Fast-Loop Commands (Prefer Targeted First)

```bash
# Fast inner loop (run only the test file you touched)
npx vitest run <path-to-test>
npx biome check --write <touched-files>

# Full Definition of Done (required before finishing any task)
npm run build        # tsc -b across all workspaces
npm run typecheck    # tsc -b --noEmit
npm run lint         # biome check . (must be 0 errors)
npm test             # vitest run (all workspaces)
```

## 3. Non-Negotiable Code Conventions

- **ESM extensions:** Always include `.js` on relative imports (`import { x } from './x.js';`).
- **Workspace imports:** Always import sibling packages by package name (`@ds-linter/core`, `@ds-linter/eval`), never relative paths across workspaces.
- **Strict TS (`tsconfig.base.json`):** `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `types: ["node"]`.
- **Zero `any` / zero `!`:** Biome forbids non-null assertions; narrow types or use `??`.
- **Biome style:** 2 spaces, single quotes, semicolons, trailing commas, 100-char line width.
- **No network in unit tests:** Inject `fetchImpl` or use `Memory*` / `DeterministicMock*` providers and `os.tmpdir()`.

## 4. Core Domain Invariants

1. **`ComponentContract` is the sole IR:** Ingestors output `ComponentContract`; graders, drift checkers, and compilers consume `ComponentContract` only. Never couple rules to CEM or React AST internals.
2. **100% deterministic grading (no LLM-as-a-judge):** Every diagnostic maps to a rule ID in `packages/core/src/rules/registry.ts` with actionable `message`, `symbol`, `expected`, `actual`, and `suggestion`.
3. **Preserve the 5 canonical behavioral rules:** `behavioral/hallucinated-prop`, `behavioral/invalid-enum-value`, `behavioral/missing-required-prop`, `behavioral/invalid-slot-or-event`, `behavioral/raw-style-bypass`.
4. **Bounded `[0, 100]` scoring & order-independent hashing:** Never include volatile fields (`generatedAt`) in `computeContractHash`.
5. **Agent-friendly CLI:** Every user-facing command supports `--format json` and deterministic exit codes.

## 5. Parallel Multi-Agent Rules

- Assign **non-overlapping file/directory ownership** per subagent.
- Keep `index.ts` barrel wiring with the coordinator when multiple subagents add sibling modules.
- Update checkboxes in `plan.md` only after all 4 Definition of Done commands pass.
