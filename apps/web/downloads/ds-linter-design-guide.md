# ds-linter: Guide for Designers

How ds-linter keeps AI-generated code faithful to your tokens, variants, and components.

---

## Why this matters to design

AI coding tools are good at producing code that looks reasonable on its own. They aren't good at following your system. When an AI writes `color: #ff0000; padding: 24px` instead of `var(--color-danger)` and `var(--space-lg)`, the screen may look fine today. But dark mode, high-contrast themes, and density settings stop working for that piece of UI, and nobody notices until much later.

Code reviewers rarely catch this. They're checking that the feature works, not that every value comes from your token set.

## What gets checked on every PR

**Tokens instead of raw values**
Hardcoded colors (hex, rgb, hsl) and pixel values for spacing or radius get flagged when your system has a token for them. `0px`, `1px` borders, and anything already using `var(--...)` are ignored so you don't drown in noise.

**Only real variants**
If your button takes `'primary' | 'danger'`, then `variant="ghost"` gets flagged. Same for sizes, tones, and any other fixed set of options.

**Correct component structure**
Missing required props (like an accessible label or a close handler) and slots that don't exist (`slot="startIcon"` when the slot is called `prefix`) both get caught.

**Docs that stay current**
Running `ds-lint compile` updates the component and token tables in your `DESIGN.md` or `AGENTS.md`. It only touches the section between the `<!-- ds-lint:start -->` markers, so anything you wrote by hand stays as is.

## The score

Every repo gets a readiness score out of 100, and you can put a badge on your README:

```bash
npx @ds-linter/cli badge --out agent-readiness-badge.svg
```

The score is a weighted mix of a few things. For docs: accuracy (50%), coverage (35%), and length (15%). For AI output: correct component usage (60%), code that compiles (20%), and token usage (20%).

---

More details: https://github.com/schmalaa/ds-linter
