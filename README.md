# `ds-linter`

**Agent-Readiness CI/CD Suite & Eval Harness for Design Systems.**

`ds-linter` verifies **Code-to-Context Drift** and **Deterministic Behavioral Compliance** for React and Web Components design systems—with **zero LLM-as-a-judge**.

Existing tools can validate YAML syntax in `DESIGN.md` or serve Storybook docs over MCP, but they cannot tell you when your `AGENTS.md` goes stale after a prop rename, or whether Claude, Gemini, and GPT actually generate valid UI using your components and tokens.

### How It Works

1. **Normalize your source of truth into `ComponentContract` (`v1.0.0`):** Ingest `custom-elements.json` (Web Components/Lit), TypeScript/React (`.tsx`/`.d.ts`), W3C DTCG JSON, and CSS custom properties (`--*`) into one canonical schema with deterministic SHA-256 hashing.
2. **Catch Code-to-Context Drift (`ds-lint check`):** Compare `ComponentContract` against your `AGENTS.md`, `DESIGN.md`, and component skill files to flag hallucination traps, documentation blind spots, invalid fenced code examples, and context bloat.
3. **Grade Coding Agent Outputs Deterministically (`@ds-linter/eval`):** Run generated TSX/HTML/CSS through `tsc`, AST/HTML/CSS extractors, and 5 deterministic grading rules to measure real behavioral compliance before and after compiling context.

---

## 60-Second Quickstart

> Requires **Node.js >= 22**.

```bash
# 1. Auto-detect your framework (CEM / React TS), design tokens, and agent context files
npx ds-lint init

# 2. Check code-to-context drift and compute your 0–100 Context Health Score
npx ds-lint check

# 3. Emit structured JSON so local coding agents can self-heal stale docs
npx ds-lint check --format json

# 4. Generate or update lean, token-optimized component docs from code/manifests
npx ds-lint compile
```

You can also inspect the live canonical JSON Schema and deterministic rule registry at any time:

```bash
npx ds-lint schema               # Export ComponentContract JSON Schema (v1.0.0)
npx ds-lint rules --format json  # List all behavioral and static drift rules
```

*(Note: When running from a local monorepo checkout, run `npm run build` first and invoke `node packages/cli/dist/index.js <command>`.)*

---

## Deterministic Grading & Static Drift Rules

Every diagnostic traces back to a concrete rule in `@ds-linter/core` with actionable `symbol`, `expected`, `actual`, and `suggestion` fields—no subjective LLM grading.

### The 5 Canonical Behavioral Grading Rules

| # | Rule ID | Default | What It Catches |
| :- | :--- | :--- | :--- |
| 1 | `behavioral/hallucinated-prop` | `error` | Props or HTML attributes not declared in `ComponentContract` (native HTML, `aria-*`, `data-*`, React `key`/`ref` exempt). |
| 2 | `behavioral/invalid-enum-value` | `error` | Literal values outside allowed union/enum values (e.g. `size="lg"` when contract allows `'s' \| 'm' \| 'l'`). |
| 3 | `behavioral/missing-required-prop` | `error` | Component instances missing one or more `required: true` props. |
| 4 | `behavioral/invalid-slot-or-event` | `error` | Named `slot="..."` assignments or custom component events not declared in `slots` / `events`. |
| 5 | `behavioral/raw-style-bypass` | `warning` | Hardcoded colors (`#hex`, `rgb()`, `hsl()`) or arbitrary `px` values (excluding `0px`/`1px`) where design tokens exist. |

*(Plus `behavioral/typecheck-error` when deterministic `tsc` compilation fails on generated TypeScript/TSX.)*

### The 4 Static Code-to-Context Drift Rules

| Rule ID | Default | What It Catches |
| :--- | :--- | :--- |
| `drift/hallucination-trap` | `error` | Components, props, slots, events, or tokens documented in `AGENTS.md` / `DESIGN.md` that no longer exist in code. |
| `drift/blind-spot` | `warning` | Public components or required props in code that are missing from agent context files. |
| `drift/invalid-code-example` | `error` | Fenced `tsx`/`html`/`css` code blocks inside agent context files that violate any behavioral grading rule. |
| `drift/context-bloat` | `warning` | Agent instruction files exceeding recommended LLM attention token budgets. |

---

## Transparent `0–100` Scoring Formulas

Full mathematical definitions live in [docs/spec.md](./docs/spec.md).

### Context Health Score (`ds-lint check`)

```text
ContextHealthScore = round(0.50 × Accuracy + 0.35 × Coverage + 0.15 × Conciseness)
```

- **Accuracy (50%):** Penalizes hallucination traps and invalid fenced code examples against total inspected references.
- **Coverage (35%):** Measures documentation coverage across public non-deprecated components and required props.
- **Conciseness (15%):** Scores `100` up to `4,000` tokens, decaying linearly to `0` at `12,000` tokens.

### Behavioral Compliance Score (`@ds-linter/eval` & Benchmarks)

```text
BehavioralComplianceScore = round(0.20 × CompilationGate + 0.60 × ApiAdherence + 0.20 × TokenDiscipline)
```

- **Compilation Gate (`0.20`):** `100` if `tsc`/syntax passes, `0` on error (renormalizes cleanly over API Adherence and Token Discipline when typechecking is skipped).
- **API Adherence (`0.60`):** Ratio of valid usages/bindings across Rules 1–4 (`0` if the model bypassed the design system completely on a task requiring it).
- **Token Discipline (`0.20`):** Ratio of style declarations free of Rule 5 raw-style bypasses.

**Letter Grades:** `A` (90–100) · `B` (80–89) · `C` (70–79) · `D` (60–69) · `F` (0–59)

---

## Monorepo Packages

| Workspace | Package | Responsibility |
| :--- | :--- | :--- |
| `packages/core` | `@ds-linter/core` | Canonical `ComponentContract` Zod v4 schema (`v1.0.0`), deterministic SHA-256 contract hashing, source ingestors (`custom-elements.json`, React/TS, W3C DTCG & CSS tokens), grading/drift rules, and `0–100` scoring engine. |
| `packages/eval` | `@ds-linter/eval` | Deterministic TSX/HTML/CSS AST extractors (`typescript`, `parse5`, `postcss`), `tsc` compilation gate, and behavioral eval suite grader. |
| `packages/cli` | `@ds-linter/cli` | Open-core `ds-lint` CLI (`init`, `check`, `compile`, `schema`, `rules`) with `--format json` agent-friendly output. |
| `benchmarks` | `@ds-linter/benchmarks` | Phase 1 Agent-Readiness Benchmark corpus (Web Components + React systems), BYOK model adapters, offline dry-run & live runner, and Markdown/JSON leaderboard generator. |

---

## Running the Phase 1 Agent-Readiness Benchmark

Compare **Baseline Docs** vs. **Compiled Contract Context** across 5 standardized enterprise UI tasks (data table with actions, validated form, destructive modal, filterable toolbar, settings panel).

### Offline Dry-Run (No API Keys Required)

```bash
npm run benchmark:dry-run
```

Or pass custom filters and output formats directly to the runner:

```bash
npx tsx benchmarks/src/runner.ts --dry-run --mode both --format json --out leaderboard.json
```

### Live BYOK Mode (Anthropic, Google Gemini, OpenAI)

Set one or more provider keys in your environment and omit `--dry-run`:

```bash
export ANTHROPIC_API_KEY="sk-ant-..."
export GEMINI_API_KEY="AIza..."
export OPENAI_API_KEY="sk-..."

npx tsx benchmarks/src/runner.ts --mode both --out leaderboard.md
```

Run `npx tsx benchmarks/src/runner.ts --help` to see all options (`--systems`, `--tasks`, `--pass-threshold`, `--format`).

---

## Contributing & Development

```bash
npm install          # Install workspace dependencies (Node >= 22)
npm run build        # Compile all workspaces via `tsc -b`
npm run typecheck    # Typecheck all workspaces without emit
npm run lint         # Check Biome lint + formatting
npm run lint:fix     # Auto-fix formatting and safe lint issues
npm test             # Run all Vitest unit tests
npm run clean        # Remove TypeScript build outputs
```

Before opening a PR, read [AGENTS.md](./AGENTS.md) for coding conventions and domain invariants, and consult [docs/spec.md](./docs/spec.md) before changing schema fields, grading rules, or scoring formulas.
