import { describe, expect, it } from 'vitest';
import {
  COMPONENT_CONTRACT_SCHEMA_VERSION,
  computeContractHash,
  exportComponentContractJsonSchema,
  parseComponentContract,
  safeParseComponentContract,
} from '../schema/component-contract.js';

const sampleContractInput = {
  designSystem: {
    name: 'Acme UI',
    version: '2.1.0',
    packageName: '@acme/ui',
    framework: 'web-components' as const,
    generatedAt: '2026-12-17T20:00:00.000Z',
  },
  components: [
    {
      name: 'AcmeButton',
      tagName: 'acme-button',
      framework: 'web-components' as const,
      props: [
        {
          name: 'scale',
          attribute: 'scale',
          type: { kind: 'enum' as const, raw: "'s' | 'm' | 'l'", values: ['s', 'm', 'l'] },
          required: false,
          defaultValue: 'm',
        },
        {
          name: 'label',
          type: { kind: 'string' as const, raw: 'string' },
          required: true,
        },
      ],
      slots: [
        { name: '', description: 'Default button content' },
        { name: 'prefix', description: 'Leading icon slot' },
      ],
      events: [{ name: 'acme-press', detailType: 'CustomEvent<void>' }],
      cssParts: [{ name: 'base' }],
      cssProperties: [{ name: '--acme-button-bg', defaultValue: 'var(--acme-color-primary)' }],
    },
  ],
  tokens: [
    {
      name: 'color.primary',
      cssVariable: '--acme-color-primary',
      category: 'color' as const,
      value: '#0055ff',
    },
    {
      name: 'spacing.md',
      cssVariable: '--acme-space-md',
      category: 'spacing' as const,
      value: '16px',
    },
  ],
};

describe('ComponentContract schema', () => {
  it('parses and normalizes a valid ComponentContract', () => {
    const contract = parseComponentContract(sampleContractInput);
    expect(contract.schemaVersion).toBe(COMPONENT_CONTRACT_SCHEMA_VERSION);
    expect(contract.components).toHaveLength(1);
    expect(contract.components[0]?.tagName).toBe('acme-button');
    expect(contract.tokens).toHaveLength(2);
  });

  it('rejects invalid CSS custom property names', () => {
    const result = safeParseComponentContract({
      ...sampleContractInput,
      tokens: [
        {
          name: 'color.bad',
          cssVariable: 'acme-color-bad',
          category: 'color',
          value: '#fff',
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('exports a valid JSON Schema representation', () => {
    const jsonSchema = exportComponentContractJsonSchema();
    expect(jsonSchema).toHaveProperty('type', 'object');
    expect(jsonSchema).toHaveProperty('properties');
  });

  it('computes a deterministic hash that ignores volatile timestamps and ordering', () => {
    const a = parseComponentContract(sampleContractInput);
    const b = parseComponentContract({
      ...sampleContractInput,
      designSystem: {
        ...sampleContractInput.designSystem,
        generatedAt: '2026-12-18T00:00:00.000Z',
      },
      tokens: [...sampleContractInput.tokens].reverse(),
    });
    expect(computeContractHash(a)).toBe(computeContractHash(b));
    expect(computeContractHash(a)).toMatch(/^[a-f0-9]{64}$/);
  });
});
