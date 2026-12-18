import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG_FILENAME,
  DsLintConfigSchema,
  detectProjectConfig,
  loadDsLintConfig,
  normalizePosixPath,
  parseDsLintConfig,
} from '../config.js';
import { globToRegExp, loadProject, loadProjectContract } from '../loader.js';

const tempDirs: string[] = [];

async function createTempProject(prefix = 'ds-lint-test-'): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeProjectFile(root: string, relPath: string, content: string): Promise<void> {
  const fullPath = path.join(root, ...relPath.split('/'));
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
}

const SAMPLE_CEM = JSON.stringify(
  {
    schemaVersion: '1.0.0',
    modules: [
      {
        kind: 'javascript-module',
        path: 'src/components/button/button.js',
        declarations: [
          {
            kind: 'class',
            name: 'DsButton',
            tagName: 'ds-button',
            customElement: true,
            description: 'Primary action button.',
            attributes: [
              {
                name: 'variant',
                type: { text: "'primary' | 'secondary' | 'danger'" },
                default: "'primary'",
              },
              {
                name: 'disabled',
                type: { text: 'boolean' },
                default: 'false',
              },
            ],
            slots: [{ name: '', description: 'Button label' }, { name: 'prefix' }],
            events: [{ name: 'ds-click', description: 'Fired on click' }],
          },
        ],
      },
    ],
  },
  null,
  2,
);

const SAMPLE_THEME_CSS = `:root {
  /* Primary brand surface */
  --ds-color-primary: #2563eb;
  --ds-spacing-md: 16px;
  --ds-radius-sm: 4px;
}
`;

const SAMPLE_DTCG_TOKENS = JSON.stringify(
  {
    color: {
      $type: 'color',
      primary: {
        $value: '#0969da',
        $description: 'Primary interactive accent',
        cssVariable: '--color-primary',
      },
      danger: {
        $value: '#cf222e',
      },
    },
    spacing: {
      $type: 'dimension',
      md: {
        $value: '16px',
      },
    },
  },
  null,
  2,
);

const SAMPLE_REACT_BUTTON = `import type { ReactNode } from 'react';

export interface ButtonProps {
  /** Visual style of the button */
  variant?: 'primary' | 'secondary' | 'danger';
  /** Disables interaction */
  disabled?: boolean;
  /** Click handler */
  onClick?: () => void;
  children?: ReactNode;
}

export function Button({ variant = 'primary', disabled = false, children }: ButtonProps) {
  return <button data-variant={variant} disabled={disabled}>{children}</button>;
}
`;

const SAMPLE_REACT_INPUT = `export interface InputProps {
  name: string;
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const Input = ({ name, placeholder, size = 'md' }: InputProps) => {
  return <input name={name} placeholder={placeholder} data-size={size} />;
};
`;

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('CLI config & project loader', () => {
  it('auto-detects a Web Components repository (dist/custom-elements.json, tokens/theme.css, AGENTS.md)', async () => {
    const cwd = await createTempProject('ds-lint-wc-');

    await writeProjectFile(
      cwd,
      'package.json',
      JSON.stringify({ name: '@acme/wc-kit', version: '2.1.0', dependencies: { lit: '^3.0.0' } }),
    );
    await writeProjectFile(cwd, 'dist/custom-elements.json', SAMPLE_CEM);
    await writeProjectFile(cwd, 'dist/ignored.css', ':root { --ignored: 1px; }');
    await writeProjectFile(cwd, 'node_modules/fake/custom-elements.json', SAMPLE_CEM);
    await writeProjectFile(cwd, 'tokens/theme.css', SAMPLE_THEME_CSS);
    await writeProjectFile(cwd, 'AGENTS.md', '# Acme Web Components\nUse `<ds-button>`.');

    const detected = await detectProjectConfig(cwd);
    expect(detected.detected.packageJsonFound).toBe(true);
    expect(detected.detected.cemFiles).toEqual(['dist/custom-elements.json']);
    expect(detected.detected.cssTokenFiles).toEqual(['tokens/theme.css']);
    expect(detected.detected.reactFiles).toEqual([]);
    expect(detected.detected.contextFiles).toEqual(['AGENTS.md']);

    expect(detected.config.designSystem).toEqual({
      name: '@acme/wc-kit',
      version: '2.1.0',
      packageName: '@acme/wc-kit',
      framework: 'web-components',
    });
    expect(detected.config.compile.output).toBe('AGENTS.md');

    const loaded = await loadProject(cwd);
    expect(loaded.configSource).toBe('auto-detected');
    expect(loaded.configFilePath).toBeUndefined();
    expect(loaded.contract.designSystem.framework).toBe('web-components');
    expect(loaded.contract.components).toHaveLength(1);
    expect(loaded.contract.components[0]?.tagName).toBe('ds-button');
    expect(loaded.contract.tokens).toHaveLength(3);
    expect(loaded.contract.metadata?.sources).toHaveLength(2);
    for (const source of loaded.contract.metadata?.sources ?? []) {
      expect(source.path).not.toContain('\\');
      expect(source.hash).toMatch(/^[a-f0-9]{64}$/);
    }
    expect(loaded.contextFiles).toHaveLength(1);
    expect(loaded.contextFiles[0]?.path).toBe('AGENTS.md');
    expect(loaded.contextFiles[0]?.content).toContain('<ds-button>');
  });

  it('auto-detects a React/TS repository (src/components/Button.tsx, tokens/design.tokens.json, DESIGN.md)', async () => {
    const cwd = await createTempProject('ds-lint-react-');

    await writeProjectFile(
      cwd,
      'package.json',
      JSON.stringify({
        name: '@acme/react-ui',
        version: '1.4.2',
        peerDependencies: { react: '^19' },
      }),
    );
    await writeProjectFile(cwd, 'src/components/Button.tsx', SAMPLE_REACT_BUTTON);
    // Non-component files that should be ignored by auto-detection
    await writeProjectFile(cwd, 'src/components/index.tsx', "export { Button } from './Button';\n");
    await writeProjectFile(
      cwd,
      'src/components/Button.test.tsx',
      'export function ButtonTest() { return <div />; }\n',
    );
    await writeProjectFile(
      cwd,
      'src/components/Button.stories.tsx',
      'export const Primary = () => <div />;\n',
    );
    await writeProjectFile(
      cwd,
      'src/utils/format.tsx',
      'export function formatLabel(input: string) { return input.trim(); }\n',
    );
    await writeProjectFile(cwd, 'tokens/design.tokens.json', SAMPLE_DTCG_TOKENS);
    await writeProjectFile(
      cwd,
      'DESIGN.md',
      '# Design Guidelines\nUse `<Button variant="primary">`.',
    );
    await writeProjectFile(cwd, 'skills/forms.md', '# Form Skills');
    await writeProjectFile(cwd, 'CLAUDE.md', '# Claude Notes');
    await writeProjectFile(cwd, '.github/copilot-instructions.md', '# Copilot Notes');

    const detected = await detectProjectConfig(cwd);
    expect(detected.config.designSystem.framework).toBe('react');
    expect(detected.config.compile.output).toBe('AGENTS.md');
    expect(detected.detected.reactFiles).toEqual(['src/components/Button.tsx']);
    expect(detected.detected.dtcgTokenFiles).toEqual(['tokens/design.tokens.json']);
    // Context files ordered by priority: AGENTS.md, DESIGN.md, skills/**/*.md, CLAUDE.md, copilot
    expect(detected.detected.contextFiles).toEqual([
      'DESIGN.md',
      'skills/forms.md',
      'CLAUDE.md',
      '.github/copilot-instructions.md',
    ]);

    const loaded = await loadProject(cwd);
    expect(loaded.configSource).toBe('auto-detected');
    expect(loaded.contract.components).toHaveLength(1);
    const button = loaded.contract.components[0];
    expect(button?.name).toBe('Button');
    expect(button?.importPath).toBe('@acme/react-ui');
    expect(button?.props.find((p) => p.name === 'variant')?.type.values).toEqual([
      'primary',
      'secondary',
      'danger',
    ]);
    expect(loaded.contract.tokens.map((t) => t.name)).toEqual([
      'color.primary',
      'color.danger',
      'spacing.md',
    ]);
    expect(loaded.contextFiles.map((f) => f.path)).toEqual([
      'DESIGN.md',
      'skills/forms.md',
      'CLAUDE.md',
      '.github/copilot-instructions.md',
    ]);
  });

  it('loads from an explicit ds-lint.config.json with glob patterns and deduplicates tokens/components', async () => {
    const cwd = await createTempProject('ds-lint-glob-');

    await writeProjectFile(cwd, 'src/components/Button.tsx', SAMPLE_REACT_BUTTON);
    await writeProjectFile(cwd, 'src/components/forms/Input.tsx', SAMPLE_REACT_INPUT);
    await writeProjectFile(
      cwd,
      'src/components/forms/Input.test.tsx',
      'export function InputTest() { return <input />; }\n',
    );
    await writeProjectFile(cwd, 'tokens/design.tokens.json', SAMPLE_DTCG_TOKENS);
    // Duplicate `--color-primary` plus one unique CSS token
    await writeProjectFile(
      cwd,
      'styles/extra.css',
      ':root { --color-primary: #0969da; --surface-canvas: #ffffff; }',
    );
    await writeProjectFile(cwd, 'AGENTS.md', '# Explicit Context');

    const configPayload = {
      designSystem: {
        name: 'Acme UI',
        version: '3.0.0',
        packageName: '@acme/ui',
        framework: 'react',
      },
      sources: {
        customElementsManifest: [],
        react: ['src/components/**/*.tsx'],
        dtcgTokens: ['tokens/*.json'],
        cssTokens: ['styles/extra.css'],
      },
      context: {
        files: ['AGENTS.md', 'MISSING_OPTIONAL.md'],
        tokenBudget: {
          softLimit: 2500,
          hardLimit: 4000,
        },
      },
      compile: {
        output: 'AGENTS.md',
        includeTokens: true,
        includeCssParts: false,
      },
    };
    await writeProjectFile(cwd, DEFAULT_CONFIG_FILENAME, JSON.stringify(configPayload, null, 2));

    const loaded = await loadProject(cwd);
    expect(loaded.configSource).toBe('file');
    expect(loaded.configFilePath).toBe(path.resolve(cwd, DEFAULT_CONFIG_FILENAME));
    expect(loaded.contract.components.map((c) => c.name).sort()).toEqual(['Button', 'Input']);
    // `--color-primary` from CSS is deduplicated against DTCG `color.primary` (`cssVariable: '--color-primary'`)
    expect(loaded.contract.tokens.map((t) => t.name)).toEqual([
      'color.primary',
      'color.danger',
      'spacing.md',
      'surface-canvas',
    ]);
    // Missing optional context file is skipped cleanly
    expect(loaded.contextFiles.map((f) => f.path)).toEqual(['AGENTS.md']);
  });

  it('normalizes Windows backslash paths to cross-platform forward slashes', async () => {
    expect(normalizePosixPath('.\\src\\components\\Button.tsx')).toBe('src/components/Button.tsx');
    expect(normalizePosixPath('./tokens\\theme.css')).toBe('tokens/theme.css');

    const parsed = parseDsLintConfig({
      designSystem: { name: 'WinDS', framework: 'mixed' },
      sources: {
        customElementsManifest: ['.\\dist\\custom-elements.json'],
        react: ['src\\components\\**\\*.tsx'],
        dtcgTokens: ['.\\tokens\\design.tokens.json'],
        cssTokens: ['styles\\theme.css'],
      },
      context: {
        files: ['.\\AGENTS.md', 'skills\\buttons.md'],
      },
      compile: {
        output: '.\\docs\\AGENTS.md',
      },
    });

    expect(parsed.sources.customElementsManifest).toEqual(['dist/custom-elements.json']);
    expect(parsed.sources.react).toEqual(['src/components/**/*.tsx']);
    expect(parsed.sources.dtcgTokens).toEqual(['tokens/design.tokens.json']);
    expect(parsed.sources.cssTokens).toEqual(['styles/theme.css']);
    expect(parsed.context.files).toEqual(['AGENTS.md', 'skills/buttons.md']);
    expect(parsed.compile.output).toBe('docs/AGENTS.md');

    // Verify glob matcher matches both top-level and nested paths with POSIX slashes
    const re = globToRegExp('src/components/**/*.tsx');
    expect(re.test('src/components/Button.tsx')).toBe(true);
    expect(re.test('src/components/forms/Input.tsx')).toBe(true);
    expect(re.test('src/other/Button.tsx')).toBe(false);

    // Verify full end-to-end contract paths contain no backslashes
    const cwd = await createTempProject('ds-lint-win-');
    await writeProjectFile(cwd, 'dist/custom-elements.json', SAMPLE_CEM);
    await writeProjectFile(cwd, 'src/components/nested/Input.tsx', SAMPLE_REACT_INPUT);
    await writeProjectFile(cwd, 'tokens/design.tokens.json', SAMPLE_DTCG_TOKENS);
    await writeProjectFile(cwd, 'styles/theme.css', SAMPLE_THEME_CSS);

    const contract = await loadProjectContract(cwd, parsed);
    for (const source of contract.metadata?.sources ?? []) {
      expect(source.path).not.toContain('\\');
    }
    for (const comp of contract.components) {
      if (comp.sourcePath !== undefined) {
        expect(comp.sourcePath).not.toContain('\\');
      }
    }
  });

  it('produces clear errors for malformed JSON, missing explicit config, and invalid schema fields', async () => {
    const cwd = await createTempProject('ds-lint-err-');

    // Default missing config returns null
    await expect(loadDsLintConfig(cwd)).resolves.toBeNull();

    // Missing explicit config throws a clear error
    await expect(loadDsLintConfig(cwd, 'custom.config.json')).rejects.toThrow(
      /Configuration file not found/i,
    );
    await expect(loadProject(cwd, { configPath: 'custom.config.json' })).rejects.toThrow(
      /Configuration file not found/i,
    );

    // Malformed JSON throws a clear error
    await writeProjectFile(cwd, DEFAULT_CONFIG_FILENAME, '{ "designSystem": ');
    await expect(loadDsLintConfig(cwd)).rejects.toThrow(/Malformed JSON/i);

    // Invalid schema fields throw helpful messages
    expect(() =>
      parseDsLintConfig({
        designSystem: { name: 'Bad', framework: 'angular' },
      }),
    ).toThrow(/designSystem\.framework/);

    expect(() =>
      parseDsLintConfig({
        designSystem: { name: 'Bad', framework: 'react' },
        sources: { react: 'src/Button.tsx' },
      }),
    ).toThrow(/sources\.react/);

    expect(() =>
      parseDsLintConfig({
        designSystem: { name: 'Bad', framework: 'react' },
        context: { files: [], tokenBudget: { softLimit: 5000, hardLimit: 3000 } },
      }),
    ).toThrow(/softLimit/);

    const safeResult = DsLintConfigSchema.safeParse({ designSystem: { name: '' } });
    expect(safeResult.success).toBe(false);

    // Missing configured source path throws clear error
    const validConfig = parseDsLintConfig({
      designSystem: { name: 'MissingSource', framework: 'react' },
      sources: { react: ['src/does-not-exist.tsx'] },
    });
    await expect(loadProjectContract(cwd, validConfig)).rejects.toThrow(
      /Configured source path not found/i,
    );
  });
});
