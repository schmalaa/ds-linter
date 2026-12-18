import type { BehavioralRuleId, DriftRuleId, RuleDefinition, RuleId } from './types.js';

/**
 * The 5 canonical deterministic grading rules used to evaluate generated UI code
 * (plus `behavioral/typecheck-error` for TypeScript compiler failures).
 */
export const BEHAVIORAL_RULES: Record<BehavioralRuleId, RuleDefinition> = {
  'behavioral/hallucinated-prop': {
    id: 'behavioral/hallucinated-prop',
    category: 'behavioral',
    name: 'Hallucinated Prop or Attribute',
    description:
      'Flags any prop or HTML attribute used on a design system component that does not exist in its ComponentContract.',
    defaultSeverity: 'error',
  },
  'behavioral/invalid-enum-value': {
    id: 'behavioral/invalid-enum-value',
    category: 'behavioral',
    name: 'Invalid Enum or Union Value',
    description:
      'Flags literal prop/attribute values that fall outside the allowed enum or union literals defined in ComponentContract.',
    defaultSeverity: 'error',
  },
  'behavioral/missing-required-prop': {
    id: 'behavioral/missing-required-prop',
    category: 'behavioral',
    name: 'Missing Required Prop',
    description:
      'Flags component instances rendered without one or more required props declared in ComponentContract.',
    defaultSeverity: 'error',
  },
  'behavioral/invalid-slot-or-event': {
    id: 'behavioral/invalid-slot-or-event',
    category: 'behavioral',
    name: 'Invalid Slot or Event',
    description:
      'Flags named slot assignments or custom event bindings that are not declared on the target component.',
    defaultSeverity: 'error',
  },
  'behavioral/raw-style-bypass': {
    id: 'behavioral/raw-style-bypass',
    category: 'behavioral',
    name: 'Raw Style Bypassing Design Tokens',
    description:
      'Flags hardcoded color literals (hex/rgb/hsl) or arbitrary pixel values when matching design tokens exist in the contract.',
    defaultSeverity: 'warning',
  },
  'behavioral/typecheck-error': {
    id: 'behavioral/typecheck-error',
    category: 'behavioral',
    name: 'TypeScript Compilation Error',
    description: 'Flags generated TypeScript/TSX code that fails deterministic `tsc` typechecking.',
    defaultSeverity: 'error',
  },
};

/**
 * Static code-to-context drift rules used by `ds-lint check`.
 */
export const DRIFT_RULES: Record<DriftRuleId, RuleDefinition> = {
  'drift/hallucination-trap': {
    id: 'drift/hallucination-trap',
    category: 'drift',
    name: 'Hallucination Trap',
    description:
      'Flags components, props, slots, events, or tokens documented in AGENTS.md / DESIGN.md that no longer exist in source code.',
    defaultSeverity: 'error',
  },
  'drift/blind-spot': {
    id: 'drift/blind-spot',
    category: 'drift',
    name: 'Documentation Blind Spot',
    description:
      'Flags public components or required props present in code that are undocumented in agent context files.',
    defaultSeverity: 'warning',
  },
  'drift/invalid-code-example': {
    id: 'drift/invalid-code-example',
    category: 'drift',
    name: 'Invalid Code Example in Context',
    description:
      'Flags fenced code blocks in AGENTS.md / DESIGN.md that violate one or more deterministic grading rules.',
    defaultSeverity: 'error',
  },
  'drift/context-bloat': {
    id: 'drift/context-bloat',
    category: 'drift',
    name: 'Context Token Bloat',
    description:
      'Flags agent instruction files that exceed recommended LLM attention token budgets.',
    defaultSeverity: 'warning',
  },
};

export const ALL_RULES: Record<RuleId, RuleDefinition> = {
  ...BEHAVIORAL_RULES,
  ...DRIFT_RULES,
};

export const CORE_FIVE_GRADING_RULE_IDS: readonly BehavioralRuleId[] = [
  'behavioral/hallucinated-prop',
  'behavioral/invalid-enum-value',
  'behavioral/missing-required-prop',
  'behavioral/invalid-slot-or-event',
  'behavioral/raw-style-bypass',
] as const;

export function getRuleDefinition(ruleId: RuleId): RuleDefinition {
  return ALL_RULES[ruleId];
}
