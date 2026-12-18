import { describe, expect, it } from 'vitest';
import { evaluateDeterministicRules } from '../rules/validators.js';
import { parseComponentContract } from '../schema/component-contract.js';
import {
  aggregateSuiteComplianceScore,
  computeContextHealthScore,
  computeTaskComplianceScore,
} from '../scoring/index.js';

const contract = parseComponentContract({
  designSystem: {
    name: 'Acme UI',
    framework: 'web-components',
  },
  components: [
    {
      name: 'AcmeButton',
      tagName: 'acme-button',
      framework: 'web-components',
      props: [
        {
          name: 'scale',
          attribute: 'scale',
          type: { kind: 'enum', raw: "'s' | 'm' | 'l'", values: ['s', 'm', 'l'] },
          required: false,
        },
        {
          name: 'variant',
          attribute: 'variant',
          type: { kind: 'enum', raw: "'primary' | 'danger'", values: ['primary', 'danger'] },
          required: true,
        },
      ],
      slots: [{ name: '' }, { name: 'prefix' }],
      events: [{ name: 'acme-press' }],
    },
  ],
  tokens: [
    {
      name: 'color.danger',
      cssVariable: '--acme-color-danger',
      category: 'color',
      value: '#dc2626',
    },
    {
      name: 'spacing.md',
      cssVariable: '--acme-space-md',
      category: 'spacing',
      value: '16px',
    },
  ],
});

describe('5 canonical deterministic grading rules', () => {
  it('passes cleanly when component usage and tokenized styles obey the contract', () => {
    const result = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'acme-button',
          props: [
            { name: 'variant', literalValue: 'primary' },
            { name: 'scale', literalValue: 'l' },
            { name: 'aria-label', literalValue: 'Submit' },
          ],
          slots: [{ name: 'prefix' }],
          events: [{ name: 'acme-press' }, { name: 'click' }],
        },
      ],
      styleDeclarations: [
        { property: 'color', value: 'var(--acme-color-danger)' },
        { property: 'padding', value: 'var(--acme-space-md)' },
      ],
    });

    expect(result.diagnostics).toHaveLength(0);
    const compliance = computeTaskComplianceScore({
      gradeResult: result,
      compilationPassed: true,
    });
    expect(compliance.score).toBe(100);
    expect(compliance.grade).toBe('A');
    expect(compliance.passed).toBe(true);
  });

  it('catches all 5 deterministic violations (hallucinated prop, invalid enum, missing required, invalid slot/event, raw styles)', () => {
    const result = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'acme-button',
          props: [
            // Rule 1: hallucinated prop ("size" instead of "scale")
            { name: 'size', literalValue: 'lg' },
            // Rule 2: invalid enum value ("xl" not in s|m|l)
            { name: 'scale', literalValue: 'xl' },
            // Rule 3: missing required prop "variant"
          ],
          // Rule 4a: invalid named slot
          slots: [{ name: 'startIcon' }],
          // Rule 4b: invalid event
          events: [{ name: 'acme-clicked' }],
        },
      ],
      styleDeclarations: [
        // Rule 5: raw hex color & raw pixel spacing
        { property: 'background-color', value: '#ff0000' },
        { property: 'padding', value: '24px' },
      ],
    });

    expect(result.metrics.countsByRule).toEqual({
      hallucinatedProp: 1,
      invalidEnumValue: 1,
      missingRequiredProp: 1,
      invalidSlotOrEvent: 2,
      rawStyleBypass: 2,
    });

    const ruleIds = new Set(result.diagnostics.map((d) => d.ruleId));
    expect(ruleIds.has('behavioral/hallucinated-prop')).toBe(true);
    expect(ruleIds.has('behavioral/invalid-enum-value')).toBe(true);
    expect(ruleIds.has('behavioral/missing-required-prop')).toBe(true);
    expect(ruleIds.has('behavioral/invalid-slot-or-event')).toBe(true);
    expect(ruleIds.has('behavioral/raw-style-bypass')).toBe(true);

    const compliance = computeTaskComplianceScore({
      gradeResult: result,
      compilationPassed: true,
    });
    expect(compliance.score).toBeLessThan(60);
    expect(compliance.passed).toBe(false);
  });

  it('penalizes returning zero design system components when required', () => {
    const result = evaluateDeterministicRules({
      contract,
      componentUsages: [{ componentName: 'button', props: [] }],
    });
    const compliance = computeTaskComplianceScore({
      gradeResult: result,
      compilationPassed: true,
      requiresDesignSystemUsage: true,
    });
    expect(compliance.subscores.apiAdherence).toBe(0);
    expect(compliance.score).toBe(40);
  });

  it('counts required props named like HTML globals (title) or events (onClose) without false positives', () => {
    const dialogContract = parseComponentContract({
      designSystem: { name: 'Primer Sample', framework: 'react' },
      components: [
        {
          name: 'Dialog',
          framework: 'react',
          props: [
            { name: 'title', type: { kind: 'string', raw: 'string' }, required: true },
            { name: 'onClose', type: { kind: 'function', raw: '() => void' }, required: true },
          ],
          events: [{ name: 'onClose' }],
        },
      ],
    });

    const result = evaluateDeterministicRules({
      contract: dialogContract,
      componentUsages: [
        {
          componentName: 'Dialog',
          props: [{ name: 'title', literalValue: 'Delete project' }, { name: 'onClose' }],
        },
      ],
    });

    expect(result.diagnostics).toHaveLength(0);
    expect(result.metrics.countsByRule.missingRequiredProp).toBe(0);
  });
});

describe('Context Health Score formula', () => {
  it('returns 100 (A) for accurate, complete, and concise context files', () => {
    const health = computeContextHealthScore({
      totalDocumentedReferences: 50,
      hallucinationTrapCount: 0,
      totalContractSurfaceUnits: 20,
      coveredContractSurfaceUnits: 20,
      estimatedTokens: 2500,
    });

    expect(health.score).toBe(100);
    expect(health.grade).toBe('A');
    expect(health.subscores).toEqual({
      accuracy: 100,
      coverage: 100,
      conciseness: 100,
    });
  });

  it('decays conciseness linearly between softLimit and hardLimit', () => {
    const health = computeContextHealthScore({
      totalDocumentedReferences: 40,
      hallucinationTrapCount: 0,
      totalContractSurfaceUnits: 20,
      coveredContractSurfaceUnits: 20,
      estimatedTokens: 8000, // halfway between 4000 and 12000 => 50% conciseness
    });

    expect(health.subscores.conciseness).toBe(50);
    expect(health.score).toBe(93); // 0.5*100 + 0.35*100 + 0.15*50 = 92.5 => 93
  });

  it('aggregates suite compliance scores accurately', () => {
    const emptyUsage = evaluateDeterministicRules({ contract, componentUsages: [] });
    const perfectUsage = evaluateDeterministicRules({
      contract,
      componentUsages: [
        {
          componentName: 'acme-button',
          props: [{ name: 'variant', literalValue: 'primary' }],
        },
      ],
    });

    const t1 = computeTaskComplianceScore({ gradeResult: perfectUsage, compilationPassed: true });
    const t2 = computeTaskComplianceScore({ gradeResult: emptyUsage, compilationPassed: false });
    const suite = aggregateSuiteComplianceScore([t1, t2], 90);

    expect(suite.taskCount).toBe(2);
    expect(suite.passCount).toBe(1);
    expect(suite.passRate).toBe(50);
    expect(suite.score).toBe(60);
  });
});
