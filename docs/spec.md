# DS-Linter Architecture & Scoring Specification (v1.0.0)

This specification documents the canonical `ComponentContract` schema, the 5 deterministic grading rules, and the exact `0–100` scoring formulas implemented in `@ds-linter/core`.

---

## 1. Canonical `ComponentContract` JSON Schema (`1.0.0`)

All source ingestors (`custom-elements.json`, TypeScript/React, W3C DTCG JSON, CSS custom properties) normalize into a single `ComponentContract` document (`packages/core/src/schema/component-contract.ts`).

You can export the live JSON Schema at any time via:

```bash
node packages/cli/dist/index.js schema
```

### Top-Level Structure

| Field | Type | Description |
| :--- | :--- | :--- |
| `schemaVersion` | `"1.0.0"` | Contract schema version |
| `designSystem` | `object` | `{ name, version?, packageName?, framework, repository?, generatedAt? }` |
| `components` | `ComponentDefinition[]` | Normalized React & Web Components public APIs (`props`, `slots`, `events`, `cssParts`, `cssProperties`, `subcomponents`) |
| `tokens` | `DesignToken[]` | Normalized design tokens (`name`, `cssVariable?`, `category`, `value`, `deprecated?`) |
| `metadata` | `object?` | Provenance of ingested source files (`sources[]`) |

### Deterministic Contract Hashing

`computeContractHash(contract)` computes a canonical SHA-256 hash over semantic fields (excluding `generatedAt` and independent of key/array order) to power CI/eval caching.

---

## 2. The 5 Deterministic Grading Rules

Evaluated deterministically in `packages/core/src/rules/validators.ts` against `ComponentContract`:

| # | Rule ID | Default Severity | What It Catches |
| :- | :--- | :--- | :--- |
| 1 | `behavioral/hallucinated-prop` | `error` | Using any prop or HTML attribute not declared on the component (standard HTML/ARIA/`data-*`/React `key`/`ref` attributes are exempt). |
| 2 | `behavioral/invalid-enum-value` | `error` | Passing a literal value outside the allowed union/enum values (e.g. `scale="lg"` when contract allows `'s' \| 'm' \| 'l'`). |
| 3 | `behavioral/missing-required-prop` | `error` | Rendering a component without one or more `required: true` props. |
| 4 | `behavioral/invalid-slot-or-event` | `error` | Binding a named `slot="..."` or custom component event not declared in `slots` / `events`. |
| 5 | `behavioral/raw-style-bypass` | `warning` | Hardcoding raw hex/rgb/hsl colors or arbitrary pixel values (`px`, excluding `0px`/`1px`) where design system tokens exist. |

*(Plus `behavioral/typecheck-error` when `tsc` compilation fails on generated TSX/TS code, and 4 `drift/*` rules for static `AGENTS.md` / `DESIGN.md` linting.)*

---

## 3. Exact `0–100` Scoring Formulas

### Context Health Score (`computeContextHealthScore`)

Used by `ds-lint check` to grade agent context files (`AGENTS.md`, `DESIGN.md`, skill files):

$$\text{ContextHealthScore} = \text{round}\big(0.50 \cdot \text{Accuracy} + 0.35 \cdot \text{Coverage} + 0.15 \cdot \text{Conciseness}\big)$$

- **Accuracy (50%):** $100 \times \left(1 - \frac{E_{\text{trap}}}{\max(R,\ E_{\text{trap}},\ 1)}\right)$, where $R$ is total documented references/code-block bindings inspected and $E_{\text{trap}}$ is hallucination traps + invalid code example errors.
- **Coverage (35%):** $100 \times \frac{S_{\text{covered}}}{S_{\text{total}}}$ across public non-deprecated components and required props.
- **Conciseness (15%):** `100` up to `softLimit` (`4,000` tokens), linear decay to `0` at `hardLimit` (`12,000` tokens).

### Behavioral Compliance Score (`computeTaskComplianceScore`)

Used by the benchmark and PR eval harness to grade coding agent outputs:

$$\text{BehavioralComplianceScore} = \text{round}\left(\frac{\sum w_i \cdot s_i}{\sum w_i}\right)$$

- **Compilation Gate (`w = 0.20`):** `100` if `tsc`/syntax passes, `0` if it fails. If typechecking is skipped (`null`), weights renormalize cleanly over API Adherence and Token Discipline.
- **API Adherence (`w = 0.60`):** $100 \times \left(1 - \frac{E_{\text{api}}}{\max(U,\ E_{\text{api}},\ 1)}\right)$ across inspected component usages/bindings $U$ and Rules 1–4 error count $E_{\text{api}}$. Scores `0` if the model bypassed the design system completely (`0` recognized components) on a task requiring it.
- **Token Discipline (`w = 0.20`):** $100 \times \left(1 - \frac{E_{\text{style}}}{\max(D,\ E_{\text{style}},\ 1)}\right)$ across style declarations $D$ and Rule 5 raw-style bypass count $E_{\text{style}}$.

### Letter Grades

`A`: 90–100 · `B`: 80–89 · `C`: 70–79 · `D`: 60–69 · `F`: 0–59
