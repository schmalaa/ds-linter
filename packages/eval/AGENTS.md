# AGENTS.md — `@ds-linter/eval`

> Code extractors (`typescript`, `parse5`, `postcss`), `tsc` syntax gate, PR diff scoping, BYOK multi-model eval runner + SHA-256 cache, and GitHub PR comment/API reporters.

## File Map

- `src/extractors/` — `tsx-extractor.ts` (TSX AST), `html-extractor.ts` (`parse5` + Lit `@event`/`?attr` + `<script>`), `css-extractor.ts` (`postcss`), `index.ts` (`extractCodeFromMarkdown`, `detectCodeLanguage`, `extractCodeUsages`).
- `src/grader/` — `typecheck-gate.ts` (`ts.transpileModule` syntax gate), `code-grader.ts` (`gradeCode` end-to-end pipeline).
- `src/pr/` — `diff-analyzer.ts` (`analyzeChangedFiles`, `getGitChangedFiles`), `prompt-generator.ts` (`SCOPED_PROMPT_VERSION`, `generateScopedPrompts`), `patch-generator.ts` (`generateAgentsPatch`).
- `src/runner/` — `providers.ts` (BYOK Anthropic/Gemini/OpenAI `temperature: 0` + `DeterministicMockEvalProvider`), `cache.ts` (`FileEvalCache`, `MemoryEvalCache`), `eval-runner.ts` (`runScopedBehavioralEval`).
- `src/reporters/` — `pr-comment.ts` (`PR_COMMENT_MARKER`, `renderPrCommentMarkdown`), `github-api.ts` (`listPrChangedFiles`, `upsertPrComment`, `createRemediationPr`).

## Critical Invariants & Pitfalls

1. **Native HTML tag exclusion (`tsx-extractor.ts`, `html-extractor.ts`):** Skip plain lowercase intrinsic tags (`<button>`, `<div>`) from `componentUsages` (while still extracting their inline styles!) so `<button>` cannot collide with React `Button` via case-insensitive matching.
2. **HTML compilation gate (`typecheck-gate.ts`):** Return `passed: null` for `'html'` so `computeTaskComplianceScore` renormalizes weights cleanly (`60/20` -> `75/25`).
3. **Hallucination guardrail heading (`patch-generator.ts`):** `## Hallucination Guardrails` (H2) resets component heading context in `@ds-linter/core`'s `parseContextFile` so injected notes produce `0` false-positive `drift/hallucination-trap` diagnostics.
4. **Security (`diff-analyzer.ts`):** Never use shell interpolation for `git`; use `execFile('git', ...)` and reject refs starting with `-`.
5. **Cache key contract (`cache.ts`):** SHA-256 of `(contractHash, contextHash, modelId, taskId, promptVersion)`; `FileEvalCache` uses atomic temp-file + rename and returns `null` on corrupt JSON.

## Fast Verification

```bash
npx vitest run packages/eval
npx tsc -b packages/eval && npx biome check packages/eval/src
```
