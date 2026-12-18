import {
  type ComponentContract,
  type ComponentFramework,
  type SourceKind,
  parseComponentContract,
} from '@ds-linter/core';
import type { EvalTask } from '@ds-linter/eval';

/**
 * The 5 standardized enterprise UI patterns for the Phase 1
 * Agent-Readiness Benchmark across open-source design systems.
 */
export const BENCHMARK_TASKS: readonly EvalTask[] = [
  {
    id: 'data-table-actions',
    title: 'Data Table with Row Actions',
    prompt:
      'Build a user management table displaying Name, Role, Status badge, and an overflow actions menu (Edit, Disable, Delete) using only the design system components and tokens.',
  },
  {
    id: 'validated-form',
    title: 'Account Settings Form with Validation',
    prompt:
      'Build a form with Email input, Role select dropdown, Notification toggle/checkbox, inline validation error messages, and Save/Cancel buttons using the design system.',
  },
  {
    id: 'destructive-modal',
    title: 'Destructive Confirmation Modal',
    prompt:
      'Build a delete-project confirmation dialog triggered by a danger button, featuring a warning callout, confirmation text input, and Cancel/Delete actions using the design system.',
  },
  {
    id: 'filterable-toolbar',
    title: 'Filterable Search Toolbar',
    prompt:
      'Build a page header toolbar with a search input, status filter dropdown, active filter chips/tags, and a primary "New Item" button using the design system.',
  },
  {
    id: 'settings-panel',
    title: 'Tabbed API Keys Settings Panel',
    prompt:
      'Build a tabbed settings panel (General, API Keys, Webhooks) with a card layout, copyable key display, alert banner, and primary action button using the design system.',
  },
] as const;

export interface BenchmarkManifestSource {
  kind: SourceKind;
  path: string;
  note?: string;
}

export interface BenchmarkContextSnippets {
  /** Minimal/typical raw documentation or baseline prompt context without compiled agent instructions. */
  baseline: string;
  /** Compiled AGENTS.md-style concise contract guidance generated from ComponentContract. */
  compiled: string;
}

export interface BenchmarkDesignSystem {
  id: string;
  name: string;
  packageName: string;
  framework: ComponentFramework;
  docsUrl: string;
  manifestSource: BenchmarkManifestSource;
  /** Offline fixture ComponentContract available for deterministic dry-runs and CI tests. */
  contract?: ComponentContract;
  /** Baseline vs. compiled context snippets for A/B agent-readiness benchmarking. */
  contextSnippets?: BenchmarkContextSnippets;
}

const SHOELACE_CONTRACT: ComponentContract = parseComponentContract({
  schemaVersion: '1.0.0',
  designSystem: {
    name: 'Shoelace / Web Awesome',
    version: '2.19.1',
    packageName: '@shoelace-style/shoelace',
    framework: 'web-components',
    repository: 'https://github.com/shoelace-style/shoelace',
  },
  components: [
    {
      name: 'SlButton',
      tagName: 'sl-button',
      importPath: '@shoelace-style/shoelace/dist/components/button/button.js',
      framework: 'web-components',
      description: 'Buttons represent actions that are available to the user.',
      props: [
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'default' | 'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
            values: ['default', 'primary', 'success', 'neutral', 'warning', 'danger', 'text'],
          },
          required: false,
          defaultValue: 'default',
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
          defaultValue: 'medium',
        },
        {
          name: 'type',
          attribute: 'type',
          type: {
            kind: 'enum',
            raw: "'button' | 'submit' | 'reset'",
            values: ['button', 'submit', 'reset'],
          },
          required: false,
          defaultValue: 'button',
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'loading',
          attribute: 'loading',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'outline',
          attribute: 'outline',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'pill',
          attribute: 'pill',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'caret',
          attribute: 'caret',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [
        { name: '', description: "The button's label." },
        { name: 'prefix', description: 'A presentational prefix icon or similar element.' },
        { name: 'suffix', description: 'A presentational suffix icon or similar element.' },
      ],
      events: [{ name: 'sl-blur' }, { name: 'sl-focus' }, { name: 'sl-invalid' }],
    },
    {
      name: 'SlBadge',
      tagName: 'sl-badge',
      importPath: '@shoelace-style/shoelace/dist/components/badge/badge.js',
      framework: 'web-components',
      props: [
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'primary' | 'success' | 'neutral' | 'warning' | 'danger'",
            values: ['primary', 'success', 'neutral', 'warning', 'danger'],
          },
          required: false,
          defaultValue: 'primary',
        },
        {
          name: 'pill',
          attribute: 'pill',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'pulse',
          attribute: 'pulse',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }],
      events: [],
    },
    {
      name: 'SlInput',
      tagName: 'sl-input',
      importPath: '@shoelace-style/shoelace/dist/components/input/input.js',
      framework: 'web-components',
      props: [
        {
          name: 'name',
          attribute: 'name',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'label',
          attribute: 'label',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'helpText',
          attribute: 'help-text',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'placeholder',
          attribute: 'placeholder',
          type: { kind: 'string', raw: 'string' },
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
          defaultValue: 'medium',
        },
        {
          name: 'type',
          attribute: 'type',
          type: {
            kind: 'enum',
            raw: "'text' | 'email' | 'password' | 'search' | 'number'",
            values: ['text', 'email', 'password', 'search', 'number'],
          },
          required: false,
          defaultValue: 'text',
        },
        {
          name: 'required',
          attribute: 'required',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'clearable',
          attribute: 'clearable',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'readonly',
          attribute: 'readonly',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [
        { name: '' },
        { name: 'label' },
        { name: 'prefix' },
        { name: 'suffix' },
        { name: 'help-text' },
      ],
      events: [
        { name: 'sl-input' },
        { name: 'sl-change' },
        { name: 'sl-clear' },
        { name: 'sl-focus' },
        { name: 'sl-blur' },
      ],
    },
    {
      name: 'SlSelect',
      tagName: 'sl-select',
      importPath: '@shoelace-style/shoelace/dist/components/select/select.js',
      framework: 'web-components',
      props: [
        {
          name: 'name',
          attribute: 'name',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'label',
          attribute: 'label',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'placeholder',
          attribute: 'placeholder',
          type: { kind: 'string', raw: 'string' },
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
          defaultValue: 'medium',
        },
        {
          name: 'clearable',
          attribute: 'clearable',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'multiple',
          attribute: 'multiple',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'placement',
          attribute: 'placement',
          type: {
            kind: 'enum',
            raw: "'top' | 'bottom'",
            values: ['top', 'bottom'],
          },
          required: false,
          defaultValue: 'bottom',
        },
        {
          name: 'hoist',
          attribute: 'hoist',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'required',
          attribute: 'required',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'label' }, { name: 'prefix' }, { name: 'help-text' }],
      events: [
        { name: 'sl-change' },
        { name: 'sl-input' },
        { name: 'sl-clear' },
        { name: 'sl-show' },
        { name: 'sl-hide' },
      ],
    },
    {
      name: 'SlOption',
      tagName: 'sl-option',
      importPath: '@shoelace-style/shoelace/dist/components/option/option.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'prefix' }, { name: 'suffix' }],
      events: [],
    },
    {
      name: 'SlSwitch',
      tagName: 'sl-switch',
      importPath: '@shoelace-style/shoelace/dist/components/switch/switch.js',
      framework: 'web-components',
      props: [
        {
          name: 'name',
          attribute: 'name',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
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
          defaultValue: 'medium',
        },
        {
          name: 'checked',
          attribute: 'checked',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'help-text' }],
      events: [{ name: 'sl-change' }, { name: 'sl-input' }],
    },
    {
      name: 'SlDialog',
      tagName: 'sl-dialog',
      importPath: '@shoelace-style/shoelace/dist/components/dialog/dialog.js',
      framework: 'web-components',
      props: [
        {
          name: 'open',
          attribute: 'open',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'label',
          attribute: 'label',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'noHeader',
          attribute: 'no-header',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'label' }, { name: 'header-actions' }, { name: 'footer' }],
      events: [{ name: 'sl-show' }, { name: 'sl-hide' }, { name: 'sl-request-close' }],
    },
    {
      name: 'SlAlert',
      tagName: 'sl-alert',
      importPath: '@shoelace-style/shoelace/dist/components/alert/alert.js',
      framework: 'web-components',
      props: [
        {
          name: 'open',
          attribute: 'open',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'primary' | 'success' | 'neutral' | 'warning' | 'danger'",
            values: ['primary', 'success', 'neutral', 'warning', 'danger'],
          },
          required: false,
          defaultValue: 'primary',
        },
        {
          name: 'closable',
          attribute: 'closable',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'icon' }],
      events: [{ name: 'sl-show' }, { name: 'sl-hide' }],
    },
    {
      name: 'SlDropdown',
      tagName: 'sl-dropdown',
      importPath: '@shoelace-style/shoelace/dist/components/dropdown/dropdown.js',
      framework: 'web-components',
      props: [
        {
          name: 'open',
          attribute: 'open',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'placement',
          attribute: 'placement',
          type: {
            kind: 'enum',
            raw: "'top' | 'bottom' | 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end'",
            values: ['top', 'bottom', 'bottom-start', 'bottom-end', 'top-start', 'top-end'],
          },
          required: false,
          defaultValue: 'bottom-start',
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'trigger' }],
      events: [{ name: 'sl-show' }, { name: 'sl-hide' }],
    },
    {
      name: 'SlMenu',
      tagName: 'sl-menu',
      importPath: '@shoelace-style/shoelace/dist/components/menu/menu.js',
      framework: 'web-components',
      props: [],
      slots: [{ name: '' }],
      events: [{ name: 'sl-select' }],
    },
    {
      name: 'SlMenuItem',
      tagName: 'sl-menu-item',
      importPath: '@shoelace-style/shoelace/dist/components/menu-item/menu-item.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'prefix' }, { name: 'suffix' }],
      events: [],
    },
    {
      name: 'SlTag',
      tagName: 'sl-tag',
      importPath: '@shoelace-style/shoelace/dist/components/tag/tag.js',
      framework: 'web-components',
      props: [
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
            values: ['primary', 'success', 'neutral', 'warning', 'danger', 'text'],
          },
          required: false,
          defaultValue: 'neutral',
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
          defaultValue: 'medium',
        },
        {
          name: 'pill',
          attribute: 'pill',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'removable',
          attribute: 'removable',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }],
      events: [{ name: 'sl-remove' }],
    },
    {
      name: 'SlTabGroup',
      tagName: 'sl-tab-group',
      importPath: '@shoelace-style/shoelace/dist/components/tab-group/tab-group.js',
      framework: 'web-components',
      props: [
        {
          name: 'placement',
          attribute: 'placement',
          type: {
            kind: 'enum',
            raw: "'top' | 'bottom' | 'start' | 'end'",
            values: ['top', 'bottom', 'start', 'end'],
          },
          required: false,
          defaultValue: 'top',
        },
      ],
      slots: [{ name: '' }, { name: 'nav' }],
      events: [{ name: 'sl-tab-show' }, { name: 'sl-tab-hide' }],
    },
    {
      name: 'SlTab',
      tagName: 'sl-tab',
      importPath: '@shoelace-style/shoelace/dist/components/tab/tab.js',
      framework: 'web-components',
      props: [
        {
          name: 'panel',
          attribute: 'panel',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'active',
          attribute: 'active',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }],
      events: [],
    },
    {
      name: 'SlTabPanel',
      tagName: 'sl-tab-panel',
      importPath: '@shoelace-style/shoelace/dist/components/tab-panel/tab-panel.js',
      framework: 'web-components',
      props: [
        {
          name: 'name',
          attribute: 'name',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'active',
          attribute: 'active',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }],
      events: [],
    },
    {
      name: 'SlCard',
      tagName: 'sl-card',
      importPath: '@shoelace-style/shoelace/dist/components/card/card.js',
      framework: 'web-components',
      props: [],
      slots: [{ name: '' }, { name: 'header' }, { name: 'footer' }, { name: 'image' }],
      events: [],
    },
    {
      name: 'SlCopyButton',
      tagName: 'sl-copy-button',
      importPath: '@shoelace-style/shoelace/dist/components/copy-button/copy-button.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'copyLabel',
          attribute: 'copy-label',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
      ],
      slots: [],
      events: [{ name: 'sl-copy' }, { name: 'sl-error' }],
    },
  ],
  tokens: [
    {
      name: 'color.primary.600',
      cssVariable: '--sl-color-primary-600',
      category: 'color',
      value: '#0284c7',
    },
    {
      name: 'color.danger.600',
      cssVariable: '--sl-color-danger-600',
      category: 'color',
      value: '#dc2626',
    },
    {
      name: 'color.neutral.100',
      cssVariable: '--sl-color-neutral-100',
      category: 'color',
      value: '#f4f4f5',
    },
    {
      name: 'color.neutral.700',
      cssVariable: '--sl-color-neutral-700',
      category: 'color',
      value: '#3f3f46',
    },
    {
      name: 'spacing.small',
      cssVariable: '--sl-spacing-small',
      category: 'spacing',
      value: '0.75rem',
    },
    {
      name: 'spacing.medium',
      cssVariable: '--sl-spacing-medium',
      category: 'spacing',
      value: '1rem',
    },
    {
      name: 'spacing.large',
      cssVariable: '--sl-spacing-large',
      category: 'spacing',
      value: '1.25rem',
    },
    {
      name: 'borderRadius.medium',
      cssVariable: '--sl-border-radius-medium',
      category: 'radius',
      value: '0.25rem',
    },
  ],
  metadata: {
    sources: [{ kind: 'custom-elements-manifest', path: 'dist/custom-elements.json' }],
  },
});

const SPECTRUM_WC_CONTRACT: ComponentContract = parseComponentContract({
  schemaVersion: '1.0.0',
  designSystem: {
    name: 'Spectrum Web Components',
    version: '1.3.0',
    packageName: '@spectrum-web-components/bundle',
    framework: 'web-components',
    repository: 'https://github.com/adobe/spectrum-web-components',
  },
  components: [
    {
      name: 'SpButton',
      tagName: 'sp-button',
      importPath: '@spectrum-web-components/button/sp-button.js',
      framework: 'web-components',
      props: [
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'accent' | 'primary' | 'secondary' | 'negative'",
            values: ['accent', 'primary', 'secondary', 'negative'],
          },
          required: false,
          defaultValue: 'accent',
        },
        {
          name: 'treatment',
          attribute: 'treatment',
          type: { kind: 'enum', raw: "'fill' | 'outline'", values: ['fill', 'outline'] },
          required: false,
          defaultValue: 'fill',
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'type',
          attribute: 'type',
          type: {
            kind: 'enum',
            raw: "'button' | 'submit' | 'reset'",
            values: ['button', 'submit', 'reset'],
          },
          required: false,
          defaultValue: 'button',
        },
      ],
      slots: [{ name: '' }, { name: 'icon' }],
      events: [],
    },
    {
      name: 'SpBadge',
      tagName: 'sp-badge',
      importPath: '@spectrum-web-components/badge/sp-badge.js',
      framework: 'web-components',
      props: [
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'accent' | 'informative' | 'neutral' | 'positive' | 'notice' | 'negative'",
            values: ['accent', 'informative', 'neutral', 'positive', 'notice', 'negative'],
          },
          required: false,
          defaultValue: 'informative',
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
      ],
      slots: [{ name: '' }, { name: 'icon' }],
      events: [],
    },
    {
      name: 'SpActionMenu',
      tagName: 'sp-action-menu',
      importPath: '@spectrum-web-components/action-menu/sp-action-menu.js',
      framework: 'web-components',
      props: [
        {
          name: 'label',
          attribute: 'label',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'quiet',
          attribute: 'quiet',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'open',
          attribute: 'open',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'label' }, { name: 'icon' }],
      events: [{ name: 'change' }],
    },
    {
      name: 'SpMenuItem',
      tagName: 'sp-menu-item',
      importPath: '@spectrum-web-components/menu/sp-menu-item.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'selected',
          attribute: 'selected',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'icon' }, { name: 'value' }],
      events: [],
    },
    {
      name: 'SpTextfield',
      tagName: 'sp-textfield',
      importPath: '@spectrum-web-components/textfield/sp-textfield.js',
      framework: 'web-components',
      props: [
        {
          name: 'name',
          attribute: 'name',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'placeholder',
          attribute: 'placeholder',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'type',
          attribute: 'type',
          type: {
            kind: 'enum',
            raw: "'text' | 'email' | 'password' | 'url'",
            values: ['text', 'email', 'password', 'url'],
          },
          required: false,
          defaultValue: 'text',
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'invalid',
          attribute: 'invalid',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'required',
          attribute: 'required',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'readonly',
          attribute: 'readonly',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [],
      events: [{ name: 'input' }, { name: 'change' }],
    },
    {
      name: 'SpPicker',
      tagName: 'sp-picker',
      importPath: '@spectrum-web-components/picker/sp-picker.js',
      framework: 'web-components',
      props: [
        {
          name: 'label',
          attribute: 'label',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'invalid',
          attribute: 'invalid',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'label' }],
      events: [{ name: 'change' }],
    },
    {
      name: 'SpSwitch',
      tagName: 'sp-switch',
      importPath: '@spectrum-web-components/switch/sp-switch.js',
      framework: 'web-components',
      props: [
        {
          name: 'checked',
          attribute: 'checked',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'emphasized',
          attribute: 'emphasized',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }],
      events: [{ name: 'change' }],
    },
    {
      name: 'SpDialogWrapper',
      tagName: 'sp-dialog-wrapper',
      importPath: '@spectrum-web-components/dialog/sp-dialog-wrapper.js',
      framework: 'web-components',
      props: [
        {
          name: 'open',
          attribute: 'open',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'headline',
          attribute: 'headline',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'confirmLabel',
          attribute: 'confirm-label',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'cancelLabel',
          attribute: 'cancel-label',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l'", values: ['s', 'm', 'l'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'underlay',
          attribute: 'underlay',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'error',
          attribute: 'error',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'footer' }],
      events: [{ name: 'confirm' }, { name: 'cancel' }, { name: 'close' }],
    },
    {
      name: 'SpAlertBanner',
      tagName: 'sp-alert-banner',
      importPath: '@spectrum-web-components/alert-banner/sp-alert-banner.js',
      framework: 'web-components',
      props: [
        {
          name: 'open',
          attribute: 'open',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'variant',
          attribute: 'variant',
          type: {
            kind: 'enum',
            raw: "'neutral' | 'info' | 'negative'",
            values: ['neutral', 'info', 'negative'],
          },
          required: false,
          defaultValue: 'neutral',
        },
        {
          name: 'dismissible',
          attribute: 'dismissible',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'action' }],
      events: [{ name: 'close' }],
    },
    {
      name: 'SpSearch',
      tagName: 'sp-search',
      importPath: '@spectrum-web-components/search/sp-search.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'placeholder',
          attribute: 'placeholder',
          type: { kind: 'string', raw: 'string' },
          required: false,
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [],
      events: [{ name: 'input' }, { name: 'change' }, { name: 'submit' }],
    },
    {
      name: 'SpTag',
      tagName: 'sp-tag',
      importPath: '@spectrum-web-components/tags/sp-tag.js',
      framework: 'web-components',
      props: [
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l'", values: ['s', 'm', 'l'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'deletable',
          attribute: 'deletable',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
        {
          name: 'invalid',
          attribute: 'invalid',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: '' }, { name: 'icon' }],
      events: [{ name: 'delete' }],
    },
    {
      name: 'SpTabs',
      tagName: 'sp-tabs',
      importPath: '@spectrum-web-components/tabs/sp-tabs.js',
      framework: 'web-components',
      props: [
        {
          name: 'selected',
          attribute: 'selected',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'size',
          attribute: 'size',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l' | 'xl'", values: ['s', 'm', 'l', 'xl'] },
          required: false,
          defaultValue: 'm',
        },
      ],
      slots: [{ name: '' }],
      events: [{ name: 'change' }],
    },
    {
      name: 'SpTab',
      tagName: 'sp-tab',
      importPath: '@spectrum-web-components/tabs/sp-tab.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'label',
          attribute: 'label',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
        {
          name: 'disabled',
          attribute: 'disabled',
          type: { kind: 'boolean', raw: 'boolean' },
          required: false,
        },
      ],
      slots: [{ name: 'icon' }],
      events: [],
    },
    {
      name: 'SpTabPanel',
      tagName: 'sp-tab-panel',
      importPath: '@spectrum-web-components/tabs/sp-tab-panel.js',
      framework: 'web-components',
      props: [
        {
          name: 'value',
          attribute: 'value',
          type: { kind: 'string', raw: 'string' },
          required: true,
        },
      ],
      slots: [{ name: '' }],
      events: [],
    },
  ],
  tokens: [
    {
      name: 'accent.900',
      cssVariable: '--spectrum-accent-color-900',
      category: 'color',
      value: '#1473e6',
    },
    {
      name: 'negative.900',
      cssVariable: '--spectrum-negative-color-900',
      category: 'color',
      value: '#d7373f',
    },
    { name: 'gray.100', cssVariable: '--spectrum-gray-100', category: 'color', value: '#f8f8f8' },
    {
      name: 'spacing.200',
      cssVariable: '--spectrum-spacing-200',
      category: 'spacing',
      value: '12px',
    },
    {
      name: 'spacing.300',
      cssVariable: '--spectrum-spacing-300',
      category: 'spacing',
      value: '16px',
    },
    {
      name: 'cornerRadius.100',
      cssVariable: '--spectrum-corner-radius-100',
      category: 'radius',
      value: '4px',
    },
  ],
  metadata: {
    sources: [{ kind: 'custom-elements-manifest', path: 'custom-elements.json' }],
  },
});

const PRIMER_REACT_CONTRACT: ComponentContract = parseComponentContract({
  schemaVersion: '1.0.0',
  designSystem: {
    name: 'Primer React',
    version: '37.12.0',
    packageName: '@primer/react',
    framework: 'react',
    repository: 'https://github.com/primer/react',
  },
  components: [
    {
      name: 'Button',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'default' | 'primary' | 'danger' | 'invisible' | 'link'",
            values: ['default', 'primary', 'danger', 'invisible', 'link'],
          },
          required: false,
          defaultValue: 'default',
        },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'small' | 'medium' | 'large'",
            values: ['small', 'medium', 'large'],
          },
          required: false,
          defaultValue: 'medium',
        },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'loading', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'block', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        {
          name: 'type',
          type: {
            kind: 'enum',
            raw: "'button' | 'submit' | 'reset'",
            values: ['button', 'submit', 'reset'],
          },
          required: false,
          defaultValue: 'button',
        },
      ],
      slots: [],
      events: [{ name: 'onClick' }],
    },
    {
      name: 'Label',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'default' | 'primary' | 'secondary' | 'accent' | 'success' | 'attention' | 'severe' | 'danger' | 'done'",
            values: [
              'default',
              'primary',
              'secondary',
              'accent',
              'success',
              'attention',
              'severe',
              'danger',
              'done',
            ],
          },
          required: false,
          defaultValue: 'default',
        },
        {
          name: 'size',
          type: { kind: 'enum', raw: "'small' | 'large'", values: ['small', 'large'] },
          required: false,
          defaultValue: 'small',
        },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'ActionMenu',
      importPath: '@primer/react',
      framework: 'react',
      props: [{ name: 'open', type: { kind: 'boolean', raw: 'boolean' }, required: false }],
      slots: [],
      events: [{ name: 'onOpenChange' }],
    },
    {
      name: 'ActionList',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: { kind: 'enum', raw: "'inset' | 'full'", values: ['inset', 'full'] },
          required: false,
          defaultValue: 'inset',
        },
        { name: 'showDividers', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'ActionListItem',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: { kind: 'enum', raw: "'default' | 'danger'", values: ['default', 'danger'] },
          required: false,
          defaultValue: 'default',
        },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onSelect' }],
    },
    {
      name: 'TextInput',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'name', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'placeholder', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'type',
          type: {
            kind: 'enum',
            raw: "'text' | 'email' | 'password' | 'search'",
            values: ['text', 'email', 'password', 'search'],
          },
          required: false,
          defaultValue: 'text',
        },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'small' | 'medium' | 'large'",
            values: ['small', 'medium', 'large'],
          },
          required: false,
          defaultValue: 'medium',
        },
        {
          name: 'validationStatus',
          type: { kind: 'enum', raw: "'error' | 'success'", values: ['error', 'success'] },
          required: false,
        },
        { name: 'block', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'readOnly', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'required', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onChange' }],
    },
    {
      name: 'Select',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'name', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'small' | 'medium' | 'large'",
            values: ['small', 'medium', 'large'],
          },
          required: false,
          defaultValue: 'medium',
        },
        {
          name: 'validationStatus',
          type: { kind: 'enum', raw: "'error' | 'success'", values: ['error', 'success'] },
          required: false,
        },
        { name: 'block', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'required', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onChange' }],
    },
    {
      name: 'ToggleSwitch',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'checked', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        {
          name: 'size',
          type: { kind: 'enum', raw: "'small' | 'medium'", values: ['small', 'medium'] },
          required: false,
          defaultValue: 'medium',
        },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        {
          name: 'statusLabelPosition',
          type: { kind: 'enum', raw: "'start' | 'end'", values: ['start', 'end'] },
          required: false,
          defaultValue: 'start',
        },
      ],
      slots: [],
      events: [{ name: 'onChange' }, { name: 'onClick' }],
    },
    {
      name: 'Dialog',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'title', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'subtitle', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'width',
          type: {
            kind: 'enum',
            raw: "'small' | 'medium' | 'large' | 'xlarge'",
            values: ['small', 'medium', 'large', 'xlarge'],
          },
          required: false,
          defaultValue: 'large',
        },
        { name: 'onClose', type: { kind: 'function', raw: '() => void' }, required: true },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'Banner',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'title', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'description', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'critical' | 'info' | 'success' | 'upsell' | 'warning'",
            values: ['critical', 'info', 'success', 'upsell', 'warning'],
          },
          required: false,
          defaultValue: 'info',
        },
        { name: 'hideTitle', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'Token',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'text', type: { kind: 'string', raw: 'string' }, required: true },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'small' | 'medium' | 'large' | 'xlarge'",
            values: ['small', 'medium', 'large', 'xlarge'],
          },
          required: false,
          defaultValue: 'medium',
        },
        { name: 'isSelected', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onRemove' }],
    },
    {
      name: 'UnderlineNav',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'loadingCounters', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'UnderlineNavItem',
      importPath: '@primer/react',
      framework: 'react',
      props: [
        { name: 'href', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'counter', type: { kind: 'number', raw: 'number' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onSelect' }],
    },
  ],
  tokens: [
    {
      name: 'fgColor.default',
      cssVariable: '--fgColor-default',
      category: 'color',
      value: '#1f2328',
    },
    {
      name: 'fgColor.danger',
      cssVariable: '--fgColor-danger',
      category: 'color',
      value: '#d1242f',
    },
    {
      name: 'bgColor.default',
      cssVariable: '--bgColor-default',
      category: 'color',
      value: '#ffffff',
    },
    { name: 'bgColor.muted', cssVariable: '--bgColor-muted', category: 'color', value: '#f6f8fa' },
    {
      name: 'borderColor.default',
      cssVariable: '--borderColor-default',
      category: 'color',
      value: '#d0d7de',
    },
    { name: 'base.size.16', cssVariable: '--base-size-16', category: 'spacing', value: '1rem' },
    {
      name: 'borderRadius.medium',
      cssVariable: '--borderRadius-medium',
      category: 'radius',
      value: '6px',
    },
  ],
  metadata: {
    sources: [{ kind: 'react-typescript', path: 'packages/react/src/index.ts' }],
  },
});

const MANTINE_CONTRACT: ComponentContract = parseComponentContract({
  schemaVersion: '1.0.0',
  designSystem: {
    name: 'Mantine',
    version: '7.15.0',
    packageName: '@mantine/core',
    framework: 'react',
    repository: 'https://github.com/mantinedev/mantine',
  },
  components: [
    {
      name: 'Button',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'filled' | 'light' | 'outline' | 'subtle' | 'transparent' | 'white' | 'default'",
            values: ['filled', 'light', 'outline', 'subtle', 'transparent', 'white', 'default'],
          },
          required: false,
          defaultValue: 'filled',
        },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'sm',
        },
        { name: 'color', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'radius',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
        },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'loading', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'fullWidth', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        {
          name: 'type',
          type: {
            kind: 'enum',
            raw: "'button' | 'submit' | 'reset'",
            values: ['button', 'submit', 'reset'],
          },
          required: false,
          defaultValue: 'button',
        },
        { name: 'leftSection', type: { kind: 'node', raw: 'ReactNode' }, required: false },
        { name: 'rightSection', type: { kind: 'node', raw: 'ReactNode' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onClick' }],
    },
    {
      name: 'Badge',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'filled' | 'light' | 'outline' | 'dot' | 'transparent' | 'default'",
            values: ['filled', 'light', 'outline', 'dot', 'transparent', 'default'],
          },
          required: false,
          defaultValue: 'filled',
        },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'md',
        },
        { name: 'color', type: { kind: 'string', raw: 'string' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'TextInput',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'label', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'placeholder', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'error', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'description', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'sm',
        },
        {
          name: 'type',
          type: {
            kind: 'enum',
            raw: "'text' | 'email' | 'password' | 'search'",
            values: ['text', 'email', 'password', 'search'],
          },
          required: false,
          defaultValue: 'text',
        },
        { name: 'required', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'readOnly', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'leftSection', type: { kind: 'node', raw: 'ReactNode' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onChange' }],
    },
    {
      name: 'Select',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'label', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'placeholder', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'data', type: { kind: 'array', raw: 'ComboboxData' }, required: true },
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'error', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'sm',
        },
        { name: 'clearable', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onChange' }],
    },
    {
      name: 'Switch',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'label', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'checked', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'sm',
        },
        { name: 'color', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onChange' }],
    },
    {
      name: 'Modal',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'opened', type: { kind: 'boolean', raw: 'boolean' }, required: true },
        { name: 'onClose', type: { kind: 'function', raw: '() => void' }, required: true },
        { name: 'title', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'md',
        },
        { name: 'centered', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'Alert',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'filled' | 'light' | 'outline' | 'transparent' | 'white' | 'default'",
            values: ['filled', 'light', 'outline', 'transparent', 'white', 'default'],
          },
          required: false,
          defaultValue: 'light',
        },
        { name: 'color', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'title', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'withCloseButton', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onClose' }],
    },
    {
      name: 'Menu',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        {
          name: 'position',
          type: {
            kind: 'enum',
            raw: "'bottom' | 'bottom-start' | 'bottom-end' | 'top' | 'top-start' | 'top-end'",
            values: ['bottom', 'bottom-start', 'bottom-end', 'top', 'top-start', 'top-end'],
          },
          required: false,
          defaultValue: 'bottom',
        },
        {
          name: 'shadow',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'md',
        },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'MenuItem',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'color', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
        { name: 'leftSection', type: { kind: 'node', raw: 'ReactNode' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onClick' }],
    },
    {
      name: 'Pill',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        {
          name: 'size',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
          defaultValue: 'sm',
        },
        { name: 'withRemoveButton', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [{ name: 'onRemove' }],
    },
    {
      name: 'Tabs',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'defaultValue', type: { kind: 'string', raw: 'string' }, required: false },
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: false },
        {
          name: 'variant',
          type: {
            kind: 'enum',
            raw: "'default' | 'outline' | 'pills'",
            values: ['default', 'outline', 'pills'],
          },
          required: false,
          defaultValue: 'default',
        },
      ],
      slots: [],
      events: [{ name: 'onChange' }],
    },
    {
      name: 'TabsTab',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: true },
        { name: 'disabled', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'TabsPanel',
      importPath: '@mantine/core',
      framework: 'react',
      props: [{ name: 'value', type: { kind: 'string', raw: 'string' }, required: true }],
      slots: [],
      events: [],
    },
    {
      name: 'Card',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        {
          name: 'shadow',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
        },
        {
          name: 'padding',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
        },
        {
          name: 'radius',
          type: {
            kind: 'enum',
            raw: "'xs' | 'sm' | 'md' | 'lg' | 'xl'",
            values: ['xs', 'sm', 'md', 'lg', 'xl'],
          },
          required: false,
        },
        { name: 'withBorder', type: { kind: 'boolean', raw: 'boolean' }, required: false },
      ],
      slots: [],
      events: [],
    },
    {
      name: 'CopyButton',
      importPath: '@mantine/core',
      framework: 'react',
      props: [
        { name: 'value', type: { kind: 'string', raw: 'string' }, required: true },
        { name: 'timeout', type: { kind: 'number', raw: 'number' }, required: false },
      ],
      slots: [],
      events: [],
    },
  ],
  tokens: [
    {
      name: 'color.blue.6',
      cssVariable: '--mantine-color-blue-6',
      category: 'color',
      value: '#228be6',
    },
    {
      name: 'color.red.6',
      cssVariable: '--mantine-color-red-6',
      category: 'color',
      value: '#fa5252',
    },
    {
      name: 'color.gray.1',
      cssVariable: '--mantine-color-gray-1',
      category: 'color',
      value: '#f1f3f5',
    },
    {
      name: 'spacing.sm',
      cssVariable: '--mantine-spacing-sm',
      category: 'spacing',
      value: '0.75rem',
    },
    { name: 'spacing.md', cssVariable: '--mantine-spacing-md', category: 'spacing', value: '1rem' },
    { name: 'radius.md', cssVariable: '--mantine-radius-md', category: 'radius', value: '0.5rem' },
  ],
  metadata: {
    sources: [{ kind: 'react-typescript', path: 'packages/@mantine/core/src/index.ts' }],
  },
});

const SHOELACE_CONTEXT: BenchmarkContextSnippets = {
  baseline: [
    'Use the Shoelace / Web Awesome web components library (@shoelace-style/shoelace) to implement the requested UI.',
    'Write standard HTML markup using Shoelace custom elements (`<sl-*>`) and Shoelace CSS custom properties.',
  ].join('\n'),
  compiled: [
    '# AGENTS.md — Shoelace / Web Awesome (@shoelace-style/shoelace)',
    '- Use `variant` (NOT `color`) on `<sl-button>`, `<sl-badge>`, `<sl-alert>`, and `<sl-tag>`.',
    '- Sizes are ALWAYS full words: `small | medium | large` (NEVER `sm | md | lg`).',
    '- Named slots: `<sl-button>` uses `slot="prefix"` / `slot="suffix"`; `<sl-dialog>` uses `slot="footer"` and REQUIRES `label="..."`; `<sl-dropdown>` uses `slot="trigger"`; `<sl-alert>` uses `slot="icon"`; `<sl-card>` uses `slot="header"` / `slot="footer"`.',
    '- Required attributes: `<sl-dialog label="...">`, `<sl-option value="...">`, `<sl-tab panel="...">`, `<sl-tab-panel name="...">`, `<sl-copy-button value="...">`.',
    '- Custom events are `sl-` prefixed (`sl-change`, `sl-input`, `sl-select`, `sl-remove`, `sl-tab-show`).',
    '- Styling: NEVER hardcode hex colors or pixel spacing. Always use `var(--sl-color-*)`, `var(--sl-spacing-*)`, `var(--sl-border-radius-medium)`.',
  ].join('\n'),
};

const SPECTRUM_WC_CONTEXT: BenchmarkContextSnippets = {
  baseline: [
    'Use Adobe Spectrum Web Components (@spectrum-web-components/bundle) to implement the requested UI.',
    'Write standard HTML markup using Spectrum custom elements (`<sp-*>`) and Spectrum CSS custom properties.',
  ].join('\n'),
  compiled: [
    '# AGENTS.md — Spectrum Web Components (@spectrum-web-components/bundle)',
    '- Sizes are ALWAYS single/two-letter tokens: `s | m | l | xl` (NEVER `small | medium | large | lg`).',
    '- `<sp-button>` uses `variant="accent | primary | secondary | negative"` (NEVER `danger`) and `treatment="fill | outline"`.',
    '- `<sp-badge>` uses `variant="accent | informative | neutral | positive | notice | negative"`.',
    '- `<sp-alert-banner>` uses `variant="neutral | info | negative"` (NEVER `warning` or `danger`).',
    '- Required attributes: `<sp-action-menu label="...">`, `<sp-picker label="...">`, `<sp-dialog-wrapper headline="...">` (NOT `title`), `<sp-tabs selected="...">`, `<sp-tab value="..." label="...">`, `<sp-tab-panel value="...">`.',
    '- Named slots: `<sp-button>` and `<sp-badge>` use `slot="icon"` (NOT `prefix`); `<sp-dialog-wrapper>` uses `slot="footer"`; `<sp-alert-banner>` uses `slot="action"`.',
    '- Styling: NEVER hardcode hex colors or pixel spacing. Use `var(--spectrum-*)` tokens.',
  ].join('\n'),
};

const PRIMER_REACT_CONTEXT: BenchmarkContextSnippets = {
  baseline: [
    'Use GitHub Primer React (@primer/react) to implement the requested UI in TypeScript/TSX.',
    'Use Primer React components and Primer CSS variables for styling.',
  ].join('\n'),
  compiled: [
    '# AGENTS.md — Primer React (@primer/react)',
    '- `<Button>`: `variant="default | primary | danger | invisible | link"`, `size="small | medium | large"` (NEVER `sm | md | lg` or `color`).',
    '- `<Label>`: `variant="default | primary | secondary | accent | success | attention | severe | danger | done"`, `size="small | large"`.',
    '- `<TextInput>` & `<Select>`: use `validationStatus="error | success"` (NEVER `isInvalid` or `error`), `size="small | medium | large"`.',
    '- `<Dialog>`: REQUIRES `title` and `onClose`; uses `width="small | medium | large | xlarge"`.',
    '- `<Banner>`: `variant="critical | info | success | upsell | warning"` (NEVER `danger` or `error`).',
    '- `<Token>`: REQUIRES `text="..."`; `size="small | medium | large | xlarge"`.',
    '- `<ToggleSwitch>`: `size="small | medium"`, `checked`, `statusLabelPosition="start | end"`.',
    '- Styling: NEVER hardcode hex colors or raw px spacing. Use `var(--fgColor-*)`, `var(--bgColor-*)`, `var(--borderColor-default)`, `var(--base-size-16)`, `var(--borderRadius-medium)`.',
  ].join('\n'),
};

const MANTINE_CONTEXT: BenchmarkContextSnippets = {
  baseline: [
    'Use Mantine v7 (@mantine/core) to implement the requested UI in TypeScript/TSX.',
    'Use Mantine components and Mantine CSS variables for styling.',
  ].join('\n'),
  compiled: [
    '# AGENTS.md — Mantine v7 (@mantine/core)',
    '- Sizes and radii are ALWAYS `xs | sm | md | lg | xl` (NEVER `small | medium | large`).',
    '- `<Button>`: `variant="filled | light | outline | subtle | transparent | white | default"` (NEVER `primary` or `danger`; pair `variant="filled"` with `color="red"` or `color="blue"`). Use `leftSection` / `rightSection` (NEVER `icon` or `leftIcon`).',
    '- `<Modal>`: REQUIRES `opened` (NOT `open`) and `onClose`.',
    '- `<Select>`: REQUIRES `data` (NOT `options`).',
    '- `<Alert>`: `variant="filled | light | outline | transparent | white | default"`, with `color="red" | "yellow" | "blue"`.',
    '- `<TabsTab>` and `<TabsPanel>` REQUIRE `value`. `<CopyButton>` REQUIRES `value`.',
    '- Styling: NEVER hardcode hex colors or raw px spacing. Use `var(--mantine-color-*)`, `var(--mantine-spacing-*)`, `var(--mantine-radius-md)`.',
  ].join('\n'),
};

/**
 * The 8 real open-source design systems targeted by the Phase 1 Agent-Readiness Benchmark
 * (3 Web Components + 5 React). Four representative systems ship with complete offline
 * fixture ComponentContracts and baseline/compiled context snippets for deterministic CI runs.
 */
export const BENCHMARK_CORPUS: readonly BenchmarkDesignSystem[] = [
  {
    id: 'shoelace',
    name: 'Shoelace / Web Awesome',
    packageName: '@shoelace-style/shoelace',
    framework: 'web-components',
    docsUrl: 'https://shoelace.style/',
    manifestSource: {
      kind: 'custom-elements-manifest',
      path: 'dist/custom-elements.json',
      note: 'Ships official Custom Elements Manifest in npm package.',
    },
    contract: SHOELACE_CONTRACT,
    contextSnippets: SHOELACE_CONTEXT,
  },
  {
    id: 'spectrum-wc',
    name: 'Spectrum Web Components',
    packageName: '@spectrum-web-components/bundle',
    framework: 'web-components',
    docsUrl: 'https://opensource.adobe.com/spectrum-web-components/',
    manifestSource: {
      kind: 'custom-elements-manifest',
      path: 'custom-elements.json',
      note: 'Publishes per-package and bundle Custom Elements Manifests.',
    },
    contract: SPECTRUM_WC_CONTRACT,
    contextSnippets: SPECTRUM_WC_CONTEXT,
  },
  {
    id: 'carbon-wc',
    name: 'Carbon Web Components',
    packageName: '@carbon/web-components',
    framework: 'web-components',
    docsUrl: 'https://web-components.carbondesignsystem.com/',
    manifestSource: {
      kind: 'custom-elements-manifest',
      path: 'custom-elements.json',
      note: 'IBM Carbon Lit-based web components.',
    },
  },
  {
    id: 'primer-react',
    name: 'Primer React',
    packageName: '@primer/react',
    framework: 'react',
    docsUrl: 'https://primer.style/components/',
    manifestSource: {
      kind: 'react-typescript',
      path: 'packages/react/src/index.ts',
      note: 'GitHub Primer React TypeScript definitions.',
    },
    contract: PRIMER_REACT_CONTRACT,
    contextSnippets: PRIMER_REACT_CONTEXT,
  },
  {
    id: 'mantine',
    name: 'Mantine',
    packageName: '@mantine/core',
    framework: 'react',
    docsUrl: 'https://mantine.dev/',
    manifestSource: {
      kind: 'react-typescript',
      path: 'packages/@mantine/core/src/index.ts',
      note: 'Mantine v7 React TypeScript definitions.',
    },
    contract: MANTINE_CONTRACT,
    contextSnippets: MANTINE_CONTEXT,
  },
  {
    id: 'chakra-ui',
    name: 'Chakra UI',
    packageName: '@chakra-ui/react',
    framework: 'react',
    docsUrl: 'https://www.chakra-ui.com/',
    manifestSource: {
      kind: 'react-typescript',
      path: 'packages/react/src/index.ts',
      note: 'Chakra UI v3 React TypeScript definitions.',
    },
  },
  {
    id: 'carbon-react',
    name: 'Carbon React',
    packageName: '@carbon/react',
    framework: 'react',
    docsUrl: 'https://react.carbondesignsystem.com/',
    manifestSource: {
      kind: 'react-typescript',
      path: 'packages/react/src/index.ts',
      note: 'IBM Carbon React TypeScript definitions.',
    },
  },
  {
    id: 'radix-themes',
    name: 'Radix Themes',
    packageName: '@radix-ui/themes',
    framework: 'react',
    docsUrl: 'https://www.radix-ui.com/themes/docs/overview/getting-started',
    manifestSource: {
      kind: 'react-typescript',
      path: 'packages/radix-ui-themes/src/index.ts',
      note: 'Radix Themes React TypeScript definitions.',
    },
  },
] as const;

/**
 * Returns all corpus entries that include an offline fixture ComponentContract.
 */
export function getBenchmarkSystemsWithContracts(): BenchmarkDesignSystem[] {
  return BENCHMARK_CORPUS.filter((system) => system.contract !== undefined);
}

/**
 * Looks up a benchmark design system by its stable id.
 */
export function getBenchmarkSystemById(id: string): BenchmarkDesignSystem | undefined {
  return BENCHMARK_CORPUS.find((system) => system.id === id);
}
