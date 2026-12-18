import type {
  ComponentContract,
  ComponentDefinition,
  DesignToken,
  PropDefinition,
} from '@ds-linter/core';
import type { EvalTask } from '../index.js';

export const SCOPED_PROMPT_VERSION = '1.0.0' as const;

export interface GenerateScopedPromptsInput {
  contract: ComponentContract;
  targetComponents: readonly ComponentDefinition[];
  tokensChanged?: boolean;
  maxTasks?: number;
}

const DEFAULT_MAX_TASKS = 6;

function toSlug(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function formatComponentLabel(component: ComponentDefinition): string {
  if (component.tagName) {
    if (component.name.toLowerCase() !== component.tagName.toLowerCase()) {
      return `<${component.tagName}> (${component.name})`;
    }
    return `<${component.tagName}>`;
  }
  return `<${component.name}>`;
}

function formatPropValues(prop: PropDefinition): string {
  if (
    (prop.type.kind === 'enum' || prop.type.kind === 'union') &&
    prop.type.values &&
    prop.type.values.length > 0
  ) {
    return prop.type.values.map((v) => (typeof v === 'string' ? `'${v}'` : String(v))).join(' | ');
  }
  return prop.type.raw;
}

function getActiveProps(component: ComponentDefinition): PropDefinition[] {
  const active = component.props.filter((p) => !p.deprecated);
  return active.length > 0 ? active : component.props;
}

function getEnumProps(component: ComponentDefinition): PropDefinition[] {
  return getActiveProps(component).filter(
    (p) =>
      (p.type.kind === 'enum' || p.type.kind === 'union') &&
      p.type.values !== undefined &&
      p.type.values.length > 0,
  );
}

function getRequiredProps(component: ComponentDefinition): PropDefinition[] {
  return getActiveProps(component).filter((p) => p.required);
}

function getNamedSlots(component: ComponentDefinition): string[] {
  return component.slots
    .map((s) => s.name.trim())
    .filter((name) => name.length > 0)
    .sort((a, b) => a.localeCompare(b));
}

function getActiveEvents(component: ComponentDefinition): string[] {
  return component.events
    .filter((e) => !e.deprecated)
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

function selectRepresentativeTokens(tokens: readonly DesignToken[]): DesignToken[] {
  const active = tokens.filter((t) => !t.deprecated);
  const pool = active.length > 0 ? active : [...tokens];
  const sorted = [...pool].sort((a, b) => a.name.localeCompare(b.name));

  // Prefer one token per high-impact category first (color, spacing, radius, typography)
  const preferredCategories = ['color', 'spacing', 'radius', 'typography'] as const;
  const picked: DesignToken[] = [];
  const pickedNames = new Set<string>();

  for (const category of preferredCategories) {
    const match =
      sorted.find((t) => t.category === category && t.cssVariable !== undefined) ??
      sorted.find((t) => t.category === category);
    if (match && !pickedNames.has(match.name)) {
      picked.push(match);
      pickedNames.add(match.name);
    }
  }

  for (const token of sorted) {
    if (picked.length >= 4) break;
    if (!pickedNames.has(token.name)) {
      picked.push(token);
      pickedNames.add(token.name);
    }
  }

  return picked;
}

function buildTokenInstruction(contract: ComponentContract, tokensChanged: boolean): string | null {
  if (!tokensChanged && contract.tokens.length === 0) {
    return null;
  }

  const sampleTokens = selectRepresentativeTokens(contract.tokens);
  const sampleLabels = sampleTokens.map((t) =>
    t.cssVariable ? `var(${t.cssVariable})` : `\`${t.name}\``,
  );

  if (sampleLabels.length > 0) {
    const prefix = tokensChanged
      ? 'Design tokens were updated in this PR — style layout, color, and spacing exclusively with design system tokens'
      : 'Style surrounding layout, color, and spacing with design system tokens';
    return `${prefix} (for example: ${sampleLabels.join(', ')}) instead of raw hex colors or arbitrary pixel literals.`;
  }

  return 'Use design system CSS custom property tokens for color, spacing, and typography instead of raw hex colors or arbitrary pixel literals.';
}

function buildComponentChecklistLines(component: ComponentDefinition): string[] {
  const lines: string[] = [];

  const requiredProps = getRequiredProps(component);
  if (requiredProps.length > 0) {
    const formatted = requiredProps.map((p) => `\`${p.name}\` (${formatPropValues(p)})`).join(', ');
    lines.push(`- Provide every required prop: ${formatted}.`);
  }

  const enumProps = getEnumProps(component);
  if (enumProps.length > 0) {
    const formatted = enumProps
      .slice(0, 4)
      .map((p) => `\`${p.name}\` (${formatPropValues(p)})`)
      .join('; ');
    lines.push(
      `- Configure declared enum/union prop(s) using only valid literal values: ${formatted}.`,
    );
  }

  const namedSlots = getNamedSlots(component);
  if (namedSlots.length > 0) {
    const formatted = namedSlots.map((s) => `slot="${s}"`).join(', ');
    lines.push(`- Populate declared named slot(s): ${formatted} (do not invent undeclared slots).`);
  }

  const events = getActiveEvents(component);
  if (events.length > 0) {
    const formatted = events
      .slice(0, 4)
      .map((e) => `\`${e}\``)
      .join(', ');
    lines.push(`- Wire handler(s) for declared custom event(s): ${formatted}.`);
  }

  return lines;
}

function buildSingleComponentTask(
  contract: ComponentContract,
  component: ComponentDefinition,
  slug: string,
  tokensChanged: boolean,
): EvalTask {
  const label = formatComponentLabel(component);
  const outputFormat =
    component.framework === 'react'
      ? component.importPath
        ? `React/TSX importing from \`${component.importPath}\``
        : contract.designSystem.packageName
          ? `React/TSX importing from \`${contract.designSystem.packageName}\``
          : 'React/TSX'
      : 'HTML / Web Components markup (with inline script or framework event bindings)';

  const requirements: string[] = [
    `- Render ${label} using only props, attributes, slots, and events declared in the ${contract.designSystem.name} contract.`,
    ...buildComponentChecklistLines(component),
  ];

  const tokenInstruction = buildTokenInstruction(contract, tokensChanged);
  if (tokenInstruction) {
    requirements.push(`- ${tokenInstruction}`);
  }

  const prompt = [
    `Build a focused, production-ready UI snippet in ${outputFormat} using ${label} from ${contract.designSystem.name}.`,
    '',
    'Requirements:',
    ...requirements,
  ].join('\n');

  return {
    id: `scoped-${slug}`,
    title: `Scoped eval: ${label}`,
    prompt,
    targetComponents: [component.name],
    requiresDesignSystemUsage: true,
  };
}

function buildCompositionTask(
  contract: ComponentContract,
  components: readonly ComponentDefinition[],
  tokensChanged: boolean,
): EvalTask {
  const slugs = components.map((c) => toSlug(c.tagName ?? c.name));
  const idSuffix =
    slugs.length <= 4 ? slugs.join('-') : `${slugs.slice(0, 3).join('-')}-plus-${slugs.length - 3}`;

  const labels = components.map(formatComponentLabel);
  const hasReact = components.some((c) => c.framework === 'react');
  const hasWebComponents = components.some((c) => c.framework === 'web-components');
  const outputFormat =
    hasReact && hasWebComponents
      ? 'React/TSX + Web Components markup'
      : hasReact
        ? contract.designSystem.packageName
          ? `React/TSX importing from \`${contract.designSystem.packageName}\``
          : 'React/TSX'
        : 'HTML / Web Components markup';

  const requirements: string[] = [
    `- Render and coordinate all affected components together: ${labels.join(', ')}.`,
  ];

  for (const component of components) {
    const subItems: string[] = [];
    const requiredProps = getRequiredProps(component);
    if (requiredProps.length > 0) {
      subItems.push(`required props (${requiredProps.map((p) => `\`${p.name}\``).join(', ')})`);
    }
    const enumProps = getEnumProps(component);
    if (enumProps.length > 0) {
      subItems.push(
        `valid enum values for ${enumProps
          .slice(0, 2)
          .map((p) => `\`${p.name}\` (${formatPropValues(p)})`)
          .join(', ')}`,
      );
    }
    const namedSlots = getNamedSlots(component);
    if (namedSlots.length > 0) {
      subItems.push(`named slot(s) (${namedSlots.map((s) => `slot="${s}"`).join(', ')})`);
    }
    const events = getActiveEvents(component);
    if (events.length > 0) {
      subItems.push(
        `event(s) (${events
          .slice(0, 2)
          .map((e) => `\`${e}\``)
          .join(', ')})`,
      );
    }

    if (subItems.length > 0) {
      requirements.push(`- On ${formatComponentLabel(component)}: include ${subItems.join('; ')}.`);
    }
  }

  const tokenInstruction = buildTokenInstruction(contract, tokensChanged);
  if (tokenInstruction) {
    requirements.push(`- ${tokenInstruction}`);
  }

  const prompt = [
    `Build a cohesive interactive UI workflow in ${outputFormat} that composes ${labels.join(', ')} from ${contract.designSystem.name}.`,
    '',
    'Requirements:',
    ...requirements,
  ].join('\n');

  return {
    id: `scoped-composition-${idSuffix}`,
    title: `Scoped composition: ${labels.join(' + ')}`,
    prompt,
    targetComponents: components.map((c) => c.name),
    requiresDesignSystemUsage: true,
  };
}

/**
 * Deterministically generates targeted UI evaluation prompts scoped strictly
 * to the PR's affected components (plus a composition task when 2+ components change).
 */
export function generateScopedPrompts(input: GenerateScopedPromptsInput): EvalTask[] {
  const { contract, targetComponents, tokensChanged = false } = input;
  const maxTasks = Math.max(0, Math.floor(input.maxTasks ?? DEFAULT_MAX_TASKS));

  if (maxTasks === 0 || targetComponents.length === 0) {
    return [];
  }

  // Deduplicate components by canonical name while preserving caller's deterministic order
  const uniqueComponents: ComponentDefinition[] = [];
  const seenNames = new Set<string>();
  for (const component of targetComponents) {
    if (!seenNames.has(component.name)) {
      seenNames.add(component.name);
      uniqueComponents.push(component);
    }
  }

  const includeComposition = uniqueComponents.length >= 2 && maxTasks >= 2;
  const singleTaskLimit = includeComposition
    ? Math.min(uniqueComponents.length, maxTasks - 1)
    : Math.min(uniqueComponents.length, maxTasks);

  const tasks: EvalTask[] = [];
  const usedSlugs = new Set<string>();

  for (let i = 0; i < singleTaskLimit; i++) {
    const component = uniqueComponents[i];
    if (!component) continue;
    const baseSlug = toSlug(component.tagName ?? component.name) || `component-${i + 1}`;
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    usedSlugs.add(slug);

    tasks.push(buildSingleComponentTask(contract, component, slug, tokensChanged));
  }

  if (includeComposition) {
    tasks.push(buildCompositionTask(contract, uniqueComponents, tokensChanged));
  }

  return tasks;
}
