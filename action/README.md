# DS-Linter Agent-Readiness Gate (GitHub Action)

Run deterministic **code-to-context drift checks** and **scoped behavioral evals** on every pull request — directly inside your own GitHub Actions runner.

- **Zero code exfiltration:** All AST extraction, `tsc` compilation, token checks, and `ComponentContract` grading execute inside your own CI runner.
- **Smart PR scoping:** Only evaluates components touched in the PR (`mode: scoped`) to keep CI fast and LLM token spend low.
- **Deterministic grading (no LLM-as-a-judge):** Every failure maps to a canonical `behavioral/*` or `drift/*` rule.
- **Sticky PR report + one-click patch:** Upserts a single PR comment with Static Drift, Behavioral Compliance deltas, top hallucinations, and a collapsible `AGENTS.md` unified diff.
- **Hash-based caching:** Cache `(ComponentContract hash + context hash + model)` entries across runs using `actions/cache`.

---

## Quick Start

Create `.github/workflows/ds-lint.yml` in your design system repository:

```yaml
name: DS-Linter Agent-Readiness Gate

on:
  pull_request:
    paths:
      - 'src/**'
      - 'packages/**'
      - 'custom-elements.json'
      - 'tokens/**'
      - 'AGENTS.md'
      - 'DESIGN.md'
      - 'ds-lint.config.json'

permissions:
  contents: read
  pull-requests: write

jobs:
  agent-readiness:
    name: Agent-Readiness Gate
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          # Full history (or at least base branch ref) is needed for PR diff scoping
          fetch-depth: 0

      - name: Cache DS-Linter behavioral eval results
        uses: actions/cache@v4
        with:
          path: .ds-lint-cache
          key: ds-lint-cache-${{ runner.os }}-${{ hashFiles('**/custom-elements.json', 'AGENTS.md', 'DESIGN.md', 'ds-lint.config.json') }}
          restore-keys: |
            ds-lint-cache-${{ runner.os }}-

      - name: Run DS-Linter Agent-Readiness Gate
        id: ds-lint
        uses: schmalaa/ds-linter/action@v1
        env:
          # Bring Your Own Key (BYOK): configure any subset of providers
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
        with:
          mode: scoped
          fail-on-drift: 'true'
          fail-on-regression: 'false'
          pass-threshold: '90'
          cache-dir: '.ds-lint-cache'
          post-comment: 'true'
          github-token: ${{ secrets.GITHUB_TOKEN }}
          # Optional: upload historical runs to your ds-linter dashboard
          # upload-url: 'https://your-dashboard.vercel.app'
          # upload-token: ${{ secrets.DS_LINT_DASHBOARD_TOKEN }}

      - name: Print Gate Summary
        if: always()
        run: |
          echo "Context Health Score: ${{ steps.ds-lint.outputs.health-score }}"
          echo "Behavioral Compliance: ${{ steps.ds-lint.outputs.compliance-score }}"
          echo "Drift Errors: ${{ steps.ds-lint.outputs.drift-errors }}"
          echo "Scoped Components: ${{ steps.ds-lint.outputs.scoped-components }}"
```

---

## Static-Drift-Only / Dry-Run Mode (No LLM Keys Required)

To enforce deterministic static drift checks (`drift/hallucination-trap`, `drift/blind-spot`, `drift/invalid-code-example`, `drift/context-bloat`) and preview scoped eval tasks without calling any external LLM APIs:

```yaml
- name: Run DS-Linter (Dry Run)
  uses: schmalaa/ds-linter/action@v1
  with:
    dry-run: 'true'
    fail-on-drift: 'true'
    post-comment: 'true'
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

---

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `mode` | `'scoped'` | Evaluation scoping mode: `'scoped'` (PR-affected components only) or `'full'` (all contract components). |
| `working-directory` | `'.'` | Target design system directory relative to repository root. |
| `config` | `''` | Optional explicit path to `ds-lint.config.json`. |
| `base-ref` | `''` | Base git ref for diff analysis. Automatically defaults to `origin/$GITHUB_BASE_REF` on pull requests. |
| `dry-run` | `'false'` | When `'true'`, runs static drift checks and scoped planning without calling LLM APIs. |
| `fail-on-drift` | `'true'` | When `'true'`, fails the workflow if static drift errors are found. |
| `fail-on-regression` | `'false'` | When `'true'`, fails the workflow if behavioral compliance regresses (advisory warning by default). |
| `pass-threshold` | `'90'` | Minimum `0–100` Behavioral Compliance Score required for a task to count as passing. |
| `cache-dir` | `'.ds-lint-cache'` | Directory for hash-keyed behavioral eval caching (pair with `actions/cache`). |
| `post-comment` | `'true'` | Upserts a sticky PR comment (`<!-- ds-lint:pr-report -->`) with full results and suggested `AGENTS.md` patch. |
| `github-token` | `${{ github.token }}` | GitHub token used for PR comment upsertion (requires `pull-requests: write`). |
| `cli-package` | `'@ds-linter/cli'` | NPM package specifier executed via `npx` when no local `ds-lint` binary is installed. |
| `upload-url` | `''` | Optional dashboard URL to upload evaluation runs (`POST /api/runs`). |
| `upload-token` | `''` | Optional Bearer token for authenticating dashboard uploads (passed via `DS_LINT_DASHBOARD_TOKEN`). |

---

## Outputs

| Output | Description |
| :--- | :--- |
| `health-score` | `0–100` static **Context Health Score**. |
| `compliance-score` | `0–100` **Behavioral Compliance Score** (empty if behavioral evals were skipped). |
| `drift-errors` | Number of static drift errors found. |
| `scoped-components` | Comma-separated list of components targeted by this run. |
| `report-path` | Path to the JSON report artifact written on the runner. |

---

## Security & Privacy Notes

- **Runner-local execution:** This composite action runs directly on your GitHub-hosted or self-hosted runner. Source files, TypeScript types, and `ComponentContract` artifacts are never uploaded to a third-party cloud service.
- **BYOK model keys:** Provide only the provider API keys you want evaluated (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`) via GitHub Actions repository or environment secrets.
- **Fork PRs:** GitHub does not expose repository secrets to workflows triggered from external forks on `pull_request`. When no provider API keys are present, `ds-lint eval` degrades gracefully to static drift checks.
