import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { type ScoreGrade, scoreToGrade } from '@ds-linter/core';

export type DashboardPlan = 'free' | 'team' | 'enterprise';

export interface DashboardModelScore {
  modelId: string;
  provider: string;
  model: string;
  score: number;
  grade: ScoreGrade;
  passRate: number;
}

export interface DashboardHallucination {
  ruleId: string;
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

export interface DashboardRunRecord {
  id: string;
  repoId: string;
  repoName: string;
  framework: string;
  branch: string;
  commitSha?: string;
  prNumber?: number;
  recordedAt: string;
  healthScore: number;
  healthGrade: ScoreGrade;
  driftErrors: number;
  driftWarnings: number;
  complianceScore?: number;
  complianceGrade?: ScoreGrade;
  passRate?: number;
  scopedComponents: string[];
  models: DashboardModelScore[];
  topHallucinations: DashboardHallucination[];
  suggestedPatchDiff?: string;
}

export interface DashboardRunInput {
  id?: string;
  repoId: string;
  repoName: string;
  framework: string;
  branch: string;
  commitSha?: string;
  prNumber?: number;
  recordedAt?: string;
  healthScore: number;
  healthGrade?: ScoreGrade;
  driftErrors: number;
  driftWarnings: number;
  complianceScore?: number;
  complianceGrade?: ScoreGrade;
  passRate?: number;
  scopedComponents: string[];
  models: DashboardModelScore[];
  topHallucinations: DashboardHallucination[];
  suggestedPatchDiff?: string;
}

export interface DashboardRepoSummary {
  repoId: string;
  repoName: string;
  framework: string;
  plan: DashboardPlan;
  latestRun?: DashboardRunRecord;
  runCount: number;
  trendDelta: number;
}

/**
 * Storage contract for the Agent-Readiness dashboard.
 * Swap `JsonFileDashboardStore` for a Postgres/Supabase/Prisma implementation
 * without modifying HTTP routes or UI code.
 */
export interface DashboardStore {
  listRepos(): Promise<DashboardRepoSummary[]>;
  getRepoRuns(repoId: string): Promise<DashboardRunRecord[]>;
  recordRun(input: DashboardRunInput): Promise<DashboardRunRecord>;
  updateRepoPlan(repoId: string, plan: DashboardPlan): Promise<DashboardRepoSummary>;
}

interface StoredRepoMeta {
  repoId: string;
  repoName: string;
  framework: string;
  plan: DashboardPlan;
}

interface PersistedDashboardState {
  schemaVersion: '1.0.0';
  repos: StoredRepoMeta[];
  runs: DashboardRunRecord[];
}

function clampScore(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(Math.min(100, Math.max(0, safe)) * 100) / 100;
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function cloneModelScore(model: DashboardModelScore): DashboardModelScore {
  return {
    modelId: model.modelId,
    provider: model.provider,
    model: model.model,
    score: model.score,
    grade: model.grade,
    passRate: model.passRate,
  };
}

function cloneHallucination(item: DashboardHallucination): DashboardHallucination {
  return {
    ruleId: item.ruleId,
    modelId: item.modelId,
    ...(item.component !== undefined ? { component: item.component } : {}),
    ...(item.symbol !== undefined ? { symbol: item.symbol } : {}),
    ...(item.actual !== undefined ? { actual: item.actual } : {}),
    ...(item.expected !== undefined ? { expected: [...item.expected] } : {}),
    ...(item.suggestion !== undefined ? { suggestion: item.suggestion } : {}),
    occurrences: item.occurrences,
    totalTaskRuns: item.totalTaskRuns,
    sampleMessage: item.sampleMessage,
  };
}

function cloneRun(run: DashboardRunRecord): DashboardRunRecord {
  return {
    id: run.id,
    repoId: run.repoId,
    repoName: run.repoName,
    framework: run.framework,
    branch: run.branch,
    ...(run.commitSha !== undefined ? { commitSha: run.commitSha } : {}),
    ...(run.prNumber !== undefined ? { prNumber: run.prNumber } : {}),
    recordedAt: run.recordedAt,
    healthScore: run.healthScore,
    healthGrade: run.healthGrade,
    driftErrors: run.driftErrors,
    driftWarnings: run.driftWarnings,
    ...(run.complianceScore !== undefined ? { complianceScore: run.complianceScore } : {}),
    ...(run.complianceGrade !== undefined ? { complianceGrade: run.complianceGrade } : {}),
    ...(run.passRate !== undefined ? { passRate: run.passRate } : {}),
    scopedComponents: [...run.scopedComponents],
    models: run.models.map(cloneModelScore),
    topHallucinations: run.topHallucinations.map(cloneHallucination),
    ...(run.suggestedPatchDiff !== undefined ? { suggestedPatchDiff: run.suggestedPatchDiff } : {}),
  };
}

function sortRunsChronologically(runs: DashboardRunRecord[]): DashboardRunRecord[] {
  return [...runs].sort((a, b) => {
    const timeDiff = Date.parse(a.recordedAt) - Date.parse(b.recordedAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    if (a.recordedAt < b.recordedAt) return -1;
    if (a.recordedAt > b.recordedAt) return 1;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

function computePrimaryScore(run: DashboardRunRecord): number {
  return run.complianceScore ?? run.healthScore;
}

function buildRepoSummary(meta: StoredRepoMeta, runs: DashboardRunRecord[]): DashboardRepoSummary {
  const ordered = sortRunsChronologically(runs);
  const latestRun = ordered.length > 0 ? ordered[ordered.length - 1] : undefined;
  const previousRun = ordered.length > 1 ? ordered[ordered.length - 2] : undefined;

  const trendDelta =
    latestRun && previousRun
      ? roundTwoDecimals(computePrimaryScore(latestRun) - computePrimaryScore(previousRun))
      : 0;

  return {
    repoId: meta.repoId,
    repoName: meta.repoName,
    framework: meta.framework,
    plan: meta.plan,
    ...(latestRun ? { latestRun: cloneRun(latestRun) } : {}),
    runCount: ordered.length,
    trendDelta,
  };
}

function normalizeRunRecord(input: DashboardRunInput): DashboardRunRecord {
  const healthScore = clampScore(input.healthScore);
  const healthGrade = input.healthGrade ?? scoreToGrade(healthScore);
  const complianceScore =
    input.complianceScore !== undefined ? clampScore(input.complianceScore) : undefined;
  const complianceGrade =
    complianceScore !== undefined
      ? (input.complianceGrade ?? scoreToGrade(complianceScore))
      : undefined;
  const passRate = input.passRate !== undefined ? clampScore(input.passRate) : undefined;

  return {
    id: input.id && input.id.trim().length > 0 ? input.id.trim() : `run_${randomUUID()}`,
    repoId: input.repoId.trim(),
    repoName: input.repoName.trim(),
    framework: input.framework.trim() || 'mixed',
    branch: input.branch.trim() || 'main',
    ...(input.commitSha !== undefined ? { commitSha: input.commitSha } : {}),
    ...(input.prNumber !== undefined ? { prNumber: input.prNumber } : {}),
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    healthScore,
    healthGrade,
    driftErrors: Math.max(0, Math.floor(input.driftErrors)),
    driftWarnings: Math.max(0, Math.floor(input.driftWarnings)),
    ...(complianceScore !== undefined ? { complianceScore } : {}),
    ...(complianceGrade !== undefined ? { complianceGrade } : {}),
    ...(passRate !== undefined ? { passRate } : {}),
    scopedComponents: [...input.scopedComponents],
    models: input.models.map((model) => {
      const safeScore = clampScore(model.score);
      return {
        modelId: model.modelId,
        provider: model.provider,
        model: model.model,
        score: safeScore,
        grade: model.grade ?? scoreToGrade(safeScore),
        passRate: clampScore(model.passRate),
      };
    }),
    topHallucinations: input.topHallucinations.map(cloneHallucination),
    ...(input.suggestedPatchDiff !== undefined
      ? { suggestedPatchDiff: input.suggestedPatchDiff }
      : {}),
  };
}

/**
 * In-memory implementation of `DashboardStore`. Ideal for unit tests and ephemeral previews.
 */
export class MemoryDashboardStore implements DashboardStore {
  private readonly repos = new Map<string, StoredRepoMeta>();
  private readonly runsByRepo = new Map<string, DashboardRunRecord[]>();

  async listRepos(): Promise<DashboardRepoSummary[]> {
    const summaries: DashboardRepoSummary[] = [];
    for (const meta of this.repos.values()) {
      const runs = this.runsByRepo.get(meta.repoId) ?? [];
      summaries.push(buildRepoSummary(meta, runs));
    }

    return summaries.sort((a, b) => {
      const aTime = a.latestRun ? Date.parse(a.latestRun.recordedAt) : 0;
      const bTime = b.latestRun ? Date.parse(b.latestRun.recordedAt) : 0;
      if (bTime !== aTime) {
        return bTime - aTime;
      }
      return a.repoId.localeCompare(b.repoId);
    });
  }

  async getRepoRuns(repoId: string): Promise<DashboardRunRecord[]> {
    const runs = this.runsByRepo.get(repoId) ?? [];
    return sortRunsChronologically(runs).map(cloneRun);
  }

  async recordRun(input: DashboardRunInput): Promise<DashboardRunRecord> {
    const record = normalizeRunRecord(input);
    const existingMeta = this.repos.get(record.repoId);
    const meta: StoredRepoMeta = {
      repoId: record.repoId,
      repoName: record.repoName,
      framework: record.framework,
      plan: existingMeta?.plan ?? 'free',
    };
    this.repos.set(record.repoId, meta);

    const existingRuns = this.runsByRepo.get(record.repoId) ?? [];
    existingRuns.push(record);
    this.runsByRepo.set(record.repoId, sortRunsChronologically(existingRuns));

    return cloneRun(record);
  }

  async updateRepoPlan(repoId: string, plan: DashboardPlan): Promise<DashboardRepoSummary> {
    const trimmedId = repoId.trim();
    const existingMeta = this.repos.get(trimmedId);
    const updatedMeta: StoredRepoMeta = existingMeta
      ? { ...existingMeta, plan }
      : {
          repoId: trimmedId,
          repoName: trimmedId,
          framework: 'mixed',
          plan,
        };
    this.repos.set(trimmedId, updatedMeta);
    const runs = this.runsByRepo.get(trimmedId) ?? [];
    return buildRepoSummary(updatedMeta, runs);
  }

  /**
   * Exports a serializable snapshot of current store state.
   */
  exportState(): PersistedDashboardState {
    const allRuns: DashboardRunRecord[] = [];
    for (const runs of this.runsByRepo.values()) {
      for (const run of runs) {
        allRuns.push(cloneRun(run));
      }
    }
    return {
      schemaVersion: '1.0.0',
      repos: [...this.repos.values()].map((meta) => ({ ...meta })),
      runs: sortRunsChronologically(allRuns),
    };
  }

  /**
   * Replaces store state from a previously serialized snapshot.
   */
  loadState(state: PersistedDashboardState): void {
    this.repos.clear();
    this.runsByRepo.clear();

    for (const repo of state.repos) {
      this.repos.set(repo.repoId, { ...repo });
    }

    for (const run of state.runs) {
      const normalized = normalizeRunRecord(run);
      if (!this.repos.has(normalized.repoId)) {
        this.repos.set(normalized.repoId, {
          repoId: normalized.repoId,
          repoName: normalized.repoName,
          framework: normalized.framework,
          plan: 'free',
        });
      }
      const list = this.runsByRepo.get(normalized.repoId) ?? [];
      list.push(normalized);
      this.runsByRepo.set(normalized.repoId, list);
    }

    for (const [repoId, list] of this.runsByRepo.entries()) {
      this.runsByRepo.set(repoId, sortRunsChronologically(list));
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDashboardPlan(value: unknown): value is DashboardPlan {
  return value === 'free' || value === 'team' || value === 'enterprise';
}

function parsePersistedState(raw: string): PersistedDashboardState {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error('Invalid dashboard store file: expected JSON object.');
  }

  const rawRepos = Array.isArray(parsed.repos) ? parsed.repos : [];
  const repos: StoredRepoMeta[] = [];
  for (const item of rawRepos) {
    if (
      isRecord(item) &&
      typeof item.repoId === 'string' &&
      typeof item.repoName === 'string' &&
      typeof item.framework === 'string' &&
      isDashboardPlan(item.plan)
    ) {
      repos.push({
        repoId: item.repoId,
        repoName: item.repoName,
        framework: item.framework,
        plan: item.plan,
      });
    }
  }

  const rawRuns = Array.isArray(parsed.runs) ? parsed.runs : [];
  const runs: DashboardRunRecord[] = [];
  for (const item of rawRuns) {
    if (
      isRecord(item) &&
      typeof item.id === 'string' &&
      typeof item.repoId === 'string' &&
      typeof item.repoName === 'string' &&
      typeof item.framework === 'string' &&
      typeof item.branch === 'string' &&
      typeof item.recordedAt === 'string' &&
      typeof item.healthScore === 'number'
    ) {
      runs.push(
        normalizeRunRecord({
          id: item.id,
          repoId: item.repoId,
          repoName: item.repoName,
          framework: item.framework,
          branch: item.branch,
          ...(typeof item.commitSha === 'string' ? { commitSha: item.commitSha } : {}),
          ...(typeof item.prNumber === 'number' ? { prNumber: item.prNumber } : {}),
          recordedAt: item.recordedAt,
          healthScore: item.healthScore,
          driftErrors: typeof item.driftErrors === 'number' ? item.driftErrors : 0,
          driftWarnings: typeof item.driftWarnings === 'number' ? item.driftWarnings : 0,
          ...(typeof item.complianceScore === 'number'
            ? { complianceScore: item.complianceScore }
            : {}),
          ...(typeof item.passRate === 'number' ? { passRate: item.passRate } : {}),
          scopedComponents: Array.isArray(item.scopedComponents)
            ? item.scopedComponents.filter((entry): entry is string => typeof entry === 'string')
            : [],
          models: Array.isArray(item.models)
            ? item.models
                .filter(
                  (entry): entry is Record<string, unknown> =>
                    isRecord(entry) &&
                    typeof entry.modelId === 'string' &&
                    typeof entry.provider === 'string' &&
                    typeof entry.model === 'string' &&
                    typeof entry.score === 'number',
                )
                .map((entry) => {
                  const score = clampScore(entry.score as number);
                  return {
                    modelId: entry.modelId as string,
                    provider: entry.provider as string,
                    model: entry.model as string,
                    score,
                    grade: scoreToGrade(score),
                    passRate:
                      typeof entry.passRate === 'number' ? clampScore(entry.passRate) : score,
                  };
                })
            : [],
          topHallucinations: Array.isArray(item.topHallucinations)
            ? item.topHallucinations
                .filter(
                  (entry): entry is Record<string, unknown> =>
                    isRecord(entry) &&
                    typeof entry.ruleId === 'string' &&
                    typeof entry.modelId === 'string' &&
                    typeof entry.occurrences === 'number' &&
                    typeof entry.totalTaskRuns === 'number' &&
                    typeof entry.sampleMessage === 'string',
                )
                .map((entry) => ({
                  ruleId: entry.ruleId as string,
                  modelId: entry.modelId as string,
                  ...(typeof entry.component === 'string' ? { component: entry.component } : {}),
                  ...(typeof entry.symbol === 'string' ? { symbol: entry.symbol } : {}),
                  ...(typeof entry.actual === 'string' ? { actual: entry.actual } : {}),
                  ...(Array.isArray(entry.expected)
                    ? {
                        expected: entry.expected.filter(
                          (val): val is string => typeof val === 'string',
                        ),
                      }
                    : {}),
                  ...(typeof entry.suggestion === 'string' ? { suggestion: entry.suggestion } : {}),
                  occurrences: entry.occurrences as number,
                  totalTaskRuns: entry.totalTaskRuns as number,
                  sampleMessage: entry.sampleMessage as string,
                }))
            : [],
          ...(typeof item.suggestedPatchDiff === 'string'
            ? { suggestedPatchDiff: item.suggestedPatchDiff }
            : {}),
        }),
      );
    }
  }

  return {
    schemaVersion: '1.0.0',
    repos,
    runs,
  };
}

/**
 * Atomic JSON-file-backed implementation of `DashboardStore`.
 * Writes to a unique temp file in the target directory and atomically renames it into place.
 */
export class JsonFileDashboardStore implements DashboardStore {
  private readonly filePath: string;
  private readonly memory = new MemoryDashboardStore();
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) {
      return;
    }
    try {
      const raw = await readFile(this.filePath, 'utf8');
      this.memory.loadState(parsePersistedState(raw));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw error;
      }
    }
    this.loaded = true;
  }

  private async persistAtomic(): Promise<void> {
    const snapshot = `${JSON.stringify(this.memory.exportState(), null, 2)}\n`;
    const runWrite = async (): Promise<void> => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
      try {
        await writeFile(tmpPath, snapshot, 'utf8');
        await rename(tmpPath, this.filePath);
      } catch (error) {
        await rm(tmpPath, { force: true }).catch(() => undefined);
        throw error;
      }
    };

    const next = this.writeQueue.then(runWrite, runWrite);
    this.writeQueue = next.catch(() => undefined);
    await next;
  }

  async listRepos(): Promise<DashboardRepoSummary[]> {
    await this.ensureLoaded();
    return this.memory.listRepos();
  }

  async getRepoRuns(repoId: string): Promise<DashboardRunRecord[]> {
    await this.ensureLoaded();
    return this.memory.getRepoRuns(repoId);
  }

  async recordRun(input: DashboardRunInput): Promise<DashboardRunRecord> {
    await this.ensureLoaded();
    const record = await this.memory.recordRun(input);
    await this.persistAtomic();
    return record;
  }

  async updateRepoPlan(repoId: string, plan: DashboardPlan): Promise<DashboardRepoSummary> {
    await this.ensureLoaded();
    const summary = await this.memory.updateRepoPlan(repoId, plan);
    await this.persistAtomic();
    return summary;
  }
}

function makeModelScores(claude: number, gemini: number, gpt: number): DashboardModelScore[] {
  const passRateFor = (score: number): number => {
    if (score >= 95) return 100;
    if (score >= 88) return 80;
    if (score >= 76) return 60;
    if (score >= 65) return 40;
    return 20;
  };

  return [
    {
      modelId: 'anthropic/claude-sonnet-4',
      provider: 'anthropic',
      model: 'claude-sonnet-4',
      score: claude,
      grade: scoreToGrade(claude),
      passRate: passRateFor(claude),
    },
    {
      modelId: 'google/gemini-2.5-pro',
      provider: 'google',
      model: 'gemini-2.5-pro',
      score: gemini,
      grade: scoreToGrade(gemini),
      passRate: passRateFor(gemini),
    },
    {
      modelId: 'openai/gpt-4.1',
      provider: 'openai',
      model: 'gpt-4.1',
      score: gpt,
      grade: scoreToGrade(gpt),
      passRate: passRateFor(gpt),
    },
  ];
}

/**
 * Seeds two realistic demo design system repositories (`acme/wc-design-system` and
 * `acme/react-ui`) with 6 historical PR runs each showing a realistic Agent-Readiness
 * trendline (`62 -> 71 -> 84 -> 78 [regression PR] -> 94 -> 98`) across Claude, Gemini,
 * and GPT. Safe and idempotent: skips seeding if repositories already exist.
 */
export async function seedDemoDashboardData(store: DashboardStore): Promise<void> {
  const existing = await store.listRepos();
  if (existing.length > 0) {
    return;
  }

  const wcRuns: DashboardRunInput[] = [
    {
      id: 'run_wc_114',
      repoId: 'acme/wc-design-system',
      repoName: 'acme/wc-design-system',
      framework: 'web-components',
      branch: 'chore/add-ds-lint-baseline',
      commitSha: 'a1c92f1',
      prNumber: 114,
      recordedAt: '2026-02-02T15:10:00.000Z',
      healthScore: 64,
      driftErrors: 7,
      driftWarnings: 5,
      complianceScore: 62,
      passRate: 40,
      scopedComponents: ['acme-button', 'acme-modal', 'acme-input'],
      models: makeModelScores(65, 60, 61),
      topHallucinations: [
        {
          ruleId: 'behavioral/hallucinated-prop',
          modelId: 'anthropic/claude-sonnet-4',
          component: 'acme-button',
          symbol: 'variant',
          actual: 'variant="danger"',
          expected: ['primary', 'secondary', 'destructive', 'ghost'],
          suggestion: 'Use appearance="destructive" instead of variant="danger".',
          occurrences: 4,
          totalTaskRuns: 5,
          sampleMessage:
            'Attribute "variant" does not exist on <acme-button>. Use "appearance" instead.',
        },
        {
          ruleId: 'behavioral/raw-style-bypass',
          modelId: 'google/gemini-2.5-pro',
          component: 'acme-modal',
          symbol: 'background-color',
          actual: '#0f172a',
          expected: ['var(--acme-surface-elevated)'],
          suggestion: 'Replace hardcoded hex #0f172a with var(--acme-surface-elevated).',
          occurrences: 3,
          totalTaskRuns: 5,
          sampleMessage: 'Raw hex color "#0f172a" bypasses design tokens.',
        },
      ],
      suggestedPatchDiff: [
        '--- a/AGENTS.md',
        '+++ b/AGENTS.md',
        '@@ -12,6 +12,14 @@',
        '+<!-- ds-lint:start -->',
        '+### `<acme-button>`',
        '+- `appearance`: `"primary" | "secondary" | "destructive" | "ghost"` (default `"primary"`)',
        '+- `scale`: `"s" | "m" | "l"` (do NOT use `size`)',
        '+- Events: `acme-click` (do NOT use native `onClick`)',
        '+<!-- ds-lint:end -->',
      ].join('\n'),
    },
    {
      id: 'run_wc_118',
      repoId: 'acme/wc-design-system',
      repoName: 'acme/wc-design-system',
      framework: 'web-components',
      branch: 'docs/compile-agents-md',
      commitSha: 'b7e3104',
      prNumber: 118,
      recordedAt: '2026-02-05T18:25:00.000Z',
      healthScore: 76,
      driftErrors: 3,
      driftWarnings: 4,
      complianceScore: 71,
      passRate: 60,
      scopedComponents: ['acme-button', 'acme-modal'],
      models: makeModelScores(74, 69, 70),
      topHallucinations: [
        {
          ruleId: 'behavioral/invalid-slot-or-event',
          modelId: 'openai/gpt-4.1',
          component: 'acme-modal',
          symbol: 'footer',
          actual: 'slot="actions"',
          expected: ['header', 'footer'],
          suggestion: 'Use slot="footer" for modal action buttons.',
          occurrences: 3,
          totalTaskRuns: 5,
          sampleMessage:
            'Slot "actions" is not declared on <acme-modal>. Valid slots: header, footer.',
        },
      ],
    },
    {
      id: 'run_wc_124',
      repoId: 'acme/wc-design-system',
      repoName: 'acme/wc-design-system',
      framework: 'web-components',
      branch: 'docs/dtcg-token-guardrails',
      commitSha: 'c42d98a',
      prNumber: 124,
      recordedAt: '2026-02-09T14:40:00.000Z',
      healthScore: 87,
      driftErrors: 1,
      driftWarnings: 2,
      complianceScore: 84,
      passRate: 80,
      scopedComponents: ['acme-modal', 'acme-input', 'acme-badge'],
      models: makeModelScores(86, 82, 84),
      topHallucinations: [
        {
          ruleId: 'behavioral/missing-required-prop',
          modelId: 'google/gemini-2.5-pro',
          component: 'acme-input',
          symbol: 'label',
          expected: ['label'],
          suggestion: 'Always provide the required `label` attribute on <acme-input>.',
          occurrences: 2,
          totalTaskRuns: 5,
          sampleMessage: 'Missing required attribute "label" on <acme-input>.',
        },
      ],
    },
    {
      id: 'run_wc_129',
      repoId: 'acme/wc-design-system',
      repoName: 'acme/wc-design-system',
      framework: 'web-components',
      branch: 'feat/button-scale-api-rename',
      commitSha: 'd91f602',
      prNumber: 129,
      recordedAt: '2026-02-12T20:05:00.000Z',
      healthScore: 81,
      driftErrors: 2,
      driftWarnings: 2,
      complianceScore: 78,
      passRate: 60,
      scopedComponents: ['acme-button'],
      models: makeModelScores(76, 78, 80),
      topHallucinations: [
        {
          ruleId: 'behavioral/hallucinated-prop',
          modelId: 'anthropic/claude-sonnet-4',
          component: 'acme-button',
          symbol: 'size',
          actual: 'size="lg"',
          expected: ['scale="s"', 'scale="m"', 'scale="l"'],
          suggestion: 'Replace deprecated `size="lg"` with `scale="l"` in AGENTS.md and examples.',
          occurrences: 3,
          totalTaskRuns: 5,
          sampleMessage:
            'Attribute "size" is not a valid prop on <acme-button>. Did you mean "scale"?',
        },
        {
          ruleId: 'behavioral/invalid-enum-value',
          modelId: 'google/gemini-2.5-pro',
          component: 'acme-button',
          symbol: 'scale',
          actual: 'scale="lg"',
          expected: ['s', 'm', 'l'],
          suggestion: 'Document exact scale enum values ("s" | "m" | "l") in AGENTS.md.',
          occurrences: 2,
          totalTaskRuns: 5,
          sampleMessage: 'Invalid value "lg" for attribute "scale". Expected one of: s, m, l.',
        },
      ],
      suggestedPatchDiff: [
        '--- a/AGENTS.md',
        '+++ b/AGENTS.md',
        '@@ -18,7 +18,8 @@',
        ' ### `<acme-button>`',
        ' - `appearance`: `"primary" | "secondary" | "destructive" | "ghost"`',
        '-- `size`: `"sm" | "md" | "lg"`',
        '+- `scale`: `"s" | "m" | "l"` (renamed from `size` in PR #129; never use `size="lg"`)',
        '+- Guardrail: Use `scale="l"` instead of `size="lg"`.',
      ].join('\n'),
    },
    {
      id: 'run_wc_131',
      repoId: 'acme/wc-design-system',
      repoName: 'acme/wc-design-system',
      framework: 'web-components',
      branch: 'docs/apply-agents-patch-pr-129',
      commitSha: 'e54a11c',
      prNumber: 131,
      recordedAt: '2026-02-13T11:15:00.000Z',
      healthScore: 95,
      driftErrors: 0,
      driftWarnings: 1,
      complianceScore: 94,
      passRate: 93.33,
      scopedComponents: ['acme-button', 'acme-modal'],
      models: makeModelScores(95, 92, 95),
      topHallucinations: [
        {
          ruleId: 'behavioral/raw-style-bypass',
          modelId: 'google/gemini-2.5-pro',
          component: 'acme-modal',
          symbol: 'gap',
          actual: '16px',
          expected: ['var(--acme-space-4)'],
          suggestion: 'Use var(--acme-space-4) instead of raw 16px.',
          occurrences: 1,
          totalTaskRuns: 5,
          sampleMessage: 'Raw pixel spacing "16px" bypasses design tokens.',
        },
      ],
    },
    {
      id: 'run_wc_136',
      repoId: 'acme/wc-design-system',
      repoName: 'acme/wc-design-system',
      framework: 'web-components',
      branch: 'feat/data-table-slot-guardrails',
      commitSha: 'f88b31e',
      prNumber: 136,
      recordedAt: '2026-02-17T16:50:00.000Z',
      healthScore: 99,
      driftErrors: 0,
      driftWarnings: 0,
      complianceScore: 98,
      passRate: 100,
      scopedComponents: ['acme-data-table', 'acme-button', 'acme-badge'],
      models: makeModelScores(99, 97, 98),
      topHallucinations: [],
      suggestedPatchDiff: [
        '--- a/AGENTS.md',
        '+++ b/AGENTS.md',
        '@@ -41,3 +41,6 @@',
        ' ### `<acme-data-table>`',
        ' - Required attributes: `columns`, `rows`',
        '+- Slots: `toolbar`, `empty-state`, `row-actions`',
        '+- Events: `acme-sort-change`, `acme-selection-change`',
      ].join('\n'),
    },
  ];

  const reactRuns: DashboardRunInput[] = [
    {
      id: 'run_react_41',
      repoId: 'acme/react-ui',
      repoName: 'acme/react-ui',
      framework: 'react',
      branch: 'chore/ds-lint-init',
      commitSha: '104ad9c',
      prNumber: 41,
      recordedAt: '2026-02-03T10:00:00.000Z',
      healthScore: 70,
      driftErrors: 5,
      driftWarnings: 4,
      complianceScore: 68,
      passRate: 40,
      scopedComponents: ['Button', 'Dialog', 'TextField'],
      models: makeModelScores(71, 66, 67),
      topHallucinations: [
        {
          ruleId: 'behavioral/invalid-enum-value',
          modelId: 'openai/gpt-4.1',
          component: 'Button',
          symbol: 'tone',
          actual: 'danger',
          expected: ['neutral', 'accent', 'destructive'],
          suggestion: 'Use tone="destructive" instead of tone="danger".',
          occurrences: 3,
          totalTaskRuns: 5,
          sampleMessage: 'Invalid enum value "danger" for prop "tone" on <Button>.',
        },
      ],
    },
    {
      id: 'run_react_45',
      repoId: 'acme/react-ui',
      repoName: 'acme/react-ui',
      framework: 'react',
      branch: 'docs/sync-button-dialog-props',
      commitSha: '295bc4e',
      prNumber: 45,
      recordedAt: '2026-02-06T13:20:00.000Z',
      healthScore: 78,
      driftErrors: 2,
      driftWarnings: 3,
      complianceScore: 74,
      passRate: 60,
      scopedComponents: ['Button', 'Dialog'],
      models: makeModelScores(77, 72, 73),
      topHallucinations: [
        {
          ruleId: 'behavioral/missing-required-prop',
          modelId: 'google/gemini-2.5-pro',
          component: 'Dialog',
          symbol: 'ariaLabel',
          expected: ['ariaLabel'],
          suggestion: 'Provide required prop `ariaLabel` on <Dialog>.',
          occurrences: 2,
          totalTaskRuns: 5,
          sampleMessage: 'Missing required prop "ariaLabel" on <Dialog>.',
        },
      ],
    },
    {
      id: 'run_react_50',
      repoId: 'acme/react-ui',
      repoName: 'acme/react-ui',
      framework: 'react',
      branch: 'docs/add-css-var-token-map',
      commitSha: '3c1f09a',
      prNumber: 50,
      recordedAt: '2026-02-10T09:45:00.000Z',
      healthScore: 86,
      driftErrors: 1,
      driftWarnings: 1,
      complianceScore: 82,
      passRate: 80,
      scopedComponents: ['DataTable', 'TextField'],
      models: makeModelScores(85, 79, 82),
      topHallucinations: [
        {
          ruleId: 'behavioral/raw-style-bypass',
          modelId: 'google/gemini-2.5-pro',
          component: 'DataTable',
          symbol: 'color',
          actual: '#2563eb',
          expected: ['var(--ui-color-accent)'],
          suggestion: 'Use var(--ui-color-accent) instead of raw hex #2563eb.',
          occurrences: 2,
          totalTaskRuns: 5,
          sampleMessage: 'Raw hex color "#2563eb" bypasses design system tokens.',
        },
      ],
    },
    {
      id: 'run_react_54',
      repoId: 'acme/react-ui',
      repoName: 'acme/react-ui',
      framework: 'react',
      branch: 'feat/dialog-onOpenChange-migration',
      commitSha: '4d82ae0',
      prNumber: 54,
      recordedAt: '2026-02-13T17:30:00.000Z',
      healthScore: 79,
      driftErrors: 2,
      driftWarnings: 2,
      complianceScore: 76,
      passRate: 60,
      scopedComponents: ['Dialog'],
      models: makeModelScores(74, 75, 79),
      topHallucinations: [
        {
          ruleId: 'behavioral/hallucinated-prop',
          modelId: 'anthropic/claude-sonnet-4',
          component: 'Dialog',
          symbol: 'onClose',
          actual: 'onClose={handleClose}',
          expected: ['onOpenChange'],
          suggestion: 'Replace `onClose` with `onOpenChange={(open) => ...}` in AGENTS.md.',
          occurrences: 4,
          totalTaskRuns: 5,
          sampleMessage: 'Prop "onClose" does not exist on <Dialog>. Expected "onOpenChange".',
        },
      ],
      suggestedPatchDiff: [
        '--- a/AGENTS.md',
        '+++ b/AGENTS.md',
        '@@ -32,5 +32,6 @@',
        ' ### `<Dialog>`',
        ' - Required props: `open`, `ariaLabel`, `onOpenChange`',
        '-- Callback: `onClose={() => void}`',
        '+- Callback: `onOpenChange={(nextOpen: boolean) => void}` (do NOT use `onClose`)',
      ].join('\n'),
    },
    {
      id: 'run_react_57',
      repoId: 'acme/react-ui',
      repoName: 'acme/react-ui',
      framework: 'react',
      branch: 'docs/fix-dialog-callback-doc',
      commitSha: '5e77f12',
      prNumber: 57,
      recordedAt: '2026-02-15T12:10:00.000Z',
      healthScore: 93,
      driftErrors: 0,
      driftWarnings: 1,
      complianceScore: 91,
      passRate: 93.33,
      scopedComponents: ['Dialog', 'Button'],
      models: makeModelScores(93, 89, 91),
      topHallucinations: [],
    },
    {
      id: 'run_react_61',
      repoId: 'acme/react-ui',
      repoName: 'acme/react-ui',
      framework: 'react',
      branch: 'feat/toolbar-filter-chips',
      commitSha: '6f90c33',
      prNumber: 61,
      recordedAt: '2026-02-17T15:05:00.000Z',
      healthScore: 96,
      driftErrors: 0,
      driftWarnings: 0,
      complianceScore: 95,
      passRate: 100,
      scopedComponents: ['Toolbar', 'FilterChip', 'Button'],
      models: makeModelScores(97, 93, 95),
      topHallucinations: [],
    },
  ];

  for (const run of wcRuns) {
    await store.recordRun(run);
  }
  await store.updateRepoPlan('acme/wc-design-system', 'team');

  for (const run of reactRuns) {
    await store.recordRun(run);
  }
  await store.updateRepoPlan('acme/react-ui', 'free');
}
