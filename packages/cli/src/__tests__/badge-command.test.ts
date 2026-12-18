import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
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

describe('Phase 4 ds-lint badge command', () => {
  it('renders an SVG badge from an explicit --score and writes to --out', async () => {
    const repo = await createTempRepo('ds-lint-badge-');
    const outPath = 'agent-readiness-badge.svg';

    const res = await runCliAsync(
      ['badge', '--score', '94', '--out', outPath, '--format', 'json'],
      { cwd: repo },
    );

    expect(res.exitCode).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      score: number;
      grade: string;
      output: string;
      markdown: string;
      svg: string;
    };
    expect(payload.score).toBe(94);
    expect(payload.grade).toBe('A');
    expect(payload.output).toBe(outPath);
    expect(payload.markdown).toContain('Agent-Ready: 94/100');
    expect(payload.svg).toContain('<svg');
    expect(payload.svg).toContain('#10b981');

    const writtenSvg = await readFile(join(repo, outPath), 'utf8');
    expect(writtenSvg).toContain('94/100 (A)');
  });

  it('computes badge score automatically from a live project or saved eval report', async () => {
    const repo = await createTempRepo('ds-lint-badge-live-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await writeFile(
      join(repo, 'src', 'components', 'Button.tsx'),
      `export interface ButtonProps { variant?: 'primary' | 'danger'; }\nexport function Button(_p: ButtonProps) { return <button />; }\n`,
      'utf8',
    );
    expect((await runCliAsync(['compile'], { cwd: repo })).exitCode).toBe(0);

    // Live project check -> 100/100
    const liveRes = await runCliAsync(['badge', '--format', 'json'], { cwd: repo });
    expect(liveRes.exitCode).toBe(0);
    const livePayload = JSON.parse(liveRes.stdout) as { score: number; source: string };
    expect(livePayload.score).toBe(100);
    expect(livePayload.source).toBe('live-check');

    // From saved eval report
    const reportPath = join(repo, 'report.json');
    await writeFile(
      reportPath,
      JSON.stringify({ behavioral: { score: 86 }, drift: { healthScore: 100 } }),
      'utf8',
    );
    const reportRes = await runCliAsync(
      ['badge', '--from-report', 'report.json', '--style', 'flat-square', '--no-grade'],
      { cwd: repo },
    );
    expect(reportRes.exitCode).toBe(0);
    expect(reportRes.stdout).toContain('<svg');
    expect(reportRes.stdout).toContain('86/100');
    expect(reportRes.stdout).not.toContain('(B)');
  });
});
