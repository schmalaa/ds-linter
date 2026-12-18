# DS-Linter — Executive Brief (1-Page Overview)

> **Stop AI coding assistants from breaking your design system.**
> Automated code-to-context drift linting and deterministic behavioral evaluation for enterprise design systems.

---

## The Problem
Organizations invest millions in building design systems so product teams ship consistent, accessible UI faster. Today, engineers increasingly generate UI with AI coding assistants (Claude, Gemini, Copilot, Cursor). Without guardrails, those assistants routinely:
- **Invent props and variants** that do not exist (`size="lg"` instead of `scale="l"`).
- **Bypass design tokens** with raw hex colors (`#ff0000`) and hardcoded pixels (`24px`), breaking dark mode and brand consistency.
- **Follow stale documentation** (`AGENTS.md` / `DESIGN.md`) that drifted behind shipped component code.

The result: silent UI regressions, expensive design-review rework, and eroding ROI on your design system.

## How DS-Linter Solves It
1. **Static Code-to-Context Drift Linter (Free Open-Core CLI):** Compares actual shipped code (React/TypeScript, Web Components `custom-elements.json`, CSS / W3C DTCG tokens) against AI context files (`AGENTS.md`, `DESIGN.md`) and flags drift with a `0–100` **Context Health Score**.
2. **Deterministic Behavioral Eval Harness (CI PR Gate):** On every pull request, tests coding agents *only* on components modified in that PR, grades the output deterministically with `tsc`, AST, and CSS token checks (**zero flaky LLM-as-a-judge**), and posts an **Agent-Readiness Score** + one-click `AGENTS.md` fix directly on the PR.

## Measurable Impact (Phase 1 Dry-Run Benchmark)
Across 4 major open-source design systems (Mantine, Primer React, Shoelace, Spectrum Web Components) × 5 enterprise UI patterns:
- **Baseline Docs Average:** `58/100 (F)`
- **With DS-Linter Compiled Context:** `100/100 (A)` (**+42 pts** average lift)

## Enterprise Security & Architecture
- **Code never leaves your CI:** The GitHub Action runs directly inside your own GitHub Actions runner (or self-hosted VPC runner).
- **Predictable cost & speed:** PR-scoped evals + SHA-256 `(contractHash + contextHash + model)` caching keep CI runs fast and API spend minimal.

## Simple Per-Repo Pricing (Never Per-Seat)
Design system teams are small (2–8 people) supporting hundreds of engineers—so pricing scales with repositories, not seats.

| Tier | Price | Highlights |
| :--- | :--- | :--- |
| **Open Source** | `$0` | Local CLI (`init`, `check`, `compile`, `badge`), unlimited public repos |
| **Team** | `$99/mo` per repo | GitHub Action PR gate, multi-model behavioral evals, trendline dashboard, auto-fix PRs |
| **Enterprise** | `$499+/mo` | Self-hosted VPC runners, private NPM ingestion, internal LLM gateways (Bedrock/Vertex/Azure) |

---
**Repository & Technical Spec:** https://github.com/schmalaa/ds-linter
