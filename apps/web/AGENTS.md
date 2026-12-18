# AGENTS.md — `apps/web` (Promotional & Educational Site)

> Zero-dependency, scannable, toggle-free editorial site (`index.html`, `styles.css`, `app.js`, `server.mjs`) with 1-click downloadable briefs (`downloads/`) and clean `@media print` PDF support.

## File Map

- `index.html` — Single-scroll semantic HTML5 page tailored naturally for **Business Leaders**, **Designers**, and **Developers** (no tab/toggle clutter).
- `styles.css` — Dark obsidian palette + generous typography + dedicated white-paper `@media print` PDF stylesheet.
- `app.js` — Minimal vanilla JS (~70 lines): 1-click copy buttons, `window.print()` PDF button, and mobile menu toggle.
- `downloads/` — Direct 1-click downloadable files: `ds-linter-executive-brief.md`, `ds-linter-design-guide.md`, `ds-linter-developer-guide.md`, `ds-lint-action.yml`.
- `server.mjs` — Zero-dep Node 22 preview server (`npm run web:dev` -> `http://localhost:4173`).

## Design Principles (Do Not Regress)

1. **No excessive tabs or toggles:** Humans scan, they don't click through multi-layer widgets. Keep core information directly visible in one clean vertical flow.
2. **Always downloadable:** Keep `downloads/*` synced with pricing, rule IDs, CLI commands, and `@media print` styling.
3. **Zero external dependencies:** No bundler or npm dependencies in `apps/web/`.

## Fast Verification

```bash
node --check apps/web/app.js && node --check apps/web/server.mjs
npx biome check apps/web/app.js apps/web/server.mjs apps/web/styles.css
```
