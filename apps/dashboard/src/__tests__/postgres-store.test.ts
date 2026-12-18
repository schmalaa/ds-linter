import { describe, expect, it } from 'vitest';
import {
  PostgresDashboardStore,
  type SqlQueryResult,
  type SqlQueryable,
  resolvePostgresConnectionString,
} from '../postgres-store.js';

/**
 * Lightweight in-memory SQL double implementing the exact queries issued by
 * `PostgresDashboardStore` so unit tests verify schema init, upserts, ordering,
 * trend deltas, and plan updates with zero network calls.
 */
function createFakePostgresQueryable(): {
  queryable: SqlQueryable;
  executedSql: string[];
} {
  const repos = new Map<
    string,
    { repo_id: string; repo_name: string; framework: string; plan: string }
  >();
  const runs = new Map<string, Record<string, unknown>>();
  const executedSql: string[] = [];

  const queryable: SqlQueryable = {
    async query<Row = Record<string, unknown>>(
      text: string,
      values: readonly unknown[] = [],
    ): Promise<SqlQueryResult<Row>> {
      const sql = text.trim();
      executedSql.push(sql);

      if (sql.startsWith('CREATE TABLE') || sql.startsWith('CREATE INDEX')) {
        return { rows: [] };
      }

      if (sql.startsWith('INSERT INTO ds_lint_repos') && sql.includes('RETURNING')) {
        const [repoId, plan] = values as [string, string];
        const existing = repos.get(repoId);
        const record = {
          repo_id: repoId,
          repo_name: existing?.repo_name ?? repoId,
          framework: existing?.framework ?? 'mixed',
          plan,
        };
        repos.set(repoId, record);
        return { rows: [record as unknown as Row] };
      }

      if (sql.startsWith('INSERT INTO ds_lint_repos')) {
        const [repoId, repoName, framework] = values as [string, string, string];
        const existing = repos.get(repoId);
        repos.set(repoId, {
          repo_id: repoId,
          repo_name: repoName,
          framework,
          plan: existing?.plan ?? 'free',
        });
        return { rows: [] };
      }

      if (sql.startsWith('INSERT INTO ds_lint_runs')) {
        const [
          id,
          repo_id,
          repo_name,
          framework,
          branch,
          commit_sha,
          pr_number,
          recorded_at,
          health_score,
          health_grade,
          drift_errors,
          drift_warnings,
          compliance_score,
          compliance_grade,
          pass_rate,
          scoped_components,
          models,
          top_hallucinations,
          suggested_patch_diff,
        ] = values;
        runs.set(String(id), {
          id,
          repo_id,
          repo_name,
          framework,
          branch,
          commit_sha,
          pr_number,
          recorded_at,
          health_score,
          health_grade,
          drift_errors,
          drift_warnings,
          compliance_score,
          compliance_grade,
          pass_rate,
          scoped_components,
          models,
          top_hallucinations,
          suggested_patch_diff,
        });
        return { rows: [] };
      }

      if (sql.startsWith('SELECT repo_id, repo_name, framework, plan')) {
        const rows = [...repos.values()].sort((a, b) => a.repo_name.localeCompare(b.repo_name));
        return { rows: rows as Row[] };
      }

      if (sql.startsWith('SELECT *') && sql.includes('WHERE repo_id = $1')) {
        const [repoId] = values as [string];
        const rows = [...runs.values()]
          .filter((r) => r.repo_id === repoId)
          .sort((a, b) => String(a.recorded_at).localeCompare(String(b.recorded_at)));
        return { rows: rows as Row[] };
      }

      if (sql.startsWith('SELECT *') && sql.includes('FROM ds_lint_runs')) {
        const rows = [...runs.values()].sort((a, b) =>
          String(a.recorded_at).localeCompare(String(b.recorded_at)),
        );
        return { rows: rows as Row[] };
      }

      if (sql.startsWith('UPDATE ds_lint_repos')) {
        const [repoId, plan] = values as [string, string];
        const existing = repos.get(repoId);
        if (!existing) return { rows: [] };
        existing.plan = plan;
        return { rows: [existing as unknown as Row] };
      }

      throw new Error(`Unexpected SQL in test double: ${sql}`);
    },
  };

  return { queryable, executedSql };
}

describe('PostgresDashboardStore', () => {
  it('auto-creates schema once, records runs, computes trendDelta, and updates repo plans', async () => {
    const { queryable, executedSql } = createFakePostgresQueryable();
    const store = new PostgresDashboardStore({ queryable });

    await store.recordRun({
      id: 'run-1',
      repoId: 'acme/ui',
      repoName: 'Acme UI',
      framework: 'react',
      branch: 'main',
      recordedAt: '2026-12-18T10:00:00.000Z',
      healthScore: 85,
      driftErrors: 0,
      driftWarnings: 1,
      complianceScore: 80,
      passRate: 80,
      scopedComponents: ['Button'],
      models: [
        {
          modelId: 'anthropic:claude-sonnet',
          provider: 'anthropic',
          model: 'claude-sonnet',
          score: 80,
          grade: 'B',
          passRate: 80,
        },
      ],
      topHallucinations: [],
    });

    await store.recordRun({
      id: 'run-2',
      repoId: 'acme/ui',
      repoName: 'Acme UI',
      framework: 'react',
      branch: 'feat/tokens',
      prNumber: 42,
      recordedAt: '2026-12-18T11:00:00.000Z',
      healthScore: 100,
      driftErrors: 0,
      driftWarnings: 0,
      complianceScore: 96,
      passRate: 100,
      scopedComponents: ['Button', 'Dialog'],
      models: [],
      topHallucinations: [],
      suggestedPatchDiff: '--- a/AGENTS.md\n+++ b/AGENTS.md\n',
    });

    const repos = await store.listRepos();
    expect(repos).toHaveLength(1);
    expect(repos[0]?.runCount).toBe(2);
    expect(repos[0]?.trendDelta).toBe(16);
    expect(repos[0]?.latestRun?.prNumber).toBe(42);
    expect(repos[0]?.plan).toBe('free');

    // Schema DDL ran only once despite multiple queries
    const ddlCalls = executedSql.filter((s) => s.startsWith('CREATE '));
    expect(ddlCalls).toHaveLength(3);

    // Plan update persists (and upserts new repo if not previously seen)
    const upgraded = await store.updateRepoPlan('acme/ui', 'team');
    expect(upgraded.plan).toBe('team');
    const createdRepo = await store.updateRepoPlan('new/repo', 'enterprise');
    expect(createdRepo.plan).toBe('enterprise');
    expect(createdRepo.runCount).toBe(0);
  });

  it('resolves Postgres connection strings from standard Vercel/Neon/Supabase/Prisma env vars', () => {
    expect(resolvePostgresConnectionString({})).toBeUndefined();
    expect(
      resolvePostgresConnectionString({ DATABASE_URL: 'https://not-postgres' }),
    ).toBeUndefined();
    expect(
      resolvePostgresConnectionString({
        POSTGRES_URL:
          'postgresql://user:pass@ep-cool.us-east-1.aws.neon.tech/neondb?sslmode=require',
      }),
    ).toContain('neon.tech');
    expect(
      resolvePostgresConnectionString({
        DATABASE_URL: 'postgres://user:pass@db.example.com:5432/postgres',
      }),
    ).toContain('db.example.com');
  });
});
