# DESIGN.md - `ds-linter` Brand & UI Specification

`ds-linter` uses a single design system across both its public site (`apps/web`) and product workspace (`ds-linter-cloud`). The system moves along one intentional spectrum, **Editorial Clarity to Technical Precision**, using the exact same color tokens, typography, hairline surfaces, and UI primitives while adapting density to the user's task.

---

## 1. Brand Spectrum: Editorial vs. Workbench

| Dimension | Marketing & Docs (`apps/web`) | Product Dashboard (`ds-linter-cloud`) |
| :--- | :--- | :--- |
| **Tone** | Calm, human-crafted, editorial | Crisp, dense, developer workbench |
| **Base Font Size** | `16px` (`1.6` line-height) | `14px` (`1.5` line-height) |
| **Surfaces** | Paper (`#fafaf9`) + White (`#ffffff`) cards | Stone sidebar (`#f5f5f4`) + Paper canvas + White panels |
| **Code & Diffs** | Light framed `.artifact-box` previews | High-contrast ink `.terminal-well` (`#111827`) & diff views |
| **Data Density** | Generous section spacing (`64px` vertical) | Compact tabular KPIs, monospace git chips, hairlines |

### Non-Negotiable Visual & Copy Guardrails

1. **Warm Light Editorial Palette Only:** Never use dark cyber-SaaS backgrounds (`#0b0f17`), glowing borders, multi-stop neon gradients, or heavy drop-shadow stacks.
2. **One Signature Brand Accent:** Editorial cobalt (`#2563eb`) powers the brand mark, primary buttons, active tabs, focus rings, and featured borders.
3. **Semantic Color Restraint:** Green (`#15803d`), amber (`#b45309`), and red (`#b91c1c`) appear strictly on real scores, grades, diffs, and lint findings.
4. **Human Copy Rules:**
   - **Zero em-dashes** in UI or marketing copy. Use commas, periods, colons, or parentheses.
   - **No ALL-CAPS marketing eyebrows** on editorial sections. Small uppercase column headers (`11px`, `0.04em` tracking) are reserved strictly for dense dashboard table headers and sidebar group labels.
   - Say AI **misuses** components or tokens (never that AI "breaks" the design system).

---

## 2. Design Tokens (`brand.css`)

Both `apps/web/brand.css` (canonical source) and `ds-linter-cloud/public/brand.css` (mirrored static asset) expose the same CSS custom properties.

### Surface & Hairline Tokens

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--ds-bg` | `#fafaf9` | Primary page & workspace canvas (warm stone paper) |
| `--ds-bg-subtle` | `#f5f5f4` | Recessed surfaces: dashboard sidebar, table headers, inline `code` |
| `--ds-surface` | `#ffffff` | Cards, panels, modals, inputs, and interactive ghost buttons |
| `--ds-border` | `#e7e5e4` | Standard `1px solid` structural hairline |
| `--ds-border-strong` | `#d6d3d1` | Form controls, ghost buttons, and interactive containers |

### Ink & Brand Accent Tokens

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--ds-ink` | `#111827` | Primary headings, body copy, and KPI numerals |
| `--ds-ink-muted` | `#57534e` | Supporting body text, descriptions, and inactive nav items |
| `--ds-ink-dim` | `#78716c` | Footnotes, timestamps, prompts (`$`), and chart axis ticks |
| `--ds-accent` | `#2563eb` | Brand mark, primary CTA fill, active tab bar, Docs Health line |
| `--ds-accent-hover` | `#1d4ed8` | Primary CTA hover fill and active accent text |
| `--ds-accent-soft` | `#eff6ff` | Selected row/repo wash, step pills, and subtle accent badges |
| `--ds-accent-border` | `#bfdbfe` | Border hairline for `--ds-accent-soft` pills and banners |

### Semantic & Terminal Tokens

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--ds-good` / `--ds-good-bg` / `--ds-good-border` | `#15803d` / `#f0fdf4` / `#bbf7d0` | Passing scores (`>= 90`, Grade A), positive deltas, added tokens |
| `--ds-warn` / `--ds-warn-bg` / `--ds-warn-border` | `#b45309` / `#fffbeb` / `#fde68a` | Warning diagnostics and Grade C (`70-79`) |
| `--ds-bad` / `--ds-bad-bg` / `--ds-bad-border` | `#b91c1c` / `#fef2f2` / `#fecaca` | Lint errors, hallucinated props, Grade D/F (`< 70`), negative deltas |
| `--ds-terminal-bg` / `--ds-terminal-border` | `#111827` / `#1f2937` | High-contrast code, YAML, token, and unified diff wells in dashboard |
| `--ds-terminal-ink` / `--ds-terminal-dim` | `#f3f4f6` / `#9ca3af` | Primary monospace text and comments inside `.terminal-well` |

### Typography, Radii & Elevation

- **Sans (`--ds-font-sans`):** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **Mono (`--ds-font-mono`):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Tabular Metrics (`.tabular`):** `font-variant-numeric: tabular-nums` is applied to every score, percentage, delta, table cell numeral, and commit hash so columns align cleanly.
- **Corner Radii:** `--ds-radius: 10px` (cards & panels), `--ds-radius-sm: 7px` (buttons, inputs, terminal wells), `--ds-radius-xs: 5px` (inline `code` and `.tech-chip`).
- **Elevation:** Prefer `1px solid` hairlines over shadows. Reserve `--ds-shadow-pop` (`0 12px 32px rgba(17, 24, 39, 0.1)`) strictly for floating popovers, tooltips, and modal dialogs.

---

## 3. Reusable Component Primitives

1. **Brand Lockup (`.brand`, `.brand-tag`):**
   - A `10px x 10px` (`border-radius: 3px`) solid `--ds-accent` square rendered via `.brand::before`, paired with `ds-linter` in `JetBrains Mono` (`600` weight, `-0.02em` tracking).
   - Product sub-surfaces append `<span class="brand-tag">console</span>` or `<span class="brand-tag">design</span>` rather than inventing separate logos.
2. **Buttons (`.btn`, `.btn-primary`, `.btn-ghost`, `.btn-sm`, `.btn-xs`, `.btn-block`):**
   - `.btn-primary`: Solid `--ds-accent` fill with crisp white label.
   - `.btn-ghost`: `--ds-surface` fill with `1px solid var(--ds-border-strong)`, shifting border and text to `--ds-accent` on hover.
   - `.btn-xs`: Compact monospace-friendly utility action for `Copy`, `Reveal`, and `Rotate` controls.
3. **Status Pills vs. Technical Chips:**
   - **Status & Grade Pills (`.pill`, `.grade-pill`, `.score-pill`):** `border-radius: 999px` with `1px` semantic border (`grade-a` green, `grade-b` cobalt, `grade-c` amber, `grade-d`/`grade-f` red). Used for human-readable grades, step numbers, and plan tiers.
   - **Technical Metadata Chips (`.tech-chip`):** `border-radius: 5px`, monospace `JetBrains Mono`, `--ds-bg-subtle` fill, and `1px solid var(--ds-border)`. Used in the dashboard for Git branches, `7-char` commit SHAs, framework tags (`react`, `web-components`), and rule IDs (`behavioral/hallucinated-prop`).
4. **Panels & KPI Tiles (`.panel`, `.stat-tile`, `.kpi-card`):**
   - White surface (`--ds-surface`) with `1px solid var(--ds-border)` hairline.
   - In the dashboard, `.kpi-card` uses monospace tabular numerals (`1.6rem`, `700` weight) paired with a semantic `.grade-pill` and subtle top metadata label.
5. **Code Artifacts & Terminal Wells (`.artifact-box`, `.cmd-pill`, `.terminal-well`, `.diff-viewer`):**
   - `.artifact-box`: Light editorial window frame (header bar + body + command footer) for scannable conceptual previews on the homepage.
   - `.terminal-well` & `.diff-viewer`: Deep ink (`#111827`) monospace wells for copy-pasteable CI YAML, secret tokens, CLI commands, and unified `AGENTS.md` patches in the dashboard.
6. **Data Tables & Interactive Hints (`.table-wrap`, `.data-table`, `.inline-hint`, `.hint-badge`):**
   - Recessed `--ds-bg-subtle` header row, `1px` row dividers, tabular numbers, and `?` hint badges (`.hint-badge`) that explain scoring and columns in plain English.

---

## 4. Living Reference & Sync Workflow

- **Live Reference Sheet:** `apps/web/design.html` (`http://localhost:4173/design.html` via `npm run web:dev`) renders every token swatch, typography specimen, editorial card, and dashboard workbench primitive side by side.
- **Keeping `brand.css` in Sync:** Whenever `apps/web/brand.css` changes, copy the exact file to `../ds-linter-cloud/public/brand.css` so both standalone deployments share identical primitives.
