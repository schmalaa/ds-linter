# DS-Linter: Product Strategy & Execution Plan

> **Product Positioning:** An **Agent-Readiness CI/CD Suite & Eval Harness** for Design Systems.
> To succeed—and generate revenue—position around existing tools rather than building a commoditized generic linter.

---

## 1. The Market Wedge (Don't Build a Generic Linter)

Right now, the ecosystem has three major pieces in place:

- **`AGENTS.md`** — The emerging open format for agent instructions.
- **`@google/design.md`** — Already provides a free CLI to lint a `DESIGN.md` file in isolation (YAML syntax, contrast ratios, broken internal token references).
- **`@storybook/addon-mcp`** — Lets local agents query Storybook docs, though its component manifest docs toolset is heavily React-focused and requires a running dev server.

### The Wide-Open Gap

None of these verify **Code-to-Context Drift** or **Behavioral Compliance**.

`@google/design.md` can verify valid YAML, but it has no idea if your actual component library renamed a prop, deprecated a slot, or changed a CSS custom property yesterday—and it cannot tell you whether Claude, Gemini, or Codex will actually write valid UI using your library.

### Two-Layer Product Positioning

1. **Static Drift Linter (Free Open-Core CLI):** Compares your actual source of truth (TypeScript types, `custom-elements.json` / Web Components manifests, CSS / W3C DTCG tokens) against your agent context files (`AGENTS.md`, `DESIGN.md`, skill files) and flags drift, ambiguity, and context bloat.
2. **Behavioral Eval Harness (Paid SaaS / GitHub Action):** On every PR, runs coding agents against targeted UI prompts, grades the generated code deterministically against your library's AST and tokens, reports an **Agent-Readiness Score**, and suggests or auto-opens a PR to fix stale agent docs.

---

## 2. System Architecture & Tech Stack

Design as an **Open-Core CLI + Paid Cloud/CI Layer** so developers can adopt it locally in 60 seconds without a sales call.

### Core Engine (TypeScript / Node.js)

- **Source Ingestors:** Parsers for Custom Elements Manifest (`custom-elements.json` for Web Components/Lit), `react-docgen-typescript` (for React), and W3C Design Tokens / CSS variables. Normalize everything into a single internal **`ComponentContract`** JSON schema.
- **Context Parsers:** Parse `AGENTS.md`, `DESIGN.md`, and nested component skill files to extract every component name, prop, slot, event, and token mentioned (including fenced code examples).
- **Deterministic Diff & Lint Rules:**
  - **Hallucination traps:** Props, slots, events, or tokens documented in `AGENTS.md` that no longer exist in code.
  - **Blind spots:** Required props, slots, or breaking changes in code that are missing from agent docs.
  - **Context bloat:** Token-count warnings when instruction files exceed optimal LLM attention budgets.

### The Agentic Eval Harness (Paid Moat)

- **Prompt Generator:** Automatically generates targeted UI tasks *only* for components touched in a PR (keeps eval costs low and runtime fast).
- **Sandboxed Execution:** Runs prompts through 2–3 frontier models (e.g., Claude, Gemini, GPT/Codex) using the repo's actual `AGENTS.md` / skills.
- **Deterministic Grader (No "LLM-as-a-Judge" Fluff):** Runs generated code through `tsc`, an AST prop/slot/event validator against `ComponentContract`, and a Stylelint/token check (flagging raw hex codes, arbitrary pixel values, or invented attributes).

### SaaS Dashboard & Billing

- **Web App:** Next.js + Tailwind + Postgres/Supabase + Prisma, deployed on Vercel.
- **Auth & Integration:** GitHub App (PR comments, check runs, auto-remediation PRs) + Stripe for subscriptions.

---

## 3. 10-Week Roadmap: Beginning to Soft Launch

### Phase 1: Validation & The "Trojan Horse" Benchmark (Weeks 1–2)

*Goal: Prove the problem publicly before building a full SaaS, build a launch distribution list, and collect real-world edge cases.*

- **Target Corpus:** Pick 8–10 major open-source design systems (mix of React and Web Components: e.g., Primer, Carbon, Spectrum Web Components, Shoelace/Web Awesome, Mantine, Chakra).
- **Benchmark Script:** Feed each library's current docs/context to a coding agent, ask it to build 5 standard enterprise UI patterns (data table with actions, form with validation, destructive modal, etc.), and grade outputs deterministically for hallucinated props, invalid slots/events, and raw CSS.
- **Deliverable:** Publish a data-backed post (*"I Tested How Well AI Agents Actually Follow 10 Major Design Systems"*) with a public **Agent-Readiness Leaderboard**.
- **Why This Works:** Design system leads are fiercely protective of adoption metrics. This generates immediate inbound interest from exact target buyers and exposes real edge cases before you design the CLI.

### Phase 2: The Open-Core CLI MVP (Weeks 3–5)

*Goal: Build the free developer wedge that delivers an "aha" moment locally in under 2 minutes.*

- **Commands to Ship:**
  - `npx ds-lint init` — Auto-detects framework (`custom-elements.json`, React/TS, token files) and existing `AGENTS.md` / `DESIGN.md`.
  - `npx ds-lint check` — Runs deterministic drift checks and outputs a `0–100` **Context Health Score** with actionable errors.
  - `npx ds-lint compile` — Generates or updates lean, token-optimized component instruction files directly from the AST/manifest.
- **Agent-Friendly Output:** Make error messages readable by both humans and coding agents (include `--format json` so a developer's local agent can self-heal the docs).
- **Deliverable:** Published NPM package + clean GitHub repo with a 2-minute demo GIF.

### Phase 3: The Behavioral Eval Engine & GitHub Action (Weeks 6–8)

*Goal: Build the monetizable CI layer.*

- **GitHub App & Action:** Triggers on PRs that modify component source files or agent instructions.
- **Smart Scoped Evals:** If a PR only edits `<Button>` and `<Modal>`, only run behavioral evals for those two components (keeps CI under 90s and API costs low).
- **PR Comment Report:** Posts a clean diff summary:
  - *Static Drift:* `0 errors`
  - *Behavioral Compliance:* Dropped from `96% → 72%` (e.g., Claude hallucinated `size="lg"` instead of `scale="l"` 3/5 times).
- **One-Click Fix:** Includes a suggested `AGENTS.md` patch (or opens a companion PR) to resolve the ambiguity.
- **Lightweight SaaS Dashboard:** Repo connection, historical Agent-Readiness trendline, model-by-model breakdown, and BYOK (Bring Your Own API Key) or managed credits.

### Phase 4: Private Beta & Soft Launch (Weeks 9–10)

- **Week 9 (Design Partners):** Reach out to 10–15 design system engineers (from Week 2 benchmark engagement, LinkedIn, or Design Systems Slack communities). Offer 3 months free in exchange for installing the GitHub App on one repo and giving 20 minutes of feedback.
- **Week 10 (Soft Launch):**
  - Update the public Agent-Readiness Leaderboard so any team can submit their OSS repo for a free badge (`Agent-Ready: 94/100`).
  - Launch on Hacker News (`Show HN`), Reddit (`r/Frontend`, `r/designsystems`), and Dev.to with a deep technical write-up on deterministic AST grading for coding agents.
  - Turn on Stripe billing.

---

## 4. Pricing & Monetization Strategy

Tie pricing to **value (repos / PRs)**, not seats—design system teams are small (2–8 people) even at Fortune 500 companies, so per-seat pricing caps revenue too low.

| Tier | Price | What's Included |
| :--- | :--- | :--- |
| **Open Source / Free** | `$0` | Local CLI (`init`, `check`, `compile`) + unlimited public repos |
| **Team** | `$99/mo` per repo | GitHub Action PR gate, automated behavioral evals across 3 frontier models (up to X eval runs/mo), historical dashboard, auto-remediation PRs |
| **Enterprise** | `$499+/mo` | Private NPM registry ingestion, self-hosted eval runners (code stays in VPC), custom/internal LLM endpoints, multi-framework monorepo support |

---

## 5. Guardrails (Avoid Burnout & Scope Creep)

1. **Start with TWO ingestors only:** `custom-elements.json` (Web Components) and TypeScript/React. Web Components teams are underserved by React-first AI tooling (easier early-adopter wedge), while React provides broad TAM.
2. **No custom UI renderer in v1:** Grade generated *code* (AST, `tsc`, prop/slot/event validity, token usage). Visual screenshot regression via headless browsers is a v2 upsell, not a v1 blocker.
3. **Dogfood from Day 1:** Run the CLI and eval harness continuously against a real component library during Weeks 3–8. Every false positive you squash makes the product dramatically sharper before a stranger touches it.

---

## 6. Key Risks & Recommended Refinements

> Keep these architectural adjustments in mind before writing code—they remove the biggest timeline and technical traps in the plan above.

- **Unstructured Markdown Parsing Risk:** `AGENTS.md` is freeform prose, which is brittle to regex-parse. **Fix:** Prioritize deterministic validation of fenced code blocks (`tsx`/`html`/`css`) inside `AGENTS.md` first, plus support optional managed sections (`<!-- ds-lint:start -->`) generated by `ds-lint compile` so human guidelines coexist cleanly with auto-synced API tables.
- **Run Evals Inside the User's GitHub Action Runner First:** Executing `tsc` and AST grading inside the user's own GitHub Actions workflow (with BYOK API keys) eliminates cloud sandboxing complexity and satisfies enterprise VPC/security concerns on Day 1.
- **Defer the Full SaaS Dashboard Until After Beta Validation:** Weeks 6–8 are very tight for building an eval engine *plus* Next.js + Supabase + Prisma + Stripe. Ship the GitHub Action + PR comment bot first to validate willingness to pay with design partners; layer the dashboard and Stripe once 5+ teams use it weekly.
- **Control Eval Flakiness & Cost:** Cache eval results by `(component contract hash + context file hash + model version)`, make static drift a blocking CI gate, and make behavioral evals advisory/non-blocking by default until variance is well-calibrated.
- **Prove Remediation in the Phase 1 Benchmark:** Benchmark each design system *before and after* running your compiled context (`Baseline Docs` vs. `DS-Lint Compiled Context`) so the launch post proves both the problem and your cure.

---

## 7. Actionable Execution Checklist

### Phase 0: Repo & Architecture Foundation
- [x] Initialize monorepo (`npm` workspaces: `packages/core`, `packages/cli`, `packages/eval`, `benchmarks/`)
- [x] Set up TypeScript, Biome, Vitest, and CI build checks
- [x] Define the canonical `ComponentContract` JSON schema (components, props, types/enums, required flags, slots, events, CSS parts/custom properties, design tokens)
- [x] Define the 5 deterministic grading rules (hallucinated props/attributes, invalid enum/union values, missing required props, invalid slots/events, raw hex/px bypassing design tokens)
- [x] Define the exact formula for the `0–100` **Context Health Score** and **Behavioral Compliance Score**

### Phase 1: Validation & "Trojan Horse" Benchmark (Weeks 1–2)
- [x] Select 6–10 target OSS design systems (mix of Web Components + React, e.g., Shoelace/Web Awesome, Spectrum WC, Carbon, Primer, Mantine, Chakra)
- [x] Build ingestor prototype for `custom-elements.json` → `ComponentContract`
- [x] Build ingestor prototype for TypeScript/React (`react-docgen-typescript` or TS Compiler API) → `ComponentContract`
- [x] Build ingestor prototype for W3C DTCG JSON / CSS custom property tokens
- [x] Write 5 standardized enterprise UI benchmark prompts (data table with actions, validated form, destructive modal, filterable toolbar, settings panel)
- [x] Build deterministic grader (`tsc` + AST validator + raw CSS/token checker)
- [x] Verify zero/minimal false positives by manually auditing a sample of graded outputs
- [x] Run live benchmark across 2–3 frontier models on baseline vs. compiled docs (`gemini-3.8-flash` + `qwen3:14b`, 80 live runs; results published on `ds-linter-web.vercel.app`)
- [ ] Publish benchmark write-up + public Agent-Readiness Leaderboard and collect email/waitlist signups

### Phase 2: Open-Core CLI MVP (Weeks 3–5)
- [x] Harden `ComponentContract` ingestors (`custom-elements.json`, React/TS, CSS/DTCG tokens) with unit test fixtures from Phase 1 libraries
- [x] Build context file parser for `AGENTS.md`, `DESIGN.md`, and nested skill files (extracting mentions + validating fenced code blocks)
- [x] Implement static drift rules: hallucination traps, blind spots, and context bloat (token budget checks)
- [x] Implement `ds-lint init` (framework/token/context auto-detection + config file generation)
- [x] Implement `ds-lint check` (human-readable terminal report + `--format json` for agent self-healing + exit codes)
- [x] Implement `ds-lint compile` (generates/updates token-optimized component docs with managed block markers)
- [x] Dogfood CLI continuously on 2–3 real component libraries and eliminate false positives
- [x] Publish `@ds-linter/core`, `@ds-linter/eval`, and `@ds-linter/cli` (`v0.1.0`) to npm + tag `v1` for the GitHub Action (`README.md` authored)

### Phase 3: Behavioral Eval Engine & GitHub Action (Weeks 6–8)
- [x] Build PR diff analyzer to map changed component/token/context files → affected `ComponentContract` entries
- [x] Build scoped prompt generator targeting only PR-modified components
- [x] Build multi-model eval runner (supporting BYOK for Anthropic, Google, OpenAI) with hash-based caching
- [x] Package as a GitHub Action (`action/action.yml`) that runs directly in the user's CI runner
- [x] Implement PR comment reporter (static drift summary + behavioral compliance diff + specific hallucination examples)
- [x] Add suggested `AGENTS.md` patch generation (plus GitHub API companion PR creator)
- [x] Build lightweight SaaS dashboard (`apps/dashboard`: REST API, historical Agent-Readiness trendline, model breakdown, dynamic SVG badges, and Stripe checkout integration)

### Phase 4: Private Beta & Soft Launch (Weeks 9–10)
- [ ] Reach out to 10–15 design system engineers (templates ready in `docs/launch/design-partner-outreach.md`)
- [ ] Onboard 5+ design partners onto the GitHub Action / Dashboard (3 months free for 20-minute feedback sessions)
- [ ] Fix top friction points from partner onboarding (false positives, mono-repo edge cases, runtime/cost)
- [x] Add self-serve OSS submission + README badge (`Agent-Ready: XX/100`) to the CLI (`ds-lint badge`), public Leaderboard (`apps/web`), and GitHub Actions workflow (`.github/workflows/leaderboard-submit.yml`)
- [x] Integrate Stripe billing API (`apps/dashboard/src/billing.ts` — Team `$99/mo` per repo + Enterprise inquiry flow, with live Stripe REST Checkout & offline mock mode)
- [ ] Publish deep-dive launch post on Hacker News (`Show HN`), `r/Frontend`, `r/designsystems`, and Dev.to (draft ready in `docs/launch/show-hn.md` & release runbook in `docs/launch/npm-publish-checklist.md`)