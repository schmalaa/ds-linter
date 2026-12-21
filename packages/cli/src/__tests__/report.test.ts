import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCliAsync } from '../index.js';

describe('ds-lint check --report baseline audit relic', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  async function createFixtureRepo(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'ds-lint-report-'));
    tempDirs.push(dir);

    await writeFile(
      join(dir, 'custom-elements.json'),
      JSON.stringify({
        schemaVersion: '1.0.0',
        modules: [
          {
            kind: 'javascript-module',
            path: 'src/button.js',
            declarations: [
              {
                kind: 'class',
                name: 'AcmeButton',
                tagName: 'acme-button',
                attributes: [
                  { name: 'variant', type: { text: "'primary' | 'danger'" } },
                  { name: 'scale', type: { text: "'s' | 'm' | 'l'" } },
                ],
              },
            ],
          },
        ],
      }),
      'utf8',
    );

    await writeFile(
      join(dir, 'AGENTS.md'),
      '# Design System\n\nUse `<acme-button size="lg">` for primary actions.\n',
      'utf8',
    );

    return dir;
  }

  it('writes ds-lint-report.md by default when --report is passed without a path', async () => {
    const dir = await createFixtureRepo();

    const result = await runCliAsync(['check', '--report', '--dir', dir]);
    expect(result.stdout).toContain('Baseline report written to ds-lint-report.md');

    const md = await readFile(join(dir, 'ds-lint-report.md'), 'utf8');
    expect(md).toContain('# Agent-Readiness Baseline Report:');
    expect(md).toContain('Context Health Score');
    expect(md).toContain('npx @ds-linter/cli compile');
  });

  it('writes a standalone printable HTML report when --report ends with .html', async () => {
    const dir = await createFixtureRepo();

    const result = await runCliAsync([
      'check',
      '--report',
      'reports/baseline.html',
      '--format',
      'json',
      '--dir',
      dir,
    ]);
    const parsed = JSON.parse(result.stdout) as { reportPath?: string };
    expect(parsed.reportPath).toBe('reports/baseline.html');

    const html = await readFile(join(dir, 'reports', 'baseline.html'), 'utf8');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Baseline Audit Report');
    expect(html).toContain('Context Health Score');
  });
});
