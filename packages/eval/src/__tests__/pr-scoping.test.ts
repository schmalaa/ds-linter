import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type ComponentContract,
  type Diagnostic,
  MANAGED_BLOCK_END,
  MANAGED_BLOCK_START,
  checkContextDrift,
  parseComponentContract,
} from '@ds-linter/core';
import { describe, expect, it } from 'vitest';
import {
  SCOPED_PROMPT_VERSION,
  analyzeChangedFiles,
  generateAgentsPatch,
  generateScopedPrompts,
  getGitChangedFiles,
} from '../pr/index.js';

function createFixtureContract(): ComponentContract {
  return parseComponentContract({
    designSystem: {
      name: 'Spectrum Sample',
      version: '2.0.0',
      packageName: '@acme/spectrum',
      framework: 'web-components',
    },
    components: [
      {
        name: 'SpButton',
        tagName: 'sp-button',
        framework: 'web-components',
        sourcePath: 'packages/ui/src/components/sp-button/button.ts',
        props: [
          {
            name: 'variant',
            type: {
              kind: 'enum',
              raw: "'accent' | 'primary' | 'secondary' | 'negative'",
              values: ['accent', 'primary', 'secondary', 'negative'],
            },
            required: false,
            defaultValue: 'accent',
          },
          {
            name: 'scale',
            type: {
              kind: 'enum',
              raw: "'s' | 'm' | 'l'",
              values: ['s', 'm', 'l'],
            },
            required: false,
            defaultValue: 'm',
          },
          {
            name: 'disabled',
            type: { kind: 'boolean', raw: 'boolean' },
            required: false,
          },
        ],
        slots: [
          { name: '', description: 'Button label' },
          { name: 'icon', description: 'Leading icon' },
        ],
        events: [{ name: 'sp-press', description: 'Fired on activation' }],
      },
      {
        name: 'SpIconButton',
        tagName: 'sp-icon-button',
        framework: 'web-components',
        sourcePath: 'packages/ui/src/components/sp-icon-button/icon-button.ts',
        props: [
          {
            name: 'label',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
        ],
      },
      {
        name: 'TextField',
        tagName: 'sp-textfield',
        framework: 'web-components',
        sourcePath: 'packages/ui/src/components/TextField/TextField.js',
        props: [
          {
            name: 'label',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
          {
            name: 'value',
            type: { kind: 'string', raw: 'string' },
            required: false,
          },
        ],
        slots: [{ name: 'help-text', description: 'Helper copy' }],
        events: [{ name: 'sp-change', description: 'Fired when value commits' }],
      },
      {
        name: 'Dialog',
        tagName: 'sp-dialog',
        framework: 'web-components',
        props: [{ name: 'open', type: { kind: 'boolean', raw: 'boolean' }, required: false }],
      },
      {
        name: 'Badge',
        tagName: 'sp-badge',
        framework: 'web-components',
        props: [
          {
            name: 'tone',
            type: { kind: 'enum', raw: "'info' | 'positive'", values: ['info', 'positive'] },
            required: false,
          },
        ],
      },
      {
        name: 'Tooltip',
        tagName: 'sp-tooltip',
        framework: 'web-components',
        props: [{ name: 'placement', type: { kind: 'string', raw: 'string' }, required: false }],
      },
      {
        name: 'Avatar',
        tagName: 'sp-avatar',
        framework: 'web-components',
        props: [{ name: 'src', type: { kind: 'string', raw: 'string' }, required: true }],
      },
      {
        name: 'LegacyBanner',
        tagName: 'sp-legacy-banner',
        framework: 'web-components',
        deprecated: 'Use AlertBanner instead',
        props: [],
      },
    ],
    tokens: [
      {
        name: 'color.accent.default',
        cssVariable: '--sp-color-accent',
        category: 'color',
        value: '#1473e6',
      },
      {
        name: 'spacing.md',
        cssVariable: '--sp-spacing-md',
        category: 'spacing',
        value: '16px',
      },
      {
        name: 'radius.sm',
        cssVariable: '--sp-radius-sm',
        category: 'radius',
        value: '4px',
      },
    ],
    metadata: {
      sources: [
        { kind: 'custom-elements-manifest', path: 'dist/custom-elements.json' },
        { kind: 'w3c-dtcg', path: 'tokens/spectrum.tokens.json' },
      ],
    },
  });
}

function assertValidUnifiedDiff(diff: string, expectedFile: string): void {
  const lines = diff.trimEnd().split('\n');
  expect(lines[0]).toBe(`--- a/${expectedFile}`);
  expect(lines[1]).toBe(`+++ b/${expectedFile}`);

  let hunkCount = 0;
  let i = 2;
  while (i < lines.length) {
    const header = lines[i] ?? '';
    const match = header.match(/^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/);
    expect(match).not.toBeNull();
    hunkCount += 1;

    const declaredOldCount = Number.parseInt(match?.[2] ?? '0', 10);
    const declaredNewCount = Number.parseInt(match?.[4] ?? '0', 10);

    let actualOldCount = 0;
    let actualNewCount = 0;
    i += 1;
    while (i < lines.length && !(lines[i] ?? '').startsWith('@@ ')) {
      const hunkLine = lines[i] ?? '';
      const prefix = hunkLine[0];
      expect([' ', '+', '-']).toContain(prefix);
      if (prefix === ' ' || prefix === '-') actualOldCount += 1;
      if (prefix === ' ' || prefix === '+') actualNewCount += 1;
      i += 1;
    }

    expect(actualOldCount).toBe(declaredOldCount);
    expect(actualNewCount).toBe(declaredNewCount);
  }

  expect(hunkCount).toBeGreaterThan(0);
}

describe('PR diff analyzer', () => {
  it('matches components via exact and suffix sourcePath (normalizing Windows paths)', () => {
    const contract = createFixtureContract();

    const scope = analyzeChangedFiles({
      contract,
      changedFiles: [
        '.\\packages\\ui\\src\\components\\sp-button\\button.ts',
        'src/components/TextField/TextField.tsx',
      ],
    });

    expect(scope.changedFiles).toEqual([
      'packages/ui/src/components/sp-button/button.ts',
      'src/components/TextField/TextField.tsx',
    ]);
    expect(scope.affectedComponents.map((c) => c.name)).toEqual(['SpButton', 'TextField']);
    expect(scope.reasonsByComponent).toEqual({
      SpButton: ['component-source'],
      TextField: ['component-source'],
    });
    expect(scope.truncatedCount).toBe(0);
  });

  it('matches kebab-case and PascalCase directory/filename slugs without false positives', () => {
    const contract = createFixtureContract();

    const scope = analyzeChangedFiles({
      contract,
      changedFiles: [
        'src/components/sp-icon-button/button.ts',
        'packages/react/src/Dialog.tsx',
        'src/utils/format.ts',
        'README.md',
      ],
    });

    // `sp-icon-button/button.ts` matches SpIconButton via exact directory slug and does NOT bleed into SpButton
    expect(scope.affectedComponents.map((c) => c.name)).toEqual(['Dialog', 'SpIconButton']);
    expect(scope.reasonsByComponent).toEqual({
      Dialog: ['component-source'],
      SpIconButton: ['component-source'],
    });
  });

  it('scopes ONLY the single mutated component when comparing baseContract vs headContract on manifest change', () => {
    const baseContract = createFixtureContract();
    const headContract = parseComponentContract({
      ...baseContract,
      components: baseContract.components.map((comp) =>
        comp.name === 'Badge'
          ? {
              ...comp,
              props: [
                ...comp.props,
                {
                  name: 'size',
                  type: { kind: 'enum', raw: "'s' | 'm'", values: ['s', 'm'] },
                  required: false,
                },
              ],
            }
          : comp,
      ),
    });

    const scope = analyzeChangedFiles({
      contract: headContract,
      baseContract,
      changedFiles: ['dist/custom-elements.json'],
    });

    expect(scope.manifestFilesChanged).toEqual(['dist/custom-elements.json']);
    expect(scope.affectedComponents.map((c) => c.name)).toEqual(['Badge']);
    expect(scope.reasonsByComponent).toEqual({
      Badge: ['manifest-diff'],
    });
    expect(scope.truncatedCount).toBe(0);
  });

  it('scopes zero components for a no-op manifest diff (e.g. only generatedAt changed)', () => {
    const baseContract = createFixtureContract();
    const headContract = parseComponentContract({
      ...baseContract,
      designSystem: {
        ...baseContract.designSystem,
        generatedAt: '2026-12-18T00:00:00.000Z',
      },
    });

    const scope = analyzeChangedFiles({
      contract: headContract,
      baseContract,
      changedFiles: ['dist/custom-elements.json'],
    });

    expect(scope.manifestFilesChanged).toEqual(['dist/custom-elements.json']);
    expect(scope.affectedComponents).toEqual([]);
    expect(scope.truncatedCount).toBe(0);
  });

  it('falls back cleanly with truncation when manifest changes without baseContract', () => {
    const contract = createFixtureContract();

    const scope = analyzeChangedFiles({
      contract,
      changedFiles: ['custom-elements.json'],
      maxScopedComponents: 3,
    });

    expect(scope.manifestFilesChanged).toEqual(['custom-elements.json']);
    expect(scope.affectedComponents).toHaveLength(3);
    // 7 non-deprecated components total in fixture -> 4 truncated
    expect(scope.truncatedCount).toBe(4);
    expect(scope.affectedComponents.every((c) => !c.deprecated)).toBe(true);
    for (const comp of scope.affectedComponents) {
      expect(scope.reasonsByComponent[comp.name]).toEqual(['full-fallback']);
    }
  });

  it('handles context-only and token-only PRs with deterministic capping and deprecated filtering', () => {
    const contract = createFixtureContract();

    const contextScope = analyzeChangedFiles({
      contract,
      changedFiles: ['AGENTS.md', 'skills/buttons/SKILL.md'],
      maxScopedComponents: 4,
    });

    expect(contextScope.contextFilesChanged).toEqual(['AGENTS.md', 'skills/buttons/SKILL.md']);
    expect(contextScope.affectedComponents).toHaveLength(4);
    expect(contextScope.truncatedCount).toBe(3);
    expect(contextScope.affectedComponents.some((c) => c.name === 'LegacyBanner')).toBe(false);
    for (const comp of contextScope.affectedComponents) {
      expect(contextScope.reasonsByComponent[comp.name]).toEqual(['context-changed']);
    }

    const tokenScope = analyzeChangedFiles({
      contract,
      changedFiles: ['src/styles/theme-tokens.css'],
      maxScopedComponents: 2,
    });

    expect(tokenScope.tokenFilesChanged).toEqual(['src/styles/theme-tokens.css']);
    expect(tokenScope.affectedComponents).toHaveLength(2);
    expect(tokenScope.truncatedCount).toBe(5);
    for (const comp of tokenScope.affectedComponents) {
      expect(tokenScope.reasonsByComponent[comp.name]).toEqual(['tokens-changed']);
    }
  });

  it('does not widen scope to fallback components when a specific component file also changed alongside AGENTS.md', () => {
    const contract = createFixtureContract();

    const scope = analyzeChangedFiles({
      contract,
      changedFiles: ['AGENTS.md', 'packages/ui/src/components/sp-button/button.ts'],
    });

    expect(scope.contextFilesChanged).toEqual(['AGENTS.md']);
    expect(scope.affectedComponents.map((c) => c.name)).toEqual(['SpButton']);
    expect(scope.reasonsByComponent).toEqual({
      SpButton: ['component-source'],
    });
  });

  it('returns [] cleanly from getGitChangedFiles in a non-git directory and blocks option injection', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'ds-linter-nogit-'));
    try {
      const files = await getGitChangedFiles(tempDir);
      expect(files).toEqual([]);
      const filesWithRef = await getGitChangedFiles(tempDir, 'origin/main');
      expect(filesWithRef).toEqual([]);
      await expect(getGitChangedFiles(tempDir, '--output=/tmp/evil')).rejects.toThrow(
        /must not start with "-"/i,
      );
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('Scoped prompt generator', () => {
  it('generates targeted prompts covering required props, enums, slots, events, and tokens', () => {
    expect(SCOPED_PROMPT_VERSION).toBe('1.0.0');
    const contract = createFixtureContract();
    const button = contract.components.find((c) => c.name === 'SpButton');
    const textField = contract.components.find((c) => c.name === 'TextField');
    expect(button).toBeDefined();
    expect(textField).toBeDefined();

    const tasks = generateScopedPrompts({
      contract,
      targetComponents: button && textField ? [button, textField] : [],
      tokensChanged: true,
    });

    // 2 single-component tasks + 1 composition task
    expect(tasks).toHaveLength(3);
    expect(tasks.map((t) => t.id)).toEqual([
      'scoped-sp-button',
      'scoped-sp-textfield',
      'scoped-composition-sp-button-sp-textfield',
    ]);

    const buttonTask = tasks[0];
    expect(buttonTask?.targetComponents).toEqual(['SpButton']);
    expect(buttonTask?.requiresDesignSystemUsage).toBe(true);
    expect(buttonTask?.prompt).toContain('<sp-button>');
    expect(buttonTask?.prompt).toContain("'accent' | 'primary' | 'secondary' | 'negative'");
    expect(buttonTask?.prompt).toContain("'s' | 'm' | 'l'");
    expect(buttonTask?.prompt).toContain('slot="icon"');
    expect(buttonTask?.prompt).toContain('`sp-press`');
    expect(buttonTask?.prompt).toContain('var(--sp-color-accent)');
    expect(buttonTask?.prompt).toContain('Design tokens were updated');

    const textFieldTask = tasks[1];
    expect(textFieldTask?.prompt).toContain('<sp-textfield>');
    expect(textFieldTask?.prompt).toContain('required prop');
    expect(textFieldTask?.prompt).toContain('`label`');
    expect(textFieldTask?.prompt).toContain('slot="help-text"');
    expect(textFieldTask?.prompt).toContain('`sp-change`');

    const compositionTask = tasks[2];
    expect(compositionTask?.targetComponents).toEqual(['SpButton', 'TextField']);
    expect(compositionTask?.requiresDesignSystemUsage).toBe(true);
    expect(compositionTask?.prompt).toContain('<sp-button>');
    expect(compositionTask?.prompt).toContain('<sp-textfield>');
  });

  it('respects maxTasks and omits composition task for a single component', () => {
    const contract = createFixtureContract();
    const button = contract.components[0];
    expect(button).toBeDefined();

    const singleTasks = generateScopedPrompts({
      contract,
      targetComponents: button ? [button] : [],
    });
    expect(singleTasks).toHaveLength(1);
    expect(singleTasks[0]?.id).toBe('scoped-sp-button');

    const cappedTasks = generateScopedPrompts({
      contract,
      targetComponents: contract.components.slice(0, 5),
      maxTasks: 3,
    });
    expect(cappedTasks).toHaveLength(3);
    expect(cappedTasks[2]?.id.startsWith('scoped-composition-')).toBe(true);
  });
});

describe('Suggested AGENTS.md patch generator', () => {
  it('preserves human prose, injects deduplicated hallucination guardrail notes, emits valid unified diff, and passes drift checks', () => {
    const contract = createFixtureContract();
    const existingAgentsMd = [
      '# AGENTS.md',
      '',
      'Always write accessible, semantic markup and keep bundle sizes small.',
      '',
      MANAGED_BLOCK_START,
      '## Design System: Spectrum Sample (v1.0.0, web-components)',
      'Outdated generated docs.',
      MANAGED_BLOCK_END,
      '',
      '## Team Review Checklist',
      '',
      '- Verify keyboard navigation before merging.',
      '',
    ].join('\n');

    const behavioralDiagnostics: Diagnostic[] = [
      {
        ruleId: 'behavioral/hallucinated-prop',
        severity: 'error',
        component: 'SpButton',
        symbol: 'size',
        actual: 'size',
        expected: ['variant', 'scale', 'disabled'],
        message: 'Prop "size" does not exist on <sp-button>.',
      },
      // Duplicate occurrence to verify deduplication & frequency sorting
      {
        ruleId: 'behavioral/hallucinated-prop',
        severity: 'error',
        component: 'SpButton',
        symbol: 'size',
        actual: 'size',
        expected: ['variant', 'scale', 'disabled'],
        message: 'Prop "size" does not exist on <sp-button>.',
      },
      {
        ruleId: 'behavioral/invalid-enum-value',
        severity: 'error',
        component: 'SpButton',
        symbol: 'scale',
        actual: 'lg',
        expected: ['s', 'm', 'l'],
        message: 'Invalid value "lg" for prop "scale" on <sp-button>.',
      },
      {
        ruleId: 'behavioral/invalid-slot-or-event',
        severity: 'error',
        component: 'SpButton',
        symbol: 'slot:prefix',
        actual: 'prefix',
        expected: ['icon'],
        message: 'Slot "prefix" is not declared on <sp-button>.',
      },
      {
        ruleId: 'behavioral/invalid-slot-or-event',
        severity: 'error',
        component: 'TextField',
        symbol: 'event:change',
        actual: 'change',
        expected: ['sp-change'],
        message: 'Event "change" is not declared on <sp-textfield>.',
      },
      {
        ruleId: 'behavioral/missing-required-prop',
        severity: 'error',
        component: 'TextField',
        symbol: 'label',
        expected: ['label'],
        message: 'Missing required prop "label" on <sp-textfield>.',
      },
      {
        ruleId: 'behavioral/raw-style-bypass',
        severity: 'warning',
        symbol: 'color',
        actual: '#ff0000',
        message: 'Raw color literal "#ff0000" in "color" bypasses design system color tokens.',
      },
    ];

    const patch = generateAgentsPatch({
      contract,
      existingAgentsMd,
      behavioralDiagnostics,
    });

    expect(patch.targetFile).toBe('AGENTS.md');
    expect(patch.action).toBe('updated-managed-block');
    expect(patch.hasChanges).toBe(true);

    // Human prose outside managed block preserved verbatim
    expect(patch.updatedContent).toContain(
      'Always write accessible, semantic markup and keep bundle sizes small.',
    );
    expect(patch.updatedContent).toContain('## Team Review Checklist');
    expect(patch.updatedContent).toContain('- Verify keyboard navigation before merging.');

    // Deduplicated guardrail notes (6 unique notes from 7 diagnostics)
    expect(patch.guardrailNotes).toHaveLength(6);
    // Most frequent diagnostic (`size` -> `scale`) appears first
    expect(patch.guardrailNotes[0]).toBe(
      "- On `<sp-button>`: do not use `size`; use `scale` (`'s' | 'm' | 'l'`).",
    );
    expect(patch.guardrailNotes).toContain(
      "- On `<sp-button>`: do not use `scale=\"lg\"`; use `scale` (`'s' | 'm' | 'l'`).",
    );
    expect(patch.guardrailNotes).toContain(
      '- On `<sp-button>`: do not use `slot="prefix"`; valid named slots are `icon`.',
    );
    expect(patch.guardrailNotes).toContain(
      '- On `<sp-textfield>`: do not listen for `change`; use declared events `sp-change`.',
    );
    expect(patch.guardrailNotes).toContain(
      '- On `<sp-textfield>`: always provide required prop `label` (`string`).',
    );
    expect(patch.guardrailNotes).toContain(
      '- Do not hardcode `#ff0000` in `color`; use a design system CSS custom property token (e.g. `var(--sp-color-accent)`).',
    );

    // Guardrails must be placed INSIDE the managed block before <!-- ds-lint:end -->
    const guardrailsIdx = patch.updatedContent.indexOf('## Hallucination Guardrails');
    const startIdx = patch.updatedContent.indexOf(MANAGED_BLOCK_START);
    const endIdx = patch.updatedContent.indexOf(MANAGED_BLOCK_END);
    expect(guardrailsIdx).toBeGreaterThan(startIdx);
    expect(guardrailsIdx).toBeLessThan(endIdx);

    // Valid unified diff
    assertValidUnifiedDiff(patch.unifiedDiff, 'AGENTS.md');

    // Re-running on updatedContent is a clean no-op
    const rerun = generateAgentsPatch({
      contract,
      existingAgentsMd: patch.updatedContent,
      behavioralDiagnostics,
    });
    expect(rerun.hasChanges).toBe(false);
    expect(rerun.unifiedDiff).toBe('');

    // Verify patched AGENTS.md does NOT introduce false-positive drift hallucination traps
    const driftCheck = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: patch.updatedContent }],
    });
    expect(driftCheck.summary.hallucinationTraps).toBe(0);
  });

  it('creates a new DESIGN.md file with a valid unified diff when existingAgentsMd is omitted', () => {
    const contract = createFixtureContract();
    const patch = generateAgentsPatch({
      contract,
      targetFile: 'DESIGN.md',
    });

    expect(patch.targetFile).toBe('DESIGN.md');
    expect(patch.action).toBe('created');
    expect(patch.hasChanges).toBe(true);
    expect(patch.guardrailNotes).toEqual([]);
    expect(patch.updatedContent.startsWith('# DESIGN.md\n\n')).toBe(true);
    expect(patch.updatedContent).not.toContain('## Hallucination Guardrails');
    assertValidUnifiedDiff(patch.unifiedDiff, 'DESIGN.md');
  });
});
