import {
  type ComponentContract,
  type ComponentDefinition,
  type CssCustomPropertyDefinition,
  type CssPartDefinition,
  type Deprecation,
  type DesignSystemInfo,
  type DesignToken,
  type EventDefinition,
  type PropDefinition,
  type SlotDefinition,
  parseComponentContract,
} from '../schema/component-contract.js';
import { parsePropType } from './type-parser.js';

const CSS_CUSTOM_PROPERTY_REGEX = /^--[a-zA-Z0-9_-]+$/;

interface CemType {
  text?: unknown;
}

interface CemAttribute {
  name?: unknown;
  fieldName?: unknown;
  description?: unknown;
  summary?: unknown;
  type?: CemType;
  default?: unknown;
  deprecated?: unknown;
  required?: unknown;
}

interface CemMember {
  kind?: unknown;
  name?: unknown;
  attribute?: unknown;
  privacy?: unknown;
  static?: unknown;
  description?: unknown;
  summary?: unknown;
  type?: CemType;
  default?: unknown;
  deprecated?: unknown;
  required?: unknown;
}

interface CemSlot {
  name?: unknown;
  description?: unknown;
  summary?: unknown;
}

interface CemEvent {
  name?: unknown;
  type?: CemType;
  description?: unknown;
  summary?: unknown;
  deprecated?: unknown;
}

interface CemCssPart {
  name?: unknown;
  description?: unknown;
  summary?: unknown;
}

interface CemCssProperty {
  name?: unknown;
  default?: unknown;
  description?: unknown;
  summary?: unknown;
}

interface CemDeclaration {
  kind?: unknown;
  name?: unknown;
  tagName?: unknown;
  customElement?: unknown;
  description?: unknown;
  summary?: unknown;
  deprecated?: unknown;
  attributes?: unknown;
  members?: unknown;
  slots?: unknown;
  events?: unknown;
  cssParts?: unknown;
  cssProperties?: unknown;
}

interface CemModule {
  path?: unknown;
  declarations?: unknown;
}

export interface CemIngestOptions {
  /** Optional source path recorded in `contract.metadata.sources`. */
  sourcePath?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asDeprecation(value: unknown): Deprecation | undefined {
  if (value === true) return true;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return undefined;
}

function asDescription(primary: unknown, fallback?: unknown): string | undefined {
  return asNonEmptyString(primary) ?? asNonEmptyString(fallback);
}

function asTypeText(typeObj: unknown): string | undefined {
  if (!isRecord(typeObj)) return undefined;
  return asNonEmptyString(typeObj.text);
}

function kebabToCamel(input: string): string {
  return input.replace(/-([a-zA-Z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function tagNameToPascal(tagName: string): string {
  return tagName
    .split(/[^a-zA-Z0-9]+/)
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join('');
}

function isEligibleMember(raw: unknown): raw is CemMember {
  if (!isRecord(raw)) return false;
  if (raw.kind !== 'field') return false;
  const name = asNonEmptyString(raw.name);
  if (!name || name.startsWith('#')) return false;
  if (raw.privacy === 'private' || raw.privacy === 'protected') return false;
  if (raw.static === true) return false;
  return true;
}

function mergeAttributesAndMembers(rawAttributes: unknown, rawMembers: unknown): PropDefinition[] {
  const members: CemMember[] = Array.isArray(rawMembers) ? rawMembers.filter(isEligibleMember) : [];
  const attributes: CemAttribute[] = Array.isArray(rawAttributes)
    ? rawAttributes.filter(isRecord)
    : [];

  const memberByName = new Map<string, CemMember>();
  const memberByAttribute = new Map<string, CemMember>();

  for (const member of members) {
    const memberName = asNonEmptyString(member.name);
    if (!memberName) continue;
    if (!memberByName.has(memberName)) {
      memberByName.set(memberName, member);
    }
    const memberAttr = asNonEmptyString(member.attribute);
    if (memberAttr && !memberByAttribute.has(memberAttr.toLowerCase())) {
      memberByAttribute.set(memberAttr.toLowerCase(), member);
    }
  }

  const matchedMemberNames = new Set<string>();
  const seenPropNames = new Set<string>();
  const props: PropDefinition[] = [];

  for (const attr of attributes) {
    const attrName = asNonEmptyString(attr.name);
    if (!attrName) continue;

    const explicitFieldName = asNonEmptyString(attr.fieldName);
    const camelAttr = kebabToCamel(attrName);

    const matchedMember =
      (explicitFieldName ? memberByName.get(explicitFieldName) : undefined) ??
      memberByAttribute.get(attrName.toLowerCase()) ??
      memberByName.get(attrName) ??
      memberByName.get(camelAttr);

    const matchedMemberName = matchedMember ? asNonEmptyString(matchedMember.name) : undefined;
    const propName = matchedMemberName ?? explicitFieldName ?? attrName;

    if (seenPropNames.has(propName)) {
      continue;
    }
    seenPropNames.add(propName);

    if (matchedMemberName) {
      matchedMemberNames.add(matchedMemberName);
    }

    const typeText = asTypeText(matchedMember?.type) ?? asTypeText(attr.type);
    const defaultValue = asNonEmptyString(matchedMember?.default) ?? asNonEmptyString(attr.default);
    const description =
      asDescription(matchedMember?.description, matchedMember?.summary) ??
      asDescription(attr.description, attr.summary);
    const deprecated = asDeprecation(matchedMember?.deprecated) ?? asDeprecation(attr.deprecated);
    const required = matchedMember?.required === true || attr.required === true;

    const prop: PropDefinition = {
      name: propName,
      attribute: attrName,
      type: parsePropType(typeText),
      required,
    };
    if (defaultValue !== undefined) prop.defaultValue = defaultValue;
    if (description !== undefined) prop.description = description;
    if (deprecated !== undefined) prop.deprecated = deprecated;

    props.push(prop);
  }

  for (const member of members) {
    const memberName = asNonEmptyString(member.name);
    if (!memberName || matchedMemberNames.has(memberName) || seenPropNames.has(memberName)) {
      continue;
    }
    seenPropNames.add(memberName);

    const memberAttr = asNonEmptyString(member.attribute);
    const typeText = asTypeText(member.type);
    const defaultValue = asNonEmptyString(member.default);
    const description = asDescription(member.description, member.summary);
    const deprecated = asDeprecation(member.deprecated);
    const required = member.required === true;

    const prop: PropDefinition = {
      name: memberName,
      type: parsePropType(typeText),
      required,
    };
    if (memberAttr !== undefined) prop.attribute = memberAttr;
    if (defaultValue !== undefined) prop.defaultValue = defaultValue;
    if (description !== undefined) prop.description = description;
    if (deprecated !== undefined) prop.deprecated = deprecated;

    props.push(prop);
  }

  return props;
}

function extractSlots(rawSlots: unknown): SlotDefinition[] {
  if (!Array.isArray(rawSlots)) return [];
  const seen = new Set<string>();
  const slots: SlotDefinition[] = [];

  for (const item of rawSlots) {
    if (!isRecord(item)) continue;
    const rawSlot = item as CemSlot;
    const name = typeof rawSlot.name === 'string' ? rawSlot.name.trim() : '';
    if (seen.has(name)) continue;
    seen.add(name);

    const description = asDescription(rawSlot.description, rawSlot.summary);
    const slot: SlotDefinition = { name };
    if (description !== undefined) slot.description = description;
    slots.push(slot);
  }

  return slots;
}

function extractEvents(rawEvents: unknown): EventDefinition[] {
  if (!Array.isArray(rawEvents)) return [];
  const seen = new Set<string>();
  const events: EventDefinition[] = [];

  for (const item of rawEvents) {
    if (!isRecord(item)) continue;
    const rawEvent = item as CemEvent;
    const name = asNonEmptyString(rawEvent.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const detailType = asTypeText(rawEvent.type);
    const description = asDescription(rawEvent.description, rawEvent.summary);
    const deprecated = asDeprecation(rawEvent.deprecated);

    const event: EventDefinition = { name };
    if (detailType !== undefined) event.detailType = detailType;
    if (description !== undefined) event.description = description;
    if (deprecated !== undefined) event.deprecated = deprecated;
    events.push(event);
  }

  return events;
}

function extractCssParts(rawParts: unknown): CssPartDefinition[] {
  if (!Array.isArray(rawParts)) return [];
  const seen = new Set<string>();
  const parts: CssPartDefinition[] = [];

  for (const item of rawParts) {
    if (!isRecord(item)) continue;
    const rawPart = item as CemCssPart;
    const name = asNonEmptyString(rawPart.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const description = asDescription(rawPart.description, rawPart.summary);
    const part: CssPartDefinition = { name };
    if (description !== undefined) part.description = description;
    parts.push(part);
  }

  return parts;
}

function extractCssProperties(rawCssProps: unknown): CssCustomPropertyDefinition[] {
  if (!Array.isArray(rawCssProps)) return [];
  const seen = new Set<string>();
  const cssProperties: CssCustomPropertyDefinition[] = [];

  for (const item of rawCssProps) {
    if (!isRecord(item)) continue;
    const rawProp = item as CemCssProperty;
    const name = asNonEmptyString(rawProp.name);
    if (!name || !CSS_CUSTOM_PROPERTY_REGEX.test(name) || seen.has(name)) {
      continue;
    }
    seen.add(name);

    const defaultValue = asNonEmptyString(rawProp.default);
    const description = asDescription(rawProp.description, rawProp.summary);

    const cssProp: CssCustomPropertyDefinition = { name };
    if (defaultValue !== undefined) cssProp.defaultValue = defaultValue;
    if (description !== undefined) cssProp.description = description;
    cssProperties.push(cssProp);
  }

  return cssProperties;
}

/**
 * Ingests a standard `custom-elements.json` (Custom Elements Manifest) payload
 * into canonical `ComponentDefinition[]`.
 */
export function ingestCustomElementsManifest(manifestJson: unknown): ComponentDefinition[] {
  if (!isRecord(manifestJson)) {
    throw new TypeError('Invalid Custom Elements Manifest: expected a JSON object.');
  }

  const rawModules = manifestJson.modules;
  if (rawModules === undefined) {
    return [];
  }
  if (!Array.isArray(rawModules)) {
    throw new TypeError('Invalid Custom Elements Manifest: "modules" must be an array.');
  }

  const components: ComponentDefinition[] = [];

  for (const rawModule of rawModules) {
    if (!isRecord(rawModule)) continue;
    const mod = rawModule as CemModule;
    const modulePath = asNonEmptyString(mod.path);
    const declarations = Array.isArray(mod.declarations) ? mod.declarations : [];

    for (const rawDecl of declarations) {
      if (!isRecord(rawDecl)) continue;
      const decl = rawDecl as CemDeclaration;

      if (decl.kind !== 'class') continue;
      const tagName = asNonEmptyString(decl.tagName);
      const isCustomElement = decl.customElement === true || tagName !== undefined;
      if (!isCustomElement) continue;

      const name = asNonEmptyString(decl.name) ?? (tagName ? tagNameToPascal(tagName) : undefined);
      if (!name) continue;

      const description = asDescription(decl.description, decl.summary);
      const deprecated = asDeprecation(decl.deprecated);

      const component: ComponentDefinition = {
        name,
        framework: 'web-components',
        props: mergeAttributesAndMembers(decl.attributes, decl.members),
        slots: extractSlots(decl.slots),
        events: extractEvents(decl.events),
        cssParts: extractCssParts(decl.cssParts),
        cssProperties: extractCssProperties(decl.cssProperties),
      };

      if (tagName !== undefined) component.tagName = tagName;
      if (description !== undefined) component.description = description;
      if (deprecated !== undefined) component.deprecated = deprecated;
      if (modulePath !== undefined) component.sourcePath = modulePath;

      components.push(component);
    }
  }

  return components;
}

/**
 * Ingests a Custom Elements Manifest JSON object together with design system metadata
 * and optional design tokens into a validated canonical `ComponentContract`.
 */
export function ingestCustomElementsContract(
  manifestJson: unknown,
  designSystem: DesignSystemInfo,
  tokens: DesignToken[] = [],
  options?: CemIngestOptions,
): ComponentContract {
  const components = ingestCustomElementsManifest(manifestJson);

  return parseComponentContract({
    designSystem,
    components,
    tokens,
    ...(options?.sourcePath
      ? {
          metadata: {
            sources: [
              {
                kind: 'custom-elements-manifest' as const,
                path: options.sourcePath,
              },
            ],
          },
        }
      : {}),
  });
}
