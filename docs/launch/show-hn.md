# Show HN Launch Post Draft

## Submission Metadata

- **Title:** `Show HN: DS-Linter – Deterministic AST grading and code-to-context drift linting for design system AI agents`
- **URL:** `https://github.com/schmalaa/ds-linter` *(or live leaderboard URL once deployed)*
- **Posting Window:** Tuesday–Thursday, 08:30–10:30 AM US Eastern

---

## Author First Comment (Post Immediately After Submitting)

Hi HN,

I built **ds-linter** because coding agents kept hallucinating props, slots, events, and raw hex colors against real component libraries—even when the repo already had an `AGENTS.md` or `DESIGN.md`.

Two gaps kept biting design system teams:

1. **Code-to-Context Drift:** Existing tools can lint YAML syntax in `DESIGN.md` in isolation, or serve Storybook stories over a local MCP dev server, but neither notices when a React prop gets renamed (`size` → `scale`), a Web Component slot changes (`actions` → `footer`), or a CSS custom property is deprecated. Once `AGENTS.md` drifts from source code, every coding agent in the org starts emitting broken UI.
2. **LLM-as-a-Judge Fails in CI:** When teams try to evaluate agent output in pull requests using another LLM as a judge, you get non-deterministic scores ("looks mostly compliant, 8/10"), verbosity bias, flaky CI gates, and prose feedback that neither humans nor local coding agents can act on programmatically.

So **ds-linter** takes a strictly deterministic approach: zero LLM-as-a-judge, structured diagnostics down to exact rule IDs, and transparent `0–100` scoring math.

### 1. One Intermediate Representation: `ComponentContract` (`v1.0.0`)

Rather than coupling lint rules to React or Web Components internals, all source ingestors normalize into a single Zod v4-validated JSON schema (`ComponentContract`):

- **`custom-elements.json` (Web Components / Lit):** tag names, reflected attributes, slots, custom events, CSS parts, and CSS custom properties.
- **TypeScript / React (TS Compiler API):** exported component props, literal unions/enums, required flags, and subcomponents.
- **Design Tokens:** W3C DTCG JSON (`$value` / `$type`) and CSS `:root` custom properties (`--*`).

Every contract also gets an order-independent SHA-256 digest via `computeContractHash(contract)` (excluding volatile fields like `generatedAt`), which drives deterministic CI caching.

### 2. The 5 Canonical Deterministic Behavioral Rules (+ 4 Static Drift Rules)

Generated TSX, HTML, and CSS are parsed with the **TypeScript Compiler API**, **parse5**, and **PostCSS**, and graded against `ComponentContract`:

1. `behavioral/hallucinated-prop` (`error`) — Any prop or HTML attribute not declared on the component.
2. `behavioral/invalid-enum-value` (`error`) — Literal values outside the declared union/enum set (e.g., `size="large"` when the contract only allows `'s' | 'm' | 'l'`).
3. `behavioral/missing-required-prop` (`error`) — Rendered components missing `required: true` props.
4. `behavioral/invalid-slot-or-event` (`error`) — Named `slot="..."` assignments or custom event listeners not declared in `slots` / `events`.
5. `behavioral/raw-style-bypass` (`warning`) — Raw `#hex` / `rgb()` / `hsl()` colors or arbitrary `px` values when design system tokens exist.

*(TSX/TS outputs also pass through a deterministic `tsc` compilation gate via `behavioral/typecheck-error`.)*

On the static side (`ds-lint check`), 4 drift rules inspect `AGENTS.md`, `DESIGN.md`, and skill files—including fenced `tsx`/`html`/`css` code blocks:
- `drift/hallucination-trap` — Documented symbols or tokens that no longer exist in code.
- `drift/blind-spot` — Public components or required props missing from agent docs.
- `drift/invalid-code-example` — Fenced code examples inside markdown that fail any behavioral rule.
- `drift/context-bloat` — Instruction files exceeding LLM attention token budgets.

To keep false positives near zero, standard HTML attributes, `aria-*`, `data-*`, React `key`/`ref`, CSS `var(--...)` references, and `0px`/`1px` hairline borders are automatically exempt. Every diagnostic emits structured `ruleId`, `symbol`, `expected`, `actual`, and `suggestion` fields—so `ds-lint check --format json` can feed directly back into a local coding agent to self-heal stale docs.

### 3. Why Evals Run Inside Your Own GitHub Actions Runner

Design system source code at mid-to-large companies is usually private, and enterprise teams won't ship proprietary component libraries or internal tokens to a third-party cloud sandbox.

Our composite GitHub Action (`action/action.yml`) runs directly inside the consumer's own CI runner:
- **PR diff scoping:** Maps changed component, token, or context files to only the affected `ComponentContract` entries so PR runs stay fast and cheap.
- **BYOK model keys:** Uses your own `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` secrets directly from CI—no proprietary source code ever leaves your VPC/runner.
- **Deterministic hash caching:** Caches behavioral evals by `(contractHash, contextHash, model)` so untouched components don't burn tokens.
- **Sticky PR report + suggested patch:** Posts static drift errors, behavioral compliance diffs, specific hallucinated props, and a ready-to-apply `AGENTS.md` managed block patch (`<!-- ds-lint:start -->`).

### 4. Transparent `0–100` Scoring Formulas

No black-box heuristics—both formulas live in `@ds-linter/core` and `docs/spec.md`:

- **Context Health Score (`ds-lint check`):**
  `round(0.50 × Accuracy + 0.35 × Coverage + 0.15 × Conciseness)`
  - *Accuracy:* `100 × (1 − E_trap / max(R, E_trap, 1))`
  - *Coverage:* `100 × (S_covered / S_total)` across public non-deprecated components & required props
  - *Conciseness:* `100` up to `4,000` tokens, linear decay to `0` at `12,000` tokens

- **Behavioral Compliance Score (`@ds-linter/eval`):**
  `round((Σ w_i · s_i) / Σ w_i)` with `CompilationGate = 0.20`, `ApiAdherence = 0.60`, `TokenDiscipline = 0.20`
  - If `tsc` is skipped (e.g., HTML-only Web Components), weights renormalize cleanly to `75%` API Adherence / `25%` Token Discipline.
  - If a model ignores the design system entirely and emits raw `<div>`/`<button>` markup on a task requiring DS components, API Adherence scores `0`.

### Try It Locally (Node >= 22)

```bash
npx @ds-linter/cli init
npx @ds-linter/cli check
npx @ds-linter/cli check --format json
npx @ds-linter/cli compile
npx @ds-linter/cli badge --out agent-readiness-badge.svg
```

The open-core CLI, `ComponentContract` schema, all 9 rules, and the offline Phase 1 benchmark corpus (Mantine, Primer React, Shoelace, Spectrum WC) are open source. We're keeping static drift checking free forever and monetizing automated multi-model CI evals per repo (not per seat, since DS teams are usually 2–8 engineers).

I'd love brutal technical feedback—especially from folks maintaining Web Components (`custom-elements.json`) or large React monorepos. What edge cases in your prop types, compound components, or token pipelines would break our extractors today?

---

## Technical FAQ Crib Sheet (For HN Comments)

### "Why not just rely on `tsc`? TypeScript already catches bad React props."
Three reasons:
1. **Web Components & HTML templates don't get `tsc` prop validation** (attributes, named `slot="..."`, and custom `@event` bindings silently fail at runtime in browsers).
2. **`tsc` doesn't catch CSS token bypasses** (`color: #dc2626; padding: 20px;` compiles cleanly while silently breaking theming and dark mode).
3. **`tsc` doesn't check `AGENTS.md` / `DESIGN.md` prose or fenced code blocks** for code-to-context drift before an agent ever generates code.

We still run `tsc` as our Compilation Gate (`0.20` weight) for TSX outputs—we just layer AST + parse5 + PostCSS contract checks on top so both React and Web Components get uniform, rule-indexed diagnostics.

### "How is this different from Storybook MCP (`@storybook/addon-mcp`) or `@google/design.md`?"
- **`@google/design.md`** validates a standalone `DESIGN.md` file (YAML syntax, contrast, internal links), without comparing it against your actual component source code or compiled manifests.
- **`@storybook/addon-mcp`** helps a local agent query Storybook docs while a dev server is running, primarily for React. It isn't a CI drift gate or a deterministic behavioral grader.
- **`ds-linter`** compares source-of-truth code/manifests against your agent context files in CI and deterministically grades generated code against `ComponentContract`. They complement each other well.

### "Won't behavioral evals be flaky across LLM runs?"
Yes—LLMs are stochastic, which is why we separate CI into two layers:
1. **Static drift (`ds-lint check`):** 100% deterministic, fast (milliseconds), blocking by default (`fail-on-drift: true`).
2. **Behavioral evals (`ds-lint eval`):** Advisory by default (`fail-on-regression: false` until calibrated), scoped only to PR-touched components, and cached by `(contractHash, contextHash, model)`. Even when the model output varies, the *grader* is 100% deterministic—so you never wonder whether a score dropped because the model hallucinated or because a judge prompt felt moody.

### "How do you avoid false positives on CSS `px` values and HTML attributes?"
- Standard HTML attributes (`id`, `class`, `style`, `title`, `tabIndex`, `role`, etc.), all `aria-*` and `data-*` attributes, and React `key`/`ref` are explicitly exempt from `behavioral/hallucinated-prop`.
- Standard DOM events (`onClick`, `onChange`, `click`, `input`, etc.) are exempt from `behavioral/invalid-slot-or-event`.
- CSS values using `var(--...)`, `0`, `0px`, and `1px` (hairline borders) are exempt from `behavioral/raw-style-bypass`.
- When a repo has no design tokens ingested in its `ComponentContract`, `behavioral/raw-style-bypass` doesn't penalize raw CSS unnecessarily.
