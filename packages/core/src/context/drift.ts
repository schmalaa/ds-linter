import type { Diagnostic } from '../rules/types.js';
import type {
  ComponentContract,
  ComponentDefinition,
  DesignToken,
  PropDefinition,
} from '../schema/component-contract.js';
import {
  type ContextHealthBreakdown,
  DEFAULT_TOKEN_BUDGET,
  computeContextHealthScore,
} from '../scoring/health-score.js';
import { type ParsedContextFile, parseContextFile } from './parser.js';

/**
 * Pluggable code-example validator callback so `@ds-linter/cli` can wire
 * `@ds-linter/eval`'s `gradeCode` into `checkContextDrift` without introducing
 * a circular dependency between `@ds-linter/core` and `@ds-linter/eval`.
 */
export type CodeExampleValidator = (input: {
  contract: ComponentContract;
  code: string;
  language?: 'tsx' | 'html' | 'auto';
  fileName?: string;
}) => { diagnostics: Diagnostic[] };

export interface CheckContextDriftInput {
  contract: ComponentContract;
  files: Array<{ path: string; content: string }>;
  tokenBudget?: { softLimit?: number; hardLimit?: number };
  validateCodeExample?: CodeExampleValidator;
}

export interface DriftCheckResult {
  diagnostics: Diagnostic[];
  health: ContextHealthBreakdown;
  parsedFiles: ParsedContextFile[];
  summary: {
    fileCount: number;
    errorCount: number;
    warningCount: number;
    estimatedTokens: number;
    hallucinationTraps: number;
    blindSpots: number;
    invalidCodeExamples: number;
    contextBloatWarnings: number;
  };
}

const VALIDATABLE_FENCE_LANGUAGES = new Set<string>(['tsx', 'jsx', 'ts', 'html', 'css']);

const SAFE_GLOBAL_DOC_PROPS = new Set<string>([
  'children',
  'className',
  'class',
  'style',
  'key',
  'ref',
]);

function mapFenceLanguage(lang: string): 'tsx' | 'html' | 'auto' {
  if (lang === 'tsx' || lang === 'jsx' || lang === 'ts') return 'tsx';
  if (lang === 'html') return 'html';
  return 'auto';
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
  const lower = propName.toLowerCase();
  return component.props.find(
    (p) =>
      p.name === propName || (p.attribute !== undefined && p.attribute.toLowerCase() === lower),
  );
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

function findClosestMatch(input: string, candidates: string[]): string | undefined {
  if (candidates.length === 0) return undefined;
  const lower = input.toLowerCase();

  const direct = candidates.find(
    (c) =>
      c.toLowerCase() === lower ||
      c.toLowerCase().includes(lower) ||
      lower.includes(c.toLowerCase()),
  );
  if (direct) return direct;

  let best: string | undefined;
  let bestDist = Math.min(4, Math.max(2, Math.floor(input.length / 2)));
  for (const candidate of candidates) {
    const dist = levenshtein(lower, candidate.toLowerCase());
    if (dist <= bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function codeFenceMentionsComponent(code: string, component: ComponentDefinition): boolean {
  const names = [component.name];
  if (component.tagName && component.tagName !== component.name) {
    names.push(component.tagName);
  }
  for (const name of names) {
    const tagRegex = new RegExp(`<${escapeRegExp(name)}(?=[\\s/>])`, 'i');
    if (tagRegex.test(code)) return true;
  }
  return false;
}

function codeFenceUsesComponentProp(
  code: string,
  component: ComponentDefinition,
  prop: PropDefinition,
): boolean {
  const tagNames = [component.name];
  if (component.tagName && component.tagName !== component.name) {
    tagNames.push(component.tagName);
  }
  const propNames = [prop.name];
  if (prop.attribute && prop.attribute !== prop.name) {
    propNames.push(prop.attribute);
  }

  for (const tag of tagNames) {
    const openTagRegex = new RegExp(`<${escapeRegExp(tag)}\\b([^>]*)>`, 'gi');
    for (const match of code.matchAll(openTagRegex)) {
      const attrs = match[1] ?? '';
      for (const propName of propNames) {
        const attrRegex = new RegExp(
          `(?<![a-zA-Z0-9_-])${escapeRegExp(propName)}(?=\\s*=|[\\s/>]|$)`,
          'i',
        );
        if (attrRegex.test(attrs)) {
          return true;
        }
      }
    }
  }
  return false;
}

function formatDeprecationMessage(symbolLabel: string, deprecated: boolean | string): string {
  if (typeof deprecated === 'string' && deprecated.trim().length > 0) {
    return `${symbolLabel} is deprecated (${deprecated}) but documented without noting deprecation.`;
  }
  return `${symbolLabel} is deprecated in the contract but documented without noting deprecation.`;
}

/**
 * Runs all 4 static drift rules (`drift/hallucination-trap`, `drift/blind-spot`,
 * `drift/invalid-code-example`, `drift/context-bloat`) against one or more parsed
 * agent context files and computes the canonical 0-100 Context Health Score.
 */
export function checkContextDrift(input: CheckContextDriftInput): DriftCheckResult {
  const { contract, files, tokenBudget, validateCodeExample } = input;

  const parsedFiles = files.map((f) => parseContextFile(f.path, f.content));
  const diagnostics: Diagnostic[] = [];

  // Build contract lookup tables for tokens and CSS custom properties
  const knownCssVars = new Set<string>();
  const tokenByCssVar = new Map<string, DesignToken>();
  const tokenByName = new Map<string, DesignToken>();

  for (const token of contract.tokens) {
    tokenByName.set(token.name, token);
    if (token.cssVariable) {
      knownCssVars.add(token.cssVariable);
      tokenByCssVar.set(token.cssVariable, token);
    }
  }
  for (const component of contract.components) {
    for (const cssProp of component.cssProperties) {
      knownCssVars.add(cssProp.name);
    }
  }

  const allKnownCssVarList = [...knownCssVars];
  const allKnownTokenNames = contract.tokens.map((t) => t.name);

  // Tracking coverage & accuracy counters
  const documentedComponents = new Set<string>();
  const documentedPropsByComponent = new Map<string, Set<string>>();
  const markPropDocumented = (componentName: string, propName: string): void => {
    let set = documentedPropsByComponent.get(componentName);
    if (!set) {
      set = new Set<string>();
      documentedPropsByComponent.set(componentName, set);
    }
    set.add(propName);
  };

  // Track deprecated components across mentions so a single deprecation note on a heading
  // satisfies subsequent inline mentions in the same file.
  const deprecatedComponentMentions = new Map<
    string,
    {
      component: ComponentDefinition;
      noted: boolean;
      firstLocation: { file: string; line: number };
    }
  >();

  let totalDocumentedReferences = 0;
  let hallucinationTrapCount = 0;

  for (const parsed of parsedFiles) {
    // Also honor mentionedComponentNames directly
    for (const mentioned of parsed.mentionedComponentNames) {
      const comp = findComponent(contract, mentioned);
      if (comp) {
        documentedComponents.add(comp.name);
      }
    }

    for (const sym of parsed.symbols) {
      // 1. Component symbols
      if (sym.kind === 'component') {
        const component = findComponent(contract, sym.name);
        if (!component) {
          continue;
        }

        totalDocumentedReferences += 1;
        documentedComponents.add(component.name);

        if (component.deprecated) {
          const existing = deprecatedComponentMentions.get(component.name);
          if (!existing) {
            deprecatedComponentMentions.set(component.name, {
              component,
              noted: sym.deprecatedNoted === true,
              firstLocation: { file: sym.file, line: sym.line },
            });
          } else if (sym.deprecatedNoted === true) {
            existing.noted = true;
          }
        }
        continue;
      }

      // 2. Props under a known component heading
      if (sym.kind === 'prop') {
        if (!sym.componentContext) continue;
        const component = findComponent(contract, sym.componentContext);
        if (!component) continue;

        const contractProp = findProp(component, sym.name);
        if (!contractProp) {
          // Allow standard React/HTML globals or React callback events declared in component.events
          if (
            SAFE_GLOBAL_DOC_PROPS.has(sym.name) ||
            sym.name.startsWith('aria-') ||
            sym.name.startsWith('data-')
          ) {
            continue;
          }
          const matchingEvent = component.events.find((e) => e.name === sym.name);
          if (matchingEvent) {
            totalDocumentedReferences += 1;
            continue;
          }

          totalDocumentedReferences += 1;
          hallucinationTrapCount += 1;
          const declaredProps = component.props.flatMap((p) =>
            p.attribute && p.attribute !== p.name ? [p.name, p.attribute] : [p.name],
          );
          const closest = findClosestMatch(sym.name, declaredProps);
          diagnostics.push({
            ruleId: 'drift/hallucination-trap',
            severity: 'error',
            component: component.name,
            symbol: sym.name,
            actual: sym.name,
            expected: declaredProps,
            suggestion: closest
              ? `Did you mean "${closest}"?`
              : `Remove "${sym.name}" from ${component.name} docs; it does not exist in ComponentContract.`,
            message: `Documented prop "${sym.name}" does not exist on component "${component.name}".`,
            location: { file: sym.file, line: sym.line },
          });
          continue;
        }

        totalDocumentedReferences += 1;
        markPropDocumented(component.name, contractProp.name);

        if (contractProp.deprecated && !sym.deprecatedNoted) {
          diagnostics.push({
            ruleId: 'drift/hallucination-trap',
            severity: 'warning',
            component: component.name,
            symbol: contractProp.name,
            actual: sym.name,
            suggestion:
              typeof contractProp.deprecated === 'string'
                ? `Mark "${contractProp.name}" as deprecated (${contractProp.deprecated}) or remove it from context.`
                : `Mark "${contractProp.name}" as deprecated or remove it from context.`,
            message: formatDeprecationMessage(
              `Prop "${contractProp.name}" on "${component.name}"`,
              contractProp.deprecated,
            ),
            location: { file: sym.file, line: sym.line },
          });
        }
        continue;
      }

      // 3. Slots under a known component heading
      if (sym.kind === 'slot') {
        if (!sym.componentContext) continue;
        const component = findComponent(contract, sym.componentContext);
        if (!component) continue;

        totalDocumentedReferences += 1;
        const slotExists = component.slots.some(
          (s) =>
            s.name === sym.name ||
            (sym.name === '' && s.name === 'default') ||
            (sym.name === 'default' && s.name === ''),
        );

        if (!slotExists) {
          hallucinationTrapCount += 1;
          const declaredSlots = component.slots.map((s) => (s.name === '' ? '(default)' : s.name));
          const closest = findClosestMatch(
            sym.name === '' ? 'default' : sym.name,
            component.slots.map((s) => s.name).filter((s) => s.length > 0),
          );
          const displaySlot = sym.name === '' ? '(default)' : sym.name;
          diagnostics.push({
            ruleId: 'drift/hallucination-trap',
            severity: 'error',
            component: component.name,
            symbol: `slot:${displaySlot}`,
            actual: displaySlot,
            expected: declaredSlots,
            suggestion: closest
              ? `Did you mean slot "${closest}"?`
              : declaredSlots.length > 0
                ? `Declared slots: ${declaredSlots.join(', ')}.`
                : `Component "${component.name}" does not declare any slots.`,
            message: `Documented slot "${displaySlot}" does not exist on component "${component.name}".`,
            location: { file: sym.file, line: sym.line },
          });
        }
        continue;
      }

      // 4. Events under a known component heading
      if (sym.kind === 'event') {
        if (!sym.componentContext) continue;
        const component = findComponent(contract, sym.componentContext);
        if (!component) continue;

        totalDocumentedReferences += 1;
        const contractEvent = component.events.find((e) => e.name === sym.name);
        if (!contractEvent) {
          // Also allow React callback props declared in component.props
          const matchingCallbackProp = findProp(component, sym.name);
          if (matchingCallbackProp) {
            markPropDocumented(component.name, matchingCallbackProp.name);
            continue;
          }

          hallucinationTrapCount += 1;
          const declaredEvents = component.events.map((e) => e.name);
          const closest = findClosestMatch(sym.name, declaredEvents);
          diagnostics.push({
            ruleId: 'drift/hallucination-trap',
            severity: 'error',
            component: component.name,
            symbol: `event:${sym.name}`,
            actual: sym.name,
            expected: declaredEvents,
            suggestion: closest
              ? `Did you mean event "${closest}"?`
              : declaredEvents.length > 0
                ? `Declared events: ${declaredEvents.join(', ')}.`
                : `Component "${component.name}" does not declare any custom events.`,
            message: `Documented event "${sym.name}" does not exist on component "${component.name}".`,
            location: { file: sym.file, line: sym.line },
          });
          continue;
        }

        if (contractEvent.deprecated && !sym.deprecatedNoted) {
          diagnostics.push({
            ruleId: 'drift/hallucination-trap',
            severity: 'warning',
            component: component.name,
            symbol: `event:${contractEvent.name}`,
            actual: sym.name,
            suggestion:
              typeof contractEvent.deprecated === 'string'
                ? `Mark event "${contractEvent.name}" as deprecated (${contractEvent.deprecated}) or remove it.`
                : `Mark event "${contractEvent.name}" as deprecated or remove it.`,
            message: formatDeprecationMessage(
              `Event "${contractEvent.name}" on "${component.name}"`,
              contractEvent.deprecated,
            ),
            location: { file: sym.file, line: sym.line },
          });
        }
        continue;
      }

      // 5. CSS custom properties (`--...`) & Design Tokens
      if (sym.kind === 'token' || sym.kind === 'cssProperty') {
        if (sym.name.startsWith('--')) {
          // Only check `--` variables when contract defines tokens with cssVariable or cssProperties
          if (knownCssVars.size === 0) {
            continue;
          }

          totalDocumentedReferences += 1;
          if (!knownCssVars.has(sym.name)) {
            hallucinationTrapCount += 1;
            const closest = findClosestMatch(sym.name, allKnownCssVarList);
            diagnostics.push({
              ruleId: 'drift/hallucination-trap',
              severity: 'error',
              ...(sym.componentContext ? { component: sym.componentContext } : {}),
              symbol: sym.name,
              actual: sym.name,
              expected: allKnownCssVarList,
              suggestion: closest
                ? `Did you mean "${closest}"?`
                : `Remove "${sym.name}" or add it to the design system token/CSS property contract.`,
              message: `Documented CSS variable "${sym.name}" does not exist in contract tokens or component CSS properties.`,
              location: { file: sym.file, line: sym.line },
            });
            continue;
          }

          const matchedToken = tokenByCssVar.get(sym.name);
          if (matchedToken?.deprecated && !sym.deprecatedNoted) {
            diagnostics.push({
              ruleId: 'drift/hallucination-trap',
              severity: 'warning',
              symbol: sym.name,
              actual: sym.name,
              suggestion:
                typeof matchedToken.deprecated === 'string'
                  ? `Mark token "${sym.name}" as deprecated (${matchedToken.deprecated}) or replace it.`
                  : `Mark token "${sym.name}" as deprecated or replace it.`,
              message: formatDeprecationMessage(`Token "${sym.name}"`, matchedToken.deprecated),
              location: { file: sym.file, line: sym.line },
            });
          }
        } else if (sym.kind === 'token' && contract.tokens.length > 0) {
          totalDocumentedReferences += 1;
          const matchedToken = tokenByName.get(sym.name);
          if (!matchedToken) {
            hallucinationTrapCount += 1;
            const closest = findClosestMatch(sym.name, allKnownTokenNames);
            diagnostics.push({
              ruleId: 'drift/hallucination-trap',
              severity: 'error',
              symbol: sym.name,
              actual: sym.name,
              expected: allKnownTokenNames,
              suggestion: closest
                ? `Did you mean "${closest}"?`
                : `Remove "${sym.name}" or add it to the design system token contract.`,
              message: `Documented token "${sym.name}" does not exist in the contract.`,
              location: { file: sym.file, line: sym.line },
            });
          } else if (matchedToken.deprecated && !sym.deprecatedNoted) {
            diagnostics.push({
              ruleId: 'drift/hallucination-trap',
              severity: 'warning',
              symbol: sym.name,
              actual: sym.name,
              suggestion:
                typeof matchedToken.deprecated === 'string'
                  ? `Mark token "${sym.name}" as deprecated (${matchedToken.deprecated}) or replace it.`
                  : `Mark token "${sym.name}" as deprecated or replace it.`,
              message: formatDeprecationMessage(`Token "${sym.name}"`, matchedToken.deprecated),
              location: { file: sym.file, line: sym.line },
            });
          }
        }
      }
    }

    // 6. Inspect fenced code examples (Rule 3: drift/invalid-code-example + coverage check)
    for (const fence of parsed.codeFences) {
      if (!VALIDATABLE_FENCE_LANGUAGES.has(fence.language)) {
        continue;
      }

      // Check which components and required props appear in code examples for coverage
      for (const component of contract.components) {
        if (codeFenceMentionsComponent(fence.content, component)) {
          documentedComponents.add(component.name);
          for (const prop of component.props) {
            if (prop.required && codeFenceUsesComponentProp(fence.content, component, prop)) {
              markPropDocumented(component.name, prop.name);
            }
          }
        }
      }

      if (!validateCodeExample) {
        continue;
      }

      totalDocumentedReferences += 1;
      const result = validateCodeExample({
        contract,
        code: fence.content,
        language: mapFenceLanguage(fence.language),
        fileName: fence.file,
      });

      for (const diag of result.diagnostics) {
        if (diag.severity !== 'error' && diag.severity !== 'warning') {
          continue;
        }
        const relativeLine = diag.location?.line ?? 1;
        const adjustedLine = fence.startLine + Math.max(0, relativeLine - 1);
        const severity = diag.severity === 'warning' ? 'warning' : 'error';

        if (severity === 'error') {
          hallucinationTrapCount += 1;
        }

        diagnostics.push({
          ruleId: 'drift/invalid-code-example',
          severity,
          message: `[${diag.ruleId}] ${diag.message}`,
          ...(diag.component !== undefined ? { component: diag.component } : {}),
          ...(diag.symbol !== undefined ? { symbol: diag.symbol } : {}),
          ...(diag.expected !== undefined ? { expected: diag.expected } : {}),
          ...(diag.actual !== undefined ? { actual: diag.actual } : {}),
          suggestion: diag.suggestion
            ? `[${diag.ruleId}] ${diag.suggestion}`
            : `Fix ${diag.ruleId} violation in this code example.`,
          location: {
            file: fence.file,
            line: adjustedLine,
            ...(diag.location?.column !== undefined ? { column: diag.location.column } : {}),
          },
        });
      }
    }
  }

  // Emit warnings for deprecated components that were never marked deprecated
  for (const entry of deprecatedComponentMentions.values()) {
    if (!entry.noted && entry.component.deprecated) {
      diagnostics.push({
        ruleId: 'drift/hallucination-trap',
        severity: 'warning',
        component: entry.component.name,
        symbol: entry.component.tagName ?? entry.component.name,
        actual: entry.component.tagName ?? entry.component.name,
        suggestion:
          typeof entry.component.deprecated === 'string'
            ? `Mark "${entry.component.name}" as deprecated (${entry.component.deprecated}) or remove it from context.`
            : `Mark "${entry.component.name}" as deprecated or remove it from context.`,
        message: formatDeprecationMessage(
          `Component "${entry.component.name}"`,
          entry.component.deprecated,
        ),
        location: entry.firstLocation,
      });
    }
  }

  // Rule 2: drift/blind-spot & surface coverage accounting
  let totalContractSurfaceUnits = 0;
  let coveredContractSurfaceUnits = 0;

  for (const component of contract.components) {
    if (component.deprecated) {
      continue;
    }

    const requiredProps = component.props.filter((p) => p.required);
    totalContractSurfaceUnits += 1 + requiredProps.length;

    const isDocumented = documentedComponents.has(component.name);
    if (!isDocumented) {
      const displayName = component.tagName ?? component.name;
      diagnostics.push({
        ruleId: 'drift/blind-spot',
        severity: 'warning',
        component: component.name,
        symbol: displayName,
        expected: [displayName],
        suggestion: `Document <${displayName}> and its public API in AGENTS.md.`,
        message: `Component "${component.name}" exists in ComponentContract but is not documented in any context file.`,
      });
      continue;
    }

    coveredContractSurfaceUnits += 1;

    const documentedProps = documentedPropsByComponent.get(component.name);
    for (const reqProp of requiredProps) {
      if (documentedProps?.has(reqProp.name)) {
        coveredContractSurfaceUnits += 1;
      } else {
        diagnostics.push({
          ruleId: 'drift/blind-spot',
          severity: 'warning',
          component: component.name,
          symbol: reqProp.name,
          expected: [reqProp.name],
          suggestion: `Document required prop "${reqProp.name}" (${reqProp.type.raw}) under ${component.name}.`,
          message: `Required prop "${reqProp.name}" on "${component.name}" is not documented in context files.`,
        });
      }
    }
  }

  // Rule 4: drift/context-bloat
  const estimatedTokens = parsedFiles.reduce((sum, f) => sum + f.estimatedTokens, 0);
  const softLimit = tokenBudget?.softLimit ?? DEFAULT_TOKEN_BUDGET.softLimit;
  const hardLimit = Math.max(
    softLimit + 1,
    tokenBudget?.hardLimit ?? DEFAULT_TOKEN_BUDGET.hardLimit,
  );

  if (estimatedTokens > hardLimit) {
    diagnostics.push({
      ruleId: 'drift/context-bloat',
      severity: 'error',
      actual: String(estimatedTokens),
      expected: [`<= ${hardLimit} tokens (soft limit: ${softLimit})`],
      suggestion:
        'Split detailed per-component docs into progressive-disclosure skill files or regenerate AGENTS.md with `ds-lint compile`.',
      message: `Agent context files total ~${estimatedTokens} estimated tokens, exceeding the hard budget of ${hardLimit} tokens.`,
      ...(parsedFiles[0] ? { location: { file: parsedFiles[0].file, line: 1 } } : {}),
    });
  } else if (estimatedTokens > softLimit) {
    diagnostics.push({
      ruleId: 'drift/context-bloat',
      severity: 'warning',
      actual: String(estimatedTokens),
      expected: [`<= ${softLimit} tokens`],
      suggestion:
        'Trim verbose prose or move detailed examples into per-component skill files to stay within the recommended LLM attention budget.',
      message: `Agent context files total ~${estimatedTokens} estimated tokens, exceeding the soft budget of ${softLimit} tokens.`,
      ...(parsedFiles[0] ? { location: { file: parsedFiles[0].file, line: 1 } } : {}),
    });
  }

  const health = computeContextHealthScore({
    totalDocumentedReferences,
    hallucinationTrapCount,
    totalContractSurfaceUnits,
    coveredContractSurfaceUnits,
    estimatedTokens,
    tokenBudget,
  });

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const hallucinationTraps = diagnostics.filter(
    (d) => d.ruleId === 'drift/hallucination-trap',
  ).length;
  const blindSpots = diagnostics.filter((d) => d.ruleId === 'drift/blind-spot').length;
  const invalidCodeExamples = diagnostics.filter(
    (d) => d.ruleId === 'drift/invalid-code-example',
  ).length;
  const contextBloatWarnings = diagnostics.filter((d) => d.ruleId === 'drift/context-bloat').length;

  return {
    diagnostics,
    health,
    parsedFiles,
    summary: {
      fileCount: parsedFiles.length,
      errorCount,
      warningCount,
      estimatedTokens,
      hallucinationTraps,
      blindSpots,
      invalidCodeExamples,
      contextBloatWarnings,
    },
  };
}
