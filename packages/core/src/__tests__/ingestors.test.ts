import { describe, expect, it } from 'vitest';
import {
  inferTokenCategory,
  ingestCssVariables,
  ingestCustomElementsContract,
  ingestCustomElementsManifest,
  ingestDtcgTokens,
  ingestReactContract,
  ingestReactTypeScript,
  parsePropType,
} from '../ingestors/index.js';
import { evaluateDeterministicRules } from '../rules/validators.js';
import {
  COMPONENT_CONTRACT_SCHEMA_VERSION,
  safeParseComponentContract,
} from '../schema/component-contract.js';

describe('parsePropType', () => {
  it('parses string, number, and nullable literal unions into enum', () => {
    expect(parsePropType("'s' | 'm' | 'l'")).toEqual({
      kind: 'enum',
      raw: "'s' | 'm' | 'l'",
      values: ['s', 'm', 'l'],
    });

    expect(parsePropType('"primary" | "danger" | undefined')).toEqual({
      kind: 'enum',
      raw: '"primary" | "danger" | undefined',
      values: ['primary', 'danger'],
    });

    expect(parsePropType('1 | 2 | 3')).toEqual({
      kind: 'enum',
      raw: '1 | 2 | 3',
      values: [1, 2, 3],
    });

    expect(parsePropType("| 'left' | 'right' | null")).toEqual({
      kind: 'enum',
      raw: "| 'left' | 'right' | null",
      values: ['left', 'right'],
    });
  });

  it('handles mixed and open-ended unions without false-positive enum constraints', () => {
    expect(parsePropType("'auto' | string")).toEqual({
      kind: 'union',
      raw: "'auto' | string",
    });

    expect(parsePropType("'sm' | 'md' | (string & {})")).toEqual({
      kind: 'union',
      raw: "'sm' | 'md' | (string & {})",
    });

    expect(parsePropType('string | number')).toEqual({
      kind: 'union',
      raw: 'string | number',
    });

    expect(parsePropType("boolean | 'indeterminate'")).toEqual({
      kind: 'union',
      raw: "boolean | 'indeterminate'",
      values: ['indeterminate', true, false],
    });
  });

  it('classifies primitives, functions, arrays, nodes, objects, and fallbacks', () => {
    expect(parsePropType('string')).toEqual({ kind: 'string', raw: 'string' });
    expect(parsePropType('string | undefined')).toEqual({
      kind: 'string',
      raw: 'string | undefined',
    });
    expect(parsePropType('number | null')).toEqual({ kind: 'number', raw: 'number | null' });
    expect(parsePropType('boolean')).toEqual({ kind: 'boolean', raw: 'boolean' });
    expect(parsePropType('true | false')).toEqual({ kind: 'boolean', raw: 'true | false' });

    expect(parsePropType('(event: MouseEvent) => void')).toEqual({
      kind: 'function',
      raw: '(event: MouseEvent) => void',
    });
    expect(parsePropType('Function')).toEqual({ kind: 'function', raw: 'Function' });
    expect(parsePropType('React.MouseEventHandler<HTMLButtonElement>')).toEqual({
      kind: 'function',
      raw: 'React.MouseEventHandler<HTMLButtonElement>',
    });

    expect(parsePropType('string[]')).toEqual({ kind: 'array', raw: 'string[]' });
    expect(parsePropType('Array<number>')).toEqual({ kind: 'array', raw: 'Array<number>' });
    expect(parsePropType('readonly string[]')).toEqual({
      kind: 'array',
      raw: 'readonly string[]',
    });

    expect(parsePropType('ReactNode')).toEqual({ kind: 'node', raw: 'ReactNode' });
    expect(parsePropType('React.ReactNode')).toEqual({ kind: 'node', raw: 'React.ReactNode' });
    expect(parsePropType('ReactElement<ButtonProps>')).toEqual({
      kind: 'node',
      raw: 'ReactElement<ButtonProps>',
    });
    expect(parsePropType('JSX.Element')).toEqual({ kind: 'node', raw: 'JSX.Element' });

    expect(parsePropType('Record<string, unknown>')).toEqual({
      kind: 'object',
      raw: 'Record<string, unknown>',
    });
    expect(parsePropType('{ id: string; count: number }')).toEqual({
      kind: 'object',
      raw: '{ id: string; count: number }',
    });

    expect(parsePropType(undefined)).toEqual({ kind: 'unknown', raw: 'unknown' });
    expect(parsePropType('   ')).toEqual({ kind: 'unknown', raw: 'unknown' });
    expect(parsePropType('SomeExternalInterface')).toEqual({
      kind: 'unknown',
      raw: 'SomeExternalInterface',
    });
  });
});

describe('ingestCustomElementsManifest & ingestCustomElementsContract', () => {
  const shoelaceFixture = {
    schemaVersion: '1.0.0',
    modules: [
      {
        kind: 'javascript-module',
        path: 'components/button/button.js',
        declarations: [
          {
            kind: 'class',
            name: 'SlButton',
            tagName: 'sl-button',
            customElement: true,
            description: 'Buttons represent actions that are available to the user.',
            attributes: [
              {
                name: 'variant',
                fieldName: 'variant',
                description: "The button's theme variant.",
                type: {
                  text: "'default' | 'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
                },
                default: "'default'",
              },
              {
                name: 'size',
                fieldName: 'size',
                type: { text: "'small' | 'medium' | 'large'" },
                default: "'medium'",
              },
              {
                name: 'no-caret',
                description: 'Hides the dropdown caret.',
                type: { text: 'boolean' },
                default: 'false',
                deprecated: 'Use caret={false} instead.',
              },
            ],
            members: [
              {
                kind: 'field',
                name: 'variant',
                attribute: 'variant',
                type: {
                  text: "'default' | 'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
                },
                default: "'default'",
                description: "The button's theme variant.",
              },
              {
                kind: 'field',
                name: 'size',
                attribute: 'size',
                type: { text: "'small' | 'medium' | 'large'" },
                default: "'medium'",
              },
              {
                kind: 'field',
                name: 'noCaret',
                type: { text: 'boolean' },
                default: 'false',
              },
              {
                kind: 'field',
                name: 'disabled',
                attribute: 'disabled',
                type: { text: 'boolean' },
                default: 'false',
                description: 'Disables the button.',
              },
              {
                kind: 'field',
                name: 'internalState',
                privacy: 'private',
                type: { text: 'boolean' },
              },
              {
                kind: 'field',
                name: 'protectedFlag',
                privacy: 'protected',
                type: { text: 'string' },
              },
              {
                kind: 'field',
                name: 'styles',
                static: true,
                type: { text: 'CSSResult' },
              },
              {
                kind: 'field',
                name: '#secret',
                type: { text: 'string' },
              },
              {
                kind: 'method',
                name: 'focus',
                description: 'Sets focus on the button.',
              },
            ],
            slots: [
              { name: '', description: "The button's label." },
              { name: 'prefix', description: 'A presentational prefix icon.' },
              { name: 'suffix', description: 'A presentational suffix icon.' },
            ],
            events: [
              {
                name: 'sl-blur',
                description: 'Emitted when the button loses focus.',
                type: { text: 'CustomEvent' },
              },
              {
                name: 'sl-focus',
                description: 'Emitted when the button gains focus.',
                type: { text: 'CustomEvent' },
              },
            ],
            cssParts: [
              { name: 'base', description: "The component's base wrapper." },
              { name: 'label', description: "The button's label." },
            ],
            cssProperties: [
              {
                name: '--sl-button-font-size',
                default: 'var(--sl-font-size-medium)',
                description: 'Font size.',
              },
              {
                name: '--sl-invalid-*',
                description: 'Wildcard doc placeholder should be filtered.',
              },
              { name: 'not-a-custom-prop', description: 'Missing -- prefix should be filtered.' },
            ],
          },
          {
            kind: 'class',
            name: 'InternalHelperClass',
            description: 'Non-custom-element class must be skipped.',
          },
          {
            kind: 'function',
            name: 'registerButton',
          },
        ],
      },
    ],
  };

  it('normalizes a Shoelace-style CEM without duplicating merged attributes and fields', () => {
    const components = ingestCustomElementsManifest(shoelaceFixture);
    expect(components).toHaveLength(1);

    const button = components[0];
    expect(button?.name).toBe('SlButton');
    expect(button?.tagName).toBe('sl-button');
    expect(button?.framework).toBe('web-components');
    expect(button?.sourcePath).toBe('components/button/button.js');

    // variant, size, noCaret (merged with no-caret), disabled — private/protected/static/method excluded
    expect(button?.props.map((p) => p.name)).toEqual(['variant', 'size', 'noCaret', 'disabled']);

    const variantProp = button?.props.find((p) => p.name === 'variant');
    expect(variantProp?.attribute).toBe('variant');
    expect(variantProp?.type.kind).toBe('enum');
    expect(variantProp?.type.values).toContain('primary');
    expect(variantProp?.defaultValue).toBe("'default'");

    const noCaretProp = button?.props.find((p) => p.name === 'noCaret');
    expect(noCaretProp?.attribute).toBe('no-caret');
    expect(noCaretProp?.deprecated).toBe('Use caret={false} instead.');

    expect(button?.slots.map((s) => s.name)).toEqual(['', 'prefix', 'suffix']);
    expect(button?.events.map((e) => e.name)).toEqual(['sl-blur', 'sl-focus']);
    expect(button?.cssParts.map((p) => p.name)).toEqual(['base', 'label']);
    expect(button?.cssProperties).toEqual([
      {
        name: '--sl-button-font-size',
        defaultValue: 'var(--sl-font-size-medium)',
        description: 'Font size.',
      },
    ]);
  });

  it('builds a validated ComponentContract that integrates with deterministic rules', () => {
    const tokens = ingestCssVariables(`
      :root {
        --sl-color-primary-600: #0284c7;
        --sl-spacing-medium: 16px;
      }
    `);

    const contract = ingestCustomElementsContract(
      shoelaceFixture,
      {
        name: 'Shoelace',
        version: '2.19.0',
        packageName: '@shoelace-style/shoelace',
        framework: 'web-components',
      },
      tokens,
      { sourcePath: 'dist/custom-elements.json' },
    );

    expect(contract.schemaVersion).toBe(COMPONENT_CONTRACT_SCHEMA_VERSION);
    expect(safeParseComponentContract(contract).success).toBe(true);
    expect(contract.metadata?.sources).toEqual([
      { kind: 'custom-elements-manifest', path: 'dist/custom-elements.json' },
    ]);

    const grade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'sl-button',
          props: [
            { name: 'variant', literalValue: 'mega-invalid' },
            { name: 'no-caret', literalValue: true },
          ],
          slots: [{ name: 'prefix' }, { name: 'icon-left' }],
          events: [{ name: 'sl-focus' }, { name: 'sl-press' }],
        },
      ],
    });

    expect(grade.metrics.countsByRule.hallucinatedProp).toBe(0);
    expect(grade.metrics.countsByRule.invalidEnumValue).toBe(1);
    expect(grade.metrics.countsByRule.invalidSlotOrEvent).toBe(2);
  });

  it('throws a clear TypeError on invalid non-object input', () => {
    expect(() => ingestCustomElementsManifest(null)).toThrow(TypeError);
    expect(() => ingestCustomElementsManifest('not-an-object')).toThrow(TypeError);
  });
});

describe('ingestReactTypeScript & ingestReactContract', () => {
  const primerTypesFile = {
    filePath: 'src/types.ts',
    content: `
      export type ButtonVariant = 'default' | 'primary' | 'danger' | 'invisible';

      export interface BaseControlProps {
        /** Disables user interaction. */
        disabled?: boolean;
        /** Size scale of the control. @default 'medium' */
        size?: 'small' | 'medium' | 'large';
      }
    `,
  };

  const primerComponentsFile = {
    filePath: 'src/Button.tsx',
    content: `
      import React, { forwardRef } from 'react';
      import type { BaseControlProps, ButtonVariant } from './types';

      export interface ButtonProps extends BaseControlProps, React.ButtonHTMLAttributes<HTMLButtonElement> {
        /** Visual style variant. */
        variant?: ButtonVariant;
        /** Accessible button text. */
        label: string;
        /**
         * Renders full width.
         * @deprecated Use block instead.
         */
        fullWidth?: boolean;
        /** Leading visual slot. */
        leadingVisual?: React.ReactNode;
        /** Fired when button is activated. */
        onActivate?: (event: MouseEvent) => void;
      }

      /** Primary action trigger component. */
      export function Button({ variant = 'default', size = 'medium', label }: ButtonProps) {
        return <button>{label}</button>;
      }

      export interface BadgeProps {
        tone?: 'neutral' | 'accent' | 'danger';
        count: number;
      }

      /** Status pill badge. */
      export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', count }) => {
        return <span>{count}</span>;
      };

      export interface TextInputProps extends Omit<BaseControlProps, 'size'> {
        value: string;
        placeholder?: string;
        onValueChange?: (next: string) => void;
      }

      /** Forward-ref text input. */
      export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(
        ({ value, disabled = false }, ref) => {
          return <input ref={ref} value={value} disabled={disabled} />;
        },
      );

      export const Banner = (props: { title: string; variant?: 'info' | 'warning' | 'critical' }) => {
        return <div>{props.title}</div>;
      };

      export interface DialogProps {
        open: boolean;
        onClose?: () => void;
      }

      export const Dialog = ({ open }: DialogProps) => (open ? <div /> : null);
      const DialogHeader = (props: { title: string }) => <header>{props.title}</header>;
      const DialogBody = (props: { padded?: boolean }) => <section />;
      Dialog.Header = DialogHeader;
      Dialog.Body = DialogBody;
      Dialog.displayName = 'Dialog';

      // Non-component helpers should NOT be extracted
      export function FormatCurrency(amount: number): string {
        return String(amount);
      }
      export const DEFAULT_TIMEOUT = 300;
    `,
  };

  it('extracts function, React.FC, forwardRef, arrow, and compound components accurately', () => {
    const components = ingestReactTypeScript([primerTypesFile, primerComponentsFile], {
      importPath: '@primer/react',
    });

    const names = components.map((c) => c.name);
    expect(names).toEqual(['Button', 'Badge', 'TextInput', 'Banner', 'Dialog']);
    expect(names).not.toContain('FormatCurrency');
    expect(names).not.toContain('DEFAULT_TIMEOUT');

    // 1. Button: interface inheritance + type alias expansion + JSDoc + destructured defaults + events
    const button = components.find((c) => c.name === 'Button');
    expect(button?.framework).toBe('react');
    expect(button?.importPath).toBe('@primer/react');
    expect(button?.description).toBe('Primary action trigger component.');

    const variantProp = button?.props.find((p) => p.name === 'variant');
    expect(variantProp?.type).toEqual({
      kind: 'enum',
      raw: "'default' | 'primary' | 'danger' | 'invisible'",
      values: ['default', 'primary', 'danger', 'invisible'],
    });
    expect(variantProp?.defaultValue).toBe("'default'");
    expect(variantProp?.required).toBe(false);

    const sizeProp = button?.props.find((p) => p.name === 'size');
    expect(sizeProp?.type.values).toEqual(['small', 'medium', 'large']);
    expect(sizeProp?.defaultValue).toBe("'medium'");

    const labelProp = button?.props.find((p) => p.name === 'label');
    expect(labelProp?.required).toBe(true);
    expect(labelProp?.type.kind).toBe('string');

    const fullWidthProp = button?.props.find((p) => p.name === 'fullWidth');
    expect(fullWidthProp?.deprecated).toBe('Use block instead.');

    const leadingVisualProp = button?.props.find((p) => p.name === 'leadingVisual');
    expect(leadingVisualProp?.type.kind).toBe('node');

    expect(button?.events).toEqual([
      {
        name: 'onActivate',
        detailType: '(event: MouseEvent) => void',
        description: 'Fired when button is activated.',
      },
    ]);

    // 2. Badge (React.FC)
    const badge = components.find((c) => c.name === 'Badge');
    expect(badge?.description).toBe('Status pill badge.');
    expect(badge?.props.find((p) => p.name === 'tone')?.type.values).toEqual([
      'neutral',
      'accent',
      'danger',
    ]);
    expect(badge?.props.find((p) => p.name === 'count')?.required).toBe(true);

    // 3. TextInput (forwardRef + Omit<BaseControlProps, 'size'>)
    const textInput = components.find((c) => c.name === 'TextInput');
    expect(textInput?.props.map((p) => p.name)).toEqual([
      'disabled',
      'value',
      'placeholder',
      'onValueChange',
    ]);
    expect(textInput?.props.find((p) => p.name === 'disabled')?.defaultValue).toBe('false');
    expect(textInput?.events.map((e) => e.name)).toEqual(['onValueChange']);

    // 4. Banner (arrow function with inline object type literal)
    const banner = components.find((c) => c.name === 'Banner');
    expect(banner?.props.find((p) => p.name === 'title')?.required).toBe(true);
    expect(banner?.props.find((p) => p.name === 'variant')?.type.values).toEqual([
      'info',
      'warning',
      'critical',
    ]);

    // 5. Dialog (compound subcomponents, ignoring displayName)
    const dialog = components.find((c) => c.name === 'Dialog');
    expect(dialog?.subcomponents).toEqual(['Dialog.Header', 'Dialog.Body']);
    expect(dialog?.events.map((e) => e.name)).toEqual(['onClose']);
  });

  it('builds a valid ComponentContract via ingestReactContract and grades usages accurately', () => {
    const contract = ingestReactContract(
      [primerTypesFile, primerComponentsFile],
      {
        name: 'Primer React',
        version: '37.0.0',
        packageName: '@primer/react',
        framework: 'react',
      },
      [],
      { importPath: '@primer/react' },
    );

    expect(safeParseComponentContract(contract).success).toBe(true);
    expect(contract.metadata?.sources).toHaveLength(2);

    const grade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Button',
          props: [
            { name: 'variant', literalValue: 'ghost' }, // invalid enum
            { name: 'onActivate' }, // valid event prop
          ],
          // missing required `label`
        },
      ],
    });

    expect(grade.metrics.countsByRule.invalidEnumValue).toBe(1);
    expect(grade.metrics.countsByRule.missingRequiredProp).toBe(1);
    expect(grade.metrics.countsByRule.hallucinatedProp).toBe(0);
  });
});

describe('tokens ingestors (DTCG, CSS variables, category inference)', () => {
  it('infers categories accurately across naming conventions and value fallbacks', () => {
    expect(inferTokenCategory('--sl-border-radius-medium', '0.25rem')).toBe('radius');
    expect(inferTokenCategory('--borderColor-default', '#d0d7de')).toBe('color');
    expect(inferTokenCategory('--border-width-thin', '1px')).toBe('border');
    expect(inferTokenCategory('--fgColor-muted', '#656d76')).toBe('color');
    expect(inferTokenCategory('--sl-font-size-large', '1.25rem')).toBe('typography');
    expect(inferTokenCategory('--sl-spacing-x-large', '2rem')).toBe('spacing');
    expect(inferTokenCategory('--sl-shadow-large', '0 4px 16px rgba(0, 0, 0, 0.12)')).toBe(
      'shadow',
    );
    expect(inferTokenCategory('--sl-z-index-dialog', '800')).toBe('zIndex');
    expect(inferTokenCategory('--sl-transition-fast', '150ms')).toBe('duration');
    expect(inferTokenCategory('--sl-opacity-disabled', '0.5')).toBe('opacity');

    // Value-based fallbacks when token name is generic
    expect(inferTokenCategory('--custom-brand', '#0969da')).toBe('color');
    expect(inferTokenCategory('--custom-timing', '200ms')).toBe('duration');
    expect(inferTokenCategory('--custom-unit', '12px')).toBe('spacing');
    expect(inferTokenCategory('--custom-flag', 'auto')).toBe('other');
  });

  it('ingests W3C DTCG JSON with group-level inherited $type and legacy Style Dictionary fallback', () => {
    const dtcgPayload = {
      color: {
        $type: 'color',
        accent: {
          primary: {
            $value: '#0969da',
            $description: 'Primary interactive accent color',
          },
          legacy: {
            $value: '#0366d6',
            $deprecated: 'Use color.accent.primary instead.',
          },
        },
      },
      spacing: {
        $type: 'dimension',
        md: {
          $value: { value: 16, unit: 'px' },
        },
      },
      radius: {
        $type: 'dimension',
        md: {
          $value: '6px',
        },
      },
      elevation: {
        floating: {
          $type: 'shadow',
          $value: '0 8px 24px rgba(140, 149, 159, 0.2)',
        },
      },
      // Legacy Style Dictionary format
      legacySpace: {
        sm: {
          value: '8px',
          type: 'spacing',
          comment: 'Small spacing unit',
        },
      },
    };

    const tokens = ingestDtcgTokens(dtcgPayload, { cssVariablePrefix: '--ds-' });
    expect(tokens).toHaveLength(6);

    const primary = tokens.find((t) => t.name === 'color.accent.primary');
    expect(primary).toEqual({
      name: 'color.accent.primary',
      cssVariable: '--ds-color-accent-primary',
      category: 'color',
      value: '#0969da',
      description: 'Primary interactive accent color',
    });

    const legacyColor = tokens.find((t) => t.name === 'color.accent.legacy');
    expect(legacyColor?.deprecated).toBe('Use color.accent.primary instead.');

    const spacingMd = tokens.find((t) => t.name === 'spacing.md');
    expect(spacingMd?.category).toBe('spacing');
    expect(spacingMd?.value).toBe('16px');

    const radiusMd = tokens.find((t) => t.name === 'radius.md');
    expect(radiusMd?.category).toBe('radius');

    const floating = tokens.find((t) => t.name === 'elevation.floating');
    expect(floating?.category).toBe('shadow');

    const legacySpace = tokens.find((t) => t.name === 'legacySpace.sm');
    expect(legacySpace?.category).toBe('spacing');
    expect(legacySpace?.description).toBe('Small spacing unit');
  });

  it('ingests CSS custom properties via PostCSS, skipping standard rules and keeping :root defaults', () => {
    const css = `
      :root {
        /* Primary brand color */
        --sl-color-primary-600: #0284c7;
        /* Old surface token @deprecated Use --sl-color-neutral-0 instead */
        --sl-color-surface-old: #f8fafc;
        --sl-spacing-medium: 1rem;
        --sl-border-radius-medium: 0.25rem;
        --sl-font-size-medium: 1rem;
        --sl-z-index-dialog: 800;
        --sl-transition-fast: 150ms;
      }

      [data-theme='dark'] {
        --sl-color-primary-600: #38bdf8;
        --sl-color-dark-only: #0f172a;
      }

      .button {
        display: inline-flex;
        color: var(--sl-color-primary-600);
        padding: 8px 16px;
      }
    `;

    const tokens = ingestCssVariables(css);
    expect(tokens.map((t) => t.cssVariable)).toEqual([
      '--sl-color-primary-600',
      '--sl-color-surface-old',
      '--sl-spacing-medium',
      '--sl-border-radius-medium',
      '--sl-font-size-medium',
      '--sl-z-index-dialog',
      '--sl-transition-fast',
      '--sl-color-dark-only',
    ]);

    const primary = tokens.find((t) => t.cssVariable === '--sl-color-primary-600');
    expect(primary).toEqual({
      name: 'sl-color-primary-600',
      cssVariable: '--sl-color-primary-600',
      category: 'color',
      value: '#0284c7',
      description: 'Primary brand color',
    });

    const deprecatedToken = tokens.find((t) => t.cssVariable === '--sl-color-surface-old');
    expect(deprecatedToken?.deprecated).toBe('Use --sl-color-neutral-0 instead');
    expect(deprecatedToken?.description).toBe('Old surface token');

    expect(tokens.find((t) => t.cssVariable === '--sl-border-radius-medium')?.category).toBe(
      'radius',
    );
    expect(tokens.find((t) => t.cssVariable === '--sl-z-index-dialog')?.category).toBe('zIndex');
    expect(tokens.find((t) => t.cssVariable === '--sl-transition-fast')?.category).toBe('duration');
  });
});
