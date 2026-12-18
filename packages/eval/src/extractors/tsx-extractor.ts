import type {
  ObservedComponentUsage,
  ObservedPropUsage,
  ObservedStyleDeclaration,
  SourceLocation,
} from '@ds-linter/core';
import ts from 'typescript';
import { extractCssDeclarations, extractInlineStyleDeclarations } from './css-extractor.js';

export interface TsxExtractOptions {
  /** Optional virtual or real file path for emitted source locations. */
  fileName?: string;
}

export interface TsxExtractionResult {
  componentUsages: ObservedComponentUsage[];
  styleDeclarations: ObservedStyleDeclaration[];
}

/**
 * React CSS properties where numeric values are unitless (not converted to `px`).
 */
const REACT_UNITLESS_STYLE_PROPERTIES = new Set<string>([
  'animationIterationCount',
  'aspectRatio',
  'borderImageOutset',
  'borderImageSlice',
  'borderImageWidth',
  'boxFlex',
  'boxFlexGroup',
  'boxOrdinalGroup',
  'columnCount',
  'columns',
  'flex',
  'flexGrow',
  'flexPositive',
  'flexShrink',
  'flexNegative',
  'flexOrder',
  'gridArea',
  'gridRow',
  'gridRowEnd',
  'gridRowSpan',
  'gridRowStart',
  'gridColumn',
  'gridColumnEnd',
  'gridColumnSpan',
  'gridColumnStart',
  'fontWeight',
  'lineClamp',
  'lineHeight',
  'opacity',
  'order',
  'orphans',
  'scale',
  'tabSize',
  'widows',
  'zIndex',
  'zoom',
  'fillOpacity',
  'floodOpacity',
  'stopOpacity',
  'strokeDasharray',
  'strokeDashoffset',
  'strokeMiterlimit',
  'strokeOpacity',
  'strokeWidth',
]);

function getNodeLocation(
  sourceFile: ts.SourceFile,
  node: ts.Node,
  fileName?: string,
): SourceLocation {
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  return {
    ...(fileName !== undefined ? { file: fileName } : {}),
    line: line + 1,
    column: character + 1,
  };
}

function getJsxTagName(tagName: ts.JsxTagNameExpression, sourceFile: ts.SourceFile): string {
  if (ts.isIdentifier(tagName)) {
    return tagName.text;
  }
  if (ts.isPropertyAccessExpression(tagName)) {
    return `${getJsxTagName(tagName.expression, sourceFile)}.${tagName.name.text}`;
  }
  if (ts.isJsxNamespacedName(tagName)) {
    return `${tagName.namespace.text}:${tagName.name.text}`;
  }
  return tagName.getText(sourceFile);
}

function getJsxAttributeName(name: ts.JsxAttributeName): string {
  if (ts.isIdentifier(name)) {
    return name.text;
  }
  return `${name.namespace.text}:${name.name.text}`;
}

function isComponentTagName(tagName: string): boolean {
  if (tagName.length === 0) return false;
  const firstChar = tagName[0];
  if (firstChar !== undefined && firstChar >= 'A' && firstChar <= 'Z') {
    return true;
  }
  if (tagName.includes('.') || tagName.includes('-')) {
    return true;
  }
  return false;
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (true) {
    if (ts.isParenthesizedExpression(current)) {
      current = current.expression;
    } else if (ts.isAsExpression(current)) {
      current = current.expression;
    } else if (ts.isSatisfiesExpression(current)) {
      current = current.expression;
    } else if (ts.isNonNullExpression(current)) {
      current = current.expression;
    } else {
      break;
    }
  }
  return current;
}

function extractStaticLiteral(expr: ts.Expression): string | number | boolean | undefined {
  const unwrapped = unwrapExpression(expr);

  if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
    return unwrapped.text;
  }
  if (ts.isNumericLiteral(unwrapped)) {
    return Number(unwrapped.text);
  }
  if (ts.isPrefixUnaryExpression(unwrapped) && ts.isNumericLiteral(unwrapped.operand)) {
    if (unwrapped.operator === ts.SyntaxKind.MinusToken) {
      return -Number(unwrapped.operand.text);
    }
    if (unwrapped.operator === ts.SyntaxKind.PlusToken) {
      return Number(unwrapped.operand.text);
    }
  }
  if (unwrapped.kind === ts.SyntaxKind.TrueKeyword) {
    return true;
  }
  if (unwrapped.kind === ts.SyntaxKind.FalseKeyword) {
    return false;
  }
  return undefined;
}

function extractJsxAttributeValue(attr: ts.JsxAttribute): string | number | boolean | undefined {
  if (!attr.initializer) {
    // Boolean shorthand attribute, e.g. <Button disabled />
    return true;
  }
  if (ts.isStringLiteral(attr.initializer)) {
    return attr.initializer.text;
  }
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    return extractStaticLiteral(attr.initializer.expression);
  }
  return undefined;
}

function getPropertyAssignmentName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  if (ts.isComputedPropertyName(name)) {
    const lit = extractStaticLiteral(name.expression);
    return lit !== undefined ? String(lit) : undefined;
  }
  return undefined;
}

function extractInlineStyleObject(
  obj: ts.ObjectLiteralExpression,
  sourceFile: ts.SourceFile,
  fileName: string | undefined,
  styleDeclarations: ObservedStyleDeclaration[],
): void {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) {
      continue;
    }
    const propName = getPropertyAssignmentName(prop.name);
    if (!propName) {
      continue;
    }

    const literalValue = extractStaticLiteral(prop.initializer);
    if (literalValue === undefined || typeof literalValue === 'boolean') {
      continue;
    }

    let formattedValue: string;
    if (typeof literalValue === 'number') {
      if (propName.startsWith('--') || REACT_UNITLESS_STYLE_PROPERTIES.has(propName)) {
        formattedValue = String(literalValue);
      } else {
        formattedValue = `${literalValue}px`;
      }
    } else {
      formattedValue = literalValue;
    }

    styleDeclarations.push({
      property: propName,
      value: formattedValue,
      location: getNodeLocation(sourceFile, prop, fileName),
    });
  }
}

function extractStyleAttribute(
  attr: ts.JsxAttribute,
  sourceFile: ts.SourceFile,
  fileName: string | undefined,
  styleDeclarations: ObservedStyleDeclaration[],
): void {
  if (!attr.initializer) {
    return;
  }
  if (ts.isStringLiteral(attr.initializer)) {
    const loc = getNodeLocation(sourceFile, attr.initializer, fileName);
    const decls = extractInlineStyleDeclarations(attr.initializer.text, {
      fileName,
      baseLine: loc.line,
      baseColumn: (loc.column ?? 1) + 1,
    });
    styleDeclarations.push(...decls);
    return;
  }
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    const unwrapped = unwrapExpression(attr.initializer.expression);
    if (ts.isObjectLiteralExpression(unwrapped)) {
      extractInlineStyleObject(unwrapped, sourceFile, fileName, styleDeclarations);
    }
  }
}

function extractDirectChildSlots(
  children: ts.NodeArray<ts.JsxChild>,
  sourceFile: ts.SourceFile,
  fileName: string | undefined,
): Array<{ name: string; location?: SourceLocation }> {
  const slots: Array<{ name: string; location?: SourceLocation }> = [];

  for (const child of children) {
    let attributes: ts.JsxAttributes | undefined;
    if (ts.isJsxElement(child)) {
      attributes = child.openingElement.attributes;
    } else if (ts.isJsxSelfClosingElement(child)) {
      attributes = child.attributes;
    }

    if (!attributes) {
      continue;
    }

    for (const attr of attributes.properties) {
      if (!ts.isJsxAttribute(attr)) {
        continue;
      }
      if (getJsxAttributeName(attr.name) !== 'slot') {
        continue;
      }
      const value = extractJsxAttributeValue(attr);
      if (typeof value === 'string' && value.trim().length > 0) {
        slots.push({
          name: value.trim(),
          location: getNodeLocation(sourceFile, attr, fileName),
        });
      }
    }
  }

  return slots;
}

function extractJsxStyleTagContent(
  element: ts.JsxElement,
  sourceFile: ts.SourceFile,
  fileName: string | undefined,
  styleDeclarations: ObservedStyleDeclaration[],
): void {
  for (const child of element.children) {
    if (ts.isJsxText(child)) {
      const text = child.getText(sourceFile);
      if (text.trim().length > 0) {
        const loc = getNodeLocation(sourceFile, child, fileName);
        styleDeclarations.push(
          ...extractCssDeclarations(text, {
            fileName,
            baseLine: loc.line,
            baseColumn: loc.column,
          }),
        );
      }
    } else if (ts.isJsxExpression(child) && child.expression) {
      const lit = extractStaticLiteral(child.expression);
      if (typeof lit === 'string' && lit.trim().length > 0) {
        const loc = getNodeLocation(sourceFile, child.expression, fileName);
        styleDeclarations.push(
          ...extractCssDeclarations(lit, {
            fileName,
            baseLine: loc.line,
            baseColumn: (loc.column ?? 1) + 1,
          }),
        );
      }
    }
  }
}

/**
 * Extracts component usages, props, named slots, and inline/tag style declarations
 * from TypeScript/TSX/JSX code using the TypeScript AST parser.
 */
export function extractTsxUsages(code: string, options?: TsxExtractOptions): TsxExtractionResult {
  const fileName = options?.fileName;
  const virtualFileName = fileName ?? 'snippet.tsx';
  const sourceFile = ts.createSourceFile(
    virtualFileName,
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );

  const componentUsages: ObservedComponentUsage[] = [];
  const styleDeclarations: ObservedStyleDeclaration[] = [];

  const inspectElement = (
    node: ts.JsxElement | ts.JsxSelfClosingElement,
    tagNameNode: ts.JsxTagNameExpression,
    attributes: ts.JsxAttributes,
    children?: ts.NodeArray<ts.JsxChild>,
  ): void => {
    const tagName = getJsxTagName(tagNameNode, sourceFile);

    // Always inspect inline styles on every JSX element (including native HTML wrappers like <div>)
    for (const attr of attributes.properties) {
      if (ts.isJsxAttribute(attr) && getJsxAttributeName(attr.name) === 'style') {
        extractStyleAttribute(attr, sourceFile, fileName, styleDeclarations);
      }
    }

    // Extract CSS inside <style>{`...`}</style> tags if present
    if (tagName === 'style' && ts.isJsxElement(node)) {
      extractJsxStyleTagContent(node, sourceFile, fileName, styleDeclarations);
    }

    if (isComponentTagName(tagName)) {
      const props: ObservedPropUsage[] = [];
      const isCustomElement = tagName.includes('-');

      for (const attr of attributes.properties) {
        if (!ts.isJsxAttribute(attr)) {
          continue;
        }
        const propName = getJsxAttributeName(attr.name);
        const literalValue = extractJsxAttributeValue(attr);
        props.push({
          name: propName,
          ...(literalValue !== undefined ? { literalValue } : {}),
          ...(isCustomElement ? { isAttribute: true } : {}),
          location: getNodeLocation(sourceFile, attr, fileName),
        });
      }

      const slots = children ? extractDirectChildSlots(children, sourceFile, fileName) : [];

      componentUsages.push({
        componentName: tagName,
        props,
        ...(slots.length > 0 ? { slots } : {}),
        location: getNodeLocation(sourceFile, node, fileName),
      });
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node)) {
      inspectElement(
        node,
        node.openingElement.tagName,
        node.openingElement.attributes,
        node.children,
      );
    } else if (ts.isJsxSelfClosingElement(node)) {
      inspectElement(node, node.tagName, node.attributes);
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return {
    componentUsages,
    styleDeclarations,
  };
}
