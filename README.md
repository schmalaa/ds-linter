# `ds-linter`

**Keep AI coding assistants aligned with your design system.**

`ds-linter` catches drift between your component source code and your AI docs (`AGENTS.md`, `DESIGN.md`), and grades AI-generated UI automatically with deterministic code parsing (no AI grading AI).

Existing tools can lint YAML syntax in `DESIGN.md` or serve Storybook docs over MCP, but they don't tell you when your `AGENTS.md` goes stale after a prop rename, or whether coding assistants are actually using your components and design tokens correctly.

- **Website & downloadable briefs:** [ds-linter-web.vercel.app](https://ds-linter-web.vercel.app/)
- **npm CLI:** `@ds-linter/cli` (`npx @ds-linter/cli init`)

---

## How It Works

1. **Read your real source of truth (`ComponentContract` v1.0.0):** Ingests `custom-elements.json` (Web Components / Lit), TypeScript / React (`.tsx` / `.d.ts`), W3C DTCG JSON, and CSS custom properties (`--*`) into one normalized schema with deterministic SHA-256 hashing.
2. **Catch stale AI docs (`ds-lint check`):** Compares your real component code against `AGENTS.md`, `DESIGN.md`, and skill files to flag hallucination traps, missing components, broken code examples, and context bloat.
3. **Keep docs synced automatically (`ds-lint compile`):** Generates a lean, token-budgeted managed block (`<!-- ds-lint:start -->`) directly from your real component APIs.
4. **Grade AI-generated UI on every PR (`ds-lint eval`):** Runs generated TSX, HTML, and CSS through `tsc`, AST/HTML/CSS parsers, and 5 deterministic rules inside your own GitHub Actions runner.

---

## 60-Second Quickstart

> Requires **Node.js >= 22**.

```bash
# 1. Auto-detect your framework (CEM / React TS), design tokens, and agent context files
npx @ds-linter/cli init

# 2. Check code-to-context drift and compute your 0-100 Context Health Score
npx @ds-linter/cli check

# 3. Emit structured JSON so local coding agents can fix stale docs
npx @ds-linter/cli check --format json

# 4. Generate or update lean component docs from your real source code
npx @ds-linter/cli compile

# 5. Generate an SVG badge for your README
npx @ds-linter/cli badge --out agent-readiness-badge.svg
```

You can also inspect the JSON Schema and rule registry at any time:

```bash
npx @ds-linter/cli schema               # Export ComponentContract JSON Schema (v1.0.0)
npx @ds-linter/cli rules --format json  # List all behavioral and static drift rules
```

*(Note: When running from a local monorepo checkout, run `npm run build` first and invoke `node packages/cli/dist/bin.js <command>`.)*

---

## Live Benchmark Results

We asked two AI models (`gemini-3.8-flash` and `qwen3:14b`) to build five common UI screens (a data table, a validated form, a delete modal, a filter toolbar, and a settings panel) using four popular open-source design systems.

Every screen is graded automatically from 0 to 100 by parsing the code (no AI judge) and passes at 90 or higher:
- **Did it use real component APIs? (60%):** Checks every prop, attribute, value, slot, and event against real source code.
- **Does it compile? (20%):** Must pass TypeScript and syntax checks with zero errors.
- **Did it use design tokens? (20%):** Loses points for hardcoded hex colors or raw pixel spacing instead of design tokens.

| Design System | Framework | Baseline | Compiled Context | Pass Rate | Top Trap Caught |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Primer React** | React | 85 (B) | **93 (A)** | `50% -> 80%` | `hallucinated-prop` (`leadingVisual`, 23x) |
| **Mantine** | React | 91 (A) | **92 (A)** | `60% -> 70%` | `hallucinated-prop` (`icon`, 66x) |
| **Spectrum Web Components** | Web Components | 86 (B) | **89 (B)** | `60% -> 60%` | `raw-style-bypass` (`gap`, 24x) |
| **Shoelace / Web Awesome** | Web Components | 97 (A) | 96 (A) | `100% -> 100%` | `hallucinated-prop` (`type`, 17x) |

Overall, passing screens rose from **68% to 78%** (**65% to 85%** on `gemini-3.8-flash`) with auto-synced `ds-lint compile` docs.

---

## Deterministic Grading & Static Drift Rules

Every diagnostic maps to a concrete rule in `@ds-linter/core` with actionable `symbol`, `expected`, `actual`, and `suggestion` fields.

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

## Transparent `0-100` Scoring Formulas

Full mathematical definitions live in [docs/spec.md](./docs/spec.md).

### Context Health Score (`ds-lint check`)

```text
ContextHealthScore = round(0.50 * Accuracy + 0.35 * Coverage + 0.15 * Conciseness)
```

- **Accuracy (50%):** Penalizes hallucination traps and invalid fenced code examples against total inspected references.
- **Coverage (35%):** Measures documentation coverage across public non-deprecated components and required props.
- **Conciseness (15%):** Scores `100` up to `4,000` tokens, decaying linearly to `0` at `12,000` tokens.

### Behavioral Compliance Score (`@ds-linter/eval` & Benchmarks)

```text
BehavioralComplianceScore = round(0.20 * CompilationGate + 0.60 * ApiAdherence + 0.20 * TokenDiscipline)
```

- **API Adherence (`0.60`):** Ratio of valid usages/bindings across Rules 1-4 (`0` if the model bypassed the design system completely on a task requiring it).
- **Compilation Gate (`0.20`):** `100` if `tsc`/syntax passes, `0` on error (renormalizes cleanly over API Adherence and Token Discipline when typechecking is skipped).
- **Token Discipline (`0.20`):** Ratio of style declarations free of Rule 5 raw-style bypasses.

**Letter Grades:** `A` (90-100) · `B` (80-89) · `C` (70-79) · `D` (60-69) · `F` (0-59)

---

## Monorepo Packages

| Workspace | Package | Responsibility |
| :--- | :--- | :--- |
| `packages/core` | `@ds-linter/core` | Canonical `ComponentContract` Zod v4 schema (`v1.0.0`), deterministic SHA-256 contract hashing, source ingestors (`custom-elements.json`, React/TS, W3C DTCG & CSS tokens), grading/drift rules, SVG badges, and `0-100` scoring engine. |
| `packages/eval` | `@ds-linter/eval` | Deterministic TSX/HTML/CSS AST extractors (`typescript`, `parse5`, `postcss`), `tsc` compilation gate, PR diff scoping, BYOK eval runner + hash cache, and sticky PR comment reporter. |
| `packages/cli` | `@ds-linter/cli` | Open-core `ds-lint` CLI (`init`, `check`, `compile`, `eval`, `badge`, `schema`, `rules`) with `--format json` agent-friendly output. |
| `action` | GitHub Action | Composite GitHub Action (`action/action.yml`) running `ds-lint eval --ci` inside your own runner with BYOK keys. |
| `benchmarks` | `@ds-linter/benchmarks` | Phase 1 Agent-Readiness Benchmark corpus (Web Components + React systems), BYOK model adapters, offline dry-run & live runner, and Markdown/JSON leaderboard generator. |
| `apps/web` | Website | Zero-dependency site and downloadable briefs deployed at [ds-linter-web.vercel.app](https://ds-linter-web.vercel.app/). |
| `apps/dashboard` | `@ds-linter/dashboard` | Multi-repo trendline UI, REST API (`POST /api/runs`), live SVG badges, Postgres storage, and Stripe per-repo checkout. |

---

## Running the Benchmark Locally

Compare **Baseline Docs** vs. **Compiled Contract Context** across 5 common UI screens (data table, validated form, delete modal, filter toolbar, settings panel).

### Offline Dry-Run (No API Keys Required)

```bash
npm run benchmark:dry-run
```

### Live BYOK Mode (Anthropic, Google Gemini, OpenAI, or Local Ollama)

Set one or more provider keys in `.env` (see `.env.example`) and run:

```bash
npm run benchmark:live
```

Run `npx tsx benchmarks/src/runner.ts --help` to see all options (`--systems`, `--tasks`, `--concurrency`, `--delay-ms`, `--pass-threshold`, `--format`).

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

Before opening a PR, read [AGENTS.md](./AGENTS.md) for coding conventions and domain invariants, and check [docs/spec.md](./docs/spec.md) before changing schema fields, grading rules, or scoring formulas.
