import { randomUUID } from 'node:crypto';
import { type ScoreGrade, scoreToGrade } from '@ds-linter/core';
import { Pool, type PoolConfig } from 'pg';
import type {
  DashboardHallucination,
  DashboardModelScore,
  DashboardPlan,
  DashboardRepoSummary,
  DashboardRunInput,
  DashboardRunRecord,
  DashboardStore,
} from './store.js';

export interface SqlQueryResult<Row = Record<string, unknown>> {
  rows: Row[];
}

/**
 * Minimal query interface satisfied by `pg.Pool` and injectable test doubles.
 */
export interface SqlQueryable {
  query<Row = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<SqlQueryResult<Row>>;
  end?: () => Promise<void>;
}

export interface PostgresDashboardStoreOptions {
  connectionString?: string;
  queryable?: SqlQueryable;
  poolConfig?: Omit<PoolConfig, 'connectionString'>;
}

interface RepoRow {
  repo_id: string;
  repo_name: string;
  framework: string;
  plan: string;
}

interface RunRow {
  id: string;
  repo_id: string;
  repo_name: string;
  framework: string;
  branch: string;
  commit_sha: string | null;
  pr_number: number | null;
  recorded_at: string | Date;
  health_score: number;
  health_grade: string;
  drift_errors: number;
  drift_warnings: number;
  compliance_score: number | null;
  compliance_grade: string | null;
  pass_rate: number | null;
  scoped_components: unknown;
  models: unknown;
  top_hallucinations: unknown;
  suggested_patch_diff: string | null;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ds_lint_repos (
    repo_id TEXT PRIMARY KEY,
    repo_name TEXT NOT NULL,
    framework TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS ds_lint_runs (
    id TEXT PRIMARY KEY,
    repo_id TEXT NOT NULL REFERENCES ds_lint_repos(repo_id) ON DELETE CASCADE,
    repo_name TEXT NOT NULL,
    framework TEXT NOT NULL,
    branch TEXT NOT NULL,
    commit_sha TEXT,
    pr_number INTEGER,
    recorded_at TIMESTAMPTZ NOT NULL,
    health_score INTEGER NOT NULL,
    health_grade TEXT NOT NULL,
    drift_errors INTEGER NOT NULL DEFAULT 0,
    drift_warnings INTEGER NOT NULL DEFAULT 0,
    compliance_score INTEGER,
    compliance_grade TEXT,
    pass_rate DOUBLE PRECISION,
    scoped_components JSONB NOT NULL DEFAULT '[]'::jsonb,
    models JSONB NOT NULL DEFAULT '[]'::jsonb,
    top_hallucinations JSONB NOT NULL DEFAULT '[]'::jsonb,
    suggested_patch_diff TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ds_lint_runs_repo_recorded
    ON ds_lint_runs (repo_id, recorded_at ASC)`,
] as const;

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)));
}

function isLocalConnectionString(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1'
    );
  } catch {
    return false;
  }
}

function parsePlan(value: string): DashboardPlan {
  if (value === 'team' || value === 'enterprise') {
    return value;
  }
  return 'free';
}

function parseGrade(value: string | null, fallbackScore: number): ScoreGrade {
  if (value === 'A' || value === 'B' || value === 'C' || value === 'D' || value === 'F') {
    return value;
  }
  return scoreToGrade(fallbackScore);
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) {
    return raw as T[];
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function rowToRunRecord(row: RunRow): DashboardRunRecord {
  const healthScore = clampScore(Number(row.health_score));
  const complianceScore =
    row.compliance_score !== null && row.compliance_score !== undefined
      ? clampScore(Number(row.compliance_score))
      : undefined;

  const recordedAt =
    row.recorded_at instanceof Date ? row.recorded_at.toISOString() : String(row.recorded_at);

  return {
    id: row.id,
    repoId: row.repo_id,
    repoName: row.repo_name,
    framework: row.framework,
    branch: row.branch,
    ...(row.commit_sha ? { commitSha: row.commit_sha } : {}),
    ...(row.pr_number !== null && row.pr_number !== undefined
      ? { prNumber: Number(row.pr_number) }
      : {}),
    recordedAt,
    healthScore,
    healthGrade: parseGrade(row.health_grade, healthScore),
    driftErrors: Math.max(0, Number(row.drift_errors ?? 0)),
    driftWarnings: Math.max(0, Number(row.drift_warnings ?? 0)),
    ...(complianceScore !== undefined
      ? {
          complianceScore,
          complianceGrade: parseGrade(row.compliance_grade, complianceScore),
        }
      : {}),
    ...(row.pass_rate !== null && row.pass_rate !== undefined
      ? { passRate: Number(row.pass_rate) }
      : {}),
    scopedComponents: parseJsonArray<string>(row.scoped_components),
    models: parseJsonArray<DashboardModelScore>(row.models),
    topHallucinations: parseJsonArray<DashboardHallucination>(row.top_hallucinations),
    ...(row.suggested_patch_diff ? { suggestedPatchDiff: row.suggested_patch_diff } : {}),
  };
}

function effectiveScore(run: DashboardRunRecord): number {
  return run.complianceScore ?? run.healthScore;
}

/**
 * Production Postgres implementation of `DashboardStore`.
 * Compatible with Neon Postgres, Supabase Postgres, Prisma Postgres, and local Postgres
 * via `POSTGRES_URL` or `DATABASE_URL`. Auto-initializes tables idempotently on first query.
 */
export class PostgresDashboardStore implements DashboardStore {
  private readonly db: SqlQueryable;
  private readonly ownsPool: boolean;
  private schemaReadyPromise?: Promise<void>;

  constructor(options: PostgresDashboardStoreOptions) {
    if (options.queryable) {
      this.db = options.queryable;
      this.ownsPool = false;
      return;
    }

    const connectionString = options.connectionString?.trim();
    if (!connectionString) {
      throw new Error(
        'PostgresDashboardStore requires a non-empty connectionString (POSTGRES_URL or DATABASE_URL).',
      );
    }

    const useSsl = !isLocalConnectionString(connectionString);
    this.db = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      ...options.poolConfig,
    });
    this.ownsPool = true;
  }

  async ensureSchema(): Promise<void> {
    if (!this.schemaReadyPromise) {
      this.schemaReadyPromise = (async () => {
        for (const sql of SCHEMA_STATEMENTS) {
          await this.db.query(sql);
        }
      })().catch((error) => {
        this.schemaReadyPromise = undefined;
        throw error;
      });
    }
    await this.schemaReadyPromise;
  }

  async listRepos(): Promise<DashboardRepoSummary[]> {
    await this.ensureSchema();
    const reposResult = await this.db.query<RepoRow>(
      `SELECT repo_id, repo_name, framework, plan
       FROM ds_lint_repos
       ORDER BY repo_name ASC, repo_id ASC`,
    );

    const runsResult = await this.db.query<RunRow>(
      `SELECT *
       FROM ds_lint_runs
       ORDER BY recorded_at ASC, id ASC`,
    );

    const runsByRepo = new Map<string, DashboardRunRecord[]>();
    for (const row of runsResult.rows) {
      const record = rowToRunRecord(row);
      const list = runsByRepo.get(record.repoId);
      if (list) {
        list.push(record);
      } else {
        runsByRepo.set(record.repoId, [record]);
      }
    }

    return reposResult.rows.map((repo) => {
      const runs = runsByRepo.get(repo.repo_id) ?? [];
      const latestRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
      const previousRun = runs.length > 1 ? runs[runs.length - 2] : undefined;
      const trendDelta =
        latestRun && previousRun ? effectiveScore(latestRun) - effectiveScore(previousRun) : 0;

      return {
        repoId: repo.repo_id,
        repoName: repo.repo_name,
        framework: repo.framework,
        plan: parsePlan(repo.plan),
        ...(latestRun ? { latestRun } : {}),
        runCount: runs.length,
        trendDelta,
      };
    });
  }

  async getRepoRuns(repoId: string): Promise<DashboardRunRecord[]> {
    await this.ensureSchema();
    const result = await this.db.query<RunRow>(
      `SELECT *
       FROM ds_lint_runs
       WHERE repo_id = $1
       ORDER BY recorded_at ASC, id ASC`,
      [repoId],
    );
    return result.rows.map(rowToRunRecord);
  }

  async recordRun(input: DashboardRunInput): Promise<DashboardRunRecord> {
    await this.ensureSchema();

    const id = input.id?.trim() || `run_${randomUUID().slice(0, 12)}`;
    const recordedAt = input.recordedAt ?? new Date().toISOString();
    const healthScore = clampScore(input.healthScore);
    const healthGrade = input.healthGrade ?? scoreToGrade(healthScore);
    const complianceScore =
      input.complianceScore !== undefined ? clampScore(input.complianceScore) : undefined;
    const complianceGrade =
      complianceScore !== undefined
        ? (input.complianceGrade ?? scoreToGrade(complianceScore))
        : undefined;

    await this.db.query(
      `INSERT INTO ds_lint_repos (repo_id, repo_name, framework, plan, updated_at)
       VALUES ($1, $2, $3, 'free', NOW())
       ON CONFLICT (repo_id) DO UPDATE
       SET repo_name = EXCLUDED.repo_name,
           framework = EXCLUDED.framework,
           updated_at = NOW()`,
      [input.repoId, input.repoName, input.framework],
    );

    await this.db.query(
      `INSERT INTO ds_lint_runs (
        id, repo_id, repo_name, framework, branch, commit_sha, pr_number, recorded_at,
        health_score, health_grade, drift_errors, drift_warnings,
        compliance_score, compliance_grade, pass_rate,
        scoped_components, models, top_hallucinations, suggested_patch_diff
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12,
        $13, $14, $15,
        $16::jsonb, $17::jsonb, $18::jsonb, $19
      )
      ON CONFLICT (id) DO UPDATE SET
        health_score = EXCLUDED.health_score,
        health_grade = EXCLUDED.health_grade,
        drift_errors = EXCLUDED.drift_errors,
        drift_warnings = EXCLUDED.drift_warnings,
        compliance_score = EXCLUDED.compliance_score,
        compliance_grade = EXCLUDED.compliance_grade,
        pass_rate = EXCLUDED.pass_rate,
        scoped_components = EXCLUDED.scoped_components,
        models = EXCLUDED.models,
        top_hallucinations = EXCLUDED.top_hallucinations,
        suggested_patch_diff = EXCLUDED.suggested_patch_diff`,
      [
        id,
        input.repoId,
        input.repoName,
        input.framework,
        input.branch,
        input.commitSha ?? null,
        input.prNumber ?? null,
        recordedAt,
        healthScore,
        healthGrade,
        Math.max(0, Math.round(input.driftErrors)),
        Math.max(0, Math.round(input.driftWarnings)),
        complianceScore ?? null,
        complianceGrade ?? null,
        input.passRate ?? null,
        JSON.stringify(input.scopedComponents),
        JSON.stringify(input.models),
        JSON.stringify(input.topHallucinations),
        input.suggestedPatchDiff ?? null,
      ],
    );

    return {
      id,
      repoId: input.repoId,
      repoName: input.repoName,
      framework: input.framework,
      branch: input.branch,
      ...(input.commitSha !== undefined ? { commitSha: input.commitSha } : {}),
      ...(input.prNumber !== undefined ? { prNumber: input.prNumber } : {}),
      recordedAt,
      healthScore,
      healthGrade,
      driftErrors: Math.max(0, Math.round(input.driftErrors)),
      driftWarnings: Math.max(0, Math.round(input.driftWarnings)),
      ...(complianceScore !== undefined && complianceGrade !== undefined
        ? { complianceScore, complianceGrade }
        : {}),
      ...(input.passRate !== undefined ? { passRate: input.passRate } : {}),
      scopedComponents: [...input.scopedComponents],
      models: [...input.models],
      topHallucinations: [...input.topHallucinations],
      ...(input.suggestedPatchDiff !== undefined
        ? { suggestedPatchDiff: input.suggestedPatchDiff }
        : {}),
    };
  }

  async updateRepoPlan(repoId: string, plan: DashboardPlan): Promise<DashboardRepoSummary> {
    await this.ensureSchema();
    const updated = await this.db.query<RepoRow>(
      `INSERT INTO ds_lint_repos (repo_id, repo_name, framework, plan, updated_at)
       VALUES ($1, $1, 'mixed', $2, NOW())
       ON CONFLICT (repo_id) DO UPDATE
       SET plan = EXCLUDED.plan, updated_at = NOW()
       RETURNING repo_id, repo_name, framework, plan`,
      [repoId, plan],
    );

    const row = updated.rows[0] ?? {
      repo_id: repoId,
      repo_name: repoId,
      framework: 'mixed',
      plan,
    };

    const runs = await this.getRepoRuns(repoId);
    const latestRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
    const previousRun = runs.length > 1 ? runs[runs.length - 2] : undefined;
    const trendDelta =
      latestRun && previousRun ? effectiveScore(latestRun) - effectiveScore(previousRun) : 0;

    return {
      repoId: row.repo_id,
      repoName: row.repo_name,
      framework: row.framework,
      plan: parsePlan(row.plan),
      ...(latestRun ? { latestRun } : {}),
      runCount: runs.length,
      trendDelta,
    };
  }

  async close(): Promise<void> {
    if (this.ownsPool && this.db.end) {
      await this.db.end();
    }
  }
}

/**
 * Resolves a Postgres connection string from standard Vercel/Neon/Supabase/Prisma env vars.
 */
export function resolvePostgresConnectionString(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const candidates = [
    env.POSTGRES_URL,
    env.DATABASE_URL,
    env.POSTGRES_PRISMA_URL,
    env.NEON_DATABASE_URL,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed;
    }
  }
  return undefined;
}
