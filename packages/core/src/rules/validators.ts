import type {
  ComponentContract,
  ComponentDefinition,
  PropDefinition,
} from '../schema/component-contract.js';
import type { Diagnostic, ObservedComponentUsage, ObservedStyleDeclaration } from './types.js';

/**
 * Standard HTML / React / Web Component global attributes that should not be
 * flagged as hallucinated design system props.
 */
export const DEFAULT_ALLOWED_GLOBAL_PROPS = new Set<string>([
  'id',
  'class',
  'className',
  'style',
  'title',
  'role',
  'tabIndex',
  'tabindex',
  'hidden',
  'dir',
  'lang',
  'slot',
  'part',
  'exportparts',
  'key',
  'ref',
  'children',
  'dangerouslySetInnerHTML',
  'testId',
  'data-testid',
]);

/**
 * Standard native DOM events that are valid on any element/component even if not
 * explicitly listed in ComponentContract.events.
 */
export const DEFAULT_ALLOWED_NATIVE_EVENTS = new Set<string>([
  'click',
  'focus',
  'blur',
  'keydown',
  'keyup',
  'keypress',
  'mouseenter',
  'mouseleave',
  'pointerdown',
  'pointerup',
  'submit',
  'onClick',
  'onFocus',
  'onBlur',
  'onKeyDown',
  'onKeyUp',
  'onMouseEnter',
  'onMouseLeave',
  'onSubmit',
]);

const RAW_COLOR_REGEX = /(#[0-9a-fA-F]{3,8}\b|\brgba?\s*\([^)]+\)|\bhsla?\s*\([^)]+\))/i;
const RAW_PIXEL_REGEX = /(?<![a-zA-Z0-9_-])(\d+(?:\.\d+)?)px\b/g;

const COLOR_STYLE_PROPERTIES = new Set<string>([
  'color',
  'background',
  'background-color',
  'backgroundColor',
  'border-color',
  'borderColor',
  'outline-color',
  'outlineColor',
  'fill',
  'stroke',
]);

const SPACING_STYLE_PROPERTIES = new Set<string>([
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'gap',
  'row-gap',
  'column-gap',
  'rowGap',
  'columnGap',
  'border-radius',
  'borderRadius',
  'font-size',
  'fontSize',
]);

export interface EvaluateUsageOptions {
  /** Extra global props/attributes to allow without flagging. */
  extraAllowedGlobalProps?: Iterable<string>;
  /** Extra native DOM events to allow without flagging. */
  extraAllowedNativeEvents?: Iterable<string>;
  /** Pixel values to exempt from raw-style-bypass (defaults to 0px and 1px hairline borders). */
  exemptPixelValues?: Iterable<number>;
}

export interface DeterministicGradeInput {
  contract: ComponentContract;
  componentUsages: ObservedComponentUsage[];
  styleDeclarations?: ObservedStyleDeclaration[];
  options?: EvaluateUsageOptions;
}

export interface DeterministicGradeResult {
  diagnostics: Diagnostic[];
  metrics: {
    totalComponentUsages: number;
    recognizedComponentUsages: number;
    totalBindingsInspected: number;
    totalStyleDeclarations: number;
    countsByRule: {
      hallucinatedProp: number;
      invalidEnumValue: number;
      missingRequiredProp: number;
      invalidSlotOrEvent: number;
      rawStyleBypass: number;
    };
  };
}

function isAllowedGlobalProp(name: string, allowedSet: Set<string>): boolean {
  if (allowedSet.has(name)) return true;
  if (name.startsWith('aria-') || name.startsWith('data-')) return true;
  return false;
}

function findComponent(
  contract: ComponentContract,
  nameOrTag: string,
): ComponentDefinition | undefined {
  const lower = nameOrTag.toLowerCase();
  return contract.components.find(
    (c) =>
      c.name === nameOrTag || c.tagName?.toLowerCase() === lower || c.name.toLowerCase() === lower,
  );
}

function findProp(component: ComponentDefinition, propName: string): PropDefinition | undefined {
  return component.props.find(
    (p) =>
      p.name === propName ||
      (p.attribute !== undefined && p.attribute.toLowerCase() === propName.toLowerCase()),
  );
}

function findClosestMatch(input: string, candidates: string[]): string | undefined {
  const lower = input.toLowerCase();
  // Exact case-insensitive match or prefix/substring match first
  const direct = candidates.find(
    (c) =>
      c.toLowerCase() === lower ||
      c.toLowerCase().includes(lower) ||
      lower.includes(c.toLowerCase()),
  );
  if (direct) return direct;

  // Simple Levenshtein distance <= 2 fallback
  let best: string | undefined;
  let bestDist = 3;
  for (const candidate of candidates) {
    const dist = levenshtein(lower, candidate.toLowerCase());
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);

  for (let i = 0; i <= m; i++) dp[i * cols] = i;
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = (dp[(i - 1) * cols + j] ?? 0) + 1;
      const ins = (dp[i * cols + (j - 1)] ?? 0) + 1;
      const sub = (dp[(i - 1) * cols + (j - 1)] ?? 0) + cost;
      dp[i * cols + j] = Math.min(del, ins, sub);
    }
  }
  return dp[m * cols + n] ?? 0;
}

/**
 * Evaluates normalized component usages and style declarations against a ComponentContract
 * using the 5 canonical deterministic grading rules.
 */
export function evaluateDeterministicRules(
  input: DeterministicGradeInput,
): DeterministicGradeResult {
  const { contract, componentUsages, styleDeclarations = [], options } = input;

  const allowedGlobalProps = new Set(DEFAULT_ALLOWED_GLOBAL_PROPS);
  if (options?.extraAllowedGlobalProps) {
    for (const prop of options.extraAllowedGlobalProps) allowedGlobalProps.add(prop);
  }

  const allowedNativeEvents = new Set(DEFAULT_ALLOWED_NATIVE_EVENTS);
  if (options?.extraAllowedNativeEvents) {
    for (const ev of options.extraAllowedNativeEvents) allowedNativeEvents.add(ev);
  }

  const exemptPixels = new Set<number>(options?.exemptPixelValues ?? [0, 1]);

  const diagnostics: Diagnostic[] = [];
  const countsByRule = {
    hallucinatedProp: 0,
    invalidEnumValue: 0,
    missingRequiredProp: 0,
    invalidSlotOrEvent: 0,
    rawStyleBypass: 0,
  };

  let recognizedComponentUsages = 0;
  let totalBindingsInspected = 0;

  for (const usage of componentUsages) {
    const component = findComponent(contract, usage.componentName);
    if (!component) {
      // Unknown/native HTML elements or third-party components are ignored here.
      continue;
    }

    recognizedComponentUsages += 1;
    totalBindingsInspected += 1; // Count the component instance itself

    const declaredPropNames = component.props.flatMap((p) =>
      p.attribute && p.attribute !== p.name ? [p.name, p.attribute] : [p.name],
    );
    const providedPropCanonicalNames = new Set<string>();

    // Rules 1 & 2: hallucinated-prop and invalid-enum-value
    for (const observedProp of usage.props) {
      // Check explicit contract props first so declared props named e.g. `title` or `onClose`
      // are always counted toward required-prop satisfaction and enum validation.
      const contractProp = findProp(component, observedProp.name);

      if (!contractProp) {
        if (isAllowedGlobalProp(observedProp.name, allowedGlobalProps)) {
          continue;
        }

        // React event props (onX) declared only in component.events are valid bindings
        const matchedEvent = component.events.find((e) => e.name === observedProp.name);
        if (matchedEvent) {
          totalBindingsInspected += 1;
          continue;
        }

        if (allowedNativeEvents.has(observedProp.name)) {
          continue;
        }

        totalBindingsInspected += 1;
        countsByRule.hallucinatedProp += 1;
        const suggestion = findClosestMatch(observedProp.name, declaredPropNames);
        diagnostics.push({
          ruleId: 'behavioral/hallucinated-prop',
          severity: 'error',
          component: component.name,
          symbol: observedProp.name,
          actual: observedProp.name,
          expected: declaredPropNames,
          suggestion: suggestion
            ? `Did you mean "${suggestion}"?`
            : `Remove "${observedProp.name}" or check ${component.name}'s contract.`,
          message: `Prop "${observedProp.name}" does not exist on <${usage.componentName}>.`,
          location: observedProp.location ?? usage.location,
        });
        continue;
      }

      totalBindingsInspected += 1;
      providedPropCanonicalNames.add(contractProp.name);

      // Rule 2: invalid-enum-value
      if (
        observedProp.literalValue !== undefined &&
        (contractProp.type.kind === 'enum' || contractProp.type.kind === 'union') &&
        contractProp.type.values &&
        contractProp.type.values.length > 0
      ) {
        const allowed = contractProp.type.values;
        const isValid = allowed.some(
          (val) =>
            val === observedProp.literalValue || String(val) === String(observedProp.literalValue),
        );

        if (!isValid) {
          countsByRule.invalidEnumValue += 1;
          const allowedStrings = allowed.map(String);
          const suggestion = findClosestMatch(String(observedProp.literalValue), allowedStrings);
          diagnostics.push({
            ruleId: 'behavioral/invalid-enum-value',
            severity: 'error',
            component: component.name,
            symbol: contractProp.name,
            actual: String(observedProp.literalValue),
            expected: allowedStrings,
            suggestion: suggestion
              ? `Use "${suggestion}" (allowed: ${allowedStrings.join(', ')}).`
              : `Allowed values: ${allowedStrings.join(', ')}.`,
            message: `Invalid value "${String(observedProp.literalValue)}" for prop "${contractProp.name}" on <${usage.componentName}>. Allowed: ${allowedStrings.join(', ')}.`,
            location: observedProp.location ?? usage.location,
          });
        }
      }
    }

    // Rule 3: missing-required-prop
    for (const reqProp of component.props) {
      if (!reqProp.required) continue;
      totalBindingsInspected += 1;
      if (!providedPropCanonicalNames.has(reqProp.name)) {
        countsByRule.missingRequiredProp += 1;
        diagnostics.push({
          ruleId: 'behavioral/missing-required-prop',
          severity: 'error',
          component: component.name,
          symbol: reqProp.name,
          expected: [reqProp.name],
          suggestion: `Provide required prop "${reqProp.name}" (${reqProp.type.raw}).`,
          message: `Missing required prop "${reqProp.name}" on <${usage.componentName}>.`,
          location: usage.location,
        });
      }
    }

    // Rule 4a: invalid named slots
    const declaredSlotNames = component.slots.map((s) => s.name);
    for (const observedSlot of usage.slots ?? []) {
      totalBindingsInspected += 1;
      const isDeclared = component.slots.some((s) => s.name === observedSlot.name);
      if (!isDeclared) {
        countsByRule.invalidSlotOrEvent += 1;
        const nonEmptySlots = declaredSlotNames.filter((s) => s.length > 0);
        const suggestion = findClosestMatch(observedSlot.name, nonEmptySlots);
        diagnostics.push({
          ruleId: 'behavioral/invalid-slot-or-event',
          severity: 'error',
          component: component.name,
          symbol: `slot:${observedSlot.name}`,
          actual: observedSlot.name,
          expected: nonEmptySlots,
          suggestion: suggestion
            ? `Did you mean slot="${suggestion}"?`
            : nonEmptySlots.length > 0
              ? `Valid named slots: ${nonEmptySlots.join(', ')}.`
              : `${component.name} does not declare any named slots.`,
          message: `Slot "${observedSlot.name}" is not declared on <${usage.componentName}>.`,
          location: observedSlot.location ?? usage.location,
        });
      }
    }

    // Rule 4b: invalid events
    const declaredEventNames = component.events.map((e) => e.name);
    for (const observedEvent of usage.events ?? []) {
      if (allowedNativeEvents.has(observedEvent.name)) {
        continue;
      }
      totalBindingsInspected += 1;
      const isDeclared = component.events.some((e) => e.name === observedEvent.name);
      if (!isDeclared) {
        countsByRule.invalidSlotOrEvent += 1;
        const suggestion = findClosestMatch(observedEvent.name, declaredEventNames);
        diagnostics.push({
          ruleId: 'behavioral/invalid-slot-or-event',
          severity: 'error',
          component: component.name,
          symbol: `event:${observedEvent.name}`,
          actual: observedEvent.name,
          expected: declaredEventNames,
          suggestion: suggestion
            ? `Did you mean event "${suggestion}"?`
            : declaredEventNames.length > 0
              ? `Declared events: ${declaredEventNames.join(', ')}.`
              : `${component.name} does not declare custom events.`,
          message: `Event "${observedEvent.name}" is not declared on <${usage.componentName}>.`,
          location: observedEvent.location ?? usage.location,
        });
      }
    }
  }

  // Rule 5: raw-style-bypass (only triggers for categories that actually have tokens in contract)
  const hasColorTokens = contract.tokens.some((t) => t.category === 'color');
  const hasSpacingOrRadiusTokens = contract.tokens.some(
    (t) => t.category === 'spacing' || t.category === 'radius' || t.category === 'typography',
  );

  for (const decl of styleDeclarations) {
    const trimmedValue = decl.value.trim();
    // Already using a CSS custom property token
    if (trimmedValue.includes('var(--')) {
      continue;
    }

    if (hasColorTokens && COLOR_STYLE_PROPERTIES.has(decl.property)) {
      const colorMatch = trimmedValue.match(RAW_COLOR_REGEX);
      if (colorMatch) {
        countsByRule.rawStyleBypass += 1;
        diagnostics.push({
          ruleId: 'behavioral/raw-style-bypass',
          severity: 'warning',
          symbol: decl.property,
          actual: colorMatch[0],
          suggestion: 'Replace raw color value with a design system color token (e.g. var(--...)).',
          message: `Raw color literal "${colorMatch[0]}" in "${decl.property}" bypasses design system color tokens.`,
          location: decl.location,
        });
        continue;
      }
    }

    if (hasSpacingOrRadiusTokens && SPACING_STYLE_PROPERTIES.has(decl.property)) {
      const pixelMatches = [...trimmedValue.matchAll(RAW_PIXEL_REGEX)];
      const offendingPixel = pixelMatches.find((m) => {
        const numeric = Number.parseFloat(m[1] ?? '0');
        return !exemptPixels.has(numeric);
      });

      if (offendingPixel) {
        countsByRule.rawStyleBypass += 1;
        diagnostics.push({
          ruleId: 'behavioral/raw-style-bypass',
          severity: 'warning',
          symbol: decl.property,
          actual: offendingPixel[0],
          suggestion: 'Replace raw pixel value with a spacing, radius, or typography token.',
          message: `Raw pixel literal "${offendingPixel[0]}" in "${decl.property}" bypasses design system tokens.`,
          location: decl.location,
        });
      }
    }
  }

  return {
    diagnostics,
    metrics: {
      totalComponentUsages: componentUsages.length,
      recognizedComponentUsages,
      totalBindingsInspected,
      totalStyleDeclarations: styleDeclarations.length,
      countsByRule,
    },
  };
}
