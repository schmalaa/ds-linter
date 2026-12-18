import {
  type ComponentContract,
  type ComponentDefinition,
  type Diagnostic,
  MANAGED_BLOCK_END,
  type PropDefinition,
  applyCompiledMarkdown,
  compileContractToMarkdown,
} from '@ds-linter/core';

export interface SuggestedAgentsPatch {
  targetFile: string;
  action: 'created' | 'updated-managed-block' | 'appended';
  hasChanges: boolean;
  updatedContent: string;
  unifiedDiff: string;
  guardrailNotes: string[];
}

export interface GenerateAgentsPatchInput {
  contract: ComponentContract;
  existingAgentsMd?: string;
  behavioralDiagnostics?: readonly Diagnostic[];
  driftDiagnostics?: readonly Diagnostic[];
  targetFile?: string;
  includeTokens?: boolean;
  includeCssParts?: boolean;
}

const PROP_SYNONYM_CANDIDATES: Record<string, readonly string[]> = {
  size: ['scale', 'density', 'size'],
  scale: ['size', 'density'],
  color: ['variant', 'appearance', 'intent', 'tone', 'treatment'],
  kind: ['variant', 'appearance', 'emphasis'],
  appearance: ['variant', 'emphasis', 'treatment'],
  variant: ['appearance', 'emphasis', 'treatment', 'kind'],
  intent: ['variant', 'tone', 'status'],
  tone: ['variant', 'intent', 'status'],
  disabled: ['isDisabled', 'disabled'],
  isdisabled: ['disabled'],
  loading: ['pending', 'isLoading', 'busy'],
  isloading: ['loading', 'pending'],
  readonly: ['isReadOnly', 'readOnly'],
  isreadonly: ['readOnly', 'readonly'],
  required: ['isRequired', 'required'],
  isrequired: ['required'],
  open: ['isOpen', 'opened', 'open'],
  isopen: ['open', 'opened'],
};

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

function normalizeTargetFile(targetFile: string | undefined): string {
  const cleaned = (targetFile ?? 'AGENTS.md')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '');
  return cleaned.length > 0 ? cleaned : 'AGENTS.md';
}

function findComponent(
  contract: ComponentContract,
  nameOrTag: string | undefined,
): ComponentDefinition | undefined {
  if (!nameOrTag) return undefined;
  const lower = nameOrTag.toLowerCase();
  return contract.components.find(
    (c) =>
      c.name === nameOrTag || c.tagName?.toLowerCase() === lower || c.name.toLowerCase() === lower,
  );
}

function findProp(
  component: ComponentDefinition | undefined,
  propName: string | undefined,
): PropDefinition | undefined {
  if (!component || !propName) return undefined;
  const lower = propName.toLowerCase();
  return component.props.find(
    (p) =>
      p.name === propName || (p.attribute !== undefined && p.attribute.toLowerCase() === lower),
  );
}

function formatComponentRef(
  component: ComponentDefinition | undefined,
  fallbackName: string | undefined,
): string | undefined {
  if (component?.tagName) return `\`<${component.tagName}>\``;
  if (component) return `\`<${component.name}>\``;
  if (fallbackName && fallbackName.trim().length > 0) {
    const trimmed = fallbackName.trim().replace(/^<|>$/g, '');
    return `\`<${trimmed}>\``;
  }
  return undefined;
}

function formatEnumValues(values: readonly (string | number | boolean)[]): string {
  return values.map((v) => (typeof v === 'string' ? `'${v}'` : String(v))).join(' | ');
}

function formatPropWithAllowedValues(prop: PropDefinition): string {
  if (
    (prop.type.kind === 'enum' || prop.type.kind === 'union') &&
    prop.type.values &&
    prop.type.values.length > 0
  ) {
    return `\`${prop.name}\` (\`${formatEnumValues(prop.type.values)}\`)`;
  }
  return `\`${prop.name}\` (\`${prop.type.raw}\`)`;
}

function extractSuggestedIdentifier(suggestion: string | undefined): string | undefined {
  if (!suggestion) return undefined;
  const match = suggestion.match(/Did you mean ["'`]([^"'`]+)["'`]/i);
  return match?.[1];
}

function findReplacementProp(
  component: ComponentDefinition | undefined,
  badPropName: string,
  suggestion: string | undefined,
): PropDefinition | undefined {
  if (!component) return undefined;

  const suggestedName = extractSuggestedIdentifier(suggestion);
  if (suggestedName) {
    const fromSuggestion = findProp(component, suggestedName);
    if (fromSuggestion && !fromSuggestion.deprecated) {
      return fromSuggestion;
    }
  }

  const normalizedBad = badPropName.toLowerCase().split('=')[0]?.trim() ?? '';
  const synonymList = PROP_SYNONYM_CANDIDATES[normalizedBad];
  if (synonymList) {
    for (const candidate of synonymList) {
      const match = findProp(component, candidate);
      if (match && !match.deprecated) {
        return match;
      }
    }
  }

  return undefined;
}

function formatGuardrailNote(diag: Diagnostic, contract: ComponentContract): string | undefined {
  const component = findComponent(contract, diag.component);
  const compRef = formatComponentRef(component, diag.component);

  switch (diag.ruleId) {
    case 'behavioral/hallucinated-prop': {
      const badProp = diag.actual ?? diag.symbol;
      if (!badProp) return undefined;
      const replacement = findReplacementProp(component, badProp, diag.suggestion);
      const prefix = compRef ? `On ${compRef}: ` : '';

      if (replacement) {
        return `- ${prefix}do not use \`${badProp}\`; use ${formatPropWithAllowedValues(replacement)}.`;
      }

      const validProps = (
        component
          ? component.props.filter((p) => !p.deprecated).map((p) => p.name)
          : (diag.expected ?? [])
      ).slice(0, 5);

      if (validProps.length > 0) {
        const listed = validProps.map((p) => `\`${p}\``).join(', ');
        return `- ${prefix}do not use \`${badProp}\`; valid props include ${listed}.`;
      }

      return `- ${prefix}do not use undeclared prop \`${badProp}\`.`;
    }

    case 'behavioral/invalid-enum-value': {
      const propName = diag.symbol;
      const badValue = diag.actual;
      if (!propName) return undefined;
      const propDef = findProp(component, propName);
      const prefix = compRef ? `On ${compRef}: ` : '';

      const allowedFormatted =
        propDef?.type.values && propDef.type.values.length > 0
          ? formatEnumValues(propDef.type.values)
          : diag.expected && diag.expected.length > 0
            ? formatEnumValues(diag.expected)
            : undefined;

      if (badValue !== undefined && allowedFormatted) {
        return `- ${prefix}do not use \`${propName}="${badValue}"\`; use \`${propName}\` (\`${allowedFormatted}\`).`;
      }
      if (allowedFormatted) {
        return `- ${prefix}use only allowed values for \`${propName}\` (\`${allowedFormatted}\`).`;
      }
      if (badValue !== undefined) {
        return `- ${prefix}do not use invalid value \`${propName}="${badValue}"\`.`;
      }
      return undefined;
    }

    case 'behavioral/invalid-slot-or-event': {
      const prefix = compRef ? `On ${compRef}: ` : '';
      const symbol = diag.symbol ?? '';
      const isSlot = symbol.startsWith('slot:') || /\bslot\b/i.test(diag.message);
      const isEvent = symbol.startsWith('event:') || /\bevent\b/i.test(diag.message);

      if (isSlot) {
        const badSlot =
          diag.actual ?? (symbol.startsWith('slot:') ? symbol.slice('slot:'.length) : symbol);
        if (!badSlot) return undefined;
        const validSlots = (
          component
            ? component.slots.map((s) => s.name).filter((name) => name.length > 0)
            : (diag.expected ?? []).filter((name) => name.length > 0)
        ).sort((a, b) => a.localeCompare(b));

        if (validSlots.length > 0) {
          const listed = validSlots.map((s) => `\`${s}\``).join(', ');
          return `- ${prefix}do not use \`slot="${badSlot}"\`; valid named slots are ${listed}.`;
        }
        return `- ${prefix}do not use \`slot="${badSlot}"\`; this component declares no named slots.`;
      }

      if (isEvent) {
        const badEvent =
          diag.actual ?? (symbol.startsWith('event:') ? symbol.slice('event:'.length) : symbol);
        if (!badEvent) return undefined;
        const validEvents = (
          component
            ? component.events.filter((e) => !e.deprecated).map((e) => e.name)
            : (diag.expected ?? [])
        ).sort((a, b) => a.localeCompare(b));

        if (validEvents.length > 0) {
          const listed = validEvents.map((e) => `\`${e}\``).join(', ');
          return `- ${prefix}do not listen for \`${badEvent}\`; use declared events ${listed}.`;
        }
        return `- ${prefix}do not listen for undeclared event \`${badEvent}\`.`;
      }

      const badSymbol = diag.actual ?? diag.symbol;
      return badSymbol ? `- ${prefix}do not use undeclared binding \`${badSymbol}\`.` : undefined;
    }

    case 'behavioral/missing-required-prop': {
      const propName = diag.symbol ?? diag.expected?.[0];
      if (!propName) return undefined;
      const propDef = findProp(component, propName);
      const prefix = compRef ? `On ${compRef}: ` : '';
      const formatted = propDef ? formatPropWithAllowedValues(propDef) : `\`${propName}\``;
      return `- ${prefix}always provide required prop ${formatted}.`;
    }

    case 'behavioral/raw-style-bypass': {
      const styleProp = diag.symbol;
      const rawValue = diag.actual;
      const isColor = styleProp ? COLOR_STYLE_PROPERTIES.has(styleProp) : false;
      const matchingTokens = contract.tokens
        .filter((t) => {
          if (t.deprecated || !t.cssVariable) return false;
          return isColor
            ? t.category === 'color'
            : t.category === 'spacing' || t.category === 'radius' || t.category === 'typography';
        })
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 2);

      const tokenExample =
        matchingTokens.length > 0
          ? ` (e.g. ${matchingTokens.map((t) => `\`var(${t.cssVariable})\``).join(', ')})`
          : '';

      if (styleProp && rawValue) {
        return `- Do not hardcode \`${rawValue}\` in \`${styleProp}\`; use a design system CSS custom property token${tokenExample}.`;
      }
      return `- Do not hardcode raw color or pixel literals; use design system CSS custom property tokens${tokenExample}.`;
    }

    default:
      return undefined;
  }
}

function buildGuardrailNotes(
  contract: ComponentContract,
  behavioralDiagnostics: readonly Diagnostic[],
): string[] {
  const counts = new Map<string, number>();

  for (const diag of behavioralDiagnostics) {
    const note = formatGuardrailNote(diag, contract);
    if (!note) continue;
    counts.set(note, (counts.get(note) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .map(([note]) => note);
}

function injectGuardrailNotesIntoManagedBlock(
  compiledBlock: string,
  guardrailNotes: readonly string[],
): string {
  if (guardrailNotes.length === 0) {
    return compiledBlock;
  }

  const endMarkerIdx = compiledBlock.lastIndexOf(MANAGED_BLOCK_END);
  if (endMarkerIdx === -1) {
    return compiledBlock;
  }

  const beforeEnd = compiledBlock.slice(0, endMarkerIdx).trimEnd();
  const afterEnd = compiledBlock.slice(endMarkerIdx);
  const guardrailSection = ['', '## Hallucination Guardrails', '', ...guardrailNotes, ''].join(
    '\n',
  );

  return `${beforeEnd}\n${guardrailSection}${afterEnd}`;
}

type DiffOpKind = 'equal' | 'delete' | 'insert';

interface DiffOp {
  kind: DiffOpKind;
  line: string;
  oldPos: number;
  newPos: number;
}

function splitLinesForDiff(text: string): string[] {
  if (text.length === 0) return [];
  const normalized = text.replace(/\r\n/g, '\n');
  const raw = normalized.split('\n');
  if (normalized.endsWith('\n')) {
    raw.pop();
  }
  return raw;
}

function computeLineDiffOps(oldLines: readonly string[], newLines: readonly string[]): DiffOp[] {
  let prefixLen = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefixLen < minLen && oldLines[prefixLen] === newLines[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    oldLines[oldLines.length - 1 - suffixLen] === newLines[newLines.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const ops: DiffOp[] = [];
  for (let i = 0; i < prefixLen; i++) {
    ops.push({ kind: 'equal', line: oldLines[i] ?? '', oldPos: i, newPos: i });
  }

  const oldMidStart = prefixLen;
  const oldMidEnd = oldLines.length - suffixLen;
  const newMidStart = prefixLen;
  const newMidEnd = newLines.length - suffixLen;

  const oldMidLen = oldMidEnd - oldMidStart;
  const newMidLen = newMidEnd - newMidStart;

  if (oldMidLen === 0) {
    for (let j = 0; j < newMidLen; j++) {
      ops.push({
        kind: 'insert',
        line: newLines[newMidStart + j] ?? '',
        oldPos: oldMidStart,
        newPos: newMidStart + j,
      });
    }
  } else if (newMidLen === 0) {
    for (let i = 0; i < oldMidLen; i++) {
      ops.push({
        kind: 'delete',
        line: oldLines[oldMidStart + i] ?? '',
        oldPos: oldMidStart + i,
        newPos: newMidStart,
      });
    }
  } else if (oldMidLen * newMidLen > 4_000_000) {
    // Safety bound for very large files: emit clean block replacement
    for (let i = 0; i < oldMidLen; i++) {
      ops.push({
        kind: 'delete',
        line: oldLines[oldMidStart + i] ?? '',
        oldPos: oldMidStart + i,
        newPos: newMidStart,
      });
    }
    for (let j = 0; j < newMidLen; j++) {
      ops.push({
        kind: 'insert',
        line: newLines[newMidStart + j] ?? '',
        oldPos: oldMidEnd,
        newPos: newMidStart + j,
      });
    }
  } else {
    // Exact bottom-up LCS DP table over the changed middle slice
    const cols = newMidLen + 1;
    const dp = new Int32Array((oldMidLen + 1) * cols);

    for (let i = oldMidLen - 1; i >= 0; i--) {
      const oldLine = oldLines[oldMidStart + i];
      for (let j = newMidLen - 1; j >= 0; j--) {
        if (oldLine === newLines[newMidStart + j]) {
          dp[i * cols + j] = (dp[(i + 1) * cols + (j + 1)] ?? 0) + 1;
        } else {
          const down = dp[(i + 1) * cols + j] ?? 0;
          const right = dp[i * cols + (j + 1)] ?? 0;
          dp[i * cols + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < oldMidLen && j < newMidLen) {
      const oldLine = oldLines[oldMidStart + i] ?? '';
      const newLine = newLines[newMidStart + j] ?? '';
      if (oldLine === newLine) {
        ops.push({
          kind: 'equal',
          line: oldLine,
          oldPos: oldMidStart + i,
          newPos: newMidStart + j,
        });
        i += 1;
        j += 1;
      } else if ((dp[(i + 1) * cols + j] ?? 0) >= (dp[i * cols + (j + 1)] ?? 0)) {
        ops.push({
          kind: 'delete',
          line: oldLine,
          oldPos: oldMidStart + i,
          newPos: newMidStart + j,
        });
        i += 1;
      } else {
        ops.push({
          kind: 'insert',
          line: newLine,
          oldPos: oldMidStart + i,
          newPos: newMidStart + j,
        });
        j += 1;
      }
    }

    while (i < oldMidLen) {
      ops.push({
        kind: 'delete',
        line: oldLines[oldMidStart + i] ?? '',
        oldPos: oldMidStart + i,
        newPos: newMidStart + j,
      });
      i += 1;
    }

    while (j < newMidLen) {
      ops.push({
        kind: 'insert',
        line: newLines[newMidStart + j] ?? '',
        oldPos: oldMidStart + i,
        newPos: newMidStart + j,
      });
      j += 1;
    }
  }

  for (let k = 0; k < suffixLen; k++) {
    const oldIdx = oldMidEnd + k;
    const newIdx = newMidEnd + k;
    ops.push({
      kind: 'equal',
      line: oldLines[oldIdx] ?? '',
      oldPos: oldIdx,
      newPos: newIdx,
    });
  }

  return ops;
}

function createUnifiedDiff(
  targetFile: string,
  oldText: string,
  newText: string,
  contextLines = 3,
): string {
  const normalizedOld = oldText.replace(/\r\n/g, '\n');
  const normalizedNew = newText.replace(/\r\n/g, '\n');
  if (normalizedOld === normalizedNew) {
    return '';
  }

  const oldLines = splitLinesForDiff(normalizedOld);
  const newLines = splitLinesForDiff(normalizedNew);
  const ops = computeLineDiffOps(oldLines, newLines);

  // Locate change op indices and merge overlapping context windows into hunks
  const changeIndices: number[] = [];
  for (let idx = 0; idx < ops.length; idx++) {
    if (ops[idx]?.kind !== 'equal') {
      changeIndices.push(idx);
    }
  }

  if (changeIndices.length === 0) {
    return '';
  }

  const hunkRanges: Array<{ start: number; end: number }> = [];
  for (const changeIdx of changeIndices) {
    const start = Math.max(0, changeIdx - contextLines);
    const end = Math.min(ops.length - 1, changeIdx + contextLines);
    const prev = hunkRanges[hunkRanges.length - 1];
    if (prev && start <= prev.end + 1) {
      prev.end = Math.max(prev.end, end);
    } else {
      hunkRanges.push({ start, end });
    }
  }

  const diffLines: string[] = [`--- a/${targetFile}`, `+++ b/${targetFile}`];

  for (const range of hunkRanges) {
    const hunkOps = ops.slice(range.start, range.end + 1);
    const firstOp = hunkOps[0];
    if (!firstOp) continue;

    let oldCount = 0;
    let newCount = 0;
    let firstOldPos: number | undefined;
    let firstNewPos: number | undefined;

    for (const op of hunkOps) {
      if (op.kind === 'equal' || op.kind === 'delete') {
        if (firstOldPos === undefined) firstOldPos = op.oldPos;
        oldCount += 1;
      }
      if (op.kind === 'equal' || op.kind === 'insert') {
        if (firstNewPos === undefined) firstNewPos = op.newPos;
        newCount += 1;
      }
    }

    const oldStart = oldCount === 0 ? firstOp.oldPos : (firstOldPos ?? 0) + 1;
    const newStart = newCount === 0 ? firstOp.newPos : (firstNewPos ?? 0) + 1;

    diffLines.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    for (const op of hunkOps) {
      const prefix = op.kind === 'delete' ? '-' : op.kind === 'insert' ? '+' : ' ';
      diffLines.push(`${prefix}${op.line}`);
    }
  }

  return `${diffLines.join('\n')}\n`;
}

/**
 * Generates a deterministic `AGENTS.md` (or `DESIGN.md`) patch by compiling the
 * canonical `ComponentContract` into the managed block, injecting concise
 * Hallucination Guardrail Notes extracted from behavioral diagnostics, preserving
 * all human-written prose outside the managed markers, and emitting a unified diff.
 */
export function generateAgentsPatch(input: GenerateAgentsPatchInput): SuggestedAgentsPatch {
  const { contract, existingAgentsMd, behavioralDiagnostics = [], driftDiagnostics = [] } = input;

  const targetFile = normalizeTargetFile(input.targetFile);
  const hasBloatWarning = driftDiagnostics.some((d) => d.ruleId === 'drift/context-bloat');

  const compiledBase = compileContractToMarkdown(contract, {
    includeTokens: input.includeTokens ?? true,
    includeCssParts: input.includeCssParts ?? false,
    ...(hasBloatWarning ? { maxTokensPerCategory: 10 } : {}),
  });

  const guardrailNotes = buildGuardrailNotes(contract, behavioralDiagnostics);
  const compiledBlock = injectGuardrailNotesIntoManagedBlock(compiledBase, guardrailNotes);

  const fileBaseName = targetFile.includes('/')
    ? targetFile.slice(targetFile.lastIndexOf('/') + 1)
    : targetFile;
  const applied = applyCompiledMarkdown(existingAgentsMd, compiledBlock, {
    title: `# ${fileBaseName}`,
  });

  const baselineContent = existingAgentsMd ?? '';
  const hasChanges = baselineContent !== applied.content;
  const unifiedDiff = hasChanges
    ? createUnifiedDiff(targetFile, baselineContent, applied.content)
    : '';

  return {
    targetFile,
    action: applied.action,
    hasChanges,
    updatedContent: applied.content,
    unifiedDiff,
    guardrailNotes,
  };
}
