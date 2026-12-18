# Phase 4 Design Partner Outreach Kit (Week 9)

**Goal:** Reach out to **10–15 design system leads / staff engineers** in Week 9 and onboard **5+ design partners** onto the `ds-linter` GitHub Action.

**The Offer:**
- **3 months free Team tier** ($99/mo per repo value) on 1 design system repository.
- **In exchange for:** Installing the open-core CLI / GitHub Action (`action/action.yml`, runs in your own CI runner with BYOK keys) and a **20-minute feedback session** after 1–2 real PRs.

---

## Pre-Send Research Checklist (2 Minutes Per Lead)

Before sending any message, check 3 concrete facts so the note reads like an engineer-to-engineer DM, not a sequence blast:

1. **Framework & manifest:** Do they maintain React TS components, Web Components (`custom-elements.json` / Lit / Stencil), or both?
2. **Agent context:** Do they already have an `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `.cursorrules`, or `llms.txt` in their repo?
3. **One specific API detail:** Spot one real non-obvious prop/enum/slot (e.g., `scale="l"` vs `size="lg"`, `variant="negative"` vs `"danger"`, or `slot="footer"` vs `slot="actions"`).

---

## Template 1: Design Systems Slack DM

*(Target length: < 90 words. Best for Design Systems Slack, Web Components Discord, Lit Discord, or OSS maintainer channels.)*

> Hey [Name] — saw your work on [Design System Name] (especially how clean your [CEM manifest / React TS types / token setup] is).
>
> I've been building **ds-linter**, an open-core CLI + GitHub Action that catches **code-to-context drift** between component source code and `AGENTS.md` / `DESIGN.md`, and grades coding agent outputs deterministically with `tsc`, AST, and PostCSS (no LLM-as-a-judge).
>
> Quick ask: we're onboarding 5–10 design system teams into private beta right now. If I give your team **3 months free on the Team tier**, would you be open to trying the GitHub Action on one repo and spending 20 minutes tearing apart any false positives?
>
> Everything runs inside your own GitHub Actions runner (BYOK keys, no code leaves your repo). Happy to share a 60-second dry-run output on [Design System Name] first if helpful.

---

## Template 2: LinkedIn Connection Note + Follow-Up

### Connection Request (< 300 characters)

> Hi [Name] — following your work on [Design System Name]. I'm building an open-core deterministic AST linter & PR eval Action (`ds-linter`) to stop coding agents from hallucinating props/tokens when `AGENTS.md` drifts from code. Would love to connect and swap notes!

### First Message After Accepting

> Thanks for connecting, [Name]!
>
> Quick context on why I reached out: we've been benchmarking how Claude, Gemini, and GPT actually use design systems like Primer, Mantine, Shoelace, and Spectrum WC. The #1 failure mode isn't missing prose—it's stale `AGENTS.md` docs causing models to invent props (like `size="lg"` instead of `scale="l"`) or bypass CSS tokens with raw hex values.
>
> We built **ds-linter** to check code-to-context drift locally (`npx @ds-linter/cli check`) and run PR-scoped deterministic behavioral evals inside your own GitHub Actions runner (zero LLM-as-a-judge).
>
> We're looking for 10 design system leads for our Week 9 beta: **3 months free Team tier** in exchange for trying the Action on 1 repo and a candid 20-minute feedback call. Want me to send over the repo + a quick dry-run example?

---

## Template 3: Direct Email + Follow-Up Bump

### Initial Email

**Subject:** Stopping coding agents from hallucinating `[Design System Name]` props (beta invite)

> Hi [Name],
>
> I noticed `[Design System Name]` ships `[React TypeScript components / custom-elements.json Web Components]`—and if your product teams are anything like the design system teams we've talked to, coding agents are already generating UI against your library and quietly inventing props, invalid enum values, or raw `#hex` overrides whenever docs lag behind code.
>
> I built **ds-linter** to solve this deterministically (no LLM-as-a-judge):
>
> - **Static Code-to-Context Drift (`npx @ds-linter/cli check`):** Ingests React TS AST, `custom-elements.json`, and W3C DTCG / CSS tokens into a canonical `ComponentContract` and flags hallucination traps, blind spots, invalid fenced examples, and context bloat in `AGENTS.md` / `DESIGN.md`.
> - **PR-Scoped Behavioral Evals (GitHub Action):** Runs inside *your* GitHub Actions runner with BYOK keys, grades generated UI with `tsc` + AST/parse5 + PostCSS across 5 deterministic rules, and posts a PR comment with an auto-generated `AGENTS.md` patch.
>
> I'm recruiting 10–15 design system leads this week as early design partners. I'd love to offer `[Company / Team]` **3 months free on the Team tier** (normally $99/mo per repo) in exchange for:
> 1. Running the CLI or GitHub Action on one component library repo, and
> 2. A blunt 20-minute feedback call on any false positives or monorepo friction.
>
> Repo: https://github.com/schmalaa/ds-linter
>
> Worth a 20-minute look next week? If now isn't a priority, feel free to say pass—no hard feelings.
>
> Best,  
> [Your Name]

### 4-Day Follow-Up Bump (Send Once Only)

**Subject:** Re: Stopping coding agents from hallucinating `[Design System Name]` props

> Hey [Name] — bumping this once in case it got buried.
>
> If you don't want to touch CI yet, you can try the free local CLI in 60 seconds with zero API keys:
>
> ```bash
> npx @ds-linter/cli init
> npx @ds-linter/cli check
> ```
>
> If anything breaks or throws a noisy false positive on `[Design System Name]`, I'll fix it same-day. Still happy to set you up with 3 months free on the GitHub Action whenever you're ready.
>
> — [Your Name]

---

## 20-Minute Design Partner Feedback Call Agenda

Keep the call strictly engineering-focused (record notes, never pitch):

1. **0:00–3:00 — Current Workflow:** How are product engineers using coding agents (Claude Code, Cursor, Copilot, Codex) with your design system today? Do you maintain `AGENTS.md`, `DESIGN.md`, or Storybook MCP?
2. **3:00–8:00 — Live `ds-lint check` Walk-Through:** Inspect real diagnostics on their repo. Log every single false positive (custom prop patterns, polymorphic `as` props, token naming conventions, monorepo paths).
3. **8:00–13:00 — GitHub Action & PR Comment Review:** Did PR diff scoping pick the right components? Was runtime/cost acceptable? Would they turn on `fail-on-drift: true` today?
4. **13:00–17:00 — `ds-lint compile` Output Quality:** Would they actually commit the generated `<!-- ds-lint:start -->` managed block into `AGENTS.md`? What's missing or too verbose?
5. **17:00–20:00 — Priority & Pricing Reality Check:** Which 1 fix would make this a must-have in CI? Does per-repo pricing ($99/mo per repo vs. per-seat) fit how their team budgets tooling?
