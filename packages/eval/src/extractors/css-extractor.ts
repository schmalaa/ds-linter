import type { ObservedStyleDeclaration, SourceLocation } from '@ds-linter/core';
import postcss from 'postcss';

export interface CssExtractOptions {
  /** Optional virtual or real file path for emitted source locations. */
  fileName?: string;
  /** 1-based starting line in the enclosing file (defaults to 1). */
  baseLine?: number;
  /** 1-based starting column in the enclosing file (defaults to 1). */
  baseColumn?: number;
}

function buildLocation(
  start: { line: number; column: number } | undefined,
  options?: CssExtractOptions,
): SourceLocation | undefined {
  const baseLine = options?.baseLine ?? 1;
  const baseColumn = options?.baseColumn ?? 1;

  if (!start) {
    if (options?.fileName === undefined && options?.baseLine === undefined) {
      return undefined;
    }
    return {
      ...(options?.fileName !== undefined ? { file: options.fileName } : {}),
      line: baseLine,
      column: baseColumn,
    };
  }

  const line = start.line === 1 ? baseLine : baseLine + start.line - 1;
  const column = start.line === 1 ? baseColumn + start.column - 1 : start.column;

  return {
    ...(options?.fileName !== undefined ? { file: options.fileName } : {}),
    line,
    column,
  };
}

/**
 * Extracts CSS style declarations from a full CSS stylesheet using PostCSS.
 * Gracefully ignores malformed CSS without throwing.
 */
export function extractCssDeclarations(
  css: string,
  options?: CssExtractOptions,
): ObservedStyleDeclaration[] {
  const trimmed = css.trim();
  if (trimmed.length === 0) {
    return [];
  }

  try {
    const root = postcss.parse(css, { from: options?.fileName });
    const declarations: ObservedStyleDeclaration[] = [];

    root.walkDecls((decl) => {
      const property = decl.prop.trim();
      const value = decl.value.trim();
      if (property.length === 0 || value.length === 0) {
        return;
      }

      const location = buildLocation(decl.source?.start, options);
      declarations.push({
        property,
        value,
        ...(location !== undefined ? { location } : {}),
      });
    });

    return declarations;
  } catch {
    return [];
  }
}

/**
 * Extracts CSS style declarations from an inline HTML `style="..."` attribute string.
 * Gracefully ignores malformed inline style strings without throwing.
 */
export function extractInlineStyleDeclarations(
  inlineStyle: string,
  options?: CssExtractOptions,
): ObservedStyleDeclaration[] {
  return extractCssDeclarations(inlineStyle, options);
}
