# AGENTS.md — `apps/web` (Promotional & Educational Site)

> Zero-dependency static site (`index.html`, `styles.css`, `app.js`, `server.mjs`) tailored for **Business Leaders**, **Designers**, and **Developers**. Deploys directly to Vercel, Cloudflare Pages, or GitHub Pages with no build step.

## File Map

- `index.html` — Semantic HTML5 landing page with ARIA tablists and landmarks.
- `styles.css` — Obsidian dark palette (`#090b10` / `#11151f`), semantic emerald/cyan/amber/rose diagnostic tokens, persona accents, responsive layout.
- `app.js` — Vanilla ES module powering persona lens switcher, hero before/after widget, 3-stage architecture explorer, 5+4 rules explorer (TSX/HTML switcher), workflow tabs, live `0–100` scoring calculator, filterable leaderboard with inline SVG badges, and interactive OSS badge/submission builder.
- `server.mjs` — Zero-dep Node 22 preview server (`npm run web:dev` -> `http://localhost:4173`) with path-traversal protection.

## Critical Invariants & Pitfalls

1. **Stay zero-dependency:** Do not add build tools or npm dependencies to `apps/web/`.
2. **Sync with `@ds-linter/core`:** Scoring simulator math, badge color thresholds (`>=90` `#10b981`, `>=80` `#38bdf8`, `>=70` `#f59e0b`, `<70` `#f43f5e`), rule IDs, and CLI flags (`npx ds-lint badge --out agent-readiness-badge.svg`) must match `packages/core` and `packages/cli`.
3. **Public repo URLs:** External doc/issue links point to `https://github.com/schmalaa/ds-linter` (never relative `../../` links that 404 under `server.mjs`).
4. **Windows sandbox smoke-testing:** Start `server.mjs` and probe HTTP `200` on `/`, `/styles.css`, `/app.js` within the **same** command, then stop it cleanly.

## Fast Verification

```bash
node --check apps/web/app.js && node --check apps/web/server.mjs
npx biome check apps/web/app.js apps/web/server.mjs apps/web/styles.css
```
