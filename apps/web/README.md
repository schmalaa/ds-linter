# `ds-linter` Promotional & Educational Website (`apps/web`)

Zero-dependency static website built with modern semantic HTML5, modular CSS custom properties, and vanilla ES module JavaScript.

## Local Preview

Requires **Node.js `>=22`** (no `npm install` or build step required):

```bash
node apps/web/server.mjs
```

Open [http://localhost:4173](http://localhost:4173) in your browser.

Optional environment variables:

```bash
PORT=8080 HOST=127.0.0.1 node apps/web/server.mjs
```

## Included Files

- `index.html` — Semantic page structure with all interactive sections and ARIA landmarks.
- `styles.css` — Dark-first obsidian/slate design system with responsive breakpoints and focus states.
- `app.js` — Interactive widgets (Before/After PR diff, 3-stage architecture explorer, 9-rule explorer with React TSX / Web Components HTML switcher, 4 workflow tabs, live Context Health & Behavioral Compliance scoring simulator, and filterable Phase 1 leaderboard).
- `server.mjs` — Tiny zero-dependency Node 22 static file preview server.

## Static Deployment

Because `apps/web` has no build step and zero runtime dependencies, any static host can serve the directory directly:

### Vercel

1. Import the repository in Vercel.
2. Set **Root Directory** to `apps/web`.
3. Set **Framework Preset** to `Other` and leave **Build Command** empty.
4. Set **Output Directory** to `.` and deploy.

Or via CLI:

```bash
npx vercel apps/web --prod
```

### Cloudflare Pages

1. Connect the repository in Cloudflare Pages.
2. Set **Framework preset** to `None`.
3. Leave **Build command** empty and set **Build output directory** to `apps/web`.

Or via Wrangler:

```bash
npx wrangler pages deploy apps/web --project-name ds-linter
```

### GitHub Pages

Publish the `apps/web` directory using the official `actions/upload-pages-artifact` and `actions/deploy-pages` workflow:

```yaml
name: Deploy ds-linter Web
on:
  push:
    branches: [main]
    paths: ['apps/web/**']

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: apps/web
      - id: deployment
        uses: actions/deploy-pages@v4
```
