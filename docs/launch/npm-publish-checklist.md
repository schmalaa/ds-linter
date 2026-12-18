# Phase 4 Release & npm Publish Checklist

End-to-end release runbook for publishing `@ds-linter/core`, `@ds-linter/eval`, and `@ds-linter/cli` to npm, tagging the GitHub Action (`v1`), deploying `apps/web`, and smoke-testing a fresh consumer repository.

> **Prerequisites:** Node.js `>= 22.0.0`, clean `git status` on `main`, npm org `@ds-linter` publish permissions with 2FA enabled, and GitHub release permissions on `schmalaa/ds-linter`.

---

## 1. Pre-Release Package Hygiene

Before publishing any workspace package, verify metadata and replace workspace wildcard dependencies:

- [ ] **Choose release version** (e.g. `0.1.0` for initial public release or `1.0.0` once API is frozen) and bump `"version"` identically across:
  - `packages/core/package.json`
  - `packages/eval/package.json`
  - `packages/cli/package.json`
- [ ] **Replace `"*"` workspace dependencies with explicit semver ranges** (critical: `npm publish` does not rewrite `"*"` automatically the way `pnpm`/`yarn` workspace protocols do):
  - `packages/eval/package.json`: `"@ds-linter/core": "^0.1.0"` (matching release version)
  - `packages/cli/package.json`: `"@ds-linter/core": "^0.1.0"`, `"@ds-linter/eval": "^0.1.0"`
- [ ] **Verify required npm metadata** in all 3 `packages/*/package.json` files:
  - `"license": "MIT"` (matching root `LICENSE`)
  - `"publishConfig": { "access": "public" }`
  - `"engines": { "node": ">=22.0.0" }`
  - `"repository": { "type": "git", "url": "https://github.com/schmalaa/ds-linter.git", "directory": "packages/<pkg>" }`
  - `"homepage": "https://github.com/schmalaa/ds-linter#readme"`
  - `"bugs": { "url": "https://github.com/schmalaa/ds-linter/issues" }`
  - `"files": ["dist"]` (confirm `README.md` / `LICENSE` are included if desired)
- [ ] **Verify CLI binary entrypoint:**
  - `packages/cli/package.json` has `"bin": { "ds-lint": "./dist/index.js" }`
  - First line of `packages/cli/src/index.ts` (and compiled `packages/cli/dist/index.js`) is `#!/usr/bin/env node`

---

## 2. Full Local Build, Lint, Test & Tarball Audit

Run from the repository root and confirm every single command exits `0`:

```bash
npm run clean
npm run build
npm run typecheck
npm run lint
npm test
```

Inspect exact tarball contents before touching the registry (ensure zero `__tests__`, fixtures, `.env`, or source secrets leak into published tarballs):

```bash
npm pack --dry-run --workspace=@ds-linter/core
npm pack --dry-run --workspace=@ds-linter/eval
npm pack --dry-run --workspace=@ds-linter/cli
```

- [ ] Confirm `@ds-linter/core` tarball contains only `dist/` (no `__tests__` if excluded, valid `.js` + `.d.ts` files).
- [ ] Confirm `@ds-linter/eval` tarball contains only `dist/` and declares pinned `@ds-linter/core`.
- [ ] Confirm `@ds-linter/cli` tarball contains `dist/index.js` with `#!/usr/bin/env node` and declares pinned `@ds-linter/core` + `@ds-linter/eval`.

---

## 3. Publish Packages to npm (Strict Dependency Order)

Verify your npm auth session first:

```bash
npm whoami
```

Publish strictly in topological order so each downstream package resolves cleanly on the registry:

### Step 3.1 — Publish `@ds-linter/core`

```bash
npm publish --workspace=@ds-linter/core --access public
npm view @ds-linter/core version dist-tags
```

### Step 3.2 — Publish `@ds-linter/eval`

```bash
npm publish --workspace=@ds-linter/eval --access public
npm view @ds-linter/eval version dependencies
```

### Step 3.3 — Publish `@ds-linter/cli`

```bash
npm publish --workspace=@ds-linter/cli --access public
npm view @ds-linter/cli version bin dependencies
```

*(If publishing from GitHub Actions with OIDC trusted publishing, add `--provenance` to each `npm publish` command.)*

- [ ] All 3 packages appear on `https://www.npmjs.com/package/@ds-linter/<pkg>` under `@latest`.

---

## 4. Fresh-Repo End-to-End Smoke Test (`npx @ds-linter/cli`)

Run in an isolated temporary directory completely outside the monorepo (to prove zero monorepo resolution accidents):

```bash
SMOKE_DIR="$(mktemp -d)"
cd "$SMOKE_DIR"
npm init -y

# Create a tiny React + CSS token fixture
mkdir -p src
cat <<'EOF' > src/Button.tsx
export interface ButtonProps {
  variant?: 'primary' | 'danger';
  scale?: 's' | 'm' | 'l';
  label: string;
}
export function Button(_props: ButtonProps) {
  return null;
}
EOF

cat <<'EOF' > src/tokens.css
:root {
  --ds-color-danger-600: #dc2626;
  --ds-space-md: 16px;
}
EOF

# 1. Auto-detect sources & create ds-lint.config.json
npx --yes @ds-linter/cli init

# 2. Compile lean AGENTS.md managed block
npx --yes @ds-linter/cli compile

# 3. Verify static drift check (human + JSON modes)
npx --yes @ds-linter/cli check
npx --yes @ds-linter/cli check --format json

# 4. Verify live schema, rules, and badge generation
npx --yes @ds-linter/cli schema > component-contract.schema.json
npx --yes @ds-linter/cli rules --format json
npx --yes @ds-linter/cli badge --out agent-readiness-badge.svg
```

- [ ] `npx @ds-linter/cli init` auto-detects `src/Button.tsx` and `src/tokens.css` and writes `ds-lint.config.json`.
- [ ] `npx @ds-linter/cli compile` writes `AGENTS.md` with `<!-- ds-lint:start -->` / `<!-- ds-lint:end -->` markers.
- [ ] `npx @ds-linter/cli check` exits `0` with `Context Health Score` printed cleanly.
- [ ] `npx @ds-linter/cli check --format json` outputs valid parseable JSON.
- [ ] `npx @ds-linter/cli badge --out agent-readiness-badge.svg` emits a valid `<svg>` badge file.
- [ ] Clean up `rm -rf "$SMOKE_DIR"`.

---

## 5. Tag & Verify the GitHub Action (`v1`)

`action/action.yml` is a composite action consumed via `uses: schmalaa/ds-linter/action@v1`.

1. Commit release version bumps and tag the exact release + floating major `v1` tag:

```bash
git add -A
git commit -m "chore(release): publish v1.0.0 packages and GitHub Action"
git push origin main

git tag -a v1.0.0 -m "Release v1.0.0"
git tag -fa v1 -m "Update v1 major tag to v1.0.0"
git push origin v1.0.0
git push origin v1 --force
```

2. Create a GitHub Release for `v1.0.0` summarizing the CLI commands, 5 behavioral + 4 drift rules, `ComponentContract` v1.0.0 schema, and Action usage snippet.
3. Smoke-test `uses: schmalaa/ds-linter/action@v1` in a separate test repository pull request:
   - [ ] `dry-run: 'true'` executes cleanly without LLM API keys and posts the sticky PR comment + GitHub Step Summary.
   - [ ] Action outputs (`health-score`, `drift-errors`, `scoped-components`, `report-path`) are populated.
   - [ ] Introducing an intentional stale prop in `AGENTS.md` triggers `fail-on-drift: 'true'` and fails the PR check with exit code `1`.

---

## 6. Deploy `apps/web` (Vercel or Cloudflare Pages)

`apps/web/` is 100% zero-dependency static HTML/CSS/ESM JS (`index.html`, `styles.css`, `app.js`) — no build step required.

### Option A: Vercel

- [ ] Import `schmalaa/ds-linter` in Vercel.
- [ ] Set **Root Directory** to `apps/web`.
- [ ] Set **Framework Preset** to `Other`, **Build Command** to empty (none), **Output Directory** to `.`.
- [ ] Attach custom domain (if configured) and enforce HTTPS.

### Option B: Cloudflare Pages

- [ ] Connect `schmalaa/ds-linter` in Cloudflare Pages.
- [ ] Set **Production Branch** to `main`, **Build Command** to empty, **Build Output Directory** to `apps/web`.
- [ ] Attach custom domain and verify automatic SSL.

### Post-Deploy Web Verification

- [ ] `GET /`, `GET /styles.css`, and `GET /app.js` return `200 OK` with zero console errors.
- [ ] Interactive Hero before/after toggle, 3-stage Architecture explorer, Rules explorer (React + WC), Scoring simulator sliders, Leaderboard filter tabs + inline SVG badges, and **Submit Your OSS Repo & Get a Free Badge** builder all work on desktop and mobile viewports.
- [ ] Clicking **Open Leaderboard Submission on GitHub** opens `https://github.com/schmalaa/ds-linter/issues/new` with a valid, readable JSON submission payload pre-filled.

---

## 7. Post-Publish Rollback & Incident Guardrails

- **Never `npm unpublish` after 72 hours** (or once downstream repos depend on a version). Instead:
  1. Ship a patch release (`0.1.1` / `1.0.1`) in topological order (`core` → `eval` → `cli`).
  2. Mark the broken version with `npm deprecate @ds-linter/cli@<bad> "Broken release; upgrade to <fixed>"`.
  3. Fast-forward the floating `v1` Git tag (`git tag -fa v1 && git push origin v1 --force`) after verifying the patch in CI.
