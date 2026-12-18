# Design Partner Outreach Kit

**Goal:** Reach out to **10 to 15 design system leads or staff engineers** and onboard **5+ design partners** onto the `ds-linter` CLI and GitHub Action.

**The Offer:**
- **3 months free Team tier** ($99/mo per repo value) on 1 design system repository.
- **In exchange for:** Trying the open-core CLI or GitHub Action (runs in your own CI runner with BYOK keys) and a **20-minute feedback call** after 1 or 2 real PRs.

---

## Pre-Send Research Checklist (2 Minutes Per Lead)

Before sending any message, check 3 quick facts so it reads like an engineer-to-engineer note, not a mass blast:

1. **Framework & manifest:** Do they maintain React TS components, Web Components (`custom-elements.json` / Lit / Stencil), or both?
2. **Agent context:** Do they already have an `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `.cursorrules`, or `llms.txt` in their repo?
3. **One specific API detail:** Spot one real non-obvious prop, enum, or slot (e.g., `scale="l"` vs `size="lg"`, `variant="negative"` vs `"danger"`, or `slot="footer"` vs `slot="actions"`).

---

## Template 1: Design Systems Slack DM

*(Target length: under 90 words. Best for Design Systems Slack, Web Components Discord, Lit Discord, or OSS maintainer channels.)*

> Hey [Name], saw your work on [Design System Name] (especially how clean your [CEM manifest / React TS types / token setup] is).
>
> I've been building **ds-linter**, an open-core CLI + GitHub Action that catches drift between component code and `AGENTS.md` / `DESIGN.md`, and grades AI-generated UI deterministically with `tsc`, AST, and PostCSS (no AI judge).
>
> Quick ask: we're onboarding 5 to 10 design system teams into beta right now. If I set your team up with **3 months free on the Team tier**, would you be open to trying it on one repo and spending 20 minutes tearing apart any false positives?
>
> Everything runs inside your own GitHub Actions runner (BYOK keys, no code leaves your repo). Happy to share a 60-second check output on [Design System Name] first if helpful.

---

## Template 2: LinkedIn Connection Note + Follow-Up

### Connection Request (< 300 characters)

> Hi [Name], following your work on [Design System Name]. I'm building an open-core deterministic AST linter & PR eval Action (`ds-linter`) to catch when AI coding assistants misuse components or stale `AGENTS.md` docs. Would love to connect and swap notes!

### First Message After Accepting

> Thanks for connecting, [Name]!
>
> Quick context on why I reached out: we ran a live benchmark testing how AI models build UI with Primer React, Mantine, Shoelace, and Spectrum WC. With normal docs, only 68% of screens met our 90/100 quality bar. Auto-syncing `AGENTS.md` from real component code lifted passing screens to 78% overall (and from 50% to 80% on Primer React).
>
> We built **ds-linter** to check code-to-context drift locally (`npx @ds-linter/cli check`) and run PR-scoped deterministic checks inside your own GitHub Actions runner (no AI judge).
>
> We're looking for 5 to 10 design system leads for our beta: **3 months free Team tier** in exchange for trying the Action on 1 repo and a candid 20-minute feedback call. Want me to send over the repo and a quick example?

---

## Template 3: Direct Email + Follow-Up Bump

### Initial Email

**Subject:** Catching AI misuse of `[Design System Name]` before code review (beta invite)

> Hi [Name],
>
> I noticed `[Design System Name]` ships `[React TypeScript components / custom-elements.json Web Components]`. If your product teams are like the design system teams we've talked to, AI coding assistants are already generating UI against your library and quietly inventing props, passing invalid values, or hardcoding hex colors whenever docs lag behind code.
>
> I built **ds-linter** to catch this deterministically (no AI grading AI):
>
> - **Static Drift Check (`npx @ds-linter/cli check`):** Reads your React TS AST, `custom-elements.json`, and design tokens, then flags stale props, missing components, and broken code examples in `AGENTS.md` / `DESIGN.md`.
> - **PR-Scoped Evals (GitHub Action):** Runs inside your own GitHub Actions runner with your own API keys, grades generated UI with `tsc` + AST/parse5 + PostCSS, and posts a PR comment with a ready-to-apply `AGENTS.md` patch.
>
> In our live benchmark across Primer React, Mantine, Shoelace, and Spectrum WC, syncing docs with `ds-lint compile` lifted passing screens from 68% to 78% overall (and 65% to 85% on Gemini).
>
> I'm onboarding 5 to 10 design system leads as early partners and would love to offer `[Company / Team]` **3 months free on the Team tier** (normally $99/mo per repo) in exchange for:
> 1. Running the CLI or GitHub Action on one component library repo, and
> 2. A blunt 20-minute feedback call on any false positives or setup friction.
>
> Site & downloadable briefs: https://ds-linter-web.vercel.app/
> Repo: https://github.com/schmalaa/ds-linter
>
> Worth a 20-minute look next week? If now isn't a priority, feel free to say pass, no hard feelings.
>
> Best,
> [Your Name]

### 4-Day Follow-Up Bump (Send Once Only)

**Subject:** Re: Catching AI misuse of `[Design System Name]` before code review

> Hey [Name], bumping this once in case it got buried.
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
> Best,
> [Your Name]

---

## 20-Minute Design Partner Feedback Call Agenda

Keep the call strictly engineering-focused (take notes, never pitch):

1. **0:00 to 3:00 (Current Workflow):** How are product engineers using coding assistants (Claude Code, Cursor, Copilot, Codex) with your design system today? Do you maintain `AGENTS.md`, `DESIGN.md`, or Storybook MCP?
2. **3:00 to 8:00 (Live `ds-lint check` Walk-Through):** Inspect real diagnostics on their repo. Log every single false positive (custom prop patterns, polymorphic `as` props, token naming conventions, monorepo paths).
3. **8:00 to 13:00 (GitHub Action & PR Comment Review):** Did PR diff scoping pick the right components? Was runtime/cost acceptable? Would they turn on `fail-on-drift: true` today?
4. **13:00 to 17:00 (`ds-lint compile` Output Quality):** Would they actually commit the generated `<!-- ds-lint:start -->` managed block into `AGENTS.md`? What's missing or too verbose?
5. **17:00 to 20:00 (Priority & Pricing Reality Check):** Which 1 fix would make this a must-have in CI? Does per-repo pricing ($99/mo per repo vs. per-seat) fit how their team budgets tooling?
