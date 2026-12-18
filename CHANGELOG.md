# Changelog

All notable changes to `ds-linter` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-18

Initial open-core release of **DS-Linter** — an Agent-Readiness CI/CD suite and deterministic behavioral eval harness for React and Web Components design systems (Phases 0–4).

### Added

#### `@ds-linter/core`
- **Canonical `ComponentContract` IR (`v1.0.0`):** Zod v4 runtime schema and JSON Schema export normalizing components, props/attributes, types/enums, required flags, slots, events, CSS parts, CSS custom properties, and design tokens into a single framework-agnostic contract.
- **Deterministic Source Ingestors:**
  - Custom Elements Manifest (`custom-elements.json`) ingestor for Web Components / Lit / Shoelace / Spectrum / Carbon.
  - TypeScript Compiler API React component & props ingestor (`react-ts`).
  - W3C Design Tokens (DTCG JSON) and CSS custom property (`:root`) ingestors with automatic token category inference.
- **Canonical Rule Registry (5 Behavioral + 4 Static Drift Rules):**
  - Behavioral: `behavioral/hallucinated-prop`, `behavioral/invalid-enum-value`, `behavioral/missing-required-prop`, `behavioral/invalid-slot-or-event`, `behavioral/raw-style-bypass`.
  - Drift: `drift/hallucination-trap`, `drift/blind-spot`, `drift/invalid-code-example`, `drift/context-bloat`.
- **Scoring & Hashing Engine:** Bounded `0–100` **Context Health Score** and **Behavioral Compliance Score** with letter grades (`A`–`F`) and deterministic, order-independent `computeContractHash`.
- **Context Parser, Drift Checker & Compiler:** Parses `AGENTS.md`, `DESIGN.md`, `CLAUDE.md`, and nested skill files; validates fenced code examples and symbol mentions; compiles token-optimized `<!-- ds-lint:start -->` / `<!-- ds-lint:end -->` managed blocks while preserving surrounding human guidance.
- **SVG Badge Renderer:** Deterministic `Agent-Ready: XX/100 (Grade)` SVG badge generator (`flat` and `flat-square` styles) and README Markdown snippet helper.

#### `@ds-linter/eval`
- **Deterministic AST & Token Grader:** Zero LLM-as-a-judge grading combining TSX (`typescript`), HTML (`parse5`), and CSS (`postcss`) extractors, an isolated `tsc` compilation gate, and full rule grading against `ComponentContract`.
- **PR Diff Scoping & Prompt Generator:** Maps changed component, token, manifest, and context files to affected `ComponentContract` entries and synthesizes targeted behavioral evaluation tasks.
- **Multi-Model BYOK Eval Runner & Hash Cache:** Supports Anthropic, Google Gemini, and OpenAI providers alongside an offline deterministic mock mode, backed by `FileEvalCache` keyed on contract hash, context hash, prompt version, and model ID.
- **PR Reporter & Auto-Remediation:** Generates sticky GitHub PR comment reports, unified `AGENTS.md` remediation patches, and optional companion PR creation via the GitHub REST API.

#### `@ds-linter/cli`
- **Open-Core `ds-lint` CLI:** Zero-runtime-bloat CLI supporting `init`, `check`, `compile`, `eval`, `badge`, `schema`, and `rules`.
- **Agent-Friendly & CI Modes:** Universal `--format json` output, `--strict` enforcement, `--dry-run` offline evals, `--ci` artifact generation (`--report-out`, `--summary-out`), and optional dashboard run upload (`--upload-url`).

#### `action/` (GitHub Action)
- **Composite GitHub Action (`action/action.yml`):** Runs `ds-lint eval --ci` inside the consumer's own CI runner with BYOK secrets, sticky PR comments, GitHub Step Summaries, and structured outputs (`health-score`, `compliance-score`, `drift-errors`, `scoped-components`, `report-path`).

#### `@ds-linter/benchmarks`
- **Phase 1 Benchmark Corpus & Harness:** Standardized 5-task enterprise UI benchmark suite across 6 major OSS React and Web Components design systems comparing baseline docs vs. `ds-lint compile` context.
- **Public Leaderboard & OSS Submission Pipeline:** Schema-validated leaderboard submission workflow (`.github/workflows/leaderboard-submit.yml`) and Markdown/JSON report generators.

#### `apps/web`
- **Promotional & Educational Site:** Zero-dependency editorial static site (`index.html`, `styles.css`, `app.js`, `server.mjs`) tailored for business leaders, designers, and developers, with 1-click downloadable briefs (`downloads/`) and print-ready `@media print` PDF support.

#### `@ds-linter/dashboard`
- **Agent-Readiness Trendline Dashboard:** Lightweight Node 22 server with REST API (`POST /api/runs`, `GET /api/repos`, live dynamic SVG badge endpoints), historical compliance trendlines, model-by-model breakdowns, and Stripe Team (`$99/mo` per repo) / Enterprise checkout integration.

#### Examples & Release Automation
- **`examples/acme-design-system/`:** Runnable mixed React + Web Components starter design system verified at `100/100 (A)` static Context Health and `100/100 (A)` behavioral compliance.
- **CI/CD Workflows:** Self-dogfooding Action workflow (`.github/workflows/dogfood-action.yml`), GitHub Pages deployment (`.github/workflows/deploy-web.yml`), and automated npm provenance release workflow (`.github/workflows/release.yml`).
