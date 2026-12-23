# AGENTS.md — `apps/web` (Promotional & Educational Site)

> Zero-dependency, calm, editorial website (`index.html`, `styles.css`, `app.js`, `server.mjs`) with 1-click PDF + Markdown downloads (`downloads/`) and repeatable PDF generation (`scripts/build-pdfs.mjs`).

## File Map

- `index.html` — Single-scroll semantic HTML5 page with 5 scannable sections: Hero + 3-Panel Visual Flow, How It Works (2-step Prevent + Catch), Proof, Pricing, and Downloads.
- `brand.css` — Canonical shared brand tokens (`--ds-*`) and reusable UI primitives (`.brand`, `.btn`, `.pill`, `.tech-chip`, `.artifact-box`, `.terminal-well`, `.data-table`, `.view-tabs`) mirrored in `../ds-linter-cloud/public/brand.css` and documented in root `DESIGN.md`.
- `styles.css` — Editorial homepage and `/design.html` layout styles layered on top of `brand.css` + `@media print`.
- `design.html` — Living Brand & UI Design Specification reference sheet (`/design.html`).
- `app.js` — Minimal vanilla JS (~70 lines): 1-click copy buttons, `window.print()`, and mobile nav toggle.
- `downloads/` — Direct 1-click downloadable PDFs + Markdown briefs (`ds-linter-executive-brief.{pdf,md}`, `ds-linter-design-guide.{pdf,md}`, `ds-linter-developer-guide.{pdf,md}`, `ds-lint-action.yml`).
- `scripts/build-pdfs.mjs` — Regenerates all 3 PDFs from the `.md` files via headless Chrome/Edge (`npm run web:pdfs`).
- `server.mjs` — Zero-dep Node 22 preview server (`npm run web:dev` -> `http://localhost:4173`).

## Visual & Copy Design System (Do Not Regress)

Users have severe AI fatigue. Every UI and copy change MUST feel human-crafted, restrained, and effortless to scan:

1. **Warm Light Editorial Palette (No Dark Cyber-SaaS):**
   - Page background: `#fafaf9` (warm stone white)
   - Surface / cards: `#ffffff` with `1px solid #e7e5e4` hairlines (no glowing borders or drop-shadow stacks)
   - Primary ink: `#111827` · Secondary ink: `#57534e` · Muted ink: `#78716c`
   - Single signature accent: editorial cobalt `#2563eb` (hover `#1d4ed8`, soft tint `#eff6ff`) for primary CTAs, featured pricing border, inline hint badge, and a whisper-soft hero wash.
   - Semantic accents ONLY where data requires them: muted green `#15803d` (pass/diff add), muted red `#b91c1c` (fail/diff remove), muted amber `#b45309` (warning). No multi-color neon gradients.
2. **Radical Restraint (Simplicity First):**
   - Keep the homepage to **5 focused, scannable sections** (Hero + 3-Panel Flow, How It Works, Proof, Pricing, Downloads). Never add redundant persona grids, 5-row rule encyclopedias, or extra card walls.
   - **No ALL-CAPS section eyebrows** ("OPEN-CORE CLI & DETERMINISTIC CI GATE", "MEASURABLE RESULTS", etc.) — they are a dead giveaway of AI-generated SaaS copy.
   - **No excessive tabs or toggles** on the marketing site; keep core info directly scannable.
3. **Human Copy Rules:**
   - **Zero em-dashes (`—`)** in public-facing copy. Use commas, periods, or parentheses instead.
   - Never say AI *"breaks"* the design system — say AI **misuses** components/tokens and that misuse slips past review.
   - Short, plain-English sentences. Explain jargon inline (e.g. the `quality bar ?` hint popover).
4. **Always Downloadable & Synced:**
   - Whenever you edit a `.md` file in `downloads/`, run `npm run web:pdfs` to keep the `.pdf` versions in sync.
5. **Zero External Dependencies:** No bundler or npm dependencies in `apps/web/`.

## Fast Verification

```bash
node --check apps/web/app.js && node --check apps/web/server.mjs
npx biome check apps/web/app.js apps/web/server.mjs apps/web/styles.css
```
