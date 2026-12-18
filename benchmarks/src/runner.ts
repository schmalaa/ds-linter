import { writeFile } from 'node:fs/promises';
import {
  type ComponentContract,
  type ComponentFramework,
  type Diagnostic,
  type RuleId,
  type SuiteComplianceSummary,
  type TaskComplianceBreakdown,
  aggregateSuiteComplianceScore,
  computeContractHash,
} from '@ds-linter/core';
import { type EvalTask, gradeCode } from '@ds-linter/eval';
import {
  BENCHMARK_TASKS,
  type BenchmarkDesignSystem,
  getBenchmarkSystemsWithContracts,
} from './corpus.js';
import { generateLeaderboardJson, generateLeaderboardMarkdown } from './leaderboard.js';
import { type ModelProvider, createProvidersFromEnv } from './providers.js';

export type BenchmarkMode = 'baseline' | 'compiled' | 'both';
export type SingleRunMode = 'baseline' | 'compiled';

/**
 * Deterministic code grader contract injected into the benchmark runner.
 * Matches `@ds-linter/eval`'s `gradeCode` signature for seamless wiring.
 */
export type BenchmarkCodeGrader = (input: {
  contract: ComponentContract;
  code: string;
  language?: 'tsx' | 'html' | 'auto';
  requiresDesignSystemUsage?: boolean;
  passThreshold?: number;
}) => {
  compliance: TaskComplianceBreakdown;
  diagnostics: Diagnostic[];
};

export interface RunBenchmarkOptions {
  designSystems: readonly BenchmarkDesignSystem[];
  tasks?: readonly EvalTask[];
  providers: readonly ModelProvider[];
  mode?: BenchmarkMode;
  /** Defaults to `@ds-linter/eval`'s deterministic `gradeCode`. */
  grader?: BenchmarkCodeGrader;
  passThreshold?: number;
  /** Max concurrent requests per cloud provider (default: 4; local `openai-compatible` stays at 1). */
  concurrency?: number;
  /** Optional pacing delay in milliseconds between requests per worker (useful for free-tier RPM caps). */
  delayMs?: number;
  /** Optional ISO timestamp override for reproducible reports in tests. */
  generatedAt?: string;
  /** Optional progress callback fired after each task run completes. */
  onProgress?: (event: {
    completed: number;
    total: number;
    designSystemId: string;
    mode: SingleRunMode;
    model: string;
    taskId: string;
    score: number;
  }) => void;
}

export interface ViolationSummary {
  ruleId: RuleId;
  count: number;
  sampleComponent?: string;
  sampleSymbol?: string;
  sampleMessage: string;
}

export interface BenchmarkTaskRunResult {
  designSystemId: string;
  designSystemName: string;
  providerId: string;
  model: string;
  taskId: string;
  taskTitle: string;
  mode: SingleRunMode;
  code: string;
  compliance: TaskComplianceBreakdown;
  diagnostics: Diagnostic[];
}

export interface DesignSystemModeMetrics {
  summary: SuiteComplianceSummary;
  topViolations: ViolationSummary[];
  byModel: Record<string, SuiteComplianceSummary>;
}

export interface DesignSystemBenchmarkResult {
  designSystemId: string;
  name: string;
  packageName: string;
  framework: ComponentFramework;
  contractHash: string;
  baseline?: DesignSystemModeMetrics;
  compiled?: DesignSystemModeMetrics;
  scoreDelta?: number;
  passRateDelta?: number;
  topViolations: ViolationSummary[];
}

export interface ModelBenchmarkResult {
  providerId: string;
  name: string;
  model: string;
  baseline?: SuiteComplianceSummary;
  compiled?: SuiteComplianceSummary;
  scoreDelta?: number;
  passRateDelta?: number;
  topViolations: ViolationSummary[];
}

export interface BenchmarkRunReport {
  schemaVersion: '1.0.0';
  generatedAt: string;
  mode: BenchmarkMode;
  passThreshold: number;
  taskCount: number;
  designSystemCount: number;
  modelCount: number;
  overall: {
    baseline?: SuiteComplianceSummary;
    compiled?: SuiteComplianceSummary;
    scoreDelta?: number;
    passRateDelta?: number;
    topViolations: ViolationSummary[];
  };
  designSystems: DesignSystemBenchmarkResult[];
  models: ModelBenchmarkResult[];
  results: BenchmarkTaskRunResult[];
}

export interface CliFlags {
  dryRun: boolean;
  mode: BenchmarkMode;
  systems?: string[];
  tasks?: string[];
  format: 'markdown' | 'json';
  out?: string;
  passThreshold: number;
  concurrency?: number;
  delayMs?: number;
  help: boolean;
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Builds deterministic system & user prompts for a given design system, task, and mode.
 */
export function buildBenchmarkPrompts(
  system: BenchmarkDesignSystem,
  task: EvalTask,
  mode: SingleRunMode,
): { systemPrompt: string; userPrompt: string } {
  const languageLabel =
    system.framework === 'web-components' ? 'HTML with custom elements' : 'React TypeScript (TSX)';

  const defaultBaselineContext = [
    `You are generating UI code using the ${system.name} (${system.packageName}) design system.`,
    `Output only valid ${languageLabel} code without prose explanations.`,
  ].join('\n');

  const defaultCompiledContext = [
    `# AGENTS.md — ${system.name} (${system.packageName})`,
    '[COMPILED_CONTRACT]',
    `Strictly adhere to the ${system.name} component props, enum values, required props, slots, events, and CSS design tokens.`,
    `Output only valid ${languageLabel} code without prose explanations.`,
  ].join('\n');

  const contextBlock =
    mode === 'compiled'
      ? (system.contextSnippets?.compiled ?? defaultCompiledContext)
      : (system.contextSnippets?.baseline ?? defaultBaselineContext);

  const systemPrompt = [
    contextBlock,
    `Target framework: ${system.framework} (${languageLabel}).`,
    'Return only the code snippet with no surrounding explanation.',
  ].join('\n\n');

  const userPrompt = [
    `Design System: ${system.name} (${system.packageName})`,
    `Task (${task.id}): ${task.title}`,
    task.prompt,
  ].join('\n');

  return { systemPrompt, userPrompt };
}

/**
 * Aggregates diagnostics into a deterministic, count-sorted list of top recurring violations.
 */
export function aggregateTopViolations(
  diagnostics: readonly Diagnostic[],
  limit = 5,
): ViolationSummary[] {
  const byRule = new Map<
    RuleId,
    {
      count: number;
      symbolCounts: Map<string, { count: number; diag: Diagnostic }>;
    }
  >();

  for (const diag of diagnostics) {
    let bucket = byRule.get(diag.ruleId);
    if (!bucket) {
      bucket = { count: 0, symbolCounts: new Map() };
      byRule.set(diag.ruleId, bucket);
    }
    bucket.count += 1;

    const sampleKey = `${diag.component ?? ''}::${diag.symbol ?? ''}`;
    const existingSample = bucket.symbolCounts.get(sampleKey);
    if (existingSample) {
      existingSample.count += 1;
    } else {
      bucket.symbolCounts.set(sampleKey, { count: 1, diag });
    }
  }

  const summaries: ViolationSummary[] = [];
  for (const [ruleId, bucket] of byRule.entries()) {
    const sortedSamples = [...bucket.symbolCounts.entries()].sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return a[0].localeCompare(b[0]);
    });
    const topSample = sortedSamples[0]?.[1].diag;
    summaries.push({
      ruleId,
      count: bucket.count,
      sampleComponent: topSample?.component,
      sampleSymbol: topSample?.symbol,
      sampleMessage: topSample?.message ?? ruleId,
    });
  }

  summaries.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.ruleId.localeCompare(b.ruleId);
  });

  return summaries.slice(0, limit);
}

function getModesToExecute(mode: BenchmarkMode): SingleRunMode[] {
  if (mode === 'both') return ['baseline', 'compiled'];
  return [mode];
}

function buildDesignSystemModeMetrics(
  results: readonly BenchmarkTaskRunResult[],
  providers: readonly ModelProvider[],
  passThreshold: number,
): DesignSystemModeMetrics {
  const summary = aggregateSuiteComplianceScore(
    results.map((r) => r.compliance),
    passThreshold,
  );
  const topViolations = aggregateTopViolations(results.flatMap((r) => r.diagnostics));

  const byModel: Record<string, SuiteComplianceSummary> = {};
  for (const provider of providers) {
    const providerResults = results.filter((r) => r.providerId === provider.id);
    byModel[provider.id] = aggregateSuiteComplianceScore(
      providerResults.map((r) => r.compliance),
      passThreshold,
    );
  }

  return { summary, topViolations, byModel };
}

/**
 * Executes the Phase 1 Agent-Readiness Benchmark across design systems, tasks, and model providers.
 */
export async function runBenchmark(options: RunBenchmarkOptions): Promise<BenchmarkRunReport> {
  const {
    designSystems,
    tasks = BENCHMARK_TASKS,
    providers,
    mode = 'both',
    grader = gradeCode,
    passThreshold = 90,
    concurrency = 4,
    delayMs = 0,
    generatedAt = new Date().toISOString(),
    onProgress,
  } = options;

  if (designSystems.length === 0) {
    throw new Error('runBenchmark requires at least one design system.');
  }
  if (tasks.length === 0) {
    throw new Error('runBenchmark requires at least one benchmark task.');
  }
  if (providers.length === 0) {
    throw new Error('runBenchmark requires at least one model provider.');
  }

  const missingContractIds = designSystems
    .filter((ds) => ds.contract === undefined)
    .map((ds) => ds.id);
  if (missingContractIds.length > 0) {
    throw new Error(
      `Design systems missing ComponentContract: ${missingContractIds.join(', ')}. Use getBenchmarkSystemsWithContracts() or supply contracts explicitly.`,
    );
  }

  const modesToRun = getModesToExecute(mode);
  interface ScheduledJob {
    index: number;
    system: BenchmarkDesignSystem;
    contract: ComponentContract;
    language: 'tsx' | 'html';
    runMode: SingleRunMode;
    provider: ModelProvider;
    task: EvalTask;
  }

  const jobsByProvider = new Map<string, ScheduledJob[]>();
  let nextIndex = 0;

  for (const system of designSystems) {
    const contract = system.contract;
    if (!contract) {
      continue;
    }
    const language: 'tsx' | 'html' = system.framework === 'web-components' ? 'html' : 'tsx';
    for (const runMode of modesToRun) {
      for (const provider of providers) {
        for (const task of tasks) {
          const list = jobsByProvider.get(provider.id) ?? [];
          list.push({
            index: nextIndex,
            system,
            contract,
            language,
            runMode,
            provider,
            task,
          });
          jobsByProvider.set(provider.id, list);
          nextIndex += 1;
        }
      }
    }
  }

  const totalRuns = nextIndex;
  const orderedResults: Array<BenchmarkTaskRunResult | undefined> = Array.from({
    length: totalRuns,
  });
  let completedRuns = 0;

  // Execute all providers in parallel; cap per-provider concurrency (1 for local Ollama/OpenAI-compatible)
  await Promise.all(
    [...jobsByProvider.entries()].map(async ([providerId, jobs]) => {
      const workerLimit = providerId.startsWith('openai-compatible:')
        ? 1
        : Math.max(1, Math.min(concurrency, jobs.length));
      let cursor = 0;

      const runWorker = async (): Promise<void> => {
        while (cursor < jobs.length) {
          const job = jobs[cursor];
          cursor += 1;
          if (!job) continue;

          const { systemPrompt, userPrompt } = buildBenchmarkPrompts(
            job.system,
            job.task,
            job.runMode,
          );
          let code: string;
          try {
            code = await job.provider.generate({
              systemPrompt,
              userPrompt,
              metadata: {
                designSystemId: job.system.id,
                taskId: job.task.id,
                mode: job.runMode,
                framework: job.system.framework,
              },
            });
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            completedRuns += 1;
            process.stderr.write(
              `[${completedRuns}/${totalRuns}] WARN skipped ${job.system.id} | ${job.runMode} | ${job.provider.model} | ${job.task.id}: ${msg.slice(0, 140)}\n`,
            );
            continue;
          }

          const graded = grader({
            contract: job.contract,
            code,
            language: job.language,
            requiresDesignSystemUsage: job.task.requiresDesignSystemUsage ?? true,
            passThreshold,
          });

          orderedResults[job.index] = {
            designSystemId: job.system.id,
            designSystemName: job.system.name,
            providerId: job.provider.id,
            model: job.provider.model,
            taskId: job.task.id,
            taskTitle: job.task.title,
            mode: job.runMode,
            code,
            compliance: graded.compliance,
            diagnostics: graded.diagnostics,
          };

          completedRuns += 1;
          onProgress?.({
            completed: completedRuns,
            total: totalRuns,
            designSystemId: job.system.id,
            mode: job.runMode,
            model: job.provider.model,
            taskId: job.task.id,
            score: graded.compliance.score,
          });

          if (delayMs > 0 && cursor < jobs.length) {
            await new Promise((resolve) => setTimeout(resolve, delayMs));
          }
        }
      };

      await Promise.all(Array.from({ length: workerLimit }, () => runWorker()));
    }),
  );

  const allResults = orderedResults.filter(
    (entry): entry is BenchmarkTaskRunResult => entry !== undefined,
  );

  // Aggregate per design system
  const designSystemResults: DesignSystemBenchmarkResult[] = [];
  for (const system of designSystems) {
    const contract = system.contract;
    if (!contract) continue;

    const systemResults = allResults.filter((r) => r.designSystemId === system.id);
    const baselineRuns = systemResults.filter((r) => r.mode === 'baseline');
    const compiledRuns = systemResults.filter((r) => r.mode === 'compiled');

    const baseline =
      baselineRuns.length > 0
        ? buildDesignSystemModeMetrics(baselineRuns, providers, passThreshold)
        : undefined;
    const compiled =
      compiledRuns.length > 0
        ? buildDesignSystemModeMetrics(compiledRuns, providers, passThreshold)
        : undefined;

    const scoreDelta =
      baseline && compiled
        ? roundTwoDecimals(compiled.summary.score - baseline.summary.score)
        : undefined;
    const passRateDelta =
      baseline && compiled
        ? roundTwoDecimals(compiled.summary.passRate - baseline.summary.passRate)
        : undefined;

    // Highlight baseline hallucination traps when running in 'both' mode; otherwise use active mode
    const topViolations =
      baseline && baseline.topViolations.length > 0
        ? baseline.topViolations
        : (compiled?.topViolations ?? []);

    designSystemResults.push({
      designSystemId: system.id,
      name: system.name,
      packageName: system.packageName,
      framework: system.framework,
      contractHash: computeContractHash(contract),
      baseline,
      compiled,
      scoreDelta,
      passRateDelta,
      topViolations,
    });
  }

  // Deterministic ranking: highest primary score descending, then baseline score, then name
  designSystemResults.sort((a, b) => {
    const scoreA = a.compiled?.summary.score ?? a.baseline?.summary.score ?? 0;
    const scoreB = b.compiled?.summary.score ?? b.baseline?.summary.score ?? 0;
    if (scoreB !== scoreA) return scoreB - scoreA;

    const baseA = a.baseline?.summary.score ?? 0;
    const baseB = b.baseline?.summary.score ?? 0;
    if (baseB !== baseA) return baseB - baseA;

    return a.name.localeCompare(b.name);
  });

  // Aggregate per model provider
  const modelResults: ModelBenchmarkResult[] = providers.map((provider) => {
    const providerRuns = allResults.filter((r) => r.providerId === provider.id);
    const baselineRuns = providerRuns.filter((r) => r.mode === 'baseline');
    const compiledRuns = providerRuns.filter((r) => r.mode === 'compiled');

    const baseline =
      baselineRuns.length > 0
        ? aggregateSuiteComplianceScore(
            baselineRuns.map((r) => r.compliance),
            passThreshold,
          )
        : undefined;
    const compiled =
      compiledRuns.length > 0
        ? aggregateSuiteComplianceScore(
            compiledRuns.map((r) => r.compliance),
            passThreshold,
          )
        : undefined;

    const scoreDelta =
      baseline && compiled ? roundTwoDecimals(compiled.score - baseline.score) : undefined;
    const passRateDelta =
      baseline && compiled ? roundTwoDecimals(compiled.passRate - baseline.passRate) : undefined;

    const diagnosticPool =
      baselineRuns.length > 0
        ? baselineRuns.flatMap((r) => r.diagnostics)
        : compiledRuns.flatMap((r) => r.diagnostics);

    return {
      providerId: provider.id,
      name: provider.name,
      model: provider.model,
      baseline,
      compiled,
      scoreDelta,
      passRateDelta,
      topViolations: aggregateTopViolations(diagnosticPool),
    };
  });

  modelResults.sort((a, b) => {
    const scoreA = a.compiled?.score ?? a.baseline?.score ?? 0;
    const scoreB = b.compiled?.score ?? b.baseline?.score ?? 0;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.model.localeCompare(b.model);
  });

  // Overall aggregates
  const allBaselineRuns = allResults.filter((r) => r.mode === 'baseline');
  const allCompiledRuns = allResults.filter((r) => r.mode === 'compiled');

  const overallBaseline =
    allBaselineRuns.length > 0
      ? aggregateSuiteComplianceScore(
          allBaselineRuns.map((r) => r.compliance),
          passThreshold,
        )
      : undefined;
  const overallCompiled =
    allCompiledRuns.length > 0
      ? aggregateSuiteComplianceScore(
          allCompiledRuns.map((r) => r.compliance),
          passThreshold,
        )
      : undefined;

  const overallScoreDelta =
    overallBaseline && overallCompiled
      ? roundTwoDecimals(overallCompiled.score - overallBaseline.score)
      : undefined;
  const overallPassRateDelta =
    overallBaseline && overallCompiled
      ? roundTwoDecimals(overallCompiled.passRate - overallBaseline.passRate)
      : undefined;

  const overallViolationSource =
    allBaselineRuns.length > 0
      ? allBaselineRuns.flatMap((r) => r.diagnostics)
      : allCompiledRuns.flatMap((r) => r.diagnostics);

  return {
    schemaVersion: '1.0.0',
    generatedAt,
    mode,
    passThreshold,
    taskCount: tasks.length,
    designSystemCount: designSystemResults.length,
    modelCount: modelResults.length,
    overall: {
      baseline: overallBaseline,
      compiled: overallCompiled,
      scoreDelta: overallScoreDelta,
      passRateDelta: overallPassRateDelta,
      topViolations: aggregateTopViolations(overallViolationSource),
    },
    designSystems: designSystemResults,
    models: modelResults,
    results: allResults,
  };
}

/**
 * Parses CLI flags for `npx tsx benchmarks/src/runner.ts`.
 */
export function parseCliFlags(argv: readonly string[]): CliFlags {
  const flags: CliFlags = {
    dryRun: false,
    mode: 'both',
    format: 'markdown',
    passThreshold: 90,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) continue;

    if (arg === '--dry-run') {
      flags.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      flags.help = true;
    } else if (arg === '--mode') {
      const value = argv[i + 1];
      i += 1;
      if (value !== 'baseline' && value !== 'compiled' && value !== 'both') {
        throw new Error(`Invalid --mode "${value ?? ''}". Expected baseline | compiled | both.`);
      }
      flags.mode = value;
    } else if (arg === '--format') {
      const value = argv[i + 1];
      i += 1;
      if (value !== 'markdown' && value !== 'json') {
        throw new Error(`Invalid --format "${value ?? ''}". Expected markdown | json.`);
      }
      flags.format = value;
    } else if (arg === '--systems') {
      const value = argv[i + 1] ?? '';
      i += 1;
      flags.systems = value
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    } else if (arg === '--tasks') {
      const value = argv[i + 1] ?? '';
      i += 1;
      flags.tasks = value
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    } else if (arg === '--out') {
      const value = argv[i + 1];
      i += 1;
      if (!value) {
        throw new Error('--out requires a file path.');
      }
      flags.out = value;
    } else if (arg === '--pass-threshold') {
      const value = argv[i + 1];
      i += 1;
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        throw new Error(`Invalid --pass-threshold "${value ?? ''}". Expected a number 0-100.`);
      }
      flags.passThreshold = parsed;
    } else if (arg === '--concurrency') {
      const value = argv[i + 1];
      i += 1;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
        throw new Error(`Invalid --concurrency "${value ?? ''}". Expected an integer 1-20.`);
      }
      flags.concurrency = parsed;
    } else if (arg === '--delay-ms') {
      const value = argv[i + 1];
      i += 1;
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --delay-ms "${value ?? ''}". Expected a non-negative number.`);
      }
      flags.delayMs = parsed;
    } else {
      throw new Error(`Unknown CLI flag: ${arg}`);
    }
  }

  return flags;
}

export function formatCliUsage(): string {
  return [
    'Usage: npx tsx benchmarks/src/runner.ts [options]',
    '',
    'Options:',
    '  --dry-run                  Use deterministic offline mock model fixtures (no API keys required)',
    '  --mode <mode>              baseline | compiled | both (default: both)',
    '  --systems <id1,id2>        Comma-separated design system ids (default: all systems with contracts)',
    '  --tasks <id1,id2>          Comma-separated task ids (default: all 5 benchmark tasks)',
    '  --format <markdown|json>   Output format (default: markdown)',
    '  --out <path>               Write leaderboard output to a file path',
    '  --pass-threshold <0-100>   Minimum compliance score to pass a task (default: 90)',
    '  -h, --help                 Show this help message',
  ].join('\n');
}

/**
 * Executes the benchmark runner from CLI arguments and writes the leaderboard output.
 */
export async function runBenchmarkCli(argv: readonly string[]): Promise<void> {
  const flags = parseCliFlags(argv);
  if (flags.help) {
    process.stdout.write(`${formatCliUsage()}\n`);
    return;
  }

  let systems = getBenchmarkSystemsWithContracts();
  if (flags.systems && flags.systems.length > 0) {
    const requested = new Set(flags.systems);
    systems = systems.filter((s) => requested.has(s.id));
  }

  let tasks = BENCHMARK_TASKS;
  if (flags.tasks && flags.tasks.length > 0) {
    const requested = new Set(flags.tasks);
    tasks = tasks.filter((t) => requested.has(t.id));
  }

  const providers = createProvidersFromEnv({ dryRun: flags.dryRun });
  if (providers.length === 0) {
    throw new Error(
      'No model providers configured. Set ANTHROPIC_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY, or pass --dry-run.',
    );
  }

  const report = await runBenchmark({
    designSystems: systems,
    tasks,
    providers,
    mode: flags.mode,
    passThreshold: flags.passThreshold,
    concurrency: flags.concurrency,
    delayMs: flags.delayMs,
    onProgress: flags.dryRun
      ? undefined
      : (ev) => {
          process.stderr.write(
            `[${ev.completed}/${ev.total}] ${ev.designSystemId} | ${ev.mode} | ${ev.model} | ${ev.taskId} -> ${ev.score}/100\n`,
          );
        },
  });

  const output =
    flags.format === 'json' ? generateLeaderboardJson(report) : generateLeaderboardMarkdown(report);

  if (flags.out) {
    await writeFile(flags.out, `${output}\n`, 'utf8');
    process.stdout.write(`Wrote ${flags.format} leaderboard to ${flags.out}\n`);
  } else {
    process.stdout.write(`${output}\n`);
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  runBenchmarkCli(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Benchmark error: ${message}\n`);
    process.exitCode = 1;
  });
}
