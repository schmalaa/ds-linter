# DS-Linter — Developer Quickstart & Architecture Reference

> Zero LLM-as-a-judge. 100% deterministic TypeScript AST, `parse5` HTML/Lit, and PostCSS token validation.

---

## 60-Second Local Quickstart

```bash
# 1. Auto-detect React/TS, custom-elements.json, DTCG/CSS tokens, and AGENTS.md
npx @ds-linter/cli init

# 2. Check for code-to-context drift & print 0-100 Context Health Score
npx @ds-linter/cli check

# 3. Structured JSON output so local coding agents (Claude Code, Cursor, Antigravity) self-heal docs
npx @ds-linter/cli check --format json

# 4. Sync token-optimized component contracts inside managed markers without touching human prose
npx @ds-linter/cli compile

# 5. Run PR-scoped behavioral evals locally (offline dry-run or BYOK API keys)
npx @ds-linter/cli eval --dry-run --mode scoped

# 6. Generate a README SVG badge
npx @ds-linter/cli badge --out agent-readiness-badge.svg
```

## Supported Source Ingestors (Normalized to `ComponentContract v1.0.0`)
- **Web Components:** Custom Elements Manifest (`custom-elements.json`)
- **React / TypeScript:** Official TypeScript Compiler API (`export function`, `React.FC`, `forwardRef`, `memo`, compound subcomponents, JSDoc)
- **Design Tokens:** W3C DTCG JSON (`$value`, `$type` inheritance, `$root`, aliases) & CSS custom properties (`:root` / `:host`)

## The 5 Canonical Deterministic Grading Rules
1. `behavioral/hallucinated-prop` — Prop or HTML attribute not declared in `ComponentContract`
2. `behavioral/invalid-enum-value` — Literal value outside allowed union/enum literals
3. `behavioral/missing-required-prop` — Omitted `required: true` prop
4. `behavioral/invalid-slot-or-event` — Undeclared named `slot="..."` or custom event listener
5. `behavioral/raw-style-bypass` — Hardcoded color or pixel literal bypassing design tokens

## Static Drift Rules (`ds-lint check`)
- `drift/hallucination-trap` · `drift/blind-spot` · `drift/invalid-code-example` · `drift/context-bloat`

## Programmatic SDK
```ts
import { ingestReactContract } from '@ds-linter/core';
import { gradeCode } from '@ds-linter/eval';

const contract = ingestReactContract(sources, { name: 'Acme UI', framework: 'react' });
const result = gradeCode({ contract, code: generatedTsx, language: 'tsx' });
console.log(result.compliance.score, result.diagnostics);
```

---
**Full Normative Spec:** https://github.com/schmalaa/ds-linter/blob/main/docs/spec.md
