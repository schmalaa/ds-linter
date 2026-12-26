# ds-linter: Executive Brief

**Catch AI design-system misuse before it slips past review.**

ds-linter checks that AI-generated UI code actually uses your design system correctly, and that the docs your AI tools read are still accurate.

---

## The problem

Most product teams now write some of their UI with AI assistants like Claude, Gemini, Copilot, or Cursor. These tools are fast, but they don't really know your design system. They guess.

So they do things like:

- Use props and variants that don't exist (`size="lg"` when the component only takes `scale="l"`)
- Hardcode colors and spacing (`#ff0000`, `24px`) instead of using your tokens, which breaks dark mode and theming
- Follow `AGENTS.md` or `DESIGN.md` files that fell out of date months ago

None of this is dramatic. It just slips through code review because reviewers are looking at logic, not whether `variant="ghost"` is a real option. Over time you end up with inconsistent UI, extra design review cycles, and a design system that's used less faithfully than you think.

## What ds-linter does

**1. Checks your docs against your code (free CLI).**
It reads your real components (React/TypeScript, Web Components, CSS and DTCG tokens) and compares them to the docs your AI tools use. If the docs mention a prop that no longer exists, or skip a required one, you'll know. You get a Context Health Score from 0 to 100.

**2. Tests AI output on every pull request (CI gate).**
When a PR touches a component, ds-linter asks AI models to build UI with it, then grades the result using the TypeScript compiler and plain rule checks. There's no AI grading AI. The score and any fixes show up as a comment on the PR.

## Results so far

We asked two AI models (`gemini-3.8-flash` and `qwen3:14b`) to build five common UI screens (a data table, a form, a delete modal, a filter toolbar, and a settings panel) using four popular open-source design systems.

Every screen is graded automatically from 0 to 100 by parsing the code (no AI judge) and passes at 90 or higher:

- **Did it use real component APIs? (60%)** Checks every prop, attribute, value, slot, and event against real source code. Loses points for made-up props (like `icon=` on Mantine v7), invalid values (like `variant="huge"`), missing required props, or fake slots and events.
- **Does it compile? (20%)** Must pass TypeScript and syntax checks with zero errors.
- **Did it use design tokens instead of hardcoded styles? (20%)** Loses points for hardcoded hex colors or raw pixel spacing instead of design system tokens.

**What we found:**

- **Before `ds-linter` (normal docs):** Only **68% of screens** passed overall (**65%** on Gemini).
- **After `ds-lint compile` (auto-synced docs from real code):** Passing screens jumped to **78% overall** and **85% on Gemini**.
- **Biggest jump:** Primer React went from **50% to 80%** passing screens.
- **Real mistakes caught automatically:** Deprecated Mantine v6 `icon` props (66 times), invalid Primer `leadingVisual` props (23 times), and hardcoded Spectrum CSS `gap` pixels (24 times).

## Security

Your code stays in your own CI. The GitHub Action runs inside your runner (or your self-hosted runner), and you bring your own model API keys. We only test the components a PR changes and cache results, so runs stay fast and cheap.

## Pricing: Start free locally, upgrade to protect every PR

Design system teams are usually 2 to 8 people supporting hundreds of engineers, so we charge per repository instead of per seat. The free CLI checks static docs on one laptop; **Team Cloud** protects every pull request across your entire engineering org.

| Plan | Price | What you get |
| :--- | :--- | :--- |
| **Open Source** | **Free** | Unlimited local CLI (`init`, `check`, `compile`, `badge`), static docs-to-code checks, public OSS repos + latest 5 runs in Cloud Console (BYOK) |
| **Team** | **$99/mo per repo** | Private repos & 12-month ROI trendlines for leadership, managed 3-model PR evals (Claude, Gemini & GPT included, zero vendor API keys), automatic `main` baseline regression gate + sticky PR comments, cross-PR Mistake Radar & 1-click `AGENTS.md` Fix PRs |
| **Enterprise** | **From $499/mo** | Self-hosted VPC runners (code never leaves your network), custom LLM endpoints (Bedrock, Vertex, Azure), private npm registries, SSO & audit logs |

---

More details: https://github.com/schmalaa/ds-linter
