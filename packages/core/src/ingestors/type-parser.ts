import type { PropLiteralValue, PropType } from '../schema/component-contract.js';

const NUMBER_LITERAL_REGEX = /^-?\d+(?:\.\d+)?$/;

const NODE_TYPE_NAMES = new Set<string>([
  'ReactNode',
  'React.ReactNode',
  'ReactElement',
  'React.ReactElement',
  'JSX.Element',
  'React.JSX.Element',
  'ReactChild',
  'React.ReactChild',
  'ReactFragment',
  'React.ReactFragment',
  'ReactPortal',
  'React.ReactPortal',
  'TemplateResult',
]);

const OBJECT_TYPE_PREFIXES = [
  'Record<',
  'Partial<',
  'Required<',
  'Readonly<',
  'Pick<',
  'Omit<',
  'Map<',
  'Set<',
];

const OBJECT_TYPE_NAMES = new Set<string>([
  'object',
  'Object',
  'CSSProperties',
  'React.CSSProperties',
]);

const FUNCTION_TYPE_NAMES = new Set<string>(['Function', 'CallableFunction', 'VoidFunction']);

const NULLISH_MEMBERS = new Set<string>(['undefined', 'null', 'void']);

const OPEN_ENDED_UNION_MEMBERS = new Set<string>([
  'string',
  'String',
  'number',
  'Number',
  'bigint',
  'any',
  'unknown',
  'object',
  'Object',
]);

/**
 * Strips one or more pairs of balanced outer parentheses when they wrap the entire expression
 * (and do not belong to an arrow function parameter list like `(e: Event) => void`).
 */
function stripOuterParens(input: string): string {
  let current = input.trim();
  while (current.startsWith('(') && current.endsWith(')')) {
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;
    let wrapsEntire = true;

    for (let i = 0; i < current.length; i++) {
      const ch = current[i];
      const prev = i > 0 ? current[i - 1] : '';

      if (inSingle) {
        if (ch === "'" && prev !== '\\') inSingle = false;
        continue;
      }
      if (inDouble) {
        if (ch === '"' && prev !== '\\') inDouble = false;
        continue;
      }
      if (inBacktick) {
        if (ch === '`' && prev !== '\\') inBacktick = false;
        continue;
      }

      if (ch === "'") {
        inSingle = true;
      } else if (ch === '"') {
        inDouble = true;
      } else if (ch === '`') {
        inBacktick = true;
      } else if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
        if (depth === 0 && i < current.length - 1) {
          wrapsEntire = false;
          break;
        }
      }
    }

    if (!wrapsEntire || depth !== 0) {
      break;
    }
    current = current.slice(1, -1).trim();
  }
  return current;
}

/**
 * Splits a TypeScript type string on a single-character delimiter (e.g. `|` or `&`)
 * only at the top level (outside quotes, parens, brackets, braces, and generics).
 */
function splitTopLevel(input: string, delimiter: '|' | '&'): string[] {
  const parts: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let angleDepth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let start = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const prev = i > 0 ? input[i - 1] : '';

    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inBacktick) {
      if (ch === '`' && prev !== '\\') inBacktick = false;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '`') {
      inBacktick = true;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      if (parenDepth > 0) parenDepth -= 1;
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      if (bracketDepth > 0) bracketDepth -= 1;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      if (braceDepth > 0) braceDepth -= 1;
    } else if (ch === '<') {
      angleDepth += 1;
    } else if (ch === '>' && prev !== '=') {
      if (angleDepth > 0) angleDepth -= 1;
    } else if (
      ch === delimiter &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      angleDepth === 0
    ) {
      const segment = input.slice(start, i).trim();
      if (segment.length > 0) {
        parts.push(segment);
      }
      start = i + 1;
    }
  }

  const tail = input.slice(start).trim();
  if (tail.length > 0) {
    parts.push(tail);
  }

  return parts;
}

/**
 * Checks whether an expression contains a top-level arrow `=>`.
 */
function hasTopLevelArrow(input: string): boolean {
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let angleDepth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = i + 1 < input.length ? input[i + 1] : '';
    const prev = i > 0 ? input[i - 1] : '';

    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
      continue;
    }
    if (inBacktick) {
      if (ch === '`' && prev !== '\\') inBacktick = false;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '`') {
      inBacktick = true;
    } else if (ch === '(') {
      parenDepth += 1;
    } else if (ch === ')') {
      if (parenDepth > 0) parenDepth -= 1;
    } else if (ch === '[') {
      bracketDepth += 1;
    } else if (ch === ']') {
      if (bracketDepth > 0) bracketDepth -= 1;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      if (braceDepth > 0) braceDepth -= 1;
    } else if (ch === '<') {
      angleDepth += 1;
    } else if (ch === '>' && prev !== '=') {
      if (angleDepth > 0) angleDepth -= 1;
    } else if (
      ch === '=' &&
      next === '>' &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      angleDepth === 0
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Attempts to parse a single type token as a literal value (string, number, or boolean).
 */
function parseLiteralValue(member: string): PropLiteralValue | undefined {
  const trimmed = stripOuterParens(member);

  // Single-quoted string literal
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    const inner = trimmed.slice(1, -1);
    if (!/(?<!\\)'/.test(inner)) {
      return inner.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    }
  }

  // Double-quoted string literal
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    const inner = trimmed.slice(1, -1);
    if (!/(?<!\\)"/.test(inner)) {
      return inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
  }

  // Static template literal without interpolations
  if (
    trimmed.length >= 2 &&
    trimmed.startsWith('`') &&
    trimmed.endsWith('`') &&
    !trimmed.includes('${')
  ) {
    const inner = trimmed.slice(1, -1);
    if (!/(?<!\\)`/.test(inner)) {
      return inner.replace(/\\`/g, '`').replace(/\\\\/g, '\\');
    }
  }

  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;

  if (NUMBER_LITERAL_REGEX.test(trimmed)) {
    const parsed = Number(trimmed);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }

  return undefined;
}

function isNodeType(member: string): boolean {
  if (NODE_TYPE_NAMES.has(member)) return true;
  const genericBase = member.split('<')[0]?.trim();
  if (genericBase && NODE_TYPE_NAMES.has(genericBase)) {
    return true;
  }
  return false;
}

function isFunctionType(member: string): boolean {
  if (hasTopLevelArrow(member)) return true;
  if (FUNCTION_TYPE_NAMES.has(member)) return true;
  if (/^function\s*\(/i.test(member)) return true;
  const genericBase = member.split('<')[0]?.trim() ?? '';
  if (/EventHandler$/.test(genericBase)) return true;
  return false;
}

function isArrayType(member: string): boolean {
  const normalized = member.replace(/^readonly\s+/, '').trim();
  if (normalized.endsWith('[]')) return true;
  if (
    (normalized.startsWith('Array<') || normalized.startsWith('ReadonlyArray<')) &&
    normalized.endsWith('>')
  ) {
    return true;
  }
  if (normalized.startsWith('[') && normalized.endsWith(']')) return true;
  return false;
}

function isObjectType(member: string): boolean {
  if (OBJECT_TYPE_NAMES.has(member)) return true;
  if (member.startsWith('{') && member.endsWith('}')) return true;
  if (OBJECT_TYPE_PREFIXES.some((prefix) => member.startsWith(prefix)) && member.endsWith('>')) {
    return true;
  }
  return false;
}

function isOpenEndedStringIntersection(member: string): boolean {
  const stripped = stripOuterParens(member);
  const parts = splitTopLevel(stripped, '&');
  if (parts.length < 2) return false;
  return parts.some((p) => {
    const clean = stripOuterParens(p);
    return clean === 'string' || clean === 'number';
  });
}

function classifySingleMember(member: string, raw: string): PropType {
  // Strip JSDoc nullable/non-nullable prefixes (?string, !number)
  const cleaned = stripOuterParens(member.replace(/^[?!]+/, '').trim());

  const literal = parseLiteralValue(cleaned);
  if (literal !== undefined) {
    return { kind: 'enum', raw, values: [literal] };
  }

  if (cleaned === 'string' || cleaned === 'String') {
    return { kind: 'string', raw };
  }
  if (cleaned === 'number' || cleaned === 'Number' || cleaned === 'bigint') {
    return { kind: 'number', raw };
  }
  if (cleaned === 'boolean' || cleaned === 'Boolean') {
    return { kind: 'boolean', raw };
  }
  if (isFunctionType(cleaned)) {
    return { kind: 'function', raw };
  }
  if (isNodeType(cleaned)) {
    return { kind: 'node', raw };
  }
  if (isArrayType(cleaned)) {
    return { kind: 'array', raw };
  }
  if (isObjectType(cleaned)) {
    return { kind: 'object', raw };
  }

  // Intersection types (e.g., BaseProps & ExtraProps) generally represent objects
  if (splitTopLevel(cleaned, '&').length > 1) {
    if (isOpenEndedStringIntersection(cleaned)) {
      return { kind: 'string', raw };
    }
    return { kind: 'object', raw };
  }

  // Template literal string patterns like `${string}px` behave as strings
  if (cleaned.startsWith('`') && cleaned.endsWith('`') && cleaned.includes('${')) {
    return { kind: 'string', raw };
  }

  return { kind: 'unknown', raw };
}

function deduplicateLiterals(values: PropLiteralValue[]): PropLiteralValue[] {
  const seen = new Set<string>();
  const result: PropLiteralValue[] = [];
  for (const val of values) {
    const key = `${typeof val}:${String(val)}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(val);
    }
  }
  return result;
}

/**
 * Deterministically parses a TypeScript or JSDoc type expression string into a
 * normalized `PropType` (`{ kind, raw, values? }`).
 */
export function parsePropType(rawType: string | undefined): PropType {
  if (!rawType) {
    return { kind: 'unknown', raw: 'unknown' };
  }

  const raw = rawType.trim().replace(/\s+/g, ' ');
  if (raw.length === 0) {
    return { kind: 'unknown', raw: 'unknown' };
  }

  const unwrapped = stripOuterParens(raw);
  const rawParts = splitTopLevel(unwrapped, '|');
  const effectiveMembers = rawParts
    .map((part) => stripOuterParens(part))
    .filter((part) => part.length > 0 && !NULLISH_MEMBERS.has(part));

  if (effectiveMembers.length === 0) {
    return { kind: 'unknown', raw };
  }

  if (effectiveMembers.length === 1) {
    const single = effectiveMembers[0];
    if (single === undefined) {
      return { kind: 'unknown', raw };
    }
    return classifySingleMember(single, raw);
  }

  // Multi-member union: inspect whether all members are closed literals or mixed
  const literals: PropLiteralValue[] = [];
  let hasNonLiteral = false;
  let hasBooleanKeyword = false;
  let isOpenEnded = false;

  for (const member of effectiveMembers) {
    const literal = parseLiteralValue(member);
    if (literal !== undefined) {
      literals.push(literal);
      continue;
    }

    hasNonLiteral = true;
    const cleaned = stripOuterParens(member.replace(/^[?!]+/, '').trim());

    if (cleaned === 'boolean' || cleaned === 'Boolean') {
      hasBooleanKeyword = true;
      continue;
    }

    if (
      OPEN_ENDED_UNION_MEMBERS.has(cleaned) ||
      isOpenEndedStringIntersection(cleaned) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`') && cleaned.includes('${'))
    ) {
      isOpenEnded = true;
    } else {
      // Unresolved named type, object, array, function, etc. — treat union as open-ended
      // so validators do not emit false-positive invalid-enum-value diagnostics.
      isOpenEnded = true;
    }
  }

  // Pure literal union (e.g., `'s' | 'm' | 'l'` or `1 | 2 | 3`)
  if (!hasNonLiteral) {
    const uniqueLiterals = deduplicateLiterals(literals);
    // `true | false` is semantically a boolean
    if (
      uniqueLiterals.length === 2 &&
      uniqueLiterals.includes(true) &&
      uniqueLiterals.includes(false)
    ) {
      return { kind: 'boolean', raw };
    }
    return {
      kind: 'enum',
      raw,
      values: uniqueLiterals,
    };
  }

  // Closed mixed union of literals + `boolean` (e.g., `boolean | 'indeterminate'`)
  if (!isOpenEnded && hasBooleanKeyword && literals.length > 0) {
    const combined = deduplicateLiterals([...literals, true, false]);
    return {
      kind: 'union',
      raw,
      values: combined,
    };
  }

  // Open-ended or non-literal mixed union (e.g., `'auto' | string`, `string | number`)
  return {
    kind: 'union',
    raw,
  };
}
