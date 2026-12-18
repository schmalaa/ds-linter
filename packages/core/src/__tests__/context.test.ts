import { describe, expect, it, vi } from 'vitest';
import {
  type ComponentContract,
  MANAGED_BLOCK_END,
  MANAGED_BLOCK_START,
  applyCompiledMarkdown,
  checkContextDrift,
  compileContractToMarkdown,
  estimateTokenCount,
  parseComponentContract,
  parseContextFile,
} from '../index.js';

function createSampleContract(): ComponentContract {
  return parseComponentContract({
    designSystem: {
      name: 'Acme UI',
      version: '2.1.0',
      packageName: '@acme/ui',
      framework: 'mixed',
    },
    components: [
      {
        name: 'Button',
        framework: 'react',
        description: 'Primary action button.',
        props: [
          {
            name: 'label',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
          {
            name: 'variant',
            type: {
              kind: 'enum',
              raw: "'primary' | 'secondary' | 'danger'",
              values: ['primary', 'secondary', 'danger'],
            },
            required: false,
            defaultValue: "'primary'",
          },
          {
            name: 'size',
            type: { kind: 'enum', raw: "'s' | 'm' | 'l'", values: ['s', 'm', 'l'] },
            required: false,
            defaultValue: "'m'",
          },
          {
            name: 'legacyColor',
            type: { kind: 'string', raw: 'string' },
            required: false,
            deprecated: 'Use variant instead',
          },
        ],
        events: [{ name: 'onPress', detailType: 'MouseEvent', description: 'Triggered on press' }],
        cssProperties: [
          {
            name: '--acme-button-radius',
            defaultValue: '6px',
            description: 'Button border radius',
          },
        ],
      },
      {
        name: 'SlDialog',
        tagName: 'sl-dialog',
        framework: 'web-components',
        description: 'Modal dialog web component.',
        props: [
          {
            name: 'open',
            attribute: 'open',
            type: { kind: 'boolean', raw: 'boolean' },
            required: true,
          },
          {
            name: 'noHeader',
            attribute: 'no-header',
            type: { kind: 'boolean', raw: 'boolean' },
            required: false,
            defaultValue: 'false',
          },
        ],
        slots: [
          { name: '', description: 'Dialog body content' },
          { name: 'footer', description: 'Dialog action buttons' },
        ],
        events: [
          { name: 'sl-show', description: 'Emitted when dialog opens' },
          { name: 'sl-hide', description: 'Emitted when dialog closes' },
        ],
        cssParts: [{ name: 'panel', description: 'The dialog panel' }],
        cssProperties: [{ name: '--sl-dialog-width', defaultValue: '31rem' }],
      },
      {
        name: 'Dialog.Content',
        framework: 'react',
        props: [
          {
            name: 'title',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
        ],
      },
      {
        name: 'OldBanner',
        framework: 'react',
        deprecated: 'Use Alert instead',
        props: [
          {
            name: 'message',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
        ],
      },
    ],
    tokens: [
      {
        name: 'color.primary',
        cssVariable: '--acme-color-primary',
        category: 'color',
        value: '#0055ff',
      },
      {
        name: 'space.md',
        cssVariable: '--acme-space-md',
        category: 'spacing',
        value: '16px',
      },
      {
        name: 'color.oldBrand',
        cssVariable: '--acme-color-old-brand',
        category: 'color',
        value: '#123456',
        deprecated: 'Use --acme-color-primary',
      },
    ],
  });
}

describe('parseContextFile', () => {
  it('estimates token count deterministically as ceil(length / 4)', () => {
    expect(estimateTokenCount('')).toBe(0);
    expect(estimateTokenCount('abcd')).toBe(1);
    expect(estimateTokenCount('abcde')).toBe(2);
  });

  it('extracts headings, API tables, CSS variables, tags, and code fences with exact line numbers', () => {
    const markdown = [
      '# Acme AGENTS.md', // 1
      '', // 2
      'Always use `--acme-color-primary` and `var(--acme-space-md)` instead of hex codes.', // 3
      'Avoid raw <div> or <span> styling when <Button> or <sl-dialog> applies.', // 4
      'TypeScript helpers like Array<ButtonProps> should not be parsed as components.', // 5
      '', // 6
      '## Button', // 7
      '| Prop | Type | Required |', // 8
      '| :--- | :--- | :--- |', // 9
      '| `label`* | `string` | Yes |', // 10
      "| `variant` | `'primary' \\| 'secondary'` | No |", // 11
      '| ~~`legacyColor`~~ | `string` | No (deprecated) |', // 12
      '', // 13
      '```tsx', // 14
      'export function Demo() {', // 15  <- fence startLine = 15
      '  return <Button label="Save" variant="primary" />;', // 16
      '}', // 17  <- fence endLine = 17
      '```', // 18
      '', // 19
      '### `<sl-dialog>`', // 20
      '| Attribute | Type |', // 21
      '| :--- | :--- |', // 22
      '| `open` | `boolean` |', // 23
      '', // 24
      '| Slot | Description |', // 25
      '| :--- | :--- |', // 26
      '| `(default)` | Body |', // 27
      '| `footer` | Actions |', // 28
      '', // 29
      '| Event | Description |', // 30
      '| :--- | :--- |', // 31
      '| `sl-show` | Opens |', // 32
      '', // 33
      '## Dialog.Content', // 34
      '- `title`: Dialog heading text', // 35
      '', // 36
      '### sp-button', // 37
      '| CSS Property | Default |', // 38
      '| :--- | :--- |', // 39
      '| `--sp-button-bg` | `#fff` |', // 40
    ].join('\n');

    const parsed = parseContextFile('AGENTS.md', markdown);

    expect(parsed.file).toBe('AGENTS.md');
    expect(parsed.estimatedTokens).toBe(estimateTokenCount(markdown));
    expect(parsed.hasManagedBlock).toBe(false);

    // Code fence exact line tracking
    expect(parsed.codeFences).toHaveLength(1);
    expect(parsed.codeFences[0]).toEqual({
      file: 'AGENTS.md',
      language: 'tsx',
      content: 'export function Demo() {\n  return <Button label="Save" variant="primary" />;\n}',
      startLine: 15,
      endLine: 17,
    });

    // Component mentions: Button, sl-dialog, Dialog.Content, sp-button (NOT div, span, ButtonProps)
    expect(parsed.mentionedComponentNames).toEqual([
      'Button',
      'sl-dialog',
      'Dialog.Content',
      'sp-button',
    ]);

    // Props under Button
    const buttonProps = parsed.symbols.filter(
      (s) => s.kind === 'prop' && s.componentContext === 'Button',
    );
    expect(buttonProps.map((p) => p.name)).toEqual(['label', 'variant', 'legacyColor']);
    expect(buttonProps.find((p) => p.name === 'legacyColor')?.deprecatedNoted).toBe(true);

    // Slots & events under sl-dialog
    const dialogSlots = parsed.symbols.filter(
      (s) => s.kind === 'slot' && s.componentContext === 'sl-dialog',
    );
    expect(dialogSlots.map((s) => s.name)).toEqual(['', 'footer']);

    const dialogEvents = parsed.symbols.filter(
      (s) => s.kind === 'event' && s.componentContext === 'sl-dialog',
    );
    expect(dialogEvents.map((e) => e.name)).toEqual(['sl-show']);

    // Structured bullet under Dialog.Content
    const dialogContentProps = parsed.symbols.filter(
      (s) => s.kind === 'prop' && s.componentContext === 'Dialog.Content',
    );
    expect(dialogContentProps.map((p) => p.name)).toEqual(['title']);

    // CSS property under sp-button
    const spCssProps = parsed.symbols.filter(
      (s) => s.kind === 'cssProperty' && s.componentContext === 'sp-button',
    );
    expect(spCssProps.map((c) => c.name)).toEqual(['--sp-button-bg']);

    // Inline CSS variable tokens deduplicated on line 3
    const line3Tokens = parsed.symbols.filter((s) => s.line === 3 && s.kind === 'token');
    expect(line3Tokens.map((t) => t.name)).toEqual(['--acme-color-primary', '--acme-space-md']);
  });

  it('avoids false positives on ordinary prose and content inside code fences', () => {
    const markdown = [
      '# Guidelines',
      '',
      'Buttons should be accessible, concise, and never use `primary` for destructive actions.',
      'Pass `true` when loading is active, and prefer semantic tokens.',
      '',
      '## Button',
      'Use this component for all interactive triggers across forms and dialogs.',
      '',
      '### Usage',
      '- `primary`: use once per view',
      '- Always provide clear copy',
      '',
      '```markdown',
      '| Prop | Type |',
      '| :--- | :--- |',
      '| `notARealPropInsideFence` | `string` |',
      'Use `--fake-var-inside-fence` here.',
      '```',
    ].join('\n');

    const parsed = parseContextFile('DESIGN.md', markdown);

    // Nothing from prose, Usage bullets, or inside the markdown code fence should become a prop/token
    expect(parsed.symbols.filter((s) => s.kind === 'prop')).toHaveLength(0);
    expect(parsed.symbols.filter((s) => s.kind === 'token')).toHaveLength(0);
    expect(parsed.codeFences).toHaveLength(1);
    expect(parsed.codeFences[0]?.language).toBe('markdown');
  });

  it('detects managed markers accurately', () => {
    const withMarkers = `# AGENTS.md\n\n${MANAGED_BLOCK_START}\n## Button\n${MANAGED_BLOCK_END}\n`;
    expect(parseContextFile('AGENTS.md', withMarkers).hasManagedBlock).toBe(true);
    expect(parseContextFile('AGENTS.md', '# AGENTS.md\n## Button\n').hasManagedBlock).toBe(false);
  });
});

describe('checkContextDrift', () => {
  it('flags hallucination traps for invalid props, slots, events, CSS vars, and unnoted deprecations', () => {
    const contract = createSampleContract();
    const markdown = [
      '# AGENTS.md',
      '',
      'Use `--acme-color-primry` for brand accents.',
      '',
      '## Button',
      '| Prop | Type |',
      '| :--- | :--- |',
      '| `label` | `string` |',
      '| `varient` | `string` |',
      '| `legacyColor` | `string` |',
      '',
      '### `<sl-dialog>`',
      '| Prop | Type |',
      '| :--- | :--- |',
      '| `open` | `boolean` |',
      '',
      '| Slot | Description |',
      '| :--- | :--- |',
      '| `footr` | Actions |',
      '',
      '| Event | Description |',
      '| :--- | :--- |',
      '| `sl-shw` | Opens |',
      '',
      '## Dialog.Content',
      '| Prop | Type |',
      '| :--- | :--- |',
      '| `title` | `string` |',
      '',
      '## OldBanner',
      'Still available for legacy banners.',
    ].join('\n');

    const result = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: markdown }],
    });

    const traps = result.diagnostics.filter((d) => d.ruleId === 'drift/hallucination-trap');

    // Hallucinated prop with closest match suggestion
    const propTrap = traps.find((d) => d.symbol === 'varient');
    expect(propTrap?.severity).toBe('error');
    expect(propTrap?.suggestion).toContain('variant');

    // Hallucinated slot with closest match
    const slotTrap = traps.find((d) => d.symbol === 'slot:footr');
    expect(slotTrap?.severity).toBe('error');
    expect(slotTrap?.suggestion).toContain('footer');

    // Hallucinated event with closest match
    const eventTrap = traps.find((d) => d.symbol === 'event:sl-shw');
    expect(eventTrap?.severity).toBe('error');
    expect(eventTrap?.suggestion).toContain('sl-show');

    // Hallucinated CSS variable with closest match
    const tokenTrap = traps.find((d) => d.symbol === '--acme-color-primry');
    expect(tokenTrap?.severity).toBe('error');
    expect(tokenTrap?.suggestion).toContain('--acme-color-primary');

    // Unnoted deprecated prop and deprecated component produce warnings
    const deprecatedPropWarn = traps.find((d) => d.symbol === 'legacyColor');
    expect(deprecatedPropWarn?.severity).toBe('warning');

    const deprecatedCompWarn = traps.find((d) => d.component === 'OldBanner');
    expect(deprecatedCompWarn?.severity).toBe('warning');

    expect(result.summary.hallucinationTraps).toBe(6);
    expect(result.summary.errorCount).toBe(4);
    expect(result.summary.warningCount).toBe(2);
    expect(result.health.subscores.accuracy).toBeLessThan(100);
  });

  it('does not flag CSS variables when contract declares no tokens or component cssProperties', () => {
    const tokenlessContract = parseComponentContract({
      designSystem: { name: 'Bare DS', framework: 'react' },
      components: [{ name: 'Box', framework: 'react', props: [] }],
      tokens: [],
    });

    const result = checkContextDrift({
      contract: tokenlessContract,
      files: [
        {
          path: 'AGENTS.md',
          content: '## Box\nUse `--custom-local-var` freely.\n',
        },
      ],
    });

    expect(result.diagnostics).toHaveLength(0);
    expect(result.health.score).toBe(100);
  });

  it('flags blind spots for undocumented components and missing required props', () => {
    const contract = createSampleContract();
    const markdown = [
      '## Button',
      '| Prop | Type |',
      '| :--- | :--- |',
      '| `variant` | `string` |',
      '',
      '### `<sl-dialog>`',
      '```html',
      '<sl-dialog open>Hello</sl-dialog>',
      '```',
    ].join('\n');

    const result = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: markdown }],
    });

    const blindSpots = result.diagnostics.filter((d) => d.ruleId === 'drift/blind-spot');

    // Dialog.Content is undocumented (OldBanner is deprecated so NOT a blind spot)
    expect(blindSpots.some((d) => d.component === 'Dialog.Content')).toBe(true);
    expect(blindSpots.some((d) => d.component === 'OldBanner')).toBe(false);

    // Button is documented, but required prop `label` is missing
    expect(blindSpots.some((d) => d.component === 'Button' && d.symbol === 'label')).toBe(true);

    // sl-dialog's required prop `open` IS shown in the HTML code example, so NOT a blind spot
    expect(blindSpots.some((d) => d.component === 'SlDialog' && d.symbol === 'open')).toBe(false);

    expect(result.summary.blindSpots).toBe(2);
    // Surface: 3 active components + 3 required props = 6; covered: Button(1) + SlDialog(1) + open(1) = 3
    expect(result.health.inputs.totalContractSurfaceUnits).toBe(6);
    expect(result.health.inputs.coveredContractSurfaceUnits).toBe(3);
    expect(result.health.subscores.coverage).toBe(50);
  });

  it('validates code examples via callback and computes exact 1-based line offsets', () => {
    const contract = createSampleContract();
    const markdown = [
      '# AGENTS.md', // 1
      '', // 2
      '## Button', // 3
      '| Prop | Type |', // 4
      '| :--- | :--- |', // 5
      '| `label` | `string` |', // 6
      '', // 7
      '```tsx', // 8
      'function Example() {', // 9  <- startLine = 9
      '  return (', // 10
      '    <Button label="Save" bogus="nope" />', // 11 <- relative line 3 => 9 + (3 - 1) = 11
      '  );', // 12
      '}', // 13
      '```', // 14
    ].join('\n');

    const mockValidator = vi.fn().mockReturnValue({
      diagnostics: [
        {
          ruleId: 'behavioral/hallucinated-prop',
          severity: 'error',
          component: 'Button',
          symbol: 'bogus',
          actual: 'bogus',
          message: 'Prop "bogus" does not exist on <Button>.',
          suggestion: 'Remove "bogus".',
          location: { file: 'AGENTS.md', line: 3, column: 26 },
        },
        {
          ruleId: 'behavioral/raw-style-bypass',
          severity: 'warning',
          symbol: 'color',
          actual: '#ff0000',
          message: 'Raw color literal "#ff0000" bypasses design tokens.',
          suggestion: 'Use var(--acme-color-primary).',
          location: { file: 'AGENTS.md', line: 4 },
        },
      ],
    });

    const result = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: markdown }],
      validateCodeExample: mockValidator,
    });

    expect(mockValidator).toHaveBeenCalledTimes(1);
    expect(mockValidator).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'tsx',
        fileName: 'AGENTS.md',
      }),
    );

    const exampleDiags = result.diagnostics.filter(
      (d) => d.ruleId === 'drift/invalid-code-example',
    );
    expect(exampleDiags).toHaveLength(2);

    expect(exampleDiags[0]).toMatchObject({
      ruleId: 'drift/invalid-code-example',
      severity: 'error',
      component: 'Button',
      symbol: 'bogus',
      location: { file: 'AGENTS.md', line: 11, column: 26 },
    });
    expect(exampleDiags[0]?.message).toContain('behavioral/hallucinated-prop');
    expect(exampleDiags[0]?.suggestion).toContain('behavioral/hallucinated-prop');

    expect(exampleDiags[1]).toMatchObject({
      ruleId: 'drift/invalid-code-example',
      severity: 'warning',
      location: { file: 'AGENTS.md', line: 12 },
    });
    expect(exampleDiags[1]?.message).toContain('behavioral/raw-style-bypass');
    expect(result.summary.invalidCodeExamples).toBe(2);
    expect(result.health.inputs.hallucinationTrapCount).toBe(1);
  });

  it('flags context bloat as warning above softLimit and error above hardLimit', () => {
    const contract = parseComponentContract({
      designSystem: { name: 'Mini DS', framework: 'react' },
      components: [{ name: 'Box', framework: 'react', props: [] }],
    });

    const mediumContent = `## Box\n${'a'.repeat(500)}`; // ~127 tokens
    const softResult = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: mediumContent }],
      tokenBudget: { softLimit: 100, hardLimit: 200 },
    });
    const softBloat = softResult.diagnostics.find((d) => d.ruleId === 'drift/context-bloat');
    expect(softBloat?.severity).toBe('warning');
    expect(softResult.summary.contextBloatWarnings).toBe(1);
    expect(softResult.health.subscores.conciseness).toBeLessThan(100);
    expect(softResult.health.subscores.conciseness).toBeGreaterThan(0);

    const hugeContent = `## Box\n${'a'.repeat(1000)}`; // ~252 tokens
    const hardResult = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: hugeContent }],
      tokenBudget: { softLimit: 100, hardLimit: 200 },
    });
    const hardBloat = hardResult.diagnostics.find((d) => d.ruleId === 'drift/context-bloat');
    expect(hardBloat?.severity).toBe('error');
    expect(hardResult.health.subscores.conciseness).toBe(0);
  });
});

describe('compileContractToMarkdown & applyCompiledMarkdown', () => {
  it('compiles a concise managed Markdown block with props, enums, slots, events, CSS properties, and tokens', () => {
    const contract = createSampleContract();
    const compiled = compileContractToMarkdown(contract, {
      includeTokens: true,
      includeCssParts: true,
      maxTokensPerCategory: 5,
    });

    expect(compiled.startsWith(MANAGED_BLOCK_START)).toBe(true);
    expect(compiled.endsWith(MANAGED_BLOCK_END)).toBe(true);
    expect(compiled).toContain('## Design System: Acme UI (v2.1.0, mixed)');
    expect(compiled).toContain('### Button');
    expect(compiled).toContain('### `<sl-dialog>`');
    expect(compiled).toContain('### Dialog.Content');
    // Deprecated component & prop excluded by default
    expect(compiled).not.toContain('OldBanner');
    expect(compiled).not.toContain('legacyColor');
    expect(compiled).not.toContain('--acme-color-old-brand');
    // Exact enum values formatted
    expect(compiled).toContain("`'s' \\| 'm' \\| 'l'`");
    expect(compiled).toContain('`--acme-color-primary`');
    expect(compiled).toContain('| CSS Part | Description |');
  });

  it('preserves human-written guidelines around managed markers in applyCompiledMarkdown', () => {
    const compiledV1 = `${MANAGED_BLOCK_START}\n## v1\n${MANAGED_BLOCK_END}`;
    const compiledV2 = `${MANAGED_BLOCK_START}\n## v2\n${MANAGED_BLOCK_END}`;

    // 1. Created from scratch
    const created = applyCompiledMarkdown(undefined, compiledV1, { title: '# My Agents Guide' });
    expect(created.action).toBe('created');
    expect(created.content).toBe(`# My Agents Guide\n\n${compiledV1}\n`);

    // 2. Updated in place preserving human-written header and footer verbatim
    const humanExisting = [
      '# Custom Header',
      '',
      'Human-authored rule: never bypass design tokens.',
      '',
      compiledV1,
      '',
      '## Human Footer',
      'Custom team conventions stay untouched.',
      '',
    ].join('\n');

    const updated = applyCompiledMarkdown(humanExisting, compiledV2);
    expect(updated.action).toBe('updated-managed-block');
    expect(updated.content).toContain('Human-authored rule: never bypass design tokens.');
    expect(updated.content).toContain('## v2');
    expect(updated.content).not.toContain('## v1');
    expect(updated.content).toContain('Custom team conventions stay untouched.');

    // 3. Appended when existing file has no markers
    const plainExisting = '# Existing Docs\n\nTeam notes here.\n';
    const appended = applyCompiledMarkdown(plainExisting, compiledV2);
    expect(appended.action).toBe('appended');
    expect(appended.content).toBe(`# Existing Docs\n\nTeam notes here.\n\n${compiledV2}\n`);
  });

  it('satisfies the round-trip invariant: checkContextDrift on compiled Markdown scores 100/100 (A) with 0 diagnostics', () => {
    const contract = createSampleContract();
    const compiled = compileContractToMarkdown(contract);
    const { content } = applyCompiledMarkdown(undefined, compiled);

    const result = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content }],
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.summary.errorCount).toBe(0);
    expect(result.summary.warningCount).toBe(0);
    expect(result.summary.blindSpots).toBe(0);
    expect(result.summary.hallucinationTraps).toBe(0);
    expect(result.health.score).toBe(100);
    expect(result.health.grade).toBe('A');
    expect(result.health.subscores).toEqual({
      accuracy: 100,
      coverage: 100,
      conciseness: 100,
    });
  });

  it('satisfies the round-trip invariant even when includeDeprecated and includeCssParts are enabled', () => {
    const contract = createSampleContract();
    const compiled = compileContractToMarkdown(contract, {
      includeDeprecated: true,
      includeCssParts: true,
      includeTokens: true,
    });

    const result = checkContextDrift({
      contract,
      files: [{ path: 'AGENTS.md', content: compiled }],
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.health.score).toBe(100);
    expect(result.health.grade).toBe('A');
  });
});
