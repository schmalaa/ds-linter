# DS-Linter — Design Systems & Token Fidelity Guide

> Protect your visual language, semantic tokens, and component anatomy when engineers use AI coding assistants.

---

## Why Designers Care
AI coding tools optimize for "looks plausible in isolation"—not for your brand, accessibility, or theming system. Every time an AI writes `style={{ color: "#ff0000", padding: "24px" }}` instead of `var(--color-danger)` and `var(--space-lg)`, your dark mode, high-contrast themes, and density scales quietly fracture.

## What DS-Linter Enforces Automatically on Every PR
1. **Token Discipline (`behavioral/raw-style-bypass`)**
   - Catches raw hex/rgb/hsl colors and arbitrary pixel spacing/radii wherever your design system provides tokens.
   - Exempts `0px` and `1px` hairline borders and already-tokenized `var(--...)` values so designers aren't flooded with noise.
2. **Approved Variants & Scale (`behavioral/invalid-enum-value`)**
   - Blocks invented values like `size="xl"` or `variant="ghost"` when your system defines `'s' | 'm' | 'l'` or `'primary' | 'danger'`.
3. **Component Anatomy & Accessibility (`behavioral/missing-required-prop`, `behavioral/invalid-slot-or-event`)**
   - Catches missing required props (such as accessible labels or close handlers) and hallucinated slots (`slot="startIcon"` instead of `slot="prefix"`).
4. **Zero-Maintenance `DESIGN.md` / `AGENTS.md` Sync (`ds-lint compile`)**
   - Automatically updates component props, variants, slots, and token tables inside managed markers (`<!-- ds-lint:start -->`) while leaving your handwritten usage guidelines and anti-patterns completely untouched.

## One Shared Metric: `Agent-Ready: 94/100`
- **Context Health Score (`0–100`):** `50%` Accuracy + `35%` Coverage + `15%` Conciseness.
- **Behavioral Compliance Score (`0–100`):** `20%` Build Gate + `60%` API Adherence + `20%` Token Discipline.
- Embed a live SVG badge in your component library's README with one command:
  ```bash
  npx @ds-linter/cli badge --out agent-readiness-badge.svg
  ```

---
**Repository & Docs:** https://github.com/schmalaa/ds-linter
