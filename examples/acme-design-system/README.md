# `@acme/design-system` (DS-Linter Example)

A minimal, runnable mixed **React + Web Components** design system used to dogfood `ds-linter` locally and in CI (`.github/workflows/dogfood-action.yml`).

## What's Included

- **`custom-elements.json`** — Custom Elements Manifest defining `<acme-button>` and `<acme-badge>` (attributes, slots, events, CSS parts, and CSS custom properties).
- **`src/components/Button.tsx`** — React `Button` component with typed `ButtonProps` (`label`, `variant`, `scale`, `disabled`, `onClick`).
- **`styles/tokens.css`** — Semantic CSS custom properties (`--acme-color-primary`, `--acme-color-danger`, `--acme-space-md`, `--acme-space-lg`).
- **`ds-lint.config.json`** — Mixed-framework `ds-linter` configuration with token budgets.
- **`AGENTS.md`** — Human authoring rules paired with an auto-compiled `<!-- ds-lint:start -->` managed API reference block.

## Run DS-Linter Locally

From the monorepo root (after `npm run build`):

```bash
# 1. Verify zero static code-to-context drift (100/100 Grade A)
node packages/cli/dist/index.js check --dir examples/acme-design-system --strict

# 2. Run offline behavioral evaluation across all components
node packages/cli/dist/index.js eval --dir examples/acme-design-system --dry-run --mode full

# 3. Re-compile the managed AGENTS.md block after changing any component or token
node packages/cli/dist/index.js compile --dir examples/acme-design-system
```
