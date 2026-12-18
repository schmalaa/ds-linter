import { describe, expect, it } from 'vitest';
import {
  ingestCssVariables,
  ingestCustomElementsContract,
  ingestCustomElementsManifest,
  ingestDtcgTokens,
  ingestReactContract,
  ingestReactTypeScript,
} from '../ingestors/index.js';
import { evaluateDeterministicRules } from '../rules/validators.js';
import { computeContractHash, safeParseComponentContract } from '../schema/component-contract.js';

describe('Hardening: Spectrum Web Components (custom-elements.json)', () => {
  const spectrumManifest = {
    schemaVersion: '1.0.0',
    modules: [
      {
        kind: 'javascript-module',
        path: 'packages/button/src/Button.js',
        declarations: [
          {
            kind: 'class',
            name: 'Button',
            tagName: 'sp-button',
            customElement: true,
            summary: 'Spectrum action button.',
            attributes: [
              {
                name: 'variant',
                fieldName: 'variant',
                type: { text: "'accent' | 'primary' | 'secondary' | 'negative'" },
                default: "'accent'",
                description: 'Visual emphasis variant of the button.',
              },
              {
                name: 'treatment',
                fieldName: 'treatment',
                type: { text: "'fill' | 'outline'" },
                default: "'fill'",
              },
              {
                name: 'size',
                fieldName: 'size',
                type: { text: "'s' | 'm' | 'l' | 'xl'" },
                default: "'m'",
              },
              {
                name: 'quiet',
                fieldName: 'quiet',
                type: { text: 'boolean' },
                default: 'false',
                description: 'Renders a low-emphasis quiet button.',
              },
              {
                name: 'static-color',
                fieldName: 'staticColor',
                type: { text: "'white' | 'black' | undefined" },
                description: 'Static color treatment for media backgrounds.',
              },
              {
                name: 'pending-label',
                type: { text: 'string' },
                default: "'Pending'",
                description: 'Accessible label announced while pending.',
              },
            ],
            members: [
              {
                kind: 'field',
                name: 'variant',
                attribute: 'variant',
                type: { text: "'accent' | 'primary' | 'secondary' | 'negative'" },
                default: "'accent'",
              },
              {
                kind: 'field',
                name: 'treatment',
                attribute: 'treatment',
                type: { text: "'fill' | 'outline'" },
                default: "'fill'",
              },
              {
                kind: 'field',
                name: 'size',
                attribute: 'size',
                type: { text: "'s' | 'm' | 'l' | 'xl'" },
                default: "'m'",
              },
              {
                kind: 'field',
                name: 'quiet',
                attribute: 'quiet',
                type: { text: 'boolean' },
                default: 'false',
              },
              {
                kind: 'field',
                name: 'staticColor',
                attribute: 'static-color',
                type: { text: "'white' | 'black' | undefined" },
              },
              {
                kind: 'field',
                name: 'pendingLabel',
                type: { text: 'string' },
                default: "'Pending'",
              },
              {
                kind: 'field',
                name: 'disabled',
                attribute: 'disabled',
                type: { text: 'boolean' },
                default: 'false',
              },
              {
                kind: 'field',
                name: 'styles',
                static: true,
                type: { text: 'CSSResultArray' },
              },
              {
                kind: 'field',
                name: '_hasIcon',
                privacy: 'private',
                type: { text: 'boolean' },
              },
              {
                kind: 'method',
                name: 'click',
              },
            ],
            slots: [
              { name: '', description: 'Text label of the button.' },
              { name: 'icon', description: 'Optional leading Spectrum icon.' },
            ],
            events: [
              {
                name: 'sp-button-activate',
                type: { text: 'CustomEvent<{ originalEvent: Event }>' },
                description: 'Dispatched when the button is activated.',
              },
            ],
            cssParts: [
              { name: 'button', description: 'Internal button element.' },
              { name: 'label', description: 'Text label wrapper.' },
            ],
            cssProperties: [
              {
                name: '--mod-button-background-color-default',
                default: 'var(--spectrum-accent-background-color-default)',
                description: 'Override default button background color.',
              },
              {
                name: '--mod-button-border-radius',
                default: 'var(--spectrum-corner-radius-100)',
              },
              {
                name: '--mod-button-min-height',
                default: '32px',
              },
              {
                name: '--mod-button-*',
                description: 'Wildcard documentation placeholder should be filtered out.',
              },
              {
                name: 'mod-button-invalid',
                description: 'Missing leading dashes should be filtered out.',
              },
            ],
          },
        ],
      },
      {
        kind: 'javascript-module',
        path: 'packages/dialog/src/Dialog.js',
        declarations: [
          {
            kind: 'class',
            name: 'Dialog',
            tagName: 'sp-dialog',
            customElement: true,
            attributes: [
              { name: 'size', fieldName: 'size', type: { text: "'s' | 'm' | 'l'" } },
              { name: 'dismissable', fieldName: 'dismissable', type: { text: 'boolean' } },
              { name: 'no-divider', type: { text: 'boolean' }, default: 'false' },
            ],
            members: [
              { kind: 'field', name: 'noDivider', type: { text: 'boolean' }, default: 'false' },
            ],
            slots: [
              { name: 'heading', description: 'Dialog heading.' },
              { name: 'button', description: 'Action buttons.' },
              { name: '', description: 'Main dialog content.' },
            ],
            events: [
              { name: 'close', type: { text: 'Event' }, description: 'Fired when dismissed.' },
              { name: 'confirm', type: { text: 'CustomEvent<void>' } },
            ],
          },
        ],
      },
    ],
  };

  it('normalizes reflected booleans, kebab-case attributes, size unions, events, and --mod-button-* props', () => {
    const components = ingestCustomElementsManifest(spectrumManifest);
    expect(components).toHaveLength(2);

    const button = components.find((c) => c.tagName === 'sp-button');
    expect(button).toBeDefined();
    expect(button?.name).toBe('Button');
    expect(button?.description).toBe('Spectrum action button.');
    expect(button?.props.map((p) => p.name)).toEqual([
      'variant',
      'treatment',
      'size',
      'quiet',
      'staticColor',
      'pendingLabel',
      'disabled',
    ]);

    const quietProp = button?.props.find((p) => p.name === 'quiet');
    expect(quietProp?.attribute).toBe('quiet');
    expect(quietProp?.type.kind).toBe('boolean');
    expect(quietProp?.defaultValue).toBe('false');

    const staticColorProp = button?.props.find((p) => p.name === 'staticColor');
    expect(staticColorProp?.attribute).toBe('static-color');
    expect(staticColorProp?.type).toEqual({
      kind: 'enum',
      raw: "'white' | 'black' | undefined",
      values: ['white', 'black'],
    });

    const sizeProp = button?.props.find((p) => p.name === 'size');
    expect(sizeProp?.type).toEqual({
      kind: 'enum',
      raw: "'s' | 'm' | 'l' | 'xl'",
      values: ['s', 'm', 'l', 'xl'],
    });

    const pendingLabelProp = button?.props.find((p) => p.name === 'pendingLabel');
    expect(pendingLabelProp?.attribute).toBe('pending-label');
    expect(pendingLabelProp?.type.kind).toBe('string');

    expect(button?.events).toEqual([
      {
        name: 'sp-button-activate',
        detailType: 'CustomEvent<{ originalEvent: Event }>',
        description: 'Dispatched when the button is activated.',
      },
    ]);

    expect(button?.cssProperties.map((p) => p.name)).toEqual([
      '--mod-button-background-color-default',
      '--mod-button-border-radius',
      '--mod-button-min-height',
    ]);
    expect(button?.cssProperties[0]?.defaultValue).toBe(
      'var(--spectrum-accent-background-color-default)',
    );
  });

  it('integrates with deterministic grading rules without false positives on kebab-case attributes', () => {
    const contract = ingestCustomElementsContract(
      spectrumManifest,
      {
        name: 'Spectrum Web Components',
        version: '1.1.0',
        packageName: '@spectrum-web-components/bundle',
        framework: 'web-components',
      },
      [],
      { sourcePath: 'custom-elements.json' },
    );

    expect(safeParseComponentContract(contract).success).toBe(true);

    const validGrade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'sp-button',
          props: [
            { name: 'variant', literalValue: 'accent' },
            { name: 'size', literalValue: 'l' },
            { name: 'quiet', literalValue: true },
            { name: 'static-color', literalValue: 'white' },
          ],
          slots: [{ name: 'icon' }],
          events: [{ name: 'sp-button-activate' }],
        },
      ],
    });
    expect(validGrade.diagnostics).toHaveLength(0);

    const invalidGrade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'sp-button',
          props: [
            { name: 'size', literalValue: 'lg' },
            { name: 'static-color', literalValue: 'gray' },
          ],
          slots: [{ name: 'prefix' }],
          events: [{ name: 'sp-press' }],
        },
      ],
    });
    expect(invalidGrade.metrics.countsByRule.hallucinatedProp).toBe(0);
    expect(invalidGrade.metrics.countsByRule.invalidEnumValue).toBe(2);
    expect(invalidGrade.metrics.countsByRule.invalidSlotOrEvent).toBe(2);
  });
});

describe('Hardening: Carbon Web Components (multi-module custom-elements.json)', () => {
  const carbonManifest = {
    schemaVersion: '1.0.0',
    modules: [
      {
        kind: 'javascript-module',
        path: 'es/components/button/button.js',
        declarations: [
          {
            kind: 'class',
            name: 'CDSButton',
            tagName: 'cds-button',
            customElement: true,
            description: 'Carbon primary and secondary button element.',
            attributes: [
              {
                name: 'kind',
                fieldName: 'kind',
                type: {
                  text: "'primary' | 'secondary' | 'tertiary' | 'danger' | 'danger--tertiary' | 'danger--ghost' | 'ghost'",
                },
                default: "'primary'",
              },
              {
                name: 'size',
                fieldName: 'size',
                type: { text: "'sm' | 'md' | 'lg' | 'xl' | '2xl'" },
                default: "'lg'",
              },
              {
                name: 'is-expressive',
                fieldName: 'isExpressive',
                type: { text: 'boolean' },
                default: 'false',
              },
              {
                name: 'small',
                type: { text: 'boolean' },
                default: 'false',
                deprecated: 'Use size="sm" instead.',
              },
              {
                name: 'danger-description',
                fieldName: 'dangerDescription',
                type: { text: 'string' },
                deprecated: true,
              },
            ],
            members: [
              {
                kind: 'field',
                name: 'kind',
                attribute: 'kind',
                type: {
                  text: "'primary' | 'secondary' | 'tertiary' | 'danger' | 'danger--tertiary' | 'danger--ghost' | 'ghost'",
                },
              },
              {
                kind: 'field',
                name: 'isExpressive',
                attribute: 'is-expressive',
                type: { text: 'boolean' },
              },
              {
                kind: 'field',
                name: 'disabled',
                attribute: 'disabled',
                type: { text: 'boolean' },
                default: 'false',
              },
            ],
            slots: [
              { name: '', description: 'Button label text.' },
              { name: 'icon', description: 'Optional 16px Carbon icon.' },
              { name: 'icon', description: 'Duplicate slot entry should be deduplicated.' },
            ],
            cssParts: [
              { name: 'button', description: 'Native button shadow part.' },
              { name: 'icon', description: 'Icon wrapper part.' },
            ],
          },
          {
            kind: 'variable',
            name: 'BUTTON_KIND',
          },
        ],
      },
      {
        kind: 'javascript-module',
        path: 'es/components/modal/modal.js',
        declarations: [
          {
            kind: 'class',
            name: 'CDSModal',
            tagName: 'cds-modal',
            customElement: true,
            description: 'Carbon modal dialog container.',
            attributes: [
              { name: 'open', fieldName: 'open', type: { text: 'boolean' }, default: 'false' },
              {
                name: 'size',
                fieldName: 'size',
                type: { text: "'xs' | 'sm' | 'md' | 'lg'" },
                default: "'md'",
              },
              {
                name: 'prevent-close-on-click-outside',
                fieldName: 'preventCloseOnClickOutside',
                type: { text: 'boolean' },
                default: 'false',
              },
              {
                name: 'has-scrolling-content',
                fieldName: 'hasScrollingContent',
                type: { text: 'boolean' },
                deprecated: 'Scrolling is handled automatically in Carbon v2.',
              },
            ],
            members: [
              {
                kind: 'field',
                name: 'preventCloseOnClickOutside',
                attribute: 'prevent-close-on-click-outside',
                type: { text: 'boolean' },
              },
            ],
            slots: [
              { name: '', description: 'Modal body and footer.' },
              { name: 'heading', description: 'Modal header title slot.' },
              { name: 'label', description: 'Optional overline label.' },
            ],
            events: [
              {
                name: 'cds-modal-beingclosed',
                type: { text: 'CustomEvent<{ triggeredBy: EventTarget | null }>' },
                description: 'Cancelable event fired before modal closes.',
              },
              {
                name: 'cds-modal-closed',
                type: { text: 'CustomEvent<{ triggeredBy: EventTarget | null }>' },
                description: 'Fired after modal finishes closing.',
              },
            ],
          },
          {
            kind: 'class',
            name: 'CDSModalHeader',
            tagName: 'cds-modal-header',
            customElement: true,
            slots: [{ name: '', description: 'Header content.' }],
          },
        ],
      },
      {
        kind: 'javascript-module',
        path: 'es/globals/utils/focus.js',
        declarations: [
          {
            kind: 'class',
            name: 'FocusTrapHelper',
            description: 'Internal non-custom-element utility class.',
          },
          {
            kind: 'function',
            name: 'selectorTabbable',
          },
        ],
      },
    ],
  };

  it('extracts multi-module Carbon components with kind enum, named slots, and deprecated attributes', () => {
    const components = ingestCustomElementsManifest(carbonManifest);
    expect(components.map((c) => c.tagName)).toEqual([
      'cds-button',
      'cds-modal',
      'cds-modal-header',
    ]);

    const button = components.find((c) => c.tagName === 'cds-button');
    expect(button?.sourcePath).toBe('es/components/button/button.js');

    const kindProp = button?.props.find((p) => p.name === 'kind');
    expect(kindProp?.type).toEqual({
      kind: 'enum',
      raw: "'primary' | 'secondary' | 'tertiary' | 'danger' | 'danger--tertiary' | 'danger--ghost' | 'ghost'",
      values: [
        'primary',
        'secondary',
        'tertiary',
        'danger',
        'danger--tertiary',
        'danger--ghost',
        'ghost',
      ],
    });

    const smallProp = button?.props.find((p) => p.name === 'small');
    expect(smallProp?.deprecated).toBe('Use size="sm" instead.');

    const dangerDescProp = button?.props.find((p) => p.name === 'dangerDescription');
    expect(dangerDescProp?.attribute).toBe('danger-description');
    expect(dangerDescProp?.deprecated).toBe(true);

    expect(button?.slots.map((s) => s.name)).toEqual(['', 'icon']);

    const modal = components.find((c) => c.tagName === 'cds-modal');
    expect(modal?.sourcePath).toBe('es/components/modal/modal.js');
    expect(modal?.slots.map((s) => s.name)).toEqual(['', 'heading', 'label']);
    expect(modal?.events.map((e) => e.name)).toEqual(['cds-modal-beingclosed', 'cds-modal-closed']);
    expect(modal?.props.find((p) => p.name === 'preventCloseOnClickOutside')?.attribute).toBe(
      'prevent-close-on-click-outside',
    );
    expect(modal?.props.find((p) => p.name === 'hasScrollingContent')?.deprecated).toBe(
      'Scrolling is handled automatically in Carbon v2.',
    );
  });

  it('grades Carbon usages accurately against ingested multi-module contract', () => {
    const contract = ingestCustomElementsContract(carbonManifest, {
      name: 'Carbon Web Components',
      version: '2.18.0',
      packageName: '@carbon/web-components',
      framework: 'web-components',
    });

    const grade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'cds-button',
          props: [
            { name: 'kind', literalValue: 'danger--tertiary' },
            { name: 'is-expressive', literalValue: true },
          ],
          slots: [{ name: 'icon' }],
        },
        {
          componentName: 'cds-modal',
          props: [
            { name: 'open', literalValue: true },
            { name: 'size', literalValue: 'xl' },
          ],
          slots: [{ name: 'heading' }, { name: 'title' }],
          events: [{ name: 'cds-modal-closed' }],
        },
      ],
    });

    expect(grade.metrics.countsByRule.hallucinatedProp).toBe(0);
    expect(grade.metrics.countsByRule.invalidEnumValue).toBe(1);
    expect(grade.metrics.countsByRule.invalidSlotOrEvent).toBe(1);
  });
});

describe('Hardening: Mantine React (.tsx & .d.ts)', () => {
  const mantineCoreTypesDts = {
    filePath: 'src/core/types.d.ts',
    content: `
      import type React from 'react';

      export type MantineSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
      export type MantineRadius = MantineSize | (string & {}) | number;
      export type ButtonVariant = 'filled' | 'light' | 'outline' | 'subtle' | 'transparent' | 'default' | 'gradient';

      export interface MantineBaseProps {
        /** Controls component height and font-size. @default 'sm' */
        size?: MantineSize;
        /** Key of theme.radius or any valid CSS value. @default 'sm' */
        radius?: MantineRadius;
        /** Disables user interaction. */
        disabled?: boolean;
        /** Legacy compact mode. @deprecated Use size="compact-sm" instead. */
        compact?: boolean;
      }

      export interface ActionIconProps extends Omit<MantineBaseProps, 'compact'> {
        /** Visual style variant. @default 'filled' */
        variant?: ButtonVariant;
        /** Accessible label required for icon-only buttons. */
        'aria-label': string;
        /** Displays loader overlay. */
        loading?: boolean;
      }

      /** Icon-only action button declared in .d.ts. */
      export declare const ActionIcon: React.ForwardRefExoticComponent<
        ActionIconProps & React.RefAttributes<HTMLButtonElement>
      >;

      export interface ThemeIconProps {
        size?: MantineSize;
        variant?: 'filled' | 'light' | 'outline' | 'default';
      }

      /** Decorative icon container declared as ambient function in .d.ts. */
      export declare function ThemeIcon(props: ThemeIconProps): React.JSX.Element;
    `,
  };

  const mantineButtonTsx = {
    filePath: 'src/components/Button/Button.tsx',
    content: `
      import React, { forwardRef } from 'react';
      import type { ButtonVariant, MantineBaseProps, MantineSize } from '../../core/types';

      export interface PolymorphicButtonTarget {
        /** Polymorphic root element tag. @default 'button' */
        component?: 'button' | 'a';
        /** Destination URL when rendered as an anchor. */
        href?: string;
      }

      export interface ButtonProps extends Omit<MantineBaseProps, 'compact'>, PolymorphicButtonTarget {
        /** Button appearance variant. @default 'filled' */
        variant?: ButtonVariant;
        /** Button size scale. @default 'sm' */
        size?: MantineSize;
        /** Stretches button to 100% container width. */
        fullWidth?: boolean;
        /** Displays loading indicator. */
        loading?: boolean;
        /** Content rendered on the left side of the button label. */
        leftSection?: React.ReactNode;
        /** Content rendered on the right side of the button label. */
        rightSection?: React.ReactNode;
        /**
         * Leading icon slot.
         * @deprecated Use leftSection instead.
         */
        leftIcon?: React.ReactNode;
        /** Fired when button is clicked. */
        onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
      }

      /** Primary interactive Mantine button. */
      export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
        (
          {
            variant = 'filled',
            size = 'sm',
            fullWidth = false,
            loading = false,
            component = 'button',
            ...others
          },
          ref,
        ) => {
          return <button ref={ref} data-variant={variant} data-size={size} {...others} />;
        },
      );
    `,
  };

  it('extracts forwardRef + Omit + polymorphic/size unions + JSDoc metadata across .tsx and .d.ts', () => {
    const components = ingestReactTypeScript([mantineCoreTypesDts, mantineButtonTsx], {
      importPath: '@mantine/core',
    });

    expect(components.map((c) => c.name)).toEqual(['ActionIcon', 'ThemeIcon', 'Button']);

    // 1. forwardRef Button with Omit<MantineBaseProps, 'compact'> + PolymorphicButtonTarget
    const button = components.find((c) => c.name === 'Button');
    expect(button?.description).toBe('Primary interactive Mantine button.');
    expect(button?.importPath).toBe('@mantine/core');

    const propNames = button?.props.map((p) => p.name) ?? [];
    expect(propNames).not.toContain('compact');
    expect(propNames).toEqual(
      expect.arrayContaining([
        'size',
        'radius',
        'disabled',
        'component',
        'href',
        'variant',
        'fullWidth',
        'loading',
        'leftSection',
        'rightSection',
        'leftIcon',
        'onClick',
      ]),
    );

    const sizeProp = button?.props.find((p) => p.name === 'size');
    expect(sizeProp?.type).toEqual({
      kind: 'enum',
      raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
      values: ['xs', 'sm', 'md', 'lg', 'xl'],
    });
    expect(sizeProp?.defaultValue).toBe("'sm'");

    // Open-ended union (`MantineSize | (string & {}) | number`) must NOT restrict values
    const radiusProp = button?.props.find((p) => p.name === 'radius');
    expect(radiusProp?.type.kind).toBe('union');
    expect(radiusProp?.type.values).toBeUndefined();

    const componentProp = button?.props.find((p) => p.name === 'component');
    expect(componentProp?.type).toEqual({
      kind: 'enum',
      raw: "'button' | 'a'",
      values: ['button', 'a'],
    });
    expect(componentProp?.defaultValue).toBe("'button'");

    const variantProp = button?.props.find((p) => p.name === 'variant');
    expect(variantProp?.type.kind).toBe('enum');
    expect(variantProp?.type.values).toEqual([
      'filled',
      'light',
      'outline',
      'subtle',
      'transparent',
      'default',
      'gradient',
    ]);
    expect(variantProp?.defaultValue).toBe("'filled'");

    const leftIconProp = button?.props.find((p) => p.name === 'leftIcon');
    expect(leftIconProp?.deprecated).toBe('Use leftSection instead.');
    expect(leftIconProp?.type.kind).toBe('node');

    expect(button?.events.map((e) => e.name)).toEqual(['onClick']);

    // 2. .d.ts ForwardRefExoticComponent (ActionIcon)
    const actionIcon = components.find((c) => c.name === 'ActionIcon');
    expect(actionIcon?.description).toBe('Icon-only action button declared in .d.ts.');
    expect(actionIcon?.props.map((p) => p.name)).not.toContain('compact');
    expect(actionIcon?.props.find((p) => p.name === 'variant')?.type.values).toContain('gradient');
    expect(actionIcon?.props.find((p) => p.name === 'aria-label')?.required).toBe(true);

    // 3. .d.ts ambient function declaration (ThemeIcon)
    const themeIcon = components.find((c) => c.name === 'ThemeIcon');
    expect(themeIcon?.props.find((p) => p.name === 'size')?.type.values).toEqual([
      'xs',
      'sm',
      'md',
      'lg',
      'xl',
    ]);
  });

  it('avoids false positives on open-ended radius unions while catching omitted and invalid enum props', () => {
    const contract = ingestReactContract(
      [mantineCoreTypesDts, mantineButtonTsx],
      {
        name: 'Mantine',
        version: '7.15.0',
        packageName: '@mantine/core',
        framework: 'react',
      },
      [],
      { importPath: '@mantine/core' },
    );

    const validGrade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Button',
          props: [
            { name: 'variant', literalValue: 'light' },
            { name: 'size', literalValue: 'md' },
            { name: 'radius', literalValue: '12px' },
            { name: 'component', literalValue: 'a' },
          ],
        },
      ],
    });
    expect(validGrade.diagnostics).toHaveLength(0);

    const invalidGrade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Button',
          props: [
            { name: 'compact', literalValue: true },
            { name: 'size', literalValue: '2xl' },
          ],
        },
      ],
    });
    expect(invalidGrade.metrics.countsByRule.hallucinatedProp).toBe(1);
    expect(invalidGrade.metrics.countsByRule.invalidEnumValue).toBe(1);
  });

  it('extracts Mantine v7 MantineComponent and custom *Component factory wrappers in .d.ts', () => {
    const mantineFactoryDts = {
      filePath: 'src/components/Button/Button.d.ts',
      content: `
        import type React from 'react';

        export type ButtonVariant = 'filled' | 'light' | 'outline' | 'subtle' | 'transparent';
        export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

        export interface ButtonProps {
          /** Visual style variant. @default 'filled' */
          variant?: ButtonVariant;
          /** Button size scale. @default 'sm' */
          size?: ButtonSize;
          /** Required accessible button label. */
          label: string;
          /** Disables interaction. */
          disabled?: boolean;
          /** Legacy compact prop. @deprecated Use size="xs" instead. */
          compact?: boolean;
          /** Fired when the button is clicked. */
          onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
        }

        export interface ButtonGroupProps {
          /** Layout axis for grouped buttons. @default 'horizontal' */
          orientation?: 'horizontal' | 'vertical';
        }

        export type ButtonGroupFactory = Factory<{
          props: ButtonGroupProps;
          ref: HTMLDivElement;
        }>;

        /** Grouped button toolbar declared via Mantine Factory alias. */
        export declare const ButtonGroup: MantineComponent<ButtonGroupFactory>;

        /** Primary Mantine v7 polymorphic button declared via inline factory literal. */
        export declare const Button: MantineComponent<{
          props: ButtonProps;
          ref: HTMLButtonElement;
          staticComponents: {
            Group: typeof ButtonGroup;
          };
        }>;

        export interface LinkProps {
          /** Destination URL. */
          href: string;
          /** Underline behavior. */
          underline?: 'always' | 'hover' | 'never';
        }

        /** Polymorphic anchor component with direct props reference. */
        export declare const Anchor: PolymorphicComponent<LinkProps>;

        export interface CardProps {
          /** Elevation preset. */
          shadow?: 'xs' | 'sm' | 'md' | 'lg';
          withBorder?: boolean;
        }

        /** Styled card wrapper with direct props reference. */
        export declare const Card: StyledComponent<CardProps>;

        export interface IconButtonProps {
          /** Required accessible label. */
          'aria-label': string;
          /** Visual emphasis. */
          colorScheme?: 'blue' | 'red' | 'gray';
        }

        /** Two-argument polymorphic ChakraComponent wrapper. */
        export declare const IconButton: ChakraComponent<'button', IconButtonProps>;

        // Non-component ambient declarations must NOT be extracted
        export interface ThemeConfig {
          primaryColor: string;
        }
        export declare const DefaultTheme: ThemeConfig;
        export declare const PrimitiveTag: CustomComponent<string>;
      `,
    };

    const components = ingestReactTypeScript([mantineFactoryDts], {
      importPath: '@mantine/core',
    });

    expect(components.map((c) => c.name)).toEqual([
      'ButtonGroup',
      'Button',
      'Anchor',
      'Card',
      'IconButton',
    ]);

    const button = components.find((c) => c.name === 'Button');
    expect(button?.description).toBe(
      'Primary Mantine v7 polymorphic button declared via inline factory literal.',
    );
    expect(button?.importPath).toBe('@mantine/core');
    expect(button?.subcomponents).toEqual(['Button.Group']);
    expect(button?.props.map((p) => p.name)).toEqual([
      'variant',
      'size',
      'label',
      'disabled',
      'compact',
      'onClick',
    ]);

    const variantProp = button?.props.find((p) => p.name === 'variant');
    expect(variantProp?.type).toEqual({
      kind: 'enum',
      raw: "'filled' | 'light' | 'outline' | 'subtle' | 'transparent'",
      values: ['filled', 'light', 'outline', 'subtle', 'transparent'],
    });
    expect(variantProp?.defaultValue).toBe("'filled'");
    expect(variantProp?.required).toBe(false);

    const labelProp = button?.props.find((p) => p.name === 'label');
    expect(labelProp?.required).toBe(true);
    expect(labelProp?.type.kind).toBe('string');
    expect(labelProp?.description).toBe('Required accessible button label.');

    const compactProp = button?.props.find((p) => p.name === 'compact');
    expect(compactProp?.deprecated).toBe('Use size="xs" instead.');
    expect(button?.events.map((e) => e.name)).toEqual(['onClick']);

    // Factory<...> type alias unwrapping
    const buttonGroup = components.find((c) => c.name === 'ButtonGroup');
    expect(buttonGroup?.description).toBe(
      'Grouped button toolbar declared via Mantine Factory alias.',
    );
    expect(buttonGroup?.props.find((p) => p.name === 'orientation')?.type.values).toEqual([
      'horizontal',
      'vertical',
    ]);

    // Direct Props type references on PolymorphicComponent, StyledComponent, and two-arg ChakraComponent
    const anchor = components.find((c) => c.name === 'Anchor');
    expect(anchor?.props.find((p) => p.name === 'href')?.required).toBe(true);
    expect(anchor?.props.find((p) => p.name === 'underline')?.type.values).toEqual([
      'always',
      'hover',
      'never',
    ]);

    const card = components.find((c) => c.name === 'Card');
    expect(card?.props.find((p) => p.name === 'shadow')?.type.values).toEqual([
      'xs',
      'sm',
      'md',
      'lg',
    ]);

    const iconButton = components.find((c) => c.name === 'IconButton');
    expect(iconButton?.props.find((p) => p.name === 'aria-label')?.required).toBe(true);
    expect(iconButton?.props.find((p) => p.name === 'colorScheme')?.type.values).toEqual([
      'blue',
      'red',
      'gray',
    ]);

    // Deterministic grading against the ingested Mantine v7 contract
    const contract = ingestReactContract([mantineFactoryDts], {
      name: 'Mantine',
      version: '7.15.0',
      packageName: '@mantine/core',
      framework: 'react',
    });

    const grade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Button',
          props: [{ name: 'variant', literalValue: 'ghost' }],
        },
      ],
    });
    expect(grade.metrics.countsByRule.invalidEnumValue).toBe(1);
    expect(grade.metrics.countsByRule.missingRequiredProp).toBe(1);
  });
});

describe('Hardening: Chakra UI / Radix React compound components (.tsx)', () => {
  const chakraRadixModalTsx = {
    filePath: 'src/components/Modal.tsx',
    content: `
      import React, { memo, type PropsWithChildren } from 'react';

      export interface OverlayBehaviorProps {
        /** Closes the modal when Escape is pressed. @default true */
        closeOnEscape?: boolean;
        /** Closes the modal when clicking the backdrop. @default true */
        closeOnInteractOutside?: boolean;
        /** Trap focus inside the modal while open. */
        trapFocus?: boolean;
      }

      export type ModalRootProps = OverlayBehaviorProps & {
        /** Controlled open state of the modal. */
        open: boolean;
        /** Required callback invoked whenever the open state changes. */
        onOpenChange: (details: { open: boolean }) => void;
        /** Modal dialog width preset. @default 'md' */
        size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
        /** Vertical positioning of the modal. */
        placement?: 'top' | 'center' | 'bottom';
      };

      export interface ModalSectionProps {
        /** Custom padding override token. */
        padded?: boolean;
      }

      /** Accessible modal dialog composed via compound subcomponents. */
      function ModalRoot({
        open,
        onOpenChange,
        size = 'md',
        placement = 'center',
        closeOnEscape = true,
        children,
      }: PropsWithChildren<ModalRootProps>) {
        if (!open) return null;
        return (
          <div role="dialog" data-size={size} data-placement={placement} data-escape={closeOnEscape}>
            {children}
          </div>
        );
      }

      const ModalHeader = ({ padded = true, children }: PropsWithChildren<ModalSectionProps>) => (
        <header data-padded={padded}>{children}</header>
      );

      const ModalBody = ({ padded = true, children }: PropsWithChildren<ModalSectionProps>) => (
        <section data-padded={padded}>{children}</section>
      );

      const ModalFooter = ({ padded = true, children }: PropsWithChildren<ModalSectionProps>) => (
        <footer data-padded={padded}>{children}</footer>
      );

      export const Modal = Object.assign(ModalRoot, {
        Root: ModalRoot,
        Header: ModalHeader,
        Body: ModalBody,
        Footer: ModalFooter,
      });

      export interface PopoverProps extends OverlayBehaviorProps {
        open?: boolean;
        onOpenChange?: (open: boolean) => void;
        onEscapeKeyDown?(event: KeyboardEvent): void;
      }

      export const Popover = memo(({ open = false }: PropsWithChildren<PopoverProps>) =>
        open ? <div role="dialog" /> : null,
      );
      const PopoverTrigger = () => <button type="button" />;
      const PopoverContent = () => <div />;
      Popover.Root = Popover;
      Popover.Trigger = PopoverTrigger;
      Popover.Content = PopoverContent;
      Popover.displayName = 'Popover';
    `,
  };

  it('extracts compound Modal subcomponents, PropsWithChildren, required callbacks, and intersection props', () => {
    const components = ingestReactTypeScript([chakraRadixModalTsx], {
      importPath: '@chakra-ui/react',
    });

    expect(components.map((c) => c.name)).toEqual(['Modal', 'Popover']);

    const modal = components.find((c) => c.name === 'Modal');
    expect(modal?.description).toBe('Accessible modal dialog composed via compound subcomponents.');
    expect(modal?.subcomponents).toEqual([
      'Modal.Root',
      'Modal.Header',
      'Modal.Body',
      'Modal.Footer',
    ]);

    // Intersected OverlayBehaviorProps + ModalRootProps unwrapped from PropsWithChildren
    expect(modal?.props.map((p) => p.name)).toEqual([
      'closeOnEscape',
      'closeOnInteractOutside',
      'trapFocus',
      'open',
      'onOpenChange',
      'size',
      'placement',
    ]);

    const openProp = modal?.props.find((p) => p.name === 'open');
    expect(openProp?.required).toBe(true);
    expect(openProp?.type.kind).toBe('boolean');

    const onOpenChangeProp = modal?.props.find((p) => p.name === 'onOpenChange');
    expect(onOpenChangeProp?.required).toBe(true);
    expect(onOpenChangeProp?.type.kind).toBe('function');

    expect(modal?.events).toEqual([
      {
        name: 'onOpenChange',
        detailType: '(details: { open: boolean }) => void',
        description: 'Required callback invoked whenever the open state changes.',
      },
    ]);

    expect(modal?.props.find((p) => p.name === 'size')?.type.values).toEqual([
      'xs',
      'sm',
      'md',
      'lg',
      'xl',
      'full',
    ]);
    expect(modal?.props.find((p) => p.name === 'size')?.defaultValue).toBe("'md'");
    expect(modal?.props.find((p) => p.name === 'placement')?.defaultValue).toBe("'center'");

    // Popover with React.memo + static compound assignment + method signature event
    const popover = components.find((c) => c.name === 'Popover');
    expect(popover?.subcomponents).toEqual(['Popover.Root', 'Popover.Trigger', 'Popover.Content']);
    expect(popover?.events.map((e) => e.name)).toEqual(['onOpenChange', 'onEscapeKeyDown']);
  });

  it('enforces required onOpenChange callback during deterministic grading', () => {
    const contract = ingestReactContract([chakraRadixModalTsx], {
      name: 'Chakra UI',
      version: '3.2.0',
      packageName: '@chakra-ui/react',
      framework: 'react',
    });

    const missingCallback = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Modal',
          props: [
            { name: 'open', literalValue: true },
            { name: 'size', literalValue: 'lg' },
          ],
        },
      ],
    });
    expect(missingCallback.metrics.countsByRule.missingRequiredProp).toBe(1);
    expect(missingCallback.diagnostics[0]?.symbol).toBe('onOpenChange');

    const validUsage = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Modal',
          props: [
            { name: 'open', literalValue: true },
            { name: 'onOpenChange' },
            { name: 'closeOnEscape', literalValue: false },
          ],
        },
      ],
    });
    expect(validUsage.diagnostics).toHaveLength(0);
  });

  it('extracts Radix / Chakra v3 plain namespace object compound exports without false positives on config objects', () => {
    const drawerPartsTsx = {
      filePath: 'src/components/DrawerParts.tsx',
      content: `
        import React from 'react';

        export interface DrawerRootProps {
          /** Whether the drawer is open. */
          open: boolean;
          /** Slide-in edge. @default 'right' */
          placement?: 'left' | 'right' | 'top' | 'bottom';
        }

        /** Slide-over drawer root container. */
        export function DrawerRoot({ open, placement = 'right' }: DrawerRootProps) {
          return open ? <aside data-placement={placement} /> : null;
        }

        export const DrawerTrigger = () => <button type="button">Open</button>;
      `,
    };

    const radixNamespaceTsx = {
      filePath: 'src/components/Dialog.tsx',
      content: `
        import React, { forwardRef, type PropsWithChildren } from 'react';
        import { DrawerRoot, DrawerTrigger } from './DrawerParts';

        export interface DialogRootProps {
          /** Controlled open state. */
          open: boolean;
          /** Callback fired when open state changes. */
          onOpenChange: (open: boolean) => void;
          /** Dialog width preset. @default 'md' */
          size?: 'sm' | 'md' | 'lg';
        }

        export interface DialogContentProps {
          /** Render inside a portal. */
          portalled?: boolean;
        }

        /** Internal dialog root component. */
        function DialogRoot({
          open,
          size = 'md',
          children,
        }: PropsWithChildren<DialogRootProps>) {
          return open ? <div role="dialog" data-size={size}>{children}</div> : null;
        }

        const DialogTrigger = () => <button type="button">Open dialog</button>;
        const DialogContent = forwardRef<HTMLDivElement, DialogContentProps>(
          ({ portalled = true }, ref) => <div ref={ref} data-portalled={portalled} />,
        );

        /** Radix / Chakra v3 style plain namespace compound export. */
        export const Dialog = {
          Root: DialogRoot,
          Trigger: DialogTrigger,
          Content: DialogContent,
          displayName: 'Dialog',
        };

        /** Cross-file namespace object export referencing exported parts from another module. */
        export const Drawer = {
          Root: DrawerRoot,
          Trigger: DrawerTrigger,
        };

        /** Inline JSX component functions inside a namespace object. */
        export const Tooltip = {
          Root: ({ delay = 200 }: { delay?: number; placement?: 'top' | 'bottom' }) => (
            <div data-delay={delay} />
          ),
          Trigger: () => <button type="button" />,
        };

        // Plain constant, theme, and utility objects MUST NEVER be ingested as components
        export const COLORS = {
          primary: '#fff',
          secondary: '#000',
        };

        export const Theme = {
          primary: '#fff',
          secondary: '#000',
          spacing: { sm: 4, md: 8 },
        };

        export const Palette = {
          Primary: '#0969da',
          Danger: '#d73a49',
        } as const;

        export const Breakpoints = {
          Sm: 640,
          Md: 768,
          Lg: 1024,
        };

        export const Formatters = {
          Currency: (amount: number): string => String(amount),
          Upper: (value: string) => value.toUpperCase(),
        };
      `,
    };

    const components = ingestReactTypeScript([drawerPartsTsx, radixNamespaceTsx], {
      importPath: '@radix-ui/themes',
    });

    const names = components.map((c) => c.name);
    expect(names).toEqual(['DrawerRoot', 'DrawerTrigger', 'Dialog', 'Drawer', 'Tooltip']);
    expect(names).not.toContain('COLORS');
    expect(names).not.toContain('Theme');
    expect(names).not.toContain('Palette');
    expect(names).not.toContain('Breakpoints');
    expect(names).not.toContain('Formatters');
    expect(names).not.toContain('DialogRoot');
    expect(names).not.toContain('DialogTrigger');
    expect(names).not.toContain('DialogContent');

    const dialog = components.find((c) => c.name === 'Dialog');
    expect(dialog?.description).toBe('Radix / Chakra v3 style plain namespace compound export.');
    expect(dialog?.subcomponents).toEqual(['Dialog.Root', 'Dialog.Trigger', 'Dialog.Content']);
    expect(dialog?.props.map((p) => p.name)).toEqual(['open', 'onOpenChange', 'size']);
    expect(dialog?.props.find((p) => p.name === 'open')?.required).toBe(true);
    expect(dialog?.props.find((p) => p.name === 'onOpenChange')?.required).toBe(true);
    expect(dialog?.props.find((p) => p.name === 'size')?.type.values).toEqual(['sm', 'md', 'lg']);
    expect(dialog?.props.find((p) => p.name === 'size')?.defaultValue).toBe("'md'");
    expect(dialog?.events.map((e) => e.name)).toEqual(['onOpenChange']);

    const drawer = components.find((c) => c.name === 'Drawer');
    expect(drawer?.subcomponents).toEqual(['Drawer.Root', 'Drawer.Trigger']);
    expect(drawer?.props.find((p) => p.name === 'open')?.required).toBe(true);
    expect(drawer?.props.find((p) => p.name === 'placement')?.type.values).toEqual([
      'left',
      'right',
      'top',
      'bottom',
    ]);
    expect(drawer?.props.find((p) => p.name === 'placement')?.defaultValue).toBe("'right'");

    const tooltip = components.find((c) => c.name === 'Tooltip');
    expect(tooltip?.subcomponents).toEqual(['Tooltip.Root', 'Tooltip.Trigger']);
    expect(tooltip?.props.find((p) => p.name === 'delay')?.defaultValue).toBe('200');
    expect(tooltip?.props.find((p) => p.name === 'placement')?.type.values).toEqual([
      'top',
      'bottom',
    ]);

    // Deterministic grading validates required props & enums on the namespace compound component
    const contract = ingestReactContract([drawerPartsTsx, radixNamespaceTsx], {
      name: 'Radix Themes',
      version: '3.1.0',
      packageName: '@radix-ui/themes',
      framework: 'react',
    });

    const invalidGrade = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'Dialog',
          props: [
            { name: 'open', literalValue: true },
            { name: 'size', literalValue: 'xl' },
          ],
        },
      ],
    });
    expect(invalidGrade.metrics.countsByRule.missingRequiredProp).toBe(1);
    expect(invalidGrade.metrics.countsByRule.invalidEnumValue).toBe(1);
  });
});

describe('Hardening: Multi-format Token Ingestors (DTCG + Multi-selector CSS)', () => {
  it('ingests nested W3C DTCG JSON with $root, alias references, structured dimensions/shadows, and deprecations', () => {
    const dtcgPayload = {
      color: {
        $type: 'color',
        brand: {
          $root: {
            $value: {
              colorSpace: 'srgb',
              components: [0.05, 0.4, 0.82],
              hex: '#0d66d0',
            },
            $description: 'Default brand color via $root.',
          },
          500: {
            $value: '#0d66d0',
          },
          600: {
            $value: '#0952a8',
          },
          legacy: {
            $value: '#0055cc',
            $deprecated: 'Use color.brand.600 instead.',
          },
        },
        semantic: {
          actionPrimary: {
            $value: '{color.brand.500}',
            $description: 'Primary interactive fill referencing brand.500.',
            $extensions: {
              'com.acme.tokens': {
                cssVariable: '--acme-action-primary',
              },
            },
          },
          oldLink: {
            $value: '{color.brand.legacy}',
            $deprecated: true,
          },
        },
      },
      spacing: {
        $type: 'dimension',
        scale: {
          2: { $value: { value: 8, unit: 'px' } },
          4: { $value: { value: 16, unit: 'px' } },
        },
        button: {
          paddingX: { $value: '{spacing.scale.4}' },
        },
      },
      shadow: {
        $type: 'shadow',
        card: {
          $value: {
            color: '#00000026',
            offsetX: '0px',
            offsetY: '4px',
            blur: '12px',
            spread: '0px',
          },
          $description: 'Default card elevation.',
        },
        popover: {
          $value: '0 8px 24px rgba(0, 0, 0, 0.16)',
        },
      },
    };

    const tokens = ingestDtcgTokens(dtcgPayload, { cssVariablePrefix: '--ds-' });

    // $root emits under group path `color.brand`
    const brandRoot = tokens.find((t) => t.name === 'color.brand');
    expect(brandRoot).toEqual({
      name: 'color.brand',
      cssVariable: '--ds-color-brand',
      category: 'color',
      value: '#0d66d0',
      description: 'Default brand color via $root.',
    });

    // Alias reference preserved + explicit $extensions cssVariable overrides prefix synthesis
    const actionPrimary = tokens.find((t) => t.name === 'color.semantic.actionPrimary');
    expect(actionPrimary).toEqual({
      name: 'color.semantic.actionPrimary',
      cssVariable: '--acme-action-primary',
      category: 'color',
      value: '{color.brand.500}',
      description: 'Primary interactive fill referencing brand.500.',
    });

    // Deprecated tokens (both string reason and boolean true)
    expect(tokens.find((t) => t.name === 'color.brand.legacy')?.deprecated).toBe(
      'Use color.brand.600 instead.',
    );
    expect(tokens.find((t) => t.name === 'color.semantic.oldLink')?.deprecated).toBe(true);

    // Structured dimension + alias dimension
    const space4 = tokens.find((t) => t.name === 'spacing.scale.4');
    expect(space4?.category).toBe('spacing');
    expect(space4?.value).toBe('16px');

    const paddingX = tokens.find((t) => t.name === 'spacing.button.paddingX');
    expect(paddingX?.category).toBe('spacing');
    expect(paddingX?.value).toBe('{spacing.scale.4}');

    // Structured shadow + CSS string shadow
    const cardShadow = tokens.find((t) => t.name === 'shadow.card');
    expect(cardShadow?.category).toBe('shadow');
    expect(cardShadow?.value).toContain('"blur":"12px"');

    const popoverShadow = tokens.find((t) => t.name === 'shadow.popover');
    expect(popoverShadow?.category).toBe('shadow');
    expect(popoverShadow?.value).toBe('0 8px 24px rgba(0, 0, 0, 0.16)');
  });

  it('prefers canonical :root and :host values over theme selectors without duplicates regardless of order', () => {
    const css = `
      /* Theme override declared BEFORE :root must still yield to :root */
      [data-theme="dark"] {
        --ds-color-bg: #0f172a;
        --ds-color-text: #f8fafc;
        --ds-color-dark-only: #1e293b;
      }

      :root[data-theme="high-contrast"] {
        --ds-color-bg: #000000;
      }

      :root {
        /* Default light surface */
        --ds-color-bg: #ffffff;
        --ds-color-text: #0f172a;
        /* Legacy accent @deprecated Use --ds-color-brand instead */
        --ds-color-accent-old: #1d4ed8;
      }

      :host([theme="dark"]) {
        --ds-spacing-md: 20px;
      }

      :host {
        --ds-spacing-md: 16px;
      }

      :root, :host {
        --ds-radius-md: 6px;
      }

      [data-theme="dark"] {
        --ds-color-bg: #020617;
        --ds-radius-md: 8px;
      }

      .card {
        background: var(--ds-color-bg);
        padding: var(--ds-spacing-md);
      }
    `;

    const tokens = ingestCssVariables(css);
    const cssVarNames = tokens.map((t) => t.cssVariable);

    // Zero duplicate CSS variables
    expect(new Set(cssVarNames).size).toBe(cssVarNames.length);
    expect(cssVarNames).toEqual([
      '--ds-color-bg',
      '--ds-color-text',
      '--ds-color-dark-only',
      '--ds-color-accent-old',
      '--ds-spacing-md',
      '--ds-radius-md',
    ]);

    // :root canonical values win over earlier AND later theme blocks
    expect(tokens.find((t) => t.cssVariable === '--ds-color-bg')).toEqual({
      name: 'ds-color-bg',
      cssVariable: '--ds-color-bg',
      category: 'color',
      value: '#ffffff',
      description: 'Default light surface',
    });
    expect(tokens.find((t) => t.cssVariable === '--ds-color-text')?.value).toBe('#0f172a');

    // :host canonical value wins over earlier :host([theme="dark"])
    expect(tokens.find((t) => t.cssVariable === '--ds-spacing-md')?.value).toBe('16px');

    // Combined :root, :host selector wins over later [data-theme="dark"]
    expect(tokens.find((t) => t.cssVariable === '--ds-radius-md')).toEqual({
      name: 'ds-radius-md',
      cssVariable: '--ds-radius-md',
      category: 'radius',
      value: '6px',
    });

    // Dark-only variable is still captured once
    expect(tokens.find((t) => t.cssVariable === '--ds-color-dark-only')?.value).toBe('#1e293b');

    // Deprecated CSS comment metadata preserved
    expect(tokens.find((t) => t.cssVariable === '--ds-color-accent-old')?.deprecated).toBe(
      'Use --ds-color-brand instead',
    );
  });

  it('throws a clear TypeError on invalid non-object DTCG input', () => {
    expect(() => ingestDtcgTokens(null)).toThrow(TypeError);
    expect(() => ingestDtcgTokens([])).toThrow(TypeError);
  });
});

describe('Hardening: Contract Hash Stability (computeContractHash)', () => {
  it('produces identical SHA-256 hashes across reordered CEM modules, declarations, tokens, and volatile timestamps', () => {
    const buttonDecl = {
      kind: 'class',
      name: 'DsButton',
      tagName: 'ds-button',
      customElement: true,
      attributes: [
        { name: 'variant', fieldName: 'variant', type: { text: "'primary' | 'secondary'" } },
        { name: 'disabled', fieldName: 'disabled', type: { text: 'boolean' } },
      ],
    };
    const badgeDecl = {
      kind: 'class',
      name: 'DsBadge',
      tagName: 'ds-badge',
      customElement: true,
      attributes: [{ name: 'tone', fieldName: 'tone', type: { text: "'info' | 'danger'" } }],
    };
    const modalDecl = {
      kind: 'class',
      name: 'DsModal',
      tagName: 'ds-modal',
      customElement: true,
      attributes: [{ name: 'open', fieldName: 'open', type: { text: 'boolean' } }],
    };

    const manifestA = {
      schemaVersion: '1.0.0',
      modules: [
        { path: 'components/core.js', declarations: [buttonDecl, badgeDecl] },
        { path: 'components/modal.js', declarations: [modalDecl] },
      ],
    };

    const manifestB = {
      schemaVersion: '1.0.0',
      modules: [
        { path: 'components/modal.js', declarations: [modalDecl] },
        { path: 'components/core.js', declarations: [badgeDecl, buttonDecl] },
      ],
    };

    const tokensA = ingestCssVariables(`
      :root {
        --ds-color-primary: #0969da;
        --ds-spacing-md: 16px;
        --ds-radius-sm: 4px;
      }
    `);

    const tokensB = ingestCssVariables(`
      :root {
        --ds-radius-sm: 4px;
        --ds-color-primary: #0969da;
        --ds-spacing-md: 16px;
      }
    `);

    const contractA = ingestCustomElementsContract(
      manifestA,
      {
        name: 'Acme DS',
        version: '1.0.0',
        packageName: '@acme/ds',
        framework: 'web-components',
        generatedAt: '2026-01-01T00:00:00.000Z',
      },
      tokensA,
      { sourcePath: 'dist/a/custom-elements.json' },
    );

    const contractB = ingestCustomElementsContract(
      manifestB,
      {
        name: 'Acme DS',
        version: '1.0.0',
        packageName: '@acme/ds',
        framework: 'web-components',
        generatedAt: '2026-12-18T12:00:00.000Z',
      },
      tokensB,
      { sourcePath: 'dist/b/custom-elements.json' },
    );

    const hashA = computeContractHash(contractA);
    const hashB = computeContractHash(contractB);

    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
    expect(hashA).toBe(hashB);

    // Semantic change (adding an allowed enum literal) MUST alter the hash
    const mutatedManifest = {
      schemaVersion: '1.0.0',
      modules: [
        {
          path: 'components/core.js',
          declarations: [
            {
              ...buttonDecl,
              attributes: [
                {
                  name: 'variant',
                  fieldName: 'variant',
                  type: { text: "'primary' | 'secondary' | 'ghost'" },
                },
                { name: 'disabled', fieldName: 'disabled', type: { text: 'boolean' } },
              ],
            },
            badgeDecl,
          ],
        },
        { path: 'components/modal.js', declarations: [modalDecl] },
      ],
    };

    const mutatedContract = ingestCustomElementsContract(
      mutatedManifest,
      {
        name: 'Acme DS',
        version: '1.0.0',
        packageName: '@acme/ds',
        framework: 'web-components',
      },
      tokensA,
    );

    expect(computeContractHash(mutatedContract)).not.toBe(hashA);
  });

  it('produces identical hashes for reordered React source files and DTCG token trees', () => {
    const fileA = {
      filePath: 'src/Alert.tsx',
      content: `
        export interface AlertProps { tone?: 'info' | 'danger'; title: string; }
        export function Alert(props: AlertProps) { return <div>{props.title}</div>; }
      `,
    };
    const fileB = {
      filePath: 'src/Chip.tsx',
      content: `
        export interface ChipProps { label: string; selected?: boolean; }
        export const Chip = (props: ChipProps) => <span>{props.label}</span>;
      `,
    };

    const dtcgA = ingestDtcgTokens({
      color: { $type: 'color', primary: { $value: '#0d66d0' }, danger: { $value: '#d73a49' } },
      spacing: { $type: 'dimension', md: { $value: '16px' } },
    });
    const dtcgB = ingestDtcgTokens({
      spacing: { $type: 'dimension', md: { $value: '16px' } },
      color: { $type: 'color', danger: { $value: '#d73a49' }, primary: { $value: '#0d66d0' } },
    });

    const contract1 = ingestReactContract(
      [fileA, fileB],
      { name: 'Acme React', version: '2.0.0', packageName: '@acme/react', framework: 'react' },
      dtcgA,
    );
    const contract2 = ingestReactContract(
      [fileB, fileA],
      { name: 'Acme React', version: '2.0.0', packageName: '@acme/react', framework: 'react' },
      dtcgB,
    );

    expect(computeContractHash(contract1)).toBe(computeContractHash(contract2));
  });
});
