import {
  type ComponentContract,
  type Diagnostic,
  type EvaluateUsageOptions,
  type RuleId,
  type SuiteComplianceSummary,
  type TaskComplianceBreakdown,
  aggregateSuiteComplianceScore,
  computeContractHash,
} from '@ds-linter/core';
import type { CodeLanguage } from '../extractors/index.js';
import { gradeCode } from '../grader/code-grader.js';
import type { EvalTask } from '../index.js';
import {
  type ContextFileInput,
  type EvalCacheStore,
  computeContextHash,
  computeEvalCacheKey,
} from './cache.js';
import type { EvalModelProvider } from './providers.js';

export const DEFAULT_EVAL_PROMPT_VERSION = '1.0.0' as const;
export const DEFAULT_EVAL_CONCURRENCY = 3;
export const DEFAULT_EVAL_PASS_THRESHOLD = 90;
export const DEFAULT_REGRESSION_TOLERANCE = 2;

export interface HallucinationPatternSummary {
  ruleId: RuleId;
  modelId: string;
  component?: string;
  symbol?: string;
  actual?: string;
  expected?: string[];
  suggestion?: string;
  occurrences: number;
  totalTaskRuns: number;
  sampleMessage: string;
}

export interface ModelEvalSummary {
  modelId: string;
  provider: string;
  model: string;
  summary: SuiteComplianceSummary;
  baselineScore?: number;
  scoreDelta?: number;
  cacheHits: number;
  cacheMisses: number;
  diagnostics: Diagnostic[];
}

export interface ScopedEvalTaskRun {
  taskId: string;
  taskTitle: string;
  modelId: string;
  cached: boolean;
  code: string;
  compliance: TaskComplianceBreakdown;
  diagnostics: Diagnostic[];
}

export interface ScopedEvalReport {
  schemaVersion: '1.0.0';
  generatedAt: string;
  designSystem: string;
  contractHash: string;
  contextHash: string;
  promptVersion: string;
  scopedComponents: string[];
  summary: SuiteComplianceSummary;
  baselineScore?: number;
  scoreDelta?: number;
  regressed: boolean;
  cache: { hits: number; misses: number };
  models: ModelEvalSummary[];
  runs: ScopedEvalTaskRun[];
  topHallucinations: HallucinationPatternSummary[];
}

export interface RunScopedEvalInput {
  contract: ComponentContract;
  tasks: readonly EvalTask[];
  providers: readonly EvalModelProvider[];
  contextFiles?: readonly ContextFileInput[];
  scopedComponents?: readonly string[];
  cache?: EvalCacheStore;
  promptVersion?: string;
  concurrency?: number;
  passThreshold?: number;
  baselineScore?: number;
  modelBaselineScores?: Readonly<Record<string, number>>;
  regressionTolerance?: number;
  language?: CodeLanguage | 'auto';
  runTypecheck?: boolean;
  evaluateOptions?: EvaluateUsageOptions;
}

function compareStrings(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Builds the deterministic system prompt sent to model providers by combining
 * framework-specific coding constraints with the supplied design system context files.
 */
export function buildEvalSystemPrompt(
  contract: ComponentContract,
  contextFiles: readonly ContextFileInput[],
): string {
  const { name, framework, packageName } = contract.designSystem;
  let frameworkGuidance: string;

  if (framework === 'react') {
    const pkgHint = packageName ? ` from '${packageName}'` : '';
    frameworkGuidance = [
      `Generate valid, compilable TypeScript React (TSX) code using components from the "${name}" design system${pkgHint}.`,
      'Return only a single TSX code block without extra prose.',
    ].join(' ');
  } else if (framework === 'web-components') {
    frameworkGuidance = [
      `Generate valid HTML using the custom element tags from the "${name}" design system.`,
      'Return only a single HTML code block without extra prose.',
    ].join(' ');
  } else {
    frameworkGuidance = [
      `Generate valid UI code using the "${name}" design system following each component's framework (TSX for React components, HTML for Web Components).`,
      'Return only a single code block without extra prose.',
    ].join(' ');
  }

  const sections: string[] = [
    `You are a senior frontend engineer implementing UI with the "${name}" design system.`,
    frameworkGuidance,
    [
      'Strict rules:',
      '- Use ONLY documented components, props/attributes, allowed enum/union values, slots, and events.',
      '- Provide all required props/attributes on every design system component.',
      '- Use design system CSS custom property tokens (var(--...)) instead of raw hardcoded hex/rgb/hsl colors or arbitrary pixel spacing values.',
    ].join('\n'),
  ];

  if (contextFiles.length > 0) {
    const sortedFiles = [...contextFiles].sort(
      (a, b) => compareStrings(a.path, b.path) || compareStrings(a.content, b.content),
    );
    const contextBody = sortedFiles
      .map((file) => `### File: ${file.path}\n\n${file.content.trim()}`)
      .join('\n\n---\n\n');
    sections.push(`## Design System Context\n\n${contextBody}`);
  }

  return sections.join('\n\n');
}

function buildUserPrompt(task: EvalTask): string {
  if (task.targetComponents && task.targetComponents.length > 0) {
    return `${task.prompt}\n\nTarget components: ${task.targetComponents.join(', ')}`;
  }
  return task.prompt;
}

function deriveScopedComponents(
  contract: ComponentContract,
  tasks: readonly EvalTask[],
  explicitScoped?: readonly string[],
): string[] {
  if (explicitScoped !== undefined) {
    return [...new Set(explicitScoped)];
  }

  const fromTasks: string[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    for (const component of task.targetComponents ?? []) {
      if (!seen.has(component)) {
        seen.add(component);
        fromTasks.push(component);
      }
    }
  }

  if (fromTasks.length > 0) {
    return fromTasks;
  }

  return contract.components.map((component) => component.name);
}

function summarizeTopHallucinations(
  runs: readonly ScopedEvalTaskRun[],
): HallucinationPatternSummary[] {
  const runsByModel = new Map<string, number>();
  for (const run of runs) {
    runsByModel.set(run.modelId, (runsByModel.get(run.modelId) ?? 0) + 1);
  }

  const patterns = new Map<string, HallucinationPatternSummary>();

  for (const run of runs) {
    const totalTaskRuns = runsByModel.get(run.modelId) ?? 0;

    for (const diag of run.diagnostics) {
      const key = [
        run.modelId,
        diag.ruleId,
        diag.component ?? '',
        diag.symbol ?? '',
        diag.actual ?? '',
      ].join('::');

      const existing = patterns.get(key);
      if (existing) {
        existing.occurrences += 1;
        continue;
      }

      const entry: HallucinationPatternSummary = {
        ruleId: diag.ruleId,
        modelId: run.modelId,
        ...(diag.component !== undefined ? { component: diag.component } : {}),
        ...(diag.symbol !== undefined ? { symbol: diag.symbol } : {}),
        ...(diag.actual !== undefined ? { actual: diag.actual } : {}),
        ...(diag.expected !== undefined ? { expected: [...diag.expected] } : {}),
        ...(diag.suggestion !== undefined ? { suggestion: diag.suggestion } : {}),
        occurrences: 1,
        totalTaskRuns,
        sampleMessage: diag.message,
      };
      patterns.set(key, entry);
    }
  }

  return [...patterns.values()].sort(
    (a, b) =>
      b.occurrences - a.occurrences ||
      compareStrings(a.ruleId, b.ruleId) ||
      compareStrings(a.modelId, b.modelId) ||
      compareStrings(a.component ?? '', b.component ?? '') ||
      compareStrings(a.symbol ?? '', b.symbol ?? '') ||
      compareStrings(a.actual ?? '', b.actual ?? ''),
  );
}

interface WorkItem {
  index: number;
  provider: EvalModelProvider;
  task: EvalTask;
}

/**
 * Executes a scoped multi-model behavioral eval suite across `tasks × providers`
 * with deterministic hash-based caching, bounded concurrency, per-model summaries,
 * regression detection, and top hallucination aggregation.
 */
export async function runScopedBehavioralEval(
  input: RunScopedEvalInput,
): Promise<ScopedEvalReport> {
  const contextFiles = input.contextFiles ?? [];
  const promptVersion = input.promptVersion ?? DEFAULT_EVAL_PROMPT_VERSION;
  const passThreshold = input.passThreshold ?? DEFAULT_EVAL_PASS_THRESHOLD;
  const regressionTolerance = input.regressionTolerance ?? DEFAULT_REGRESSION_TOLERANCE;
  const concurrency = Math.max(1, Math.floor(input.concurrency ?? DEFAULT_EVAL_CONCURRENCY));

  const contractHash = computeContractHash(input.contract);
  const contextHash = computeContextHash(contextFiles);
  const scopedComponents = deriveScopedComponents(
    input.contract,
    input.tasks,
    input.scopedComponents,
  );
  const systemPrompt = buildEvalSystemPrompt(input.contract, contextFiles);

  const workItems: WorkItem[] = [];
  for (const provider of input.providers) {
    for (const task of input.tasks) {
      workItems.push({ index: workItems.length, provider, task });
    }
  }

  const orderedRuns: Array<ScopedEvalTaskRun | undefined> = new Array(workItems.length);
  let nextWorkIndex = 0;

  const executeItem = async (item: WorkItem): Promise<ScopedEvalTaskRun> => {
    const { provider, task } = item;
    const cacheKey = computeEvalCacheKey({
      contractHash,
      contextHash,
      modelId: provider.id,
      taskId: task.id,
      promptVersion,
    });

    if (input.cache) {
      const cachedEntry = await input.cache.get(cacheKey);
      if (cachedEntry !== null) {
        return {
          taskId: task.id,
          taskTitle: task.title,
          modelId: provider.id,
          cached: true,
          code: cachedEntry.code,
          compliance: cachedEntry.compliance,
          diagnostics: cachedEntry.diagnostics,
        };
      }
    }

    const userPrompt = buildUserPrompt(task);
    const code = await provider.generate({
      systemPrompt,
      userPrompt,
      task,
      contract: input.contract,
    });

    const graded = gradeCode({
      contract: input.contract,
      code,
      language: input.language ?? 'auto',
      fileName: task.id,
      runTypecheck: input.runTypecheck ?? true,
      requiresDesignSystemUsage: task.requiresDesignSystemUsage ?? true,
      passThreshold,
      evaluateOptions: input.evaluateOptions,
    });

    if (input.cache) {
      await input.cache.set({
        cacheKey,
        cachedAt: new Date().toISOString(),
        modelId: provider.id,
        taskId: task.id,
        code,
        compliance: graded.compliance,
        diagnostics: graded.diagnostics,
      });
    }

    return {
      taskId: task.id,
      taskTitle: task.title,
      modelId: provider.id,
      cached: false,
      code,
      compliance: graded.compliance,
      diagnostics: graded.diagnostics,
    };
  };

  const workerCount = Math.min(concurrency, workItems.length);
  const workers: Promise<void>[] = [];

  for (let worker = 0; worker < workerCount; worker++) {
    workers.push(
      (async () => {
        while (true) {
          const currentIndex = nextWorkIndex;
          nextWorkIndex += 1;
          const item = workItems[currentIndex];
          if (!item) {
            return;
          }
          orderedRuns[item.index] = await executeItem(item);
        }
      })(),
    );
  }

  await Promise.all(workers);

  const runs: ScopedEvalTaskRun[] = orderedRuns.filter(
    (run): run is ScopedEvalTaskRun => run !== undefined,
  );

  const summary = aggregateSuiteComplianceScore(
    runs.map((run) => run.compliance),
    passThreshold,
  );

  const cacheHits = runs.filter((run) => run.cached).length;
  const cacheMisses = runs.length - cacheHits;

  const models: ModelEvalSummary[] = input.providers.map((provider) => {
    const modelRuns = runs.filter((run) => run.modelId === provider.id);
    const modelSummary = aggregateSuiteComplianceScore(
      modelRuns.map((run) => run.compliance),
      passThreshold,
    );
    const modelCacheHits = modelRuns.filter((run) => run.cached).length;
    const modelCacheMisses = modelRuns.length - modelCacheHits;
    const modelBaseline = input.modelBaselineScores?.[provider.id];
    const modelScoreDelta =
      modelBaseline !== undefined
        ? roundTwoDecimals(modelSummary.score - modelBaseline)
        : undefined;

    return {
      modelId: provider.id,
      provider: provider.provider,
      model: provider.model,
      summary: modelSummary,
      ...(modelBaseline !== undefined ? { baselineScore: modelBaseline } : {}),
      ...(modelScoreDelta !== undefined ? { scoreDelta: modelScoreDelta } : {}),
      cacheHits: modelCacheHits,
      cacheMisses: modelCacheMisses,
      diagnostics: modelRuns.flatMap((run) => run.diagnostics),
    };
  });

  const baselineScore = input.baselineScore;
  const scoreDelta =
    baselineScore !== undefined ? roundTwoDecimals(summary.score - baselineScore) : undefined;
  const regressed =
    baselineScore !== undefined && summary.score < baselineScore - regressionTolerance;

  const topHallucinations = summarizeTopHallucinations(runs);

  return {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    designSystem: input.contract.designSystem.name,
    contractHash,
    contextHash,
    promptVersion,
    scopedComponents,
    summary,
    ...(baselineScore !== undefined ? { baselineScore } : {}),
    ...(scoreDelta !== undefined ? { scoreDelta } : {}),
    regressed,
    cache: {
      hits: cacheHits,
      misses: cacheMisses,
    },
    models,
    runs,
    topHallucinations,
  };
}
