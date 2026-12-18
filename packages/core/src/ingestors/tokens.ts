import postcss from 'postcss';
import type {
  Deprecation,
  DesignToken,
  DesignTokenCategory,
} from '../schema/component-contract.js';

const CSS_VAR_NAME_REGEX = /^--[a-zA-Z0-9_-]+$/;

const COLOR_VALUE_REGEX =
  /^(?:#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|lch|lab|hwb|color|color-mix)\s*\()/i;
const DURATION_VALUE_REGEX = /^\d+(?:\.\d+)?m?s$/i;
const TIMING_VALUE_REGEX = /^(?:cubic-bezier|linear|steps)\s*\(/i;
const DIMENSION_VALUE_REGEX = /^-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|vmin|vmax|ch|ex|%)$/i;
const SHADOW_VALUE_REGEX =
  /(?:^|\s)(?:-?\d+(?:\.\d+)?(?:px|rem|em)\s+){2,}.*(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(|oklch\()/i;

export interface DtcgIngestOptions {
  /**
   * Optional CSS custom property prefix to synthesize `cssVariable` names for DTCG tokens
   * that do not declare one explicitly (e.g. `'--sl-'` or `'--'`).
   */
  cssVariablePrefix?: string;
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

/**
 * Infers a canonical `DesignTokenCategory` from a token's name (dot/kebab/camel path or
 * CSS custom property name) and optional raw value.
 */
export function inferTokenCategory(name: string, value?: string): DesignTokenCategory {
  const normalized = name
    .replace(/^--/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
  const trimmedValue = value?.trim() ?? '';

  // 1. Radius (must run before border so `border-radius` maps to `radius`)
  if (/(?:^|[-._/])(radius|radii|rounded|corner)(?:[-._/]|$)/.test(normalized)) {
    return 'radius';
  }

  // 2. Shadow / elevation (unless explicitly a shadow color token without a shadow value)
  if (/(?:^|[-._/])(shadow|elevation|drop-shadow)(?:[-._/]|$)/.test(normalized)) {
    if (
      /(?:^|[-._/])(color|colour)(?:[-._/]|$)/.test(normalized) &&
      trimmedValue.length > 0 &&
      !SHADOW_VALUE_REGEX.test(trimmedValue) &&
      COLOR_VALUE_REGEX.test(trimmedValue)
    ) {
      return 'color';
    }
    return 'shadow';
  }

  // 3. Z-index / layering
  if (/(?:^|[-._/])(z-?index|z|layer)(?:[-._/]|$)/.test(normalized)) {
    return 'zIndex';
  }

  // 4. Opacity
  if (/(?:^|[-._/])(opacity|alpha)(?:[-._/]|$)/.test(normalized)) {
    return 'opacity';
  }

  // 5. Duration / transition / motion
  if (
    /(?:^|[-._/])(duration|transition|delay|timing|easing|motion|speed)(?:[-._/]|$)/.test(
      normalized,
    )
  ) {
    return 'duration';
  }

  // 6. Color (runs before border & typography so `border-color` and `text-color` map to `color`)
  if (
    /(?:^|[-._/])(color|colour|bg|background|fg|foreground|surface|accent|brand|neutral|danger|warning|success|info|fill|tint|shade|palette)(?:[-._/]|$)/.test(
      normalized,
    )
  ) {
    return 'color';
  }

  // 7. Typography
  if (
    /(?:^|[-._/])(font|text|type|typography|line-?height|letter-?spacing|tracking|leading|heading|body|mono|sans|serif)(?:[-._/]|$)/.test(
      normalized,
    )
  ) {
    return 'typography';
  }

  // 8. Border / outline / stroke
  if (/(?:^|[-._/])(border|outline|stroke|divider)(?:[-._/]|$)/.test(normalized)) {
    return 'border';
  }

  // 9. Spacing / sizing
  if (
    /(?:^|[-._/])(space|spacing|gap|padding|margin|gutter|inset|stack|size|width|height)(?:[-._/]|$)/.test(
      normalized,
    )
  ) {
    return 'spacing';
  }

  // 10. Value-based heuristics when the name is generic
  if (trimmedValue.length > 0) {
    if (SHADOW_VALUE_REGEX.test(trimmedValue)) return 'shadow';
    if (COLOR_VALUE_REGEX.test(trimmedValue)) return 'color';
    if (DURATION_VALUE_REGEX.test(trimmedValue) || TIMING_VALUE_REGEX.test(trimmedValue)) {
      return 'duration';
    }
    if (DIMENSION_VALUE_REGEX.test(trimmedValue)) return 'spacing';
  }

  return 'other';
}

function mapDtcgTypeToCategory(
  dtcgType: string | undefined,
  tokenName: string,
  value: string,
): DesignTokenCategory {
  if (!dtcgType) {
    return inferTokenCategory(tokenName, value);
  }

  const normalized = dtcgType.trim().toLowerCase();
  switch (normalized) {
    case 'color':
      return 'color';
    case 'spacing':
    case 'space':
    case 'sizing':
      return 'spacing';
    case 'radius':
    case 'borderradius':
    case 'border-radius':
      return 'radius';
    case 'fontfamily':
    case 'font-family':
    case 'fontweight':
    case 'font-weight':
    case 'fontsize':
    case 'font-size':
    case 'lineheight':
    case 'line-height':
    case 'letterspacing':
    case 'letter-spacing':
    case 'typography':
      return 'typography';
    case 'shadow':
    case 'boxshadow':
    case 'box-shadow':
      return 'shadow';
    case 'border':
    case 'borderwidth':
    case 'border-width':
    case 'strokestyle':
      return 'border';
    case 'zindex':
    case 'z-index':
      return 'zIndex';
    case 'duration':
    case 'cubicbezier':
    case 'transition':
      return 'duration';
    case 'opacity':
      return 'opacity';
    case 'dimension': {
      // DTCG uses `dimension` for spacing, radius, fontSize, borderWidth, etc.
      const inferred = inferTokenCategory(tokenName, value);
      return inferred === 'other' ? 'spacing' : inferred;
    }
    case 'number':
      return inferTokenCategory(tokenName, value);
    default:
      return inferTokenCategory(tokenName, value);
  }
}

function serializeTokenValue(rawValue: unknown): string | undefined {
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof rawValue === 'number' || typeof rawValue === 'boolean') {
    return String(rawValue);
  }
  if (Array.isArray(rawValue)) {
    const serialized = JSON.stringify(rawValue);
    return serialized.length > 0 ? serialized : undefined;
  }
  if (isRecord(rawValue)) {
    // W3C DTCG structured dimension value: { value: 16, unit: "px" }
    if (
      (typeof rawValue.value === 'number' || typeof rawValue.value === 'string') &&
      typeof rawValue.unit === 'string'
    ) {
      return `${String(rawValue.value)}${rawValue.unit}`;
    }
    // W3C DTCG structured color value: { colorSpace: "srgb", components: [...], hex: "#..." }
    if (typeof rawValue.hex === 'string' && rawValue.hex.trim().length > 0) {
      return rawValue.hex.trim();
    }
    const serialized = JSON.stringify(rawValue);
    return serialized.length > 0 ? serialized : undefined;
  }
  return undefined;
}

function containsNestedTokens(obj: Record<string, unknown>): boolean {
  for (const [key, val] of Object.entries(obj)) {
    if (key.startsWith('$')) continue;
    if (isRecord(val)) {
      if ('$value' in val || 'value' in val || containsNestedTokens(val)) {
        return true;
      }
    }
  }
  return false;
}

function isLegacyStyleDictionaryLeaf(node: Record<string, unknown>): boolean {
  if (!('value' in node) || '$value' in node) return false;
  const val = node.value;
  if (val === undefined || val === null) return false;
  if (isRecord(val) && containsNestedTokens(val)) {
    return false;
  }
  return true;
}

function extractExplicitCssVariable(node: Record<string, unknown>): string | undefined {
  const direct = asNonEmptyString(node.cssVariable);
  if (direct && CSS_VAR_NAME_REGEX.test(direct)) return direct;

  if (isRecord(node.$extensions)) {
    for (const extVal of Object.values(node.$extensions)) {
      if (isRecord(extVal)) {
        const candidate = asNonEmptyString(extVal.cssVariable);
        if (candidate && CSS_VAR_NAME_REGEX.test(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

function synthesizeCssVariable(path: string[], prefix: string): string | undefined {
  const normalizedPrefix = prefix.startsWith('--') ? prefix : `--${prefix}`;
  const slug = path
    .join('-')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (slug.length === 0) return undefined;
  const candidate = `${normalizedPrefix}${slug}`;
  return CSS_VAR_NAME_REGEX.test(candidate) ? candidate : undefined;
}

function walkDtcgNode(
  node: Record<string, unknown>,
  path: string[],
  inheritedType: string | undefined,
  tokens: DesignToken[],
  options?: DtcgIngestOptions,
): void {
  const localType = asNonEmptyString(node.$type) ?? asNonEmptyString(node.type) ?? inheritedType;

  // W3C DTCG leaf token (`$value`)
  if ('$value' in node && path.length > 0) {
    const serialized = serializeTokenValue(node.$value);
    if (serialized !== undefined) {
      const name = path.join('.');
      const category = mapDtcgTypeToCategory(localType, name, serialized);
      const description = asNonEmptyString(node.$description);
      const deprecated = asDeprecation(node.$deprecated);
      const cssVariable =
        extractExplicitCssVariable(node) ??
        (options?.cssVariablePrefix
          ? synthesizeCssVariable(path, options.cssVariablePrefix)
          : undefined);

      const token: DesignToken = {
        name,
        category,
        value: serialized,
      };
      if (cssVariable !== undefined) token.cssVariable = cssVariable;
      if (description !== undefined) token.description = description;
      if (deprecated !== undefined) token.deprecated = deprecated;

      tokens.push(token);
    }
    return;
  }

  // Legacy Style Dictionary leaf token (`{ value, type?, description?, comment?, deprecated? }`)
  if (isLegacyStyleDictionaryLeaf(node) && path.length > 0) {
    const serialized = serializeTokenValue(node.value);
    if (serialized !== undefined) {
      const name = path.join('.');
      const category = mapDtcgTypeToCategory(localType, name, serialized);
      const description = asNonEmptyString(node.description) ?? asNonEmptyString(node.comment);
      const deprecated = asDeprecation(node.deprecated);
      const cssVariable =
        extractExplicitCssVariable(node) ??
        (options?.cssVariablePrefix
          ? synthesizeCssVariable(path, options.cssVariablePrefix)
          : undefined);

      const token: DesignToken = {
        name,
        category,
        value: serialized,
      };
      if (cssVariable !== undefined) token.cssVariable = cssVariable;
      if (description !== undefined) token.description = description;
      if (deprecated !== undefined) token.deprecated = deprecated;

      tokens.push(token);
    }
    return;
  }

  // Support DTCG `$root` token representing the group's own default value
  if (isRecord(node.$root) && path.length > 0) {
    walkDtcgNode(node.$root, path, localType, tokens, options);
  }

  // Recurse into child token groups/entries, skipping `$`-prefixed metadata keys
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    if (!isRecord(child)) continue;
    walkDtcgNode(child, [...path, key], localType, tokens, options);
  }
}

/**
 * Ingests W3C Design Tokens Community Group (DTCG) JSON (supporting group-level inherited
 * `$type`, `$value`, `$description`, `$deprecated`, `$root`) as well as legacy Style
 * Dictionary `{ value, type }` token trees into canonical `DesignToken[]`.
 */
export function ingestDtcgTokens(json: unknown, options?: DtcgIngestOptions): DesignToken[] {
  if (!isRecord(json)) {
    throw new TypeError('Invalid DTCG tokens payload: expected a JSON object.');
  }

  const tokens: DesignToken[] = [];
  walkDtcgNode(json, [], undefined, tokens, options);
  return tokens;
}

function isDefaultRootSelector(decl: postcss.Declaration): boolean {
  const parent = decl.parent;
  if (!parent || parent.type !== 'rule') return false;
  // Ignore `:root`/`:host` nested inside conditional at-rules like `@media (prefers-color-scheme: dark)`
  let ancestor: postcss.AnyNode | postcss.Document | undefined = parent.parent;
  while (ancestor) {
    if (ancestor.type === 'atrule') return false;
    ancestor = ancestor.parent;
  }
  const selector = parent.selector.trim();
  return /(?:^|,)\s*(?::root|:host)\s*(?:,|$)/.test(selector);
}

function extractPrecedingCommentMetadata(decl: postcss.Declaration): {
  description?: string;
  deprecated?: Deprecation;
} {
  const prev = decl.prev();
  if (!prev || prev.type !== 'comment') return {};

  const text = prev.text.trim();
  if (text.length === 0) return {};

  const deprecatedMatch = text.match(/@deprecated(?:\s+(.*))?/i);
  if (deprecatedMatch) {
    const reason = deprecatedMatch[1]?.trim();
    const cleanedDesc = text.replace(/@deprecated.*$/i, '').trim();
    return {
      ...(cleanedDesc.length > 0 ? { description: cleanedDesc } : {}),
      deprecated: reason && reason.length > 0 ? reason : true,
    };
  }

  return { description: text };
}

/**
 * Ingests CSS custom property declarations (`--*`) from a CSS stylesheet using PostCSS
 * into canonical `DesignToken[]`, inferring each token's category deterministically.
 */
export function ingestCssVariables(css: string): DesignToken[] {
  const root = postcss.parse(css);
  const byVar = new Map<string, { token: DesignToken; fromRootSelector: boolean }>();

  root.walkDecls((decl) => {
    const prop = decl.prop.trim();
    if (!CSS_VAR_NAME_REGEX.test(prop)) {
      return;
    }

    const value = decl.value.trim();
    if (value.length === 0) {
      return;
    }

    const fromRoot = isDefaultRootSelector(decl);
    const existing = byVar.get(prop);
    // Keep the canonical `:root`/`:host` value when dark-mode/theme overrides appear later
    if (existing && (existing.fromRootSelector || !fromRoot)) {
      return;
    }

    const name = prop.replace(/^--/, '');
    const category = inferTokenCategory(name, value);
    const commentMeta = extractPrecedingCommentMetadata(decl);

    const token: DesignToken = {
      name,
      cssVariable: prop,
      category,
      value,
    };
    if (commentMeta.description !== undefined) token.description = commentMeta.description;
    if (commentMeta.deprecated !== undefined) token.deprecated = commentMeta.deprecated;

    byVar.set(prop, { token, fromRootSelector: fromRoot });
  });

  return [...byVar.values()].map((entry) => entry.token);
}
