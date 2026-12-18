import type {
  ComponentContract,
  ComponentDefinition,
  DesignToken,
  DesignTokenCategory,
  PropDefinition,
} from '../schema/component-contract.js';
import { MANAGED_BLOCK_END_MARKER, MANAGED_BLOCK_START_MARKER } from './parser.js';

export const MANAGED_BLOCK_START = MANAGED_BLOCK_START_MARKER;
export const MANAGED_BLOCK_END = MANAGED_BLOCK_END_MARKER;

export interface CompileContextOptions {
  includeTokens?: boolean;
  includeCssParts?: boolean;
  includeDeprecated?: boolean;
  maxTokensPerCategory?: number;
}

const TOKEN_CATEGORY_ORDER: readonly DesignTokenCategory[] = [
  'color',
  'spacing',
  'typography',
  'radius',
  'shadow',
  'border',
  'zIndex',
  'duration',
  'opacity',
  'other',
];

const TOKEN_CATEGORY_LABELS: Record<DesignTokenCategory, string> = {
  color: 'Color',
  spacing: 'Spacing',
  typography: 'Typography',
  radius: 'Radius',
  shadow: 'Shadow',
  border: 'Border',
  zIndex: 'Z-Index',
  duration: 'Duration',
  opacity: 'Opacity',
  other: 'Other',
};

function escapeTableCell(value: string): string {
  return value
    .replace(/\r?\n+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function formatPropType(prop: PropDefinition): string {
  if (
    (prop.type.kind === 'enum' || prop.type.kind === 'union') &&
    prop.type.values &&
    prop.type.values.length > 0
  ) {
    const formatted = prop.type.values
      .map((val) => (typeof val === 'string' ? `'${val}'` : String(val)))
      .join(' | ');
    return `\`${escapeTableCell(formatted)}\``;
  }
  return `\`${escapeTableCell(prop.type.raw)}\``;
}

function formatComponentHeading(component: ComponentDefinition): string {
  const base = component.tagName ? `\`<${component.tagName}>\`` : component.name;
  return component.deprecated ? `### ${base} (deprecated)` : `### ${base}`;
}

function renderComponentSection(
  component: ComponentDefinition,
  options: Required<Pick<CompileContextOptions, 'includeCssParts' | 'includeDeprecated'>>,
): string[] {
  const lines: string[] = [];
  lines.push(formatComponentHeading(component));

  if (component.description && component.description.trim().length > 0) {
    lines.push(component.description.replace(/\r?\n+/g, ' ').trim());
  }

  const visibleProps = options.includeDeprecated
    ? component.props
    : component.props.filter((p) => !p.deprecated);

  if (visibleProps.length > 0) {
    lines.push('');
    lines.push('| Prop | Type | Required | Default |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const prop of visibleProps) {
      const reqLabel = prop.required ? 'Yes' : 'No';
      const defaultVal =
        prop.defaultValue !== undefined && prop.defaultValue.length > 0
          ? `\`${escapeTableCell(prop.defaultValue)}\``
          : '—';
      const deprecatedTag = prop.deprecated ? ' (deprecated)' : '';
      lines.push(
        `| \`${escapeTableCell(prop.name)}\` | ${formatPropType(prop)} | ${reqLabel}${deprecatedTag} | ${defaultVal} |`,
      );
    }
  }

  if (component.slots.length > 0) {
    lines.push('');
    lines.push('| Slot | Description |');
    lines.push('| :--- | :--- |');
    for (const slot of component.slots) {
      const slotName = slot.name.length === 0 ? '(default)' : slot.name;
      const desc = slot.description ? escapeTableCell(slot.description) : '—';
      lines.push(`| \`${escapeTableCell(slotName)}\` | ${desc} |`);
    }
  }

  const visibleEvents = options.includeDeprecated
    ? component.events
    : component.events.filter((e) => !e.deprecated);

  if (visibleEvents.length > 0) {
    lines.push('');
    lines.push('| Event | Detail | Description |');
    lines.push('| :--- | :--- | :--- |');
    for (const event of visibleEvents) {
      const detail = event.detailType ? `\`${escapeTableCell(event.detailType)}\`` : '—';
      const baseDesc = event.description ? escapeTableCell(event.description) : '—';
      const desc = event.deprecated
        ? baseDesc === '—'
          ? '(deprecated)'
          : `${baseDesc} (deprecated)`
        : baseDesc;
      lines.push(`| \`${escapeTableCell(event.name)}\` | ${detail} | ${desc} |`);
    }
  }

  if (component.cssProperties.length > 0) {
    lines.push('');
    lines.push('| CSS Property | Default | Description |');
    lines.push('| :--- | :--- | :--- |');
    for (const cssProp of component.cssProperties) {
      const defaultVal = cssProp.defaultValue
        ? `\`${escapeTableCell(cssProp.defaultValue)}\``
        : '—';
      const desc = cssProp.description ? escapeTableCell(cssProp.description) : '—';
      lines.push(`| \`${escapeTableCell(cssProp.name)}\` | ${defaultVal} | ${desc} |`);
    }
  }

  if (options.includeCssParts && component.cssParts.length > 0) {
    lines.push('');
    lines.push('| CSS Part | Description |');
    lines.push('| :--- | :--- |');
    for (const part of component.cssParts) {
      const desc = part.description ? escapeTableCell(part.description) : '—';
      lines.push(`| \`${escapeTableCell(part.name)}\` | ${desc} |`);
    }
  }

  return lines;
}

function renderTokensSection(
  tokens: DesignToken[],
  options: Pick<CompileContextOptions, 'includeDeprecated' | 'maxTokensPerCategory'>,
): string[] {
  const visibleTokens = options.includeDeprecated ? tokens : tokens.filter((t) => !t.deprecated);
  if (visibleTokens.length === 0) return [];

  const byCategory = new Map<DesignTokenCategory, DesignToken[]>();
  for (const token of visibleTokens) {
    const list = byCategory.get(token.category) ?? [];
    list.push(token);
    byCategory.set(token.category, list);
  }

  const lines: string[] = [];
  lines.push('## Design Tokens');

  for (const category of TOKEN_CATEGORY_ORDER) {
    const categoryTokens = byCategory.get(category);
    if (!categoryTokens || categoryTokens.length === 0) continue;

    const sorted = [...categoryTokens].sort((a, b) => a.name.localeCompare(b.name));
    const limited =
      options.maxTokensPerCategory !== undefined && options.maxTokensPerCategory >= 0
        ? sorted.slice(0, options.maxTokensPerCategory)
        : sorted;

    if (limited.length === 0) continue;

    lines.push('');
    lines.push(`### ${TOKEN_CATEGORY_LABELS[category]}`);
    lines.push('');
    lines.push('| Token | CSS Variable | Value |');
    lines.push('| :--- | :--- | :--- |');

    for (const token of limited) {
      const cssVarCell = token.cssVariable ? `\`${escapeTableCell(token.cssVariable)}\`` : '—';
      const valueCell = `\`${escapeTableCell(token.value)}\`${token.deprecated ? ' (deprecated)' : ''}`;
      lines.push(`| \`${escapeTableCell(token.name)}\` | ${cssVarCell} | ${valueCell} |`);
    }
  }

  return lines;
}

/**
 * Compiles a canonical `ComponentContract` into crisp, token-efficient Markdown
 * wrapped in managed `<!-- ds-lint:start -->` ... `<!-- ds-lint:end -->` markers.
 */
export function compileContractToMarkdown(
  contract: ComponentContract,
  options?: CompileContextOptions,
): string {
  const includeTokens = options?.includeTokens ?? true;
  const includeCssParts = options?.includeCssParts ?? false;
  const includeDeprecated = options?.includeDeprecated ?? false;
  const maxTokensPerCategory = options?.maxTokensPerCategory;

  const lines: string[] = [];
  lines.push(MANAGED_BLOCK_START);

  const metaParts: string[] = [];
  if (contract.designSystem.version) {
    metaParts.push(`v${contract.designSystem.version}`);
  }
  metaParts.push(contract.designSystem.framework);

  lines.push(`## Design System: ${contract.designSystem.name} (${metaParts.join(', ')})`);
  if (contract.designSystem.packageName) {
    lines.push(`Package: \`${contract.designSystem.packageName}\``);
  }

  const visibleComponents = [...contract.components]
    .filter((c) => includeDeprecated || !c.deprecated)
    .sort((a, b) => a.name.localeCompare(b.name));

  if (visibleComponents.length > 0) {
    lines.push('');
    lines.push('## Components');

    for (const component of visibleComponents) {
      lines.push('');
      lines.push(
        ...renderComponentSection(component, {
          includeCssParts,
          includeDeprecated,
        }),
      );
    }
  }

  if (includeTokens && contract.tokens.length > 0) {
    const tokenLines = renderTokensSection(contract.tokens, {
      includeDeprecated,
      maxTokensPerCategory,
    });
    if (tokenLines.length > 0) {
      lines.push('');
      lines.push(...tokenLines);
    }
  }

  lines.push(MANAGED_BLOCK_END);
  return lines.join('\n');
}

/**
 * Applies a compiled managed Markdown block to an existing `AGENTS.md` / `DESIGN.md`
 * file while preserving human-written guidelines outside the managed markers verbatim.
 */
export function applyCompiledMarkdown(
  existingContent: string | undefined,
  compiledBlock: string,
  options?: { title?: string },
): { content: string; action: 'created' | 'updated-managed-block' | 'appended' } {
  const trimmedBlock = compiledBlock.trim();

  if (existingContent === undefined || existingContent.trim().length === 0) {
    const title = options?.title ?? '# AGENTS.md';
    return {
      content: `${title}\n\n${trimmedBlock}\n`,
      action: 'created',
    };
  }

  const startIdx = existingContent.indexOf(MANAGED_BLOCK_START);
  const endIdx = existingContent.indexOf(MANAGED_BLOCK_END);

  if (startIdx !== -1 && endIdx > startIdx) {
    const before = existingContent.slice(0, startIdx);
    const after = existingContent.slice(endIdx + MANAGED_BLOCK_END.length);
    return {
      content: `${before}${trimmedBlock}${after}`,
      action: 'updated-managed-block',
    };
  }

  return {
    content: `${existingContent.trimEnd()}\n\n${trimmedBlock}\n`,
    action: 'appended',
  };
}
