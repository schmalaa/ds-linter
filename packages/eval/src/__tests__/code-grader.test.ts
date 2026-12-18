import { parseComponentContract } from '@ds-linter/core';
import { describe, expect, it } from 'vitest';
import {
  detectCodeLanguage,
  extractCodeFromMarkdown,
  extractCssDeclarations,
  extractHtmlUsages,
  extractInlineStyleDeclarations,
  extractTsxUsages,
  gradeCode,
  runTypecheckGate,
} from '../index.js';

function createReactContract() {
  return parseComponentContract({
    designSystem: { name: 'Acme React DS', framework: 'react' },
    components: [
      {
        name: 'Button',
        framework: 'react',
        props: [
          {
            name: 'variant',
            type: {
              kind: 'enum',
              raw: "'primary' | 'secondary' | 'danger'",
              values: ['primary', 'secondary', 'danger'],
            },
            required: false,
          },
          {
            name: 'size',
            type: { kind: 'enum', raw: "'sm' | 'md' | 'lg'", values: ['sm', 'md', 'lg'] },
            required: false,
          },
          {
            name: 'disabled',
            type: { kind: 'boolean', raw: 'boolean' },
            required: false,
          },
          {
            name: 'label',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
        ],
        events: [{ name: 'onPress' }],
        slots: [{ name: 'prefix' }, { name: 'suffix' }],
      },
      {
        name: 'Dialog.Root',
        framework: 'react',
        props: [
          {
            name: 'open',
            type: { kind: 'boolean', raw: 'boolean' },
            required: true,
          },
        ],
      },
      {
        name: 'Dialog.Content',
        framework: 'react',
        props: [
          {
            name: 'size',
            type: { kind: 'enum', raw: "'sm' | 'md' | 'lg'", values: ['sm', 'md', 'lg'] },
            required: false,
          },
        ],
      },
    ],
    tokens: [
      {
        name: 'color.primary',
        cssVariable: '--acme-color-primary',
        category: 'color',
        value: '#0969da',
      },
      {
        name: 'spacing.md',
        cssVariable: '--acme-spacing-md',
        category: 'spacing',
        value: '16px',
      },
      {
        name: 'radius.md',
        cssVariable: '--acme-radius-md',
        category: 'radius',
        value: '6px',
      },
    ],
  });
}

function createWebComponentsContract() {
  return parseComponentContract({
    designSystem: { name: 'Shoelace Sample', framework: 'web-components' },
    components: [
      {
        name: 'SlButton',
        tagName: 'sl-button',
        framework: 'web-components',
        props: [
          {
            name: 'variant',
            attribute: 'variant',
            type: {
              kind: 'enum',
              raw: "'default' | 'primary' | 'danger'",
              values: ['default', 'primary', 'danger'],
            },
            required: false,
          },
          {
            name: 'size',
            attribute: 'size',
            type: {
              kind: 'enum',
              raw: "'small' | 'medium' | 'large'",
              values: ['small', 'medium', 'large'],
            },
            required: false,
          },
          {
            name: 'disabled',
            attribute: 'disabled',
            type: { kind: 'boolean', raw: 'boolean' },
            required: false,
          },
          {
            name: 'pill',
            attribute: 'pill',
            type: { kind: 'boolean', raw: 'boolean' },
            required: false,
          },
        ],
        slots: [{ name: '' }, { name: 'prefix' }, { name: 'suffix' }],
        events: [{ name: 'sl-focus' }, { name: 'sl-blur' }, { name: 'sl-invalid' }],
      },
      {
        name: 'SlIcon',
        tagName: 'sl-icon',
        framework: 'web-components',
        props: [
          {
            name: 'name',
            attribute: 'name',
            type: { kind: 'string', raw: 'string' },
            required: true,
          },
        ],
      },
    ],
    tokens: [
      {
        name: 'sl.color.primary.600',
        cssVariable: '--sl-color-primary-600',
        category: 'color',
        value: '#0284c7',
      },
      {
        name: 'sl.spacing.medium',
        cssVariable: '--sl-spacing-medium',
        category: 'spacing',
        value: '1rem',
      },
    ],
  });
}

describe('CSS Extractor', () => {
  it('extracts declarations with accurate locations from stylesheets and inline styles', () => {
    const css = '.card {\n  color: #ff0000;\n  padding: 16px;\n}';
    const decls = extractCssDeclarations(css, { fileName: 'card.css' });

    expect(decls).toHaveLength(2);
    expect(decls[0]).toEqual({
      property: 'color',
      value: '#ff0000',
      location: { file: 'card.css', line: 2, column: 3 },
    });
    expect(decls[1]).toEqual({
      property: 'padding',
      value: '16px',
      location: { file: 'card.css', line: 3, column: 3 },
    });

    const inlineDecls = extractInlineStyleDeclarations('color: #fff; padding: 12px', {
      fileName: 'page.html',
      baseLine: 10,
      baseColumn: 20,
    });
    expect(inlineDecls).toHaveLength(2);
    expect(inlineDecls[0]?.property).toBe('color');
    expect(inlineDecls[0]?.value).toBe('#fff');
    expect(inlineDecls[0]?.location).toEqual({ file: 'page.html', line: 10, column: 20 });
    expect(inlineDecls[1]?.property).toBe('padding');
    expect(inlineDecls[1]?.value).toBe('12px');
  });

  it('gracefully ignores malformed CSS without throwing', () => {
    expect(extractCssDeclarations('.broken { color: #fff; {{{')).toEqual([]);
    expect(extractInlineStyleDeclarations('not-a-valid-declaration;;;')).toEqual([]);
  });
});

describe('Markdown Extraction & Language Detection', () => {
  it('extracts TSX code from Markdown while ignoring bash install blocks', () => {
    const response = [
      'First install the design system:',
      '',
      '```bash',
      'npm install @acme/react',
      '```',
      '',
      'Then render the button:',
      '',
      '```tsx',
      'import { Button } from "@acme/react";',
      'export function SaveAction() {',
      '  return <Button label="Save" variant="primary" />;',
      '}',
      '```',
    ].join('\n');

    const extracted = extractCodeFromMarkdown(response);
    expect(extracted.languageHint).toBe('tsx');
    expect(extracted.code).toContain('<Button label="Save" variant="primary" />');
    expect(extracted.code).not.toContain('npm install');
  });

  it('combines HTML and CSS fenced blocks into a single HTML payload', () => {
    const response = [
      '```html',
      '<sl-button variant="primary">Save</sl-button>',
      '```',
      '```css',
      'sl-button { color: #ff0000; }',
      '```',
    ].join('\n');

    const extracted = extractCodeFromMarkdown(response);
    expect(extracted.languageHint).toBe('html');
    expect(extracted.code).toContain('<sl-button variant="primary">Save</sl-button>');
    expect(extracted.code).toContain('<style>');
    expect(extracted.code).toContain('color: #ff0000;');
  });

  it('detects TSX vs HTML accurately including HTML with inline scripts', () => {
    expect(detectCodeLanguage('<Button variant="primary">Save</Button>')).toBe('tsx');
    expect(detectCodeLanguage('<Dialog.Content size="md" />')).toBe('tsx');
    expect(detectCodeLanguage('<sl-button variant="primary">Save</sl-button>')).toBe('html');
    expect(
      detectCodeLanguage(
        '<sl-button id="btn">Save</sl-button>\n<script>const b = document.querySelector("#btn");</script>',
      ),
    ).toBe('html');
  });
});

describe('TSX Extractor & React Code Grader', () => {
  it('scores clean React TSX at 100 with zero diagnostics', () => {
    const contract = createReactContract();
    const code = `
      import { Button } from '@acme/react';

      export function SubmitBar({ dynamicSize }: { dynamicSize: 'sm' | 'md' }) {
        return (
          <div style={{ color: 'var(--acme-color-primary)', padding: 0, borderWidth: '1px' }}>
            <Button
              label="Save changes"
              variant="primary"
              size={dynamicSize}
              disabled
              aria-label="Save changes"
              data-testid="save-btn"
              onClick={() => {}}
              onPress={() => {}}
            >
              <span slot="prefix">✓</span>
            </Button>
          </div>
        );
      }
    `;

    const result = gradeCode({ contract, code, fileName: 'SubmitBar.tsx' });

    expect(result.language).toBe('tsx');
    expect(result.typecheck.passed).toBe(true);
    expect(result.diagnostics).toHaveLength(0);
    expect(result.compliance.score).toBe(100);
    expect(result.compliance.grade).toBe('A');
    expect(result.compliance.passed).toBe(true);
    expect(result.extraction.componentUsages).toHaveLength(1);
    expect(result.extraction.componentUsages[0]?.props.find((p) => p.name === 'disabled')).toEqual(
      expect.objectContaining({ name: 'disabled', literalValue: true }),
    );
    expect(
      result.extraction.componentUsages[0]?.props.find((p) => p.name === 'size')?.literalValue,
    ).toBeUndefined();
    expect(result.extraction.componentUsages[0]?.slots).toEqual([
      expect.objectContaining({ name: 'prefix' }),
    ]);
  });

  it('flags hallucinated props, invalid enums, missing required props, and raw inline styles in buggy React TSX', () => {
    const contract = createReactContract();
    const code = `
      export function BrokenForm() {
        return (
          <div style={{ color: '#ff0000', padding: 16, marginTop: 12, zIndex: 10 }}>
            <Button
              variant="ghost"
              intent="warning"
              size={\`xl\`}
            >
              <span slot="icon-left">!</span>
            </Button>
          </div>
        );
      }
    `;

    const result = gradeCode({ contract, code, fileName: 'BrokenForm.tsx' });

    expect(result.typecheck.passed).toBe(true);
    expect(result.grade.metrics.countsByRule.hallucinatedProp).toBe(1); // intent
    expect(result.grade.metrics.countsByRule.invalidEnumValue).toBe(2); // variant="ghost", size={`xl`}
    expect(result.grade.metrics.countsByRule.missingRequiredProp).toBe(1); // label
    expect(result.grade.metrics.countsByRule.invalidSlotOrEvent).toBe(1); // slot="icon-left"
    expect(result.grade.metrics.countsByRule.rawStyleBypass).toBe(3); // color, padding: 16px, marginTop: 12px (zIndex: 10 is unitless & exempt)
    expect(result.compliance.score).toBeLessThan(70);
    expect(result.compliance.passed).toBe(false);

    // Verify numeric pixel conversion and non-conversion of unitless zIndex
    const paddingDecl = result.extraction.styleDeclarations.find((d) => d.property === 'padding');
    const marginDecl = result.extraction.styleDeclarations.find((d) => d.property === 'marginTop');
    const zIndexDecl = result.extraction.styleDeclarations.find((d) => d.property === 'zIndex');
    expect(paddingDecl?.value).toBe('16px');
    expect(marginDecl?.value).toBe('12px');
    expect(zIndexDecl?.value).toBe('10');

    // Verify accurate 1-based source locations
    const hallucinatedDiag = result.diagnostics.find(
      (d) => d.ruleId === 'behavioral/hallucinated-prop',
    );
    expect(hallucinatedDiag?.location?.file).toBe('BrokenForm.tsx');
    expect(hallucinatedDiag?.location?.line).toBe(7);
  });

  it('extracts and grades compound JSX components like <Dialog.Root> and <Dialog.Content>', () => {
    const contract = createReactContract();
    const cleanCode = `
      export function ConfirmModal() {
        return (
          <Dialog.Root open={true}>
            <Dialog.Content size="md">Are you sure?</Dialog.Content>
          </Dialog.Root>
        );
      }
    `;
    const cleanResult = gradeCode({ contract, code: cleanCode });
    expect(cleanResult.compliance.score).toBe(100);
    expect(cleanResult.extraction.componentUsages.map((u) => u.componentName)).toEqual([
      'Dialog.Root',
      'Dialog.Content',
    ]);

    const buggyCode = `
      export function ConfirmModal() {
        return (
          <Dialog.Root>
            <Dialog.Content size="huge" width="500px">Are you sure?</Dialog.Content>
          </Dialog.Root>
        );
      }
    `;
    const buggyResult = gradeCode({ contract, code: buggyCode });
    expect(buggyResult.grade.metrics.countsByRule.missingRequiredProp).toBe(1); // open on Dialog.Root
    expect(buggyResult.grade.metrics.countsByRule.invalidEnumValue).toBe(1); // size="huge"
    expect(buggyResult.grade.metrics.countsByRule.hallucinatedProp).toBe(1); // width
  });

  it('does not falsely match native HTML <button> to a React Button component', () => {
    const contract = createReactContract();
    const code = `export const Plain = () => <button type="button">Click</button>;`;
    const result = gradeCode({ contract, code, requiresDesignSystemUsage: true });

    expect(result.extraction.componentUsages).toHaveLength(0);
    expect(result.grade.metrics.recognizedComponentUsages).toBe(0);
    expect(result.compliance.subscores.apiAdherence).toBe(0);
  });

  it('extracts TSX usages directly with boolean, numeric, and string literals', () => {
    const res = extractTsxUsages(`<Button label="Go" count={3} negative={-1} disabled />`);
    expect(res.componentUsages[0]?.props).toEqual([
      expect.objectContaining({ name: 'label', literalValue: 'Go' }),
      expect.objectContaining({ name: 'count', literalValue: 3 }),
      expect.objectContaining({ name: 'negative', literalValue: -1 }),
      expect.objectContaining({ name: 'disabled', literalValue: true }),
    ]);
  });
});

describe('HTML / Web Components Extractor & Grader', () => {
  it('scores clean Web Components HTML/Lit with slots, events, and tokens at 100', () => {
    const contract = createWebComponentsContract();
    const html = `
      <style>
        .actions {
          color: var(--sl-color-primary-600);
          padding: var(--sl-spacing-medium);
          border-width: 1px;
        }
      </style>
      <div class="actions" style="gap: var(--sl-spacing-medium)">
        <sl-button id="save-btn" variant="primary" size="medium" disabled @sl-focus="handleFocus" onclick="onClick()">
          <sl-icon slot="prefix" name="check"></sl-icon>
          Save
        </sl-button>
      </div>
      <script>
        const btn = document.querySelector('#save-btn');
        btn.addEventListener('sl-blur', () => {});
        window.addEventListener('resize', () => {});
      </script>
    `;

    const result = gradeCode({ contract, code: html, fileName: 'actions.html' });

    expect(result.language).toBe('html');
    expect(result.typecheck.passed).toBeNull();
    expect(result.diagnostics).toHaveLength(0);
    expect(result.compliance.score).toBe(100);
    expect(result.compliance.subscores.compilation).toBeNull();
    expect(result.compliance.passed).toBe(true);

    const slButton = result.extraction.componentUsages.find((u) => u.componentName === 'sl-button');
    expect(slButton?.props.find((p) => p.name === 'disabled')).toEqual(
      expect.objectContaining({ name: 'disabled', literalValue: true, isAttribute: true }),
    );
    expect(slButton?.slots).toEqual([expect.objectContaining({ name: 'prefix' })]);
    expect(slButton?.events?.map((e) => e.name)).toEqual(['sl-focus', 'click', 'sl-blur']);
  });

  it('flags bad attributes, invalid enums, invalid slots, invalid @events, script listeners, and raw CSS', () => {
    const contract = createWebComponentsContract();
    const html = `
      <style>
        .wrapper {
          background-color: #123456;
          padding: 24px;
        }
      </style>
      <div class="wrapper" style="color: rgb(255, 0, 0)">
        <sl-button id="bad-btn" variant="ghost" appearance="filled" @sl-clicked="onClick">
          <span slot="leading-icon">*</span>
          <sl-icon></sl-icon>
        </sl-button>
      </div>
      <script>
        document.getElementById('bad-btn').addEventListener('sl-pressed', () => {});
      </script>
    `;

    const result = gradeCode({ contract, code: html, fileName: 'broken.html' });

    expect(result.language).toBe('html');
    expect(result.typecheck.passed).toBeNull();
    expect(result.grade.metrics.countsByRule.hallucinatedProp).toBe(1); // appearance
    expect(result.grade.metrics.countsByRule.invalidEnumValue).toBe(1); // variant="ghost"
    expect(result.grade.metrics.countsByRule.missingRequiredProp).toBe(1); // sl-icon missing name
    expect(result.grade.metrics.countsByRule.invalidSlotOrEvent).toBe(3); // slot="leading-icon", @sl-clicked, sl-pressed
    expect(result.grade.metrics.countsByRule.rawStyleBypass).toBe(3); // #123456, 24px, rgb(255, 0, 0)
    expect(result.compliance.passed).toBe(false);
    expect(result.compliance.score).toBeLessThan(50);
  });

  it('handles Lit dynamic attribute bindings without false-positive enum errors', () => {
    const contract = createWebComponentsContract();
    const html = `<sl-button variant="\${currentVariant}" ?disabled="\${isBusy}">Run</sl-button>`;
    const extracted = extractHtmlUsages(html);
    const slButton = extracted.componentUsages[0];
    expect(slButton?.props.find((p) => p.name === 'variant')?.literalValue).toBeUndefined();
    expect(slButton?.props.find((p) => p.name === 'disabled')?.literalValue).toBeUndefined();

    const result = gradeCode({ contract, code: html });
    expect(result.diagnostics).toHaveLength(0);
    expect(result.compliance.score).toBe(100);
  });
});

describe('Markdown-Fenced End-to-End Grading & Compilation Gate', () => {
  it('grades Markdown-fenced LLM TSX responses end-to-end', () => {
    const contract = createReactContract();
    const llmResponse = [
      'Here is a primary button using Acme React DS:',
      '',
      '```tsx',
      'import { Button } from "@acme/react";',
      '',
      'export function ActionButton() {',
      '  return <Button label="Continue" variant="primary" />;',
      '}',
      '```',
      '',
      'This uses the canonical `variant="primary"` prop.',
    ].join('\n');

    const result = gradeCode({ contract, code: llmResponse });
    expect(result.language).toBe('tsx');
    expect(result.typecheck.passed).toBe(true);
    expect(result.compliance.score).toBe(100);
    expect(result.diagnostics).toHaveLength(0);
  });

  it('fails the compilation gate on broken TSX syntax and emits behavioral/typecheck-error', () => {
    const contract = createReactContract();
    const brokenTsx = `
      export function BrokenComponent() {
        return <Button label="Oops" variant="primary">Unclosed</Span>;
      }
    `;

    const gate = runTypecheckGate(brokenTsx, { fileName: 'Broken.tsx', language: 'tsx' });
    expect(gate.passed).toBe(false);
    expect(gate.diagnostics.length).toBeGreaterThan(0);
    expect(gate.diagnostics[0]?.ruleId).toBe('behavioral/typecheck-error');
    expect(gate.diagnostics[0]?.location?.file).toBe('Broken.tsx');
    expect(gate.diagnostics[0]?.location?.line).toBe(3);

    const graded = gradeCode({ contract, code: brokenTsx, fileName: 'Broken.tsx' });
    expect(graded.typecheck.passed).toBe(false);
    expect(graded.compliance.subscores.compilation).toBe(0);
    expect(graded.diagnostics.some((d) => d.ruleId === 'behavioral/typecheck-error')).toBe(true);
    expect(graded.compliance.score).toBeLessThanOrEqual(80);
  });

  it('allows disabling the typecheck gate explicitly', () => {
    const contract = createReactContract();
    const result = gradeCode({
      contract,
      code: '<Button label="Save" variant="primary" />',
      runTypecheck: false,
    });
    expect(result.typecheck.passed).toBeNull();
    expect(result.compliance.subscores.compilation).toBeNull();
    expect(result.compliance.score).toBe(100);
  });
});
