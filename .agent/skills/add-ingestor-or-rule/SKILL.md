---
name: add-ingestor-or-rule
description: Step-by-step workflow for adding a new ComponentContract ingestor, deterministic grading rule, or static drift rule in ds-linter without breaking domain invariants or introducing false positives.
---

# Add an Ingestor or Deterministic Rule

## Adding a Source Ingestor (`packages/core/src/ingestors/`)
1. Read `packages/core/AGENTS.md` and `packages/core/src/schema/component-contract.ts`.
2. Add the ingestor file in `packages/core/src/ingestors/<name>.ts` outputting `ComponentDefinition[]` / `DesignToken[]` / `ComponentContract` (validated via `parseComponentContract`).
3. Re-export from `packages/core/src/ingestors/index.ts`.
4. Wire source discovery & loading in `packages/cli/src/config.ts` and `packages/cli/src/loader.ts` if CLI-facing.
5. Add unit tests in `packages/core/src/__tests__/ingestors.test.ts` (or a dedicated test file) covering happy paths, deprecated items, malformed inputs, and `computeContractHash` order stability.

## Adding a Deterministic Rule (`packages/core/src/rules/`)
1. Register the rule ID & metadata in `packages/core/src/rules/types.ts` and `packages/core/src/rules/registry.ts` (keep the 5 canonical `behavioral/*` IDs intact!).
2. Implement deterministic evaluation in `validators.ts` (for `behavioral/*`) or `context/drift.ts` (for `drift/*`), returning structured `Diagnostic` fields (`ruleId`, `severity`, `component`, `symbol`, `expected`, `actual`, `suggestion`, `location`).
3. Update `docs/spec.md` and `apps/web/app.js` rules explorer if the rule is user-facing.
4. Add unit tests for **both** violations and false-positive exemptions (native HTML, `aria-*`/`data-*`, `var(--...)`, `0px`/`1px`, prose paragraphs).
5. Run `npm run lint:fix && npm run build && npm run typecheck && npm test`.
