# Show HN Launch Post Draft

## Submission Metadata

- **Title:** `Show HN: DS-Linter, a deterministic AST linter and PR eval harness for design system AI docs`
- **URL:** `https://ds-linter-web.vercel.app/` *(or `https://github.com/schmalaa/ds-linter`)*
- **Posting Window:** Tuesday to Thursday, 08:30 to 10:30 AM US Eastern

---

## Author First Comment (Post Immediately After Submitting)

Hi HN,

I built **ds-linter** because AI coding assistants kept misusing our design systems in ways that slipped past code review. They invent props, pass invalid enum values, or drop in raw hex colors even when the repo already has an `AGENTS.md` or `DESIGN.md`.

Two gaps kept biting design system teams:

1. **Code-to-Context Drift:** Existing tools can lint YAML syntax in `DESIGN.md` or serve Storybook docs over a local MCP server, but neither notices when a React prop gets renamed (`size` to `scale`), a Web Component slot changes (`actions` to `footer`), or a CSS token is deprecated. Once `AGENTS.md` drifts from source code, every coding assistant in the org starts writing broken UI.
2. **LLM-as-a-Judge Fails in CI:** When teams try to grade AI output in pull requests with another LLM as a judge, you get flaky scores ("looks mostly compliant, 8/10"), verbosity bias, and prose feedback that neither humans nor local agents can act on reliably.

So **ds-linter** is 100% deterministic: no AI grading AI, structured rule IDs for every failure, and transparent `0-100` scoring math.

### What we saw in our live benchmark

We asked two models (`gemini-3.8-flash` and `qwen3:14b`) to build five common UI screens (data table, validated form, delete modal, filter toolbar, settings panel) across four open-source design systems (Primer React, Mantine, Shoelace, Spectrum Web Components).

Every screen is graded from 0 to 100 by parsing the code (passes at 90+):
- **60%:** Did it use real component APIs? (props, enum values, required props, slots, events)
- **20%:** Does it compile cleanly? (`tsc` / syntax check)
- **20%:** Did it use design tokens instead of hardcoded hex colors or pixel values?

With normal docs, only **68% of screens** passed (**65%** on Gemini). When we gave the same models clean docs generated directly from source code by `ds-lint compile`, passing screens jumped to **78% overall** and **85% on Gemini** (and Primer React jumped from **50% to 80%**). Real recurring mistakes caught automatically included deprecated Mantine v6 `icon` props (66x), invalid Primer `leadingVisual` props (23x), and hardcoded Spectrum CSS `gap` pixels (24x).

### 1. One Intermediate Representation: `ComponentContract` (`v1.0.0`)

Rather than coupling lint rules to React or Web Components internals, all source ingestors normalize into a single Zod v4 JSON schema (`ComponentContract`):

- **`custom-elements.json` (Web Components / Lit):** tag names, reflected attributes, slots, custom events, CSS parts, and CSS custom properties.
- **TypeScript / React (TS Compiler API):** exported component props, literal unions/enums, required flags, namespace objects, and factory `.d.ts` wrappers.
- **Design Tokens:** W3C DTCG JSON (`$value` / `$type`) and CSS `:root` custom properties (`--*`).

Every contract gets an order-independent SHA-256 hash (`computeContractHash`) for deterministic CI caching.

### 2. The 5 Behavioral Rules + 4 Static Drift Rules

Generated TSX, HTML, and CSS are parsed with the **TypeScript Compiler API**, **parse5**, and **PostCSS**, and checked against `ComponentContract`:

1. `behavioral/hallucinated-prop` (`error`): Props or HTML attributes not declared on the component.
2. `behavioral/invalid-enum-value` (`error`): Literal values outside the allowed union/enum set.
3. `behavioral/missing-required-prop` (`error`): Rendered components missing `required: true` props.
4. `behavioral/invalid-slot-or-event` (`error`): Named `slot="..."` assignments or custom event bindings not declared on the component.
5. `behavioral/raw-style-bypass` (`warning`): Raw `#hex` / `rgb()` / `hsl()` colors or arbitrary `px` values when matching design tokens exist.

*(TSX/TS outputs also run through `tsc` via `behavioral/typecheck-error`.)*

On the static side (`ds-lint check`), 4 drift rules inspect `AGENTS.md`, `DESIGN.md`, and skill files (including fenced `tsx`/`html`/`css` blocks):
- `drift/hallucination-trap`: Documented symbols or tokens that no longer exist in code.
- `drift/blind-spot`: Public components or required props missing from agent docs.
- `drift/invalid-code-example`: Fenced code blocks in markdown that fail any behavioral rule.
- `drift/context-bloat`: Instruction files exceeding LLM attention token budgets.

Standard HTML attributes, `aria-*`, `data-*`, React `key`/`ref`, CSS `var(--...)`, and `0px`/`1px` borders are exempt to avoid noisy false positives. Every diagnostic emits structured `ruleId`, `symbol`, `expected`, `actual`, and `suggestion` fields, so `ds-lint check --format json` can feed right back into a local coding agent to self-heal stale docs.

### 3. Runs Inside Your Own GitHub Actions Runner

Design system code at most companies is private, so our GitHub Action (`schmalaa/ds-linter/action@v1`) runs directly inside your own CI runner:
- **PR diff scoping:** Only tests components affected by the PR.
- **BYOK keys:** Uses your own `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` secrets. Your source code never leaves your runner.
- **Hash caching:** Caches evals by `(contractHash, contextHash, model)` so untouched components don't burn tokens.
- **Sticky PR report + suggested patch:** Posts drift errors, score diffs, top hallucinations, and a ready-to-apply `AGENTS.md` patch.

### Try It Locally (Node >= 22)

```bash
npx @ds-linter/cli init
npx @ds-linter/cli check
npx @ds-linter/cli check --format json
npx @ds-linter/cli compile
npx @ds-linter/cli badge --out agent-readiness-badge.svg
```

Repo: https://github.com/schmalaa/ds-linter

The CLI, `ComponentContract` schema, all 9 rules, and the benchmark corpus are open source (MIT). Static drift checking stays free forever; the paid tier is for automated multi-model CI tracking and dashboards, priced per repo rather than per seat (since design system teams are usually 2 to 8 people).

I'd love candid technical feedback, especially from folks maintaining Web Components (`custom-elements.json`) or large React monorepos. What prop patterns or token pipelines in your repo would trip up our ingestors today?

---

## Technical FAQ Crib Sheet (For HN Comments)

### "Why not just rely on `tsc`? TypeScript already catches bad React props."
Three reasons:
1. **Web Components and HTML templates don't get `tsc` prop validation** (attributes, named `slot="..."`, and custom `@event` bindings silently fail at runtime).
2. **`tsc` doesn't catch CSS token bypasses** (`color: #dc2626; padding: 20px;` compiles cleanly while breaking theming and dark mode).
3. **`tsc` doesn't check `AGENTS.md` / `DESIGN.md` prose or fenced code blocks** for drift before an agent writes code.

We still run `tsc` as our 20% compilation check for TSX outputs, and layer AST + parse5 + PostCSS contract checks on top so both React and Web Components get consistent diagnostics.

### "How is this different from Storybook MCP (`@storybook/addon-mcp`) or `@google/design.md`?"
- **`@google/design.md`** validates a standalone `DESIGN.md` file (YAML syntax, contrast, internal links) without comparing it against your actual component source code or manifests.
- **`@storybook/addon-mcp`** helps a local agent query Storybook docs while a dev server is running, mostly for React. It isn't a CI drift gate or a deterministic behavioral grader.
- **`ds-linter`** compares source-of-truth code and manifests against your agent docs in CI and grades generated code against `ComponentContract`. They work well alongside each other.

### "Won't behavioral evals be flaky across LLM runs?"
LLMs are stochastic, which is why CI is split into two layers:
1. **Static drift (`ds-lint check`):** 100% deterministic, runs in milliseconds, blocking by default (`fail-on-drift: true`).
2. **Behavioral evals (`ds-lint eval`):** Advisory by default (`fail-on-regression: false` until calibrated), scoped only to PR-touched components, and cached by `(contractHash, contextHash, model)`. Even when the model output varies, the grader itself is 100% deterministic.

### "How do you avoid false positives on CSS `px` values and HTML attributes?"
- Standard HTML attributes (`id`, `class`, `style`, `title`, `tabIndex`, `role`, etc.), all `aria-*` and `data-*` attributes, and React `key`/`ref` are exempt from `behavioral/hallucinated-prop`.
- Standard DOM events (`onClick`, `onChange`, `click`, `input`, etc.) are exempt from `behavioral/invalid-slot-or-event`.
- CSS values using `var(--...)`, `0`, `0px`, and `1px` hairline borders are exempt from `behavioral/raw-style-bypass`.
- If a repo has no design tokens ingested in its `ComponentContract`, `behavioral/raw-style-bypass` doesn't penalize raw CSS.
