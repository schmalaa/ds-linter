import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runEvalCommand } from '../commands/eval.js';
import { runCliAsync } from '../index.js';

const tempDirs: string[] = [];

async function createTempRepo(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('Phase 3 ds-lint eval command (scoping, caching, PR comment, regression gate)', () => {
  it('runs scoped dry-run evals, populates and hits FileEvalCache, and writes JSON + PR comment Markdown', async () => {
    const repo = await createTempRepo('ds-lint-eval-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await mkdir(join(repo, 'styles'), { recursive: true });

    await writeFile(
      join(repo, 'package.json'),
      JSON.stringify({ name: '@acme/eval-ui', version: '1.0.0' }, null, 2),
      'utf8',
    );

    await writeFile(
      join(repo, 'src', 'components', 'Button.tsx'),
      [
        'export interface ButtonProps {',
        "  variant: 'primary' | 'danger';",
        "  scale?: 's' | 'm' | 'l';",
        '}',
        'export function Button(props: ButtonProps) {',
        '  return <button>{props.variant}</button>;',
        '}',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      join(repo, 'src', 'components', 'Badge.tsx'),
      [
        'export interface BadgeProps {',
        "  tone?: 'info' | 'warning';",
        '}',
        'export function Badge(props: BadgeProps) {',
        '  return <span>{props.tone}</span>;',
        '}',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      join(repo, 'styles', 'tokens.css'),
      ':root {\n  --acme-color-primary: #0055ff;\n}\n',
      'utf8',
    );

    // Compile clean AGENTS.md first so static drift is 0 errors
    expect((await runCliAsync(['init'], { cwd: repo })).exitCode).toBe(0);
    expect((await runCliAsync(['compile'], { cwd: repo })).exitCode).toBe(0);

    const reportPath = join(repo, 'out', 'report.json');
    const summaryPath = join(repo, 'out', 'summary.md');

    // Run 1: Scoped only to Button.tsx -> cache miss
    const run1 = await runCliAsync(
      [
        'eval',
        '--dry-run',
        '--mode',
        'scoped',
        '--changed-files',
        'src/components/Button.tsx',
        '--report-out',
        reportPath,
        '--summary-out',
        summaryPath,
        '--format',
        'json',
      ],
      { cwd: repo },
    );

    expect(run1.exitCode).toBe(0);
    const json1 = JSON.parse(run1.stdout) as {
      scopedComponents: string[];
      drift: { healthScore: number; errorCount: number };
      behavioral: { score: number; cache: { hits: number; misses: number } };
    };
    expect(json1.scopedComponents).toEqual(['Button']);
    expect(json1.drift.healthScore).toBe(100);
    expect(json1.drift.errorCount).toBe(0);
    expect(json1.behavioral.score).toBe(100);
    expect(json1.behavioral.cache.hits).toBe(0);
    expect(json1.behavioral.cache.misses).toBeGreaterThan(0);

    // Verify artifact files match action/action.yml contract
    const savedReport = JSON.parse(await readFile(reportPath, 'utf8')) as {
      drift: { healthScore: number; errorCount: number };
      behavioral: { score: number };
      scopedComponents: string[];
    };
    expect(savedReport.drift.healthScore).toBe(100);
    expect(savedReport.behavioral.score).toBe(100);
    expect(savedReport.scopedComponents).toEqual(['Button']);

    const savedSummary = await readFile(summaryPath, 'utf8');
    expect(savedSummary).toContain('<!-- ds-lint:pr-report -->');
    expect(savedSummary).toContain('Button');

    // Run 2: Identical run hits FileEvalCache 100%
    const run2 = await runCliAsync(
      [
        'eval',
        '--dry-run',
        '--mode',
        'scoped',
        '--changed-files',
        'src/components/Button.tsx',
        '--format',
        'json',
      ],
      { cwd: repo },
    );

    expect(run2.exitCode).toBe(0);
    const json2 = JSON.parse(run2.stdout) as {
      behavioral: { cache: { hits: number; misses: number } };
    };
    expect(json2.behavioral.cache.hits).toBe(json1.behavioral.cache.misses);
    expect(json2.behavioral.cache.misses).toBe(0);
  });

  it('detects behavioral regressions, generates guardrail patch diffs, and respects --fail-on-regression', async () => {
    const repo = await createTempRepo('ds-lint-eval-regress-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await mkdir(join(repo, 'styles'), { recursive: true });

    await writeFile(
      join(repo, 'src', 'components', 'Button.tsx'),
      [
        'export interface ButtonProps {',
        "  variant: 'primary' | 'danger';",
        "  scale?: 's' | 'm' | 'l';",
        '}',
        'export function Button(props: ButtonProps) {',
        '  return <button>{props.variant}</button>;',
        '}',
      ].join('\n'),
      'utf8',
    );
    await writeFile(
      join(repo, 'styles', 'tokens.css'),
      ':root {\n  --acme-color-primary: #0055ff;\n}\n',
      'utf8',
    );
    expect((await runCliAsync(['compile'], { cwd: repo })).exitCode).toBe(0);

    // Advisory by default (exit 0 even when regressed)
    const advisory = await runCliAsync(
      [
        'eval',
        '--dry-run',
        '--mock-mode',
        'hallucinating',
        '--baseline-score',
        '96',
        '--cache-dir',
        '.cache-advisory',
        '--format',
        'json',
      ],
      { cwd: repo },
    );
    expect(advisory.exitCode).toBe(0);
    const advJson = JSON.parse(advisory.stdout) as {
      behavioral: { regressed: boolean; scoreDelta: number; topHallucinations: unknown[] };
      suggestedPatch: { hasChanges: boolean; guardrailNotes: string[]; unifiedDiff: string };
      prCommentMarkdown: string;
    };
    expect(advJson.behavioral.regressed).toBe(true);
    expect(advJson.behavioral.scoreDelta).toBeLessThan(0);
    expect(advJson.behavioral.topHallucinations.length).toBeGreaterThan(0);
    expect(advJson.suggestedPatch.hasChanges).toBe(true);
    expect(advJson.suggestedPatch.guardrailNotes.length).toBeGreaterThan(0);
    expect(advJson.suggestedPatch.unifiedDiff).toContain('## Hallucination Guardrails');
    expect(advJson.prCommentMarkdown).toContain('Suggested `AGENTS.md` Patch');

    // Blocking when --fail-on-regression is set
    const blocking = await runCliAsync(
      [
        'eval',
        '--dry-run',
        '--mock-mode',
        'hallucinating',
        '--baseline-score',
        '96',
        '--fail-on-regression',
        '--cache-dir',
        '.cache-advisory',
      ],
      { cwd: repo },
    );
    expect(blocking.exitCode).toBe(1);
    expect(blocking.stdout).toContain('Behavioral Eval');
  });

  it('uploads eval report payload to a dashboard /api/runs endpoint with Bearer auth', async () => {
    const repo = await createTempRepo('ds-lint-eval-upload-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await writeFile(
      join(repo, 'package.json'),
      JSON.stringify({ name: '@acme/upload-ui', version: '1.0.0' }),
      'utf8',
    );
    await writeFile(
      join(repo, 'src', 'components', 'Button.tsx'),
      `export interface ButtonProps { variant?: 'primary' | 'danger'; }\nexport function Button(_p: ButtonProps) { return <button />; }\n`,
      'utf8',
    );
    expect((await runCliAsync(['compile'], { cwd: repo })).exitCode).toBe(0);

    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody: Record<string, unknown> | undefined;

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      capturedAuth = headers.authorization ?? '';
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ run: { id: 'run-1' } }), { status: 201 });
    };

    const res = await runEvalCommand({
      cwd: repo,
      mode: 'full',
      dryRun: true,
      failOnDrift: true,
      failOnRegression: false,
      passThreshold: 90,
      cacheDir: '.cache-upload',
      postComment: false,
      ci: true,
      uploadUrl: 'http://127.0.0.1:4174',
      uploadToken: 'secret-token-123',
      formatJson: true,
      fetchImpl: mockFetch,
      env: { GITHUB_REPOSITORY: 'acme/upload-ui', GITHUB_HEAD_REF: 'feat/button' },
    });

    expect(res.exitCode).toBe(0);
    expect(capturedUrl).toBe('http://127.0.0.1:4174/api/runs');
    expect(capturedAuth).toBe('Bearer secret-token-123');
    expect(capturedBody?.repoId).toBe('acme/upload-ui');
    expect(capturedBody?.branch).toBe('feat/button');
    expect(capturedBody?.drift).toBeDefined();
    expect(capturedBody?.behavioral).toBeDefined();

    const json = JSON.parse(res.stdout) as { upload?: { uploaded: boolean; status: number } };
    expect(json.upload?.uploaded).toBe(true);
    expect(json.upload?.status).toBe(201);
  });

  it('automatically fetches stored Team baseline from ds-linter-cloud when --upload-url is set', async () => {
    const repo = await createTempRepo('ds-lint-eval-cloud-baseline-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await writeFile(
      join(repo, 'package.json'),
      JSON.stringify({ name: '@acme/team-ui', version: '1.0.0' }),
      'utf8',
    );
    await writeFile(
      join(repo, 'src', 'components', 'Button.tsx'),
      `export interface ButtonProps { variant: 'primary' | 'danger'; scale?: 's' | 'm' | 'l'; }\nexport function Button(_p: ButtonProps) { return <button />; }\n`,
      'utf8',
    );
    expect((await runCliAsync(['compile'], { cwd: repo })).exitCode).toBe(0);

    const requestedEndpoints: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      requestedEndpoints.push(url);
      if (url.endsWith('/api/repos/acme%2Fteam-ui/baseline')) {
        return new Response(
          JSON.stringify({
            repoId: 'acme/team-ui',
            plan: 'team',
            hasBaseline: true,
            complianceScore: 97,
            healthScore: 100,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ run: { id: 'run-team-1' } }), { status: 201 });
    };

    const res = await runEvalCommand({
      cwd: repo,
      mode: 'full',
      dryRun: true,
      mockMode: 'hallucinating',
      failOnDrift: true,
      failOnRegression: true,
      passThreshold: 90,
      cacheDir: '.cache-cloud-baseline',
      postComment: false,
      ci: true,
      uploadUrl: 'https://dashboard.acme.dev',
      uploadToken: 'dsl_team_token',
      formatJson: true,
      fetchImpl: mockFetch,
      env: { GITHUB_REPOSITORY: 'acme/team-ui', GITHUB_HEAD_REF: 'feat/rename-prop' },
    });

    // Regression detected automatically against Cloud baseline (97) -> non-zero exit when failOnRegression=true
    expect(res.exitCode).toBe(1);
    expect(requestedEndpoints[0]).toBe(
      'https://dashboard.acme.dev/api/repos/acme%2Fteam-ui/baseline',
    );
    expect(requestedEndpoints[1]).toBe('https://dashboard.acme.dev/api/runs');

    const parsed = JSON.parse(res.stdout) as {
      behavioral: { baselineScore: number; regressed: boolean; scoreDelta: number };
      prCommentMarkdown: string;
    };
    expect(parsed.behavioral.baselineScore).toBe(97);
    expect(parsed.behavioral.regressed).toBe(true);
    expect(parsed.behavioral.scoreDelta).toBeLessThan(0);
    expect(parsed.prCommentMarkdown).toContain('97% ->');
  });
});
