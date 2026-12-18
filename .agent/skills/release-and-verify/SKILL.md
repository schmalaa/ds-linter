---
name: release-and-verify
description: Fast verification, pre-commit quality gate, and npm/GitHub Action release workflow for ds-linter.
---

# Verify & Release `ds-linter`

## Fast Inner Loop (Minimize Latency & Token Spend)
1. Run only the affected test file first: `npx vitest run <test-file>`.
2. Format/lint only touched files: `npx biome check --write <files>`.

## Full Pre-Commit Quality Gate (Required Before Commit)
```bash
npm run lint:fix
npm run build        # tsc -b
npm run typecheck    # tsc -b --noEmit
npm run lint         # biome check . (0 errors)
npm test             # vitest run (all workspaces)
```

## Publishing Release Checklist
Follow `docs/launch/npm-publish-checklist.md`:
1. Replace `"*"` workspace deps in `packages/eval/package.json` and `packages/cli/package.json` with pinned semver ranges before `npm publish`.
2. Publish in dependency order: `@ds-linter/core` -> `@ds-linter/eval` -> `@ds-linter/cli`.
3. Smoke-test `npx @ds-linter/cli init && npx @ds-linter/cli compile && npx @ds-linter/cli check` in an isolated temp directory.
4. Tag `v1.0.0` and floating `v1` tag for `action/action.yml`.
