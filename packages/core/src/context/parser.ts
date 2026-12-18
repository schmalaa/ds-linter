export const MANAGED_BLOCK_START_MARKER = '<!-- ds-lint:start -->';
export const MANAGED_BLOCK_END_MARKER = '<!-- ds-lint:end -->';

export type DocumentedSymbolKind =
  | 'component'
  | 'prop'
  | 'slot'
  | 'event'
  | 'token'
  | 'cssProperty';

export interface ParsedCodeFence {
  file: string;
  language: string;
  content: string;
  startLine: number;
  endLine: number;
}

export interface ParsedDocumentedSymbol {
  kind: DocumentedSymbolKind;
  name: string;
  componentContext?: string;
  file: string;
  line: number;
  deprecatedNoted?: boolean;
}

export interface ParsedContextFile {
  file: string;
  rawContent: string;
  estimatedTokens: number;
  hasManagedBlock: boolean;
  codeFences: ParsedCodeFence[];
  symbols: ParsedDocumentedSymbol[];
  mentionedComponentNames: string[];
}

/**
 * Deterministic token count estimate (~4 characters per token).
 */
export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}

const NON_COMPONENT_SECTION_HEADINGS = new Set<string>([
  'overview',
  'introduction',
  'intro',
  'guidelines',
  'guideline',
  'rules',
  'conventions',
  'principles',
  'architecture',
  'components',
  'component',
  'primitives',
  'patterns',
  'tokens',
  'token',
  'props',
  'prop',
  'properties',
  'property',
  'attributes',
  'attribute',
  'slots',
  'slot',
  'events',
  'event',
  'methods',
  'method',
  'parts',
  'part',
  'styling',
  'styles',
  'style',
  'theming',
  'theme',
  'usage',
  'examples',
  'example',
  'installation',
  'install',
  'setup',
  'accessibility',
  'a11y',
  'notes',
  'note',
  'api',
  'reference',
  'migration',
  'changelog',
  'deprecated',
  'deprecation',
  'summary',
  'contents',
  'layout',
  'breakpoints',
  'color',
  'colors',
  'spacing',
  'typography',
  'radius',
  'radii',
  'shadow',
  'shadows',
  'border',
  'borders',
  'zindex',
  'z-index',
  'duration',
  'durations',
  'opacity',
  'other',
  'css',
  'html',
  'react',
  'web',
  'agents',
  'design',
]);

const HEADING_REGEX = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_OPEN_REGEX = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)/;
const TABLE_SEPARATOR_REGEX = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const DEPRECATED_WORD_REGEX = /\bdeprecated\b/i;

const COMPONENT_TAG_REGEX =
  /(?<![a-zA-Z0-9_$])<([a-z][a-z0-9]*(?:-[a-z0-9]+)+|[A-Z][a-zA-Z0-9]*(?:\.[A-Z][a-zA-Z0-9]*)*)(?=[\s/>])/g;
const INLINE_CODE_SPAN_REGEX = /`([^`]+)`/g;
const CSS_VAR_REGEX = /--[a-zA-Z0-9_-]+/g;

const CUSTOM_ELEMENT_IDENT_REGEX = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const PASCAL_COMPONENT_IDENT_REGEX = /^[A-Z][a-zA-Z0-9]*(?:\.[A-Z][a-zA-Z0-9]*)*$/;

const PROP_IDENT_REGEX = /^[a-zA-Z_$][a-zA-Z0-9_$-]*$/;
const EVENT_IDENT_REGEX = /^[a-zA-Z_$][a-zA-Z0-9_$.:-]*$/;
const SLOT_IDENT_REGEX = /^[a-zA-Z0-9_-]+$/;
const COMPONENT_IDENT_REGEX = /^[a-zA-Z][a-zA-Z0-9_.-]*$/;

type TableKind = DocumentedSymbolKind | 'ignored' | undefined;

function classifyHeadingSubsection(headingText: string): DocumentedSymbolKind | undefined {
  const normalized = headingText
    .replace(/[`*_~]/g, '')
    .trim()
    .toLowerCase();

  if (
    normalized === 'props' ||
    normalized === 'properties' ||
    normalized === 'attributes' ||
    normalized === 'props / attributes' ||
    normalized === 'props & attributes'
  ) {
    return 'prop';
  }
  if (normalized === 'slots') {
    return 'slot';
  }
  if (normalized === 'events' || normalized === 'custom events') {
    return 'event';
  }
  if (
    normalized === 'css properties' ||
    normalized === 'css custom properties' ||
    normalized === 'css variables'
  ) {
    return 'cssProperty';
  }
  if (normalized === 'tokens' || normalized === 'design tokens') {
    return 'token';
  }
  if (normalized === 'components') {
    return 'component';
  }
  return undefined;
}

function extractComponentFromHeading(
  rawHeading: string,
): { name: string; deprecatedNoted: boolean } | undefined {
  const deprecatedNoted = DEPRECATED_WORD_REGEX.test(rawHeading) || /~~.+~~/.test(rawHeading);

  // 1. Explicit angle-bracketed custom element tag anywhere in heading (e.g. `### \`<sl-button>\``)
  const customTagMatch = rawHeading.match(/<([a-z][a-z0-9]*(?:-[a-z0-9]+)+)>/);
  if (customTagMatch?.[1]) {
    return { name: customTagMatch[1], deprecatedNoted };
  }

  // 2. Explicit angle-bracketed JSX component tag anywhere in heading (e.g. `### \`<Button>\``)
  const jsxTagMatch = rawHeading.match(/<([A-Z][a-zA-Z0-9]*(?:\.[A-Z][a-zA-Z0-9]*)*)>/);
  if (jsxTagMatch?.[1]) {
    return { name: jsxTagMatch[1], deprecatedNoted };
  }

  // 3. Heading starting with a backticked identifier (e.g. `### \`sp-button\`` or `## \`Dialog.Content\``)
  const backtickLeadMatch = rawHeading.match(/^(?:~~)?`([^`]+)`(?:~~)?(?:\s|$|[—–(:-])/);
  if (backtickLeadMatch?.[1]) {
    const candidate = backtickLeadMatch[1].trim().replace(/^<|>$/g, '');
    if (
      CUSTOM_ELEMENT_IDENT_REGEX.test(candidate) ||
      (PASCAL_COMPONENT_IDENT_REGEX.test(candidate) &&
        !NON_COMPONENT_SECTION_HEADINGS.has(candidate.toLowerCase()))
    ) {
      return { name: candidate, deprecatedNoted };
    }
  }

  // 4. Plain heading with optional trailing deprecation/description separator
  const cleaned = rawHeading
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .replace(/\s*\[[^\]]*\]\s*$/g, '')
    .replace(/\s+[—–-]\s+.*$/g, '')
    .trim();

  if (CUSTOM_ELEMENT_IDENT_REGEX.test(cleaned)) {
    if (!NON_COMPONENT_SECTION_HEADINGS.has(cleaned.toLowerCase())) {
      return { name: cleaned, deprecatedNoted };
    }
    return undefined;
  }

  if (
    PASCAL_COMPONENT_IDENT_REGEX.test(cleaned) &&
    !NON_COMPONENT_SECTION_HEADINGS.has(cleaned.toLowerCase())
  ) {
    return { name: cleaned, deprecatedNoted };
  }

  return undefined;
}

/**
 * Splits a Markdown table row into trimmed cells, preserving escaped pipes (`\|`)
 * and pipes inside inline backtick spans.
 */
function splitMarkdownTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  let inBackticks = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    const next = trimmed[i + 1];

    if (ch === '\\' && next === '|') {
      current += '|';
      i += 1;
      continue;
    }

    if (ch === '`') {
      inBackticks = !inBackticks;
      current += ch;
      continue;
    }

    if (ch === '|' && !inBackticks) {
      cells.push(current.trim());
      current = '';
      continue;
    }

    current += ch ?? '';
  }

  cells.push(current.trim());
  return cells;
}

function classifyTableHeader(
  firstHeaderCell: string,
  activeSubSectionKind: DocumentedSymbolKind | undefined,
): TableKind {
  const normalized = firstHeaderCell
    .replace(/[`*_~]/g, '')
    .trim()
    .toLowerCase();

  if (
    normalized === 'prop' ||
    normalized === 'props' ||
    normalized === 'property' ||
    normalized === 'properties' ||
    normalized === 'attribute' ||
    normalized === 'attributes' ||
    normalized === 'prop / attribute' ||
    normalized === 'prop/attribute' ||
    normalized === 'attribute / prop' ||
    normalized === 'attribute/prop' ||
    normalized === 'param' ||
    normalized === 'params' ||
    normalized === 'parameter' ||
    normalized === 'parameters'
  ) {
    return 'prop';
  }

  if (normalized === 'slot' || normalized === 'slots') {
    return 'slot';
  }

  if (
    normalized === 'event' ||
    normalized === 'events' ||
    normalized === 'custom event' ||
    normalized === 'custom events'
  ) {
    return 'event';
  }

  if (
    normalized === 'css property' ||
    normalized === 'css properties' ||
    normalized === 'css custom property' ||
    normalized === 'css custom properties' ||
    normalized === 'css variable' ||
    normalized === 'css variables' ||
    normalized === 'css var' ||
    normalized === 'css vars'
  ) {
    return 'cssProperty';
  }

  if (
    normalized === 'token' ||
    normalized === 'tokens' ||
    normalized === 'design token' ||
    normalized === 'design tokens' ||
    normalized === 'variable' ||
    normalized === 'variables'
  ) {
    return 'token';
  }

  if (
    normalized === 'component' ||
    normalized === 'components' ||
    normalized === 'element' ||
    normalized === 'elements' ||
    normalized === 'tag' ||
    normalized === 'tag name'
  ) {
    return 'component';
  }

  if (
    normalized === 'css part' ||
    normalized === 'css parts' ||
    normalized === 'part' ||
    normalized === 'parts'
  ) {
    return 'ignored';
  }

  if (normalized === 'name' && activeSubSectionKind !== undefined) {
    return activeSubSectionKind;
  }

  return undefined;
}

function extractSymbolFromCell(cell: string, kind: DocumentedSymbolKind): string | undefined {
  const trimmed = cell.trim();
  if (trimmed.length === 0) return undefined;

  // Prefer the first inline code span if present
  const backtickMatch = trimmed.match(/`([^`]+)`/);
  let raw = backtickMatch?.[1] !== undefined ? backtickMatch[1].trim() : trimmed;

  // Strip surrounding markdown formatting and required/deprecated markers
  raw = raw
    .replace(/^~~|~~$/g, '')
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/^\*+|\*+$/g, '')
    .replace(/\s*\([^)]*\)\s*/g, (match) => {
      // Preserve `(default)` for slots
      if (kind === 'slot' && match.trim().toLowerCase() === '(default)') {
        return '(default)';
      }
      return ' ';
    })
    .trim();

  if (kind === 'slot') {
    const lower = raw.toLowerCase();
    if (lower === '(default)' || lower === 'default' || raw === '""' || raw === "''") {
      return '';
    }
    if (raw === '—' || raw === '-' || lower === 'none' || lower === 'n/a') {
      return undefined;
    }
    const firstToken = raw.split(/\s+/)[0] ?? '';
    return SLOT_IDENT_REGEX.test(firstToken) ? firstToken : undefined;
  }

  if (kind === 'cssProperty' || kind === 'token') {
    const cssVarMatch = raw.match(/--[a-zA-Z0-9_-]+/);
    if (cssVarMatch?.[0]) {
      return cssVarMatch[0];
    }
    if (kind === 'cssProperty') {
      return undefined;
    }
    // Non-CSS-var token name (e.g. DTCG `color.primary`)
    const firstToken = raw.split(/\s+/)[0] ?? '';
    if (
      firstToken.length === 0 ||
      firstToken === '—' ||
      firstToken === '-' ||
      firstToken.toLowerCase() === 'none' ||
      firstToken.toLowerCase() === 'n/a'
    ) {
      return undefined;
    }
    return /^[a-zA-Z0-9_./-]+$/.test(firstToken) ? firstToken : undefined;
  }

  // Strip angle brackets for component tags
  const stripped = raw.replace(/^<|>$/g, '').replace(/^\*+|\*+$/g, '');
  const firstToken = (stripped.split(/\s+/)[0] ?? '').replace(/\*+$/g, '');
  if (
    firstToken.length === 0 ||
    firstToken === '—' ||
    firstToken === '-' ||
    firstToken.toLowerCase() === 'none' ||
    firstToken.toLowerCase() === 'n/a'
  ) {
    return undefined;
  }

  if (kind === 'prop') {
    return PROP_IDENT_REGEX.test(firstToken) ? firstToken : undefined;
  }
  if (kind === 'event') {
    return EVENT_IDENT_REGEX.test(firstToken) ? firstToken : undefined;
  }
  if (kind === 'component') {
    return COMPONENT_IDENT_REGEX.test(firstToken) ? firstToken : undefined;
  }

  return undefined;
}

const STRUCTURED_BULLET_REGEX =
  /^\s*[-*+]\s+(?:\*\*|~~)?`([^`]+)`(?:\*\*|~~)?(?:\s*\([^)]*\))?\s*[:—–-]\s+\S/;

const EXPLICIT_PREFIX_BULLET_REGEX =
  /^\s*[-*+]\s+(prop|attribute|slot|event|css property)\s+(?:\*\*|~~)?`([^`]+)`(?:\*\*|~~)?/i;

/**
 * Deterministically parses an agent context Markdown file (`AGENTS.md`, `DESIGN.md`,
 * or nested skill `.md` file) into code fences, documented symbols, component mentions,
 * and token budget metadata.
 */
export function parseContextFile(file: string, content: string): ParsedContextFile {
  const lines = content.split(/\r?\n/);

  const startMarkerIdx = content.indexOf(MANAGED_BLOCK_START_MARKER);
  const endMarkerIdx = content.indexOf(MANAGED_BLOCK_END_MARKER);
  const hasManagedBlock = startMarkerIdx !== -1 && endMarkerIdx > startMarkerIdx;

  const codeFences: ParsedCodeFence[] = [];
  const symbols: ParsedDocumentedSymbol[] = [];
  const mentionedSet = new Set<string>();
  const mentionedComponentNames: string[] = [];

  const recordMention = (name: string): void => {
    if (!mentionedSet.has(name)) {
      mentionedSet.add(name);
      mentionedComponentNames.push(name);
    }
  };

  // Code fence tracking state
  let inFence = false;
  let fenceChar = '';
  let fenceLength = 0;
  let fenceLanguage = '';
  let fenceStartLine = 0;
  let fenceLines: string[] = [];

  // Heading & section context state
  let componentContext: string | undefined;
  let componentHeadingLevel = 0;
  let activeSubSectionKind: DocumentedSymbolKind | undefined;
  let subSectionHeadingLevel = 0;
  let inNonApiSubSection = false;

  // Table state
  let inTable = false;
  let activeTableKind: TableKind;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNumber = i + 1;

    // 1. Inside fenced code block
    if (inFence) {
      const trimmed = line.trim();
      const closeCharRegex = fenceChar === '`' ? /^`{3,}$/ : /^~{3,}$/;
      if (closeCharRegex.test(trimmed) && trimmed.length >= fenceLength) {
        codeFences.push({
          file,
          language: fenceLanguage,
          content: fenceLines.join('\n'),
          startLine: fenceStartLine,
          endLine: fenceLines.length > 0 ? lineNumber - 1 : fenceStartLine - 1,
        });
        inFence = false;
        fenceChar = '';
        fenceLength = 0;
        fenceLanguage = '';
        fenceStartLine = 0;
        fenceLines = [];
      } else {
        fenceLines.push(line);
      }
      continue;
    }

    // 2. Check for opening code fence
    const fenceOpenMatch = line.match(FENCE_OPEN_REGEX);
    if (fenceOpenMatch?.[1]) {
      inTable = false;
      activeTableKind = undefined;
      inFence = true;
      fenceChar = fenceOpenMatch[1][0] ?? '`';
      fenceLength = fenceOpenMatch[1].length;
      fenceLanguage = (fenceOpenMatch[2] ?? '').trim().toLowerCase();
      fenceStartLine = lineNumber + 1;
      fenceLines = [];
      continue;
    }

    const seenOnLine = new Set<string>();
    const addSymbol = (sym: ParsedDocumentedSymbol): void => {
      const key = `${sym.kind}:${sym.name}`;
      if (seenOnLine.has(key)) return;
      seenOnLine.add(key);
      symbols.push(sym);
      if (sym.kind === 'component') {
        recordMention(sym.name);
      }
    };

    const lineHasDeprecated = DEPRECATED_WORD_REGEX.test(line);

    // 3. Headings
    const headingMatch = line.match(HEADING_REGEX);
    if (headingMatch?.[1] && headingMatch[2]) {
      inTable = false;
      activeTableKind = undefined;

      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();

      const subKind = classifyHeadingSubsection(headingText);
      const compHeading =
        subKind === undefined ? extractComponentFromHeading(headingText) : undefined;

      if (compHeading) {
        componentContext = compHeading.name;
        componentHeadingLevel = level;
        activeSubSectionKind = undefined;
        subSectionHeadingLevel = 0;
        inNonApiSubSection = false;
        addSymbol({
          kind: 'component',
          name: compHeading.name,
          file,
          line: lineNumber,
          ...(compHeading.deprecatedNoted ? { deprecatedNoted: true } : {}),
        });
      } else {
        if (level <= componentHeadingLevel) {
          componentContext = undefined;
          componentHeadingLevel = 0;
          inNonApiSubSection = false;
        }
        if (subKind !== undefined) {
          activeSubSectionKind = subKind;
          subSectionHeadingLevel = level;
          inNonApiSubSection = false;
        } else {
          if (level <= subSectionHeadingLevel) {
            activeSubSectionKind = undefined;
            subSectionHeadingLevel = 0;
          }
          if (componentContext !== undefined) {
            inNonApiSubSection = true;
          }
        }
      }

      // Fall through to also pick up any explicit tags or CSS vars if needed (deduped via seenOnLine)
    }

    // 4. Markdown API tables
    if (!inTable && line.includes('|') && i + 1 < lines.length) {
      const nextLine = lines[i + 1] ?? '';
      if (TABLE_SEPARATOR_REGEX.test(nextLine)) {
        const headerCells = splitMarkdownTableRow(line);
        const firstHeader = headerCells[0] ?? '';
        activeTableKind = classifyTableHeader(firstHeader, activeSubSectionKind);
        inTable = true;
        // Skip separator line on next iteration
        i += 1;
        continue;
      }
    }

    if (inTable) {
      if (!line.includes('|') || line.trim().length === 0) {
        inTable = false;
        activeTableKind = undefined;
      } else {
        if (activeTableKind !== undefined && activeTableKind !== 'ignored') {
          const cells = splitMarkdownTableRow(line);
          const firstCell = cells[0] ?? '';
          const symName = extractSymbolFromCell(firstCell, activeTableKind);
          if (symName !== undefined) {
            const cellDeprecated = lineHasDeprecated || /~~.+~~/.test(firstCell);
            addSymbol({
              kind: activeTableKind,
              name: symName,
              ...(componentContext !== undefined && activeTableKind !== 'component'
                ? { componentContext }
                : {}),
              file,
              line: lineNumber,
              ...(cellDeprecated ? { deprecatedNoted: true } : {}),
            });
          }
        }
        // Still allow inline CSS variable extraction (e.g. `CSS Variable` column in a Token table)
        // and explicit tag mentions in table rows.
      }
    }

    // 5. Structured bullets under a component heading (only when unambiguous)
    if (!inTable && componentContext !== undefined) {
      const explicitBullet = line.match(EXPLICIT_PREFIX_BULLET_REGEX);
      if (explicitBullet?.[1] && explicitBullet[2]) {
        const prefix = explicitBullet[1].toLowerCase();
        const bulletKind: DocumentedSymbolKind =
          prefix === 'slot'
            ? 'slot'
            : prefix === 'event'
              ? 'event'
              : prefix === 'css property'
                ? 'cssProperty'
                : 'prop';
        const name = extractSymbolFromCell(`\`${explicitBullet[2]}\``, bulletKind);
        if (name !== undefined) {
          addSymbol({
            kind: bulletKind,
            name,
            componentContext,
            file,
            line: lineNumber,
            ...(lineHasDeprecated || /~~.+~~/.test(line) ? { deprecatedNoted: true } : {}),
          });
        }
      } else if (
        activeSubSectionKind !== undefined &&
        activeSubSectionKind !== 'component' &&
        activeSubSectionKind !== 'token'
      ) {
        const structBullet = line.match(STRUCTURED_BULLET_REGEX);
        if (structBullet?.[1]) {
          const name = extractSymbolFromCell(`\`${structBullet[1]}\``, activeSubSectionKind);
          if (name !== undefined) {
            addSymbol({
              kind: activeSubSectionKind,
              name,
              componentContext,
              file,
              line: lineNumber,
              ...(lineHasDeprecated || /~~.+~~/.test(line) ? { deprecatedNoted: true } : {}),
            });
          }
        }
      } else if (activeSubSectionKind === undefined && !inNonApiSubSection) {
        const structBullet = line.match(STRUCTURED_BULLET_REGEX);
        const rawCandidate = structBullet?.[1]?.trim();
        if (
          rawCandidate &&
          !rawCandidate.startsWith('--') &&
          !rawCandidate.startsWith('<') &&
          PROP_IDENT_REGEX.test(rawCandidate)
        ) {
          addSymbol({
            kind: 'prop',
            name: rawCandidate,
            componentContext,
            file,
            line: lineNumber,
            ...(lineHasDeprecated || /~~.+~~/.test(line) ? { deprecatedNoted: true } : {}),
          });
        }
      }
    }

    // 6. CSS variable backtick references outside code fences
    for (const codeMatch of line.matchAll(INLINE_CODE_SPAN_REGEX)) {
      const codeBody = codeMatch[1];
      if (!codeBody) continue;
      for (const varMatch of codeBody.matchAll(CSS_VAR_REGEX)) {
        const varName = varMatch[0];
        const cssKind: DocumentedSymbolKind =
          activeTableKind === 'cssProperty' || activeSubSectionKind === 'cssProperty'
            ? 'cssProperty'
            : 'token';
        // Avoid duplicating if already added on this line as either token or cssProperty
        if (seenOnLine.has(`token:${varName}`) || seenOnLine.has(`cssProperty:${varName}`)) {
          continue;
        }
        addSymbol({
          kind: cssKind,
          name: varName,
          ...(componentContext !== undefined && cssKind === 'cssProperty'
            ? { componentContext }
            : {}),
          file,
          line: lineNumber,
          ...(lineHasDeprecated ? { deprecatedNoted: true } : {}),
        });
      }
    }

    // 7. Explicit custom-element tags and PascalCase JSX component tags outside code fences
    for (const tagMatch of line.matchAll(COMPONENT_TAG_REGEX)) {
      const compName = tagMatch[1];
      if (!compName) continue;
      addSymbol({
        kind: 'component',
        name: compName,
        file,
        line: lineNumber,
        ...(lineHasDeprecated ? { deprecatedNoted: true } : {}),
      });
    }
  }

  // Handle unclosed code fence at EOF gracefully
  if (inFence) {
    codeFences.push({
      file,
      language: fenceLanguage,
      content: fenceLines.join('\n'),
      startLine: fenceStartLine,
      endLine: lines.length,
    });
  }

  return {
    file,
    rawContent: content,
    estimatedTokens: estimateTokenCount(content),
    hasManagedBlock,
    codeFences,
    symbols,
    mentionedComponentNames,
  };
}
