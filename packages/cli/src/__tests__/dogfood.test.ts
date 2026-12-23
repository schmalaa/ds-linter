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

describe('Phase 2 CLI end-to-end dogfooding (init -> check -> compile -> check)', () => {
  it('dogfoods a Web Components repo: detects drift, compiles managed block while preserving human prose, and achieves 100/100', async () => {
    const repo = await createTempRepo('ds-lint-wc-');
    await mkdir(join(repo, 'dist'), { recursive: true });
    await mkdir(join(repo, 'styles'), { recursive: true });

    await writeFile(
      join(repo, 'package.json'),
      JSON.stringify({ name: '@acme/wc-ui', version: '1.4.0' }, null, 2),
      'utf8',
    );

    await writeFile(
      join(repo, 'dist', 'custom-elements.json'),
      JSON.stringify(
        {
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
                  customElement: true,
                  attributes: [
                    { name: 'variant', type: { text: "'primary' | 'danger'" } },
                    { name: 'scale', type: { text: "'s' | 'm' | 'l'" } },
                  ],
                  slots: [
                    { name: '', description: 'Default label' },
                    { name: 'prefix', description: 'Leading icon' },
                  ],
                  events: [{ name: 'acme-press', type: { text: 'CustomEvent<void>' } }],
                },
              ],
            },
            {
              kind: 'javascript-module',
              path: 'src/badge.js',
              declarations: [
                {
                  kind: 'class',
                  name: 'AcmeBadge',
                  tagName: 'acme-badge',
                  customElement: true,
                  attributes: [{ name: 'tone', type: { text: "'info' | 'warning'" } }],
                },
              ],
            },
          ],
        },
        null,
        2,
      ),
      'utf8',
    );

    await writeFile(
      join(repo, 'styles', 'tokens.css'),
      ':root {\n  --acme-color-primary: #0055ff;\n  --acme-space-md: 16px;\n}\n',
      'utf8',
    );

    // Drifted AGENTS.md: hallucinated `size` prop, invalid HTML code example, undocumented `acme-badge`
    await writeFile(
      join(repo, 'AGENTS.md'),
      [
        '# Acme WC Guidelines',
        '',
        'Always prefer semantic tokens over hardcoded styles.',
        '',
        '### `<acme-button>`',
        '',
        '| Prop | Type |',
        '| :--- | :--- |',
        '| `size` | `string` |',
        '',
        '```html',
        '<acme-button size="lg" variant="ghost">Save</acme-button>',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    // 1. ds-lint init
    const initRes = await runCliAsync(['init', '--format', 'json'], { cwd: repo });
    expect(initRes.exitCode).toBe(0);
    const initPayload = JSON.parse(initRes.stdout) as {
      status: string;
      config: { designSystem: { framework: string } };
    };
    expect(initPayload.status).toBe('created');
    expect(initPayload.config.designSystem.framework).toBe('web-components');

    // Second init without --force fails safely
    const initAgain = await runCliAsync(['init'], { cwd: repo });
    expect(initAgain.exitCode).toBe(1);
    expect(initAgain.stderr).toContain('--force');

    // 2. ds-lint check catches hallucination trap, invalid code example, and blind spot
    const driftedCheck = await runCliAsync(['check', '--format', 'json'], { cwd: repo });
    expect(driftedCheck.exitCode).toBe(1);
    const driftedJson = JSON.parse(driftedCheck.stdout) as {
      health: { score: number };
      summary: {
        hallucinationTraps: number;
        invalidCodeExamples: number;
        blindSpots: number;
      };
      diagnostics: Array<{ ruleId: string }>;
    };
    expect(driftedJson.summary.hallucinationTraps).toBeGreaterThanOrEqual(1);
    expect(driftedJson.summary.invalidCodeExamples).toBeGreaterThanOrEqual(1);
    expect(driftedJson.summary.blindSpots).toBeGreaterThanOrEqual(1);
    expect(driftedJson.health.score).toBeLessThan(80);

    // 3. Replace drifted body with human-written intro + run ds-lint compile
    await writeFile(
      join(repo, 'AGENTS.md'),
      '# Acme WC Guidelines\n\nHuman note: Always prefer semantic tokens over hardcoded styles.\n',
      'utf8',
    );

    const compileRes = await runCliAsync(['compile', '--format', 'json'], { cwd: repo });
    expect(compileRes.exitCode).toBe(0);
    const compileJson = JSON.parse(compileRes.stdout) as {
      status: string;
      components: number;
      tokens: number;
    };
    expect(compileJson.status).toBe('appended');
    expect(compileJson.components).toBe(2);
    expect(compileJson.tokens).toBe(2);

    const updatedAgents = await readFile(join(repo, 'AGENTS.md'), 'utf8');
    expect(updatedAgents).toContain('Human note: Always prefer semantic tokens');
    expect(updatedAgents).toContain('<!-- ds-lint:start -->');
    expect(updatedAgents).toContain('<!-- ds-lint:end -->');

    // Re-running compile updates the managed block in place
    const recompileRes = await runCliAsync(['compile', '--format', 'json'], { cwd: repo });
    expect(recompileRes.exitCode).toBe(0);
    const recompileJson = JSON.parse(recompileRes.stdout) as { status: string };
    expect(recompileJson.status).toBe('updated-managed-block');

    // 4. ds-lint check --strict now passes with 100/100 (A)!
    const cleanCheck = await runCliAsync(['check', '--strict', '--format', 'json'], { cwd: repo });
    expect(cleanCheck.exitCode).toBe(0);
    const cleanJson = JSON.parse(cleanCheck.stdout) as {
      health: { score: number; grade: string };
      diagnostics: unknown[];
    };
    expect(cleanJson.health.score).toBe(100);
    expect(cleanJson.health.grade).toBe('A');
    expect(cleanJson.diagnostics).toHaveLength(0);
  });

  it('dogfoods a React/TypeScript repo zero-config (without init) and catches invalid TSX code examples with line numbers', async () => {
    const repo = await createTempRepo('ds-lint-react-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await mkdir(join(repo, 'tokens'), { recursive: true });

    await writeFile(
      join(repo, 'package.json'),
      JSON.stringify({ name: '@acme/react-ui', version: '3.0.0' }, null, 2),
      'utf8',
    );

    await writeFile(
      join(repo, 'src', 'components', 'Button.tsx'),
      [
        'export interface ButtonProps {',
        "  variant: 'primary' | 'danger';",
        "  size?: 'sm' | 'md' | 'lg';",
        '  disabled?: boolean;',
        '}',
        '',
        'export function Button(props: ButtonProps) {',
        '  return <button disabled={props.disabled}>{props.variant}</button>;',
        '}',
        '',
      ].join('\n'),
      'utf8',
    );

    await writeFile(
      join(repo, 'tokens', 'design.tokens.json'),
      JSON.stringify(
        {
          color: {
            $type: 'color',
            primary: { $value: '#0969da' },
          },
        },
        null,
        2,
      ),
      'utf8',
    );

    await writeFile(
      join(repo, 'AGENTS.md'),
      [
        '# React UI Agent Guide',
        '',
        '### Button',
        '',
        '```tsx',
        'export function Example() {',
        '  return <Button size="xl" style={{ color: "#ff0000" }} />;',
        '}',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    // Zero-config check (no ds-lint.config.json)
    const checkRes = await runCliAsync(['check', '--format', 'json'], { cwd: repo });
    expect(checkRes.exitCode).toBe(1);
    const payload = JSON.parse(checkRes.stdout) as {
      configSource: string;
      diagnostics: Array<{ ruleId: string; location?: { file?: string; line?: number } }>;
    };
    expect(payload.configSource).toBe('auto-detected');
    const codeDiag = payload.diagnostics.find((d) => d.ruleId === 'drift/invalid-code-example');
    expect(codeDiag).toBeDefined();
    expect(codeDiag?.location?.file).toBe('AGENTS.md');
    expect(codeDiag?.location?.line).toBe(7);

    // compile --dry-run previews without modifying AGENTS.md
    const before = await readFile(join(repo, 'AGENTS.md'), 'utf8');
    const dryRunRes = await runCliAsync(['compile', '--dry-run'], { cwd: repo });
    expect(dryRunRes.exitCode).toBe(0);
    expect(dryRunRes.stdout).toContain('--dry-run');
    expect(dryRunRes.stdout).toContain('<!-- ds-lint:start -->');
    expect(await readFile(join(repo, 'AGENTS.md'), 'utf8')).toBe(before);
  });

  it('dogfoods a mixed React + Web Components repo end-to-end with zero false positives', async () => {
    const repo = await createTempRepo('ds-lint-mixed-');
    await mkdir(join(repo, 'src', 'components'), { recursive: true });
    await mkdir(join(repo, 'styles'), { recursive: true });

    await writeFile(
      join(repo, 'custom-elements.json'),
      JSON.stringify({
        schemaVersion: '1.0.0',
        modules: [
          {
            kind: 'javascript-module',
            path: 'src/tag.js',
            declarations: [
              {
                kind: 'class',
                name: 'MixTag',
                tagName: 'mix-tag',
                customElement: true,
                attributes: [{ name: 'tone', type: { text: "'neutral' | 'accent'" } }],
              },
            ],
          },
        ],
      }),
      'utf8',
    );

    await writeFile(
      join(repo, 'src', 'components', 'Card.tsx'),
      `export interface CardProps {\n  elevation?: 'flat' | 'raised';\n}\nexport function Card(_props: CardProps) {\n  return <div />;\n}\n`,
      'utf8',
    );

    await writeFile(
      join(repo, 'styles', 'theme.css'),
      ':root {\n  --mix-surface: #ffffff;\n}\n',
      'utf8',
    );

    expect((await runCliAsync(['init'], { cwd: repo })).exitCode).toBe(0);
    expect((await runCliAsync(['compile'], { cwd: repo })).exitCode).toBe(0);

    const checkRes = await runCliAsync(['check', '--strict'], { cwd: repo });
    expect(checkRes.exitCode).toBe(0);
    expect(checkRes.stdout).toContain('Context Health Score: 100/100 (A)');
    expect(checkRes.stdout).toContain('No code-to-context drift detected.');
    expect(checkRes.stdout).toContain('Tip: Static check verifies docs match code');
  });
});
