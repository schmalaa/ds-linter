# ds-linter: Developer Quickstart

All grading is deterministic. We use the TypeScript compiler API, parse5 for HTML/Lit, and PostCSS for styles. No LLM is involved in scoring.

---

## Quickstart

```bash
# Detect your components, tokens, and docs, then write ds-lint.config.json
npx @ds-linter/cli init

# Compare docs to code and print a 0-100 Context Health Score
npx @ds-linter/cli check

# Same thing as JSON, so a local agent (Claude Code, Cursor, etc.) can fix the docs
npx @ds-linter/cli check --format json

# Regenerate the managed API section of AGENTS.md (your own writing is left alone)
npx @ds-linter/cli compile

# Run behavioral evals for changed components (offline mock, or bring your own keys)
npx @ds-linter/cli eval --dry-run --mode scoped

# Make a README badge
npx @ds-linter/cli badge --out agent-readiness-badge.svg
```

## What it reads

Everything gets normalized into one `ComponentContract` (v1.0.0).

- Web Components: `custom-elements.json`
- React/TypeScript: via the TS compiler API. Handles `export function`, `React.FC`, `forwardRef`, `memo`, compound components, and JSDoc.
- Tokens: W3C DTCG JSON and CSS custom properties on `:root` / `:host`

## Behavioral rules

| Rule | Flags |
| :--- | :--- |
| `behavioral/hallucinated-prop` | A prop or attribute the component doesn't declare |
| `behavioral/invalid-enum-value` | A value outside the allowed set |
| `behavioral/missing-required-prop` | A required prop that wasn't passed |
| `behavioral/invalid-slot-or-event` | A slot name or custom event that doesn't exist |
| `behavioral/raw-style-bypass` | A hardcoded color or pixel value where a token exists |

## Doc drift rules (`ds-lint check`)

`drift/hallucination-trap`, `drift/blind-spot`, `drift/invalid-code-example`, `drift/context-bloat`

## Using it as a library

```ts
import { ingestReactContract } from '@ds-linter/core';
import { gradeCode } from '@ds-linter/eval';

const contract = ingestReactContract(sources, { name: 'Acme UI', framework: 'react' });
const result = gradeCode({ contract, code: generatedTsx, language: 'tsx' });
console.log(result.compliance.score, result.diagnostics);
```

---

Full spec: https://github.com/schmalaa/ds-linter/blob/main/docs/spec.md
