export type Severity = 'error' | 'warning' | 'info';

export type BehavioralRuleId =
  | 'behavioral/hallucinated-prop'
  | 'behavioral/invalid-enum-value'
  | 'behavioral/missing-required-prop'
  | 'behavioral/invalid-slot-or-event'
  | 'behavioral/raw-style-bypass'
  | 'behavioral/typecheck-error';

export type DriftRuleId =
  | 'drift/hallucination-trap'
  | 'drift/blind-spot'
  | 'drift/invalid-code-example'
  | 'drift/context-bloat';

export type RuleId = BehavioralRuleId | DriftRuleId;

export type RuleCategory = 'behavioral' | 'drift';

export interface RuleDefinition {
  id: RuleId;
  category: RuleCategory;
  name: string;
  description: string;
  defaultSeverity: Severity;
}

export interface SourceLocation {
  file?: string;
  line?: number;
  column?: number;
}

export interface Diagnostic {
  ruleId: RuleId;
  severity: Severity;
  message: string;
  component?: string;
  symbol?: string;
  expected?: string[];
  actual?: string;
  suggestion?: string;
  location?: SourceLocation;
}

/**
 * Normalized representation of a single prop/attribute passed to a component
 * in generated code or a Markdown code example.
 */
export interface ObservedPropUsage {
  name: string;
  /** Raw literal value if statically resolvable; undefined for dynamic expressions. */
  literalValue?: string | number | boolean;
  /** True when the prop was passed as an HTML attribute (kebab-case or lowercase). */
  isAttribute?: boolean;
  location?: SourceLocation;
}

/**
 * Normalized representation of a rendered component instance extracted from AST/HTML.
 */
export interface ObservedComponentUsage {
  /** Component name (e.g. "Button") or custom element tag (e.g. "sl-button"). */
  componentName: string;
  props: ObservedPropUsage[];
  /** Named slots referenced by child elements (e.g. slot="prefix"). */
  slots?: Array<{ name: string; location?: SourceLocation }>;
  /** Component event listeners bound on this element (e.g. "sl-change", "onClick"). */
  events?: Array<{ name: string; location?: SourceLocation }>;
  location?: SourceLocation;
}

/**
 * Normalized representation of a style declaration (inline style or CSS rule)
 * extracted from generated code or a Markdown code example.
 */
export interface ObservedStyleDeclaration {
  property: string;
  value: string;
  location?: SourceLocation;
}
