import type {
  ObservedComponentUsage,
  ObservedPropUsage,
  ObservedStyleDeclaration,
  SourceLocation,
} from '@ds-linter/core';
import { type DefaultTreeAdapterTypes, parse, parseFragment } from 'parse5';
import ts from 'typescript';
import { extractCssDeclarations, extractInlineStyleDeclarations } from './css-extractor.js';

export interface HtmlExtractOptions {
  /** Optional virtual or real file path for emitted source locations. */
  fileName?: string;
  /**
   * Additional tag names (case-insensitive) to treat as design system components
   * alongside standard hyphenated custom elements (`<sl-button>`, etc.).
   */
  recognizedTags?: Iterable<string>;
}

export interface HtmlExtractionResult {
  componentUsages: ObservedComponentUsage[];
  styleDeclarations: ObservedStyleDeclaration[];
}

/**
 * Standard HTML `on*` event handler attributes (lowercase) that map to DOM events
 * rather than component props.
 */
const STANDARD_HTML_EVENT_ATTRIBUTES = new Set<string>([
  'onabort',
  'onanimationend',
  'onanimationiteration',
  'onanimationstart',
  'onblur',
  'oncancel',
  'oncanplay',
  'onchange',
  'onclick',
  'onclose',
  'oncontextmenu',
  'oncopy',
  'oncut',
  'ondblclick',
  'ondrag',
  'ondragend',
  'ondragenter',
  'ondragleave',
  'ondragover',
  'ondragstart',
  'ondrop',
  'onerror',
  'onfocus',
  'onfocusin',
  'onfocusout',
  'oninput',
  'oninvalid',
  'onkeydown',
  'onkeypress',
  'onkeyup',
  'onload',
  'onmousedown',
  'onmouseenter',
  'onmouseleave',
  'onmousemove',
  'onmouseout',
  'onmouseover',
  'onmouseup',
  'onpaste',
  'onpointercancel',
  'onpointerdown',
  'onpointerenter',
  'onpointerleave',
  'onpointermove',
  'onpointerout',
  'onpointerover',
  'onpointerup',
  'onreset',
  'onresize',
  'onscroll',
  'onselect',
  'onsubmit',
  'ontoggle',
  'ontouchcancel',
  'ontouchend',
  'ontouchmove',
  'ontouchstart',
  'ontransitionend',
  'onwheel',
]);

function isElement(node: DefaultTreeAdapterTypes.Node): node is DefaultTreeAdapterTypes.Element {
  return 'tagName' in node;
}

function isTextNode(node: DefaultTreeAdapterTypes.Node): node is DefaultTreeAdapterTypes.TextNode {
  return node.nodeName === '#text';
}

function isTemplate(
  node: DefaultTreeAdapterTypes.Element,
): node is DefaultTreeAdapterTypes.Template {
  return node.tagName === 'template' && 'content' in node;
}

function toSourceLocation(
  loc: { startLine: number; startCol: number } | undefined | null,
  fileName?: string,
): SourceLocation | undefined {
  if (!loc) {
    return fileName !== undefined ? { file: fileName } : undefined;
  }
  return {
    ...(fileName !== undefined ? { file: fileName } : {}),
    line: loc.startLine,
    column: loc.startCol,
  };
}

function isDynamicTemplateExpression(value: string): boolean {
  return /\$\{[\s\S]*\}/.test(value);
}

/**
 * Classifies an HTML attribute as either a component event binding or a normal attribute/prop.
 */
function classifyEventAttribute(
  attrNameLower: string,
  rawAttrSlice: string | undefined,
): string | undefined {
  // Lit-style `@sl-change="..."` or `@click="..."`
  if (attrNameLower.startsWith('@') && attrNameLower.length > 1) {
    return attrNameLower.slice(1);
  }

  // Hyphenated `on-sl-change="..."`
  if (attrNameLower.startsWith('on-') && attrNameLower.length > 3) {
    return attrNameLower.slice(3);
  }

  // Standard HTML `onclick`, `onchange`, `onsubmit`, etc.
  if (STANDARD_HTML_EVENT_ATTRIBUTES.has(attrNameLower)) {
    return attrNameLower.slice(2);
  }

  // Hyphenated custom event prefixed with `on`, e.g. `onsl-change="..."`
  if (/^on[a-z][a-z0-9]*-[a-z0-9-]+$/.test(attrNameLower)) {
    return attrNameLower.slice(2);
  }

  // CamelCase `onSomething` written in HTML (recover original casing from source slice)
  if (rawAttrSlice) {
    const rawName = rawAttrSlice.split('=')[0]?.trim() ?? '';
    if (/^on[A-Z][A-Za-z0-9]*$/.test(rawName)) {
      return rawName;
    }
  }

  return undefined;
}

function getElementTextAndLocation(element: DefaultTreeAdapterTypes.Element): {
  text: string;
  baseLine: number;
  baseColumn: number;
} {
  let text = '';
  let baseLine = element.sourceCodeLocation?.startTag?.endLine ?? 1;
  let baseColumn = element.sourceCodeLocation?.startTag?.endCol ?? 1;
  let foundFirstText = false;

  for (const child of element.childNodes) {
    if (isTextNode(child)) {
      if (!foundFirstText && child.sourceCodeLocation) {
        baseLine = child.sourceCodeLocation.startLine;
        baseColumn = child.sourceCodeLocation.startCol;
        foundFirstText = true;
      }
      text += child.value;
    }
  }

  return { text, baseLine, baseColumn };
}

interface SelectorTarget {
  id?: string;
  tagName?: string;
}

function parseSimpleSelector(selector: string): SelectorTarget | undefined {
  const trimmed = selector.trim();
  if (trimmed.length === 0) return undefined;

  // Match `#my-id` or `sl-button#my-id`
  const idMatch = trimmed.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch?.[1]) {
    return { id: idMatch[1] };
  }

  // Match leading tag name like `sl-button` or `sl-button[variant="primary"]`
  const tagMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9-]*)/);
  if (tagMatch?.[1]) {
    return { tagName: tagMatch[1].toLowerCase() };
  }

  return undefined;
}

function unwrapTsExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (true) {
    if (ts.isParenthesizedExpression(current)) {
      current = current.expression;
    } else if (ts.isAsExpression(current)) {
      current = current.expression;
    } else if (ts.isNonNullExpression(current)) {
      current = current.expression;
    } else {
      break;
    }
  }
  return current;
}

function getStaticStringArg(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  const unwrapped = unwrapTsExpression(node);
  if (ts.isStringLiteral(unwrapped) || ts.isNoSubstitutionTemplateLiteral(unwrapped)) {
    return unwrapped.text;
  }
  return undefined;
}

function resolveDomQueryTarget(expr: ts.Expression): SelectorTarget | undefined {
  const unwrapped = unwrapTsExpression(expr);
  if (!ts.isCallExpression(unwrapped)) return undefined;
  if (!ts.isPropertyAccessExpression(unwrapped.expression)) return undefined;

  const methodName = unwrapped.expression.name.text;
  const firstArg = getStaticStringArg(unwrapped.arguments[0]);
  if (!firstArg) return undefined;

  if (methodName === 'getElementById') {
    return { id: firstArg };
  }
  if (methodName === 'querySelector') {
    return parseSimpleSelector(firstArg);
  }
  return undefined;
}

function scanScriptForEventListeners(
  scriptText: string,
  baseLine: number,
  baseColumn: number,
  fileName: string | undefined,
  usagesById: Map<string, ObservedComponentUsage>,
  usagesByTag: Map<string, ObservedComponentUsage[]>,
): void {
  if (scriptText.trim().length === 0) {
    return;
  }

  const sourceFile = ts.createSourceFile(
    fileName ?? 'inline-script.js',
    scriptText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );

  const varTargets = new Map<string, SelectorTarget>();

  const toScriptLocation = (node: ts.Node): SourceLocation => {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    const resolvedLine = line === 0 ? baseLine : baseLine + line;
    const resolvedColumn = line === 0 ? baseColumn + character : character + 1;
    return {
      ...(fileName !== undefined ? { file: fileName } : {}),
      line: resolvedLine,
      column: resolvedColumn,
    };
  };

  const resolveTargetUsage = (target: SelectorTarget): ObservedComponentUsage | undefined => {
    if (target.id !== undefined) {
      return usagesById.get(target.id);
    }
    if (target.tagName !== undefined) {
      const list = usagesByTag.get(target.tagName);
      return list?.[0];
    }
    return undefined;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const target = resolveDomQueryTarget(node.initializer);
      if (target) {
        varTargets.set(node.name.text, target);
      }
    }

    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'addEventListener'
    ) {
      const eventName = getStaticStringArg(node.arguments[0]);
      if (eventName && eventName.trim().length > 0) {
        const receiver = unwrapTsExpression(node.expression.expression);
        let target: SelectorTarget | undefined;

        if (ts.isIdentifier(receiver)) {
          target = varTargets.get(receiver.text);
        } else {
          target = resolveDomQueryTarget(receiver);
        }

        const usage = target ? resolveTargetUsage(target) : undefined;
        if (usage) {
          if (!usage.events) {
            usage.events = [];
          }
          usage.events.push({
            name: eventName.trim(),
            location: toScriptLocation(node.arguments[0] ?? node),
          });
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
}

/**
 * Extracts component usages, attributes, named slots, event listeners, and inline/tag styles
 * from HTML and Web Components / Lit templates using `parse5` and `postcss`.
 */
export function extractHtmlUsages(
  code: string,
  options?: HtmlExtractOptions,
): HtmlExtractionResult {
  const fileName = options?.fileName;
  const recognizedTagSet = new Set<string>();
  if (options?.recognizedTags) {
    for (const tag of options.recognizedTags) {
      recognizedTagSet.add(tag.toLowerCase());
    }
  }

  const isFullDocument = /<!doctype\s|<html[\s>]/i.test(code);
  const root = isFullDocument
    ? parse(code, { sourceCodeLocationInfo: true })
    : parseFragment(code, { sourceCodeLocationInfo: true });

  const componentUsages: ObservedComponentUsage[] = [];
  const styleDeclarations: ObservedStyleDeclaration[] = [];
  const usagesById = new Map<string, ObservedComponentUsage>();
  const usagesByTag = new Map<string, ObservedComponentUsage[]>();
  const scriptBlocks: Array<{ text: string; baseLine: number; baseColumn: number }> = [];

  const shouldTrackElement = (tagName: string): boolean => {
    const lower = tagName.toLowerCase();
    return lower.includes('-') || recognizedTagSet.has(lower);
  };

  const visitNode = (node: DefaultTreeAdapterTypes.Node): void => {
    if (isElement(node)) {
      const tagNameLower = node.tagName.toLowerCase();

      // Always extract inline `style="..."` from any element (native or custom)
      for (const attr of node.attrs) {
        if (attr.name === 'style' && attr.value.trim().length > 0) {
          const attrLoc = node.sourceCodeLocation?.attrs?.[attr.name];
          let baseLine = attrLoc?.startLine ?? node.sourceCodeLocation?.startLine ?? 1;
          let baseColumn = attrLoc?.startCol ?? node.sourceCodeLocation?.startCol ?? 1;

          if (attrLoc) {
            const rawSlice = code.slice(attrLoc.startOffset, attrLoc.endOffset);
            const eqIdx = rawSlice.indexOf('=');
            if (eqIdx >= 0) {
              const quoteOffset =
                rawSlice[eqIdx + 1] === '"' || rawSlice[eqIdx + 1] === "'" ? 2 : 1;
              baseColumn = attrLoc.startCol + eqIdx + quoteOffset;
              baseLine = attrLoc.startLine;
            }
          }

          styleDeclarations.push(
            ...extractInlineStyleDeclarations(attr.value, {
              fileName,
              baseLine,
              baseColumn,
            }),
          );
        }
      }

      // Extract `<style>...</style>` blocks
      if (tagNameLower === 'style') {
        const { text, baseLine, baseColumn } = getElementTextAndLocation(node);
        styleDeclarations.push(
          ...extractCssDeclarations(text, {
            fileName,
            baseLine,
            baseColumn,
          }),
        );
      }

      // Collect `<script>...</script>` blocks for post-pass addEventListener analysis
      if (tagNameLower === 'script') {
        const { text, baseLine, baseColumn } = getElementTextAndLocation(node);
        if (text.trim().length > 0) {
          scriptBlocks.push({ text, baseLine, baseColumn });
        }
      }

      // Track custom elements and explicitly recognized tags
      if (shouldTrackElement(node.tagName)) {
        const props: ObservedPropUsage[] = [];
        const events: Array<{ name: string; location?: SourceLocation }> = [];
        const slots: Array<{ name: string; location?: SourceLocation }> = [];
        let elementId: string | undefined;

        for (const attr of node.attrs) {
          const attrLoc = node.sourceCodeLocation?.attrs?.[attr.name];
          const location = toSourceLocation(attrLoc ?? node.sourceCodeLocation, fileName);
          const rawSlice =
            attrLoc !== undefined ? code.slice(attrLoc.startOffset, attrLoc.endOffset) : undefined;

          if (attr.name === 'id' && attr.value.trim().length > 0) {
            elementId = attr.value.trim();
          }

          const eventName = classifyEventAttribute(attr.name, rawSlice);
          if (eventName !== undefined) {
            events.push({
              name: eventName,
              ...(location !== undefined ? { location } : {}),
            });
            continue;
          }

          // Lit boolean `?attr` or property `.prop` bindings
          let normalizedName = attr.name;
          let isAttribute = true;
          if (attr.name.startsWith('?') && attr.name.length > 1) {
            normalizedName = attr.name.slice(1);
            isAttribute = true;
          } else if (attr.name.startsWith('.') && attr.name.length > 1) {
            normalizedName = attr.name.slice(1);
            isAttribute = false;
          }

          let literalValue: string | number | boolean | undefined;
          if (attr.value === '') {
            const hasExplicitEquals = rawSlice?.includes('=') ?? false;
            literalValue = hasExplicitEquals ? '' : true;
          } else if (!isDynamicTemplateExpression(attr.value)) {
            literalValue = attr.value;
          }

          props.push({
            name: normalizedName,
            ...(literalValue !== undefined ? { literalValue } : {}),
            isAttribute,
            ...(location !== undefined ? { location } : {}),
          });
        }

        // Inspect direct child elements for `slot="..."` assignments
        for (const child of node.childNodes) {
          if (!isElement(child)) continue;
          const slotAttr = child.attrs.find((a) => a.name === 'slot');
          if (slotAttr && slotAttr.value.trim().length > 0) {
            const slotAttrLoc = child.sourceCodeLocation?.attrs?.slot;
            const slotLocation = toSourceLocation(
              slotAttrLoc ?? child.sourceCodeLocation,
              fileName,
            );
            slots.push({
              name: slotAttr.value.trim(),
              ...(slotLocation !== undefined ? { location: slotLocation } : {}),
            });
          }
        }

        const usage: ObservedComponentUsage = {
          componentName: node.tagName,
          props,
          ...(slots.length > 0 ? { slots } : {}),
          ...(events.length > 0 ? { events } : {}),
          location: toSourceLocation(node.sourceCodeLocation, fileName),
        };

        componentUsages.push(usage);

        if (elementId !== undefined && !usagesById.has(elementId)) {
          usagesById.set(elementId, usage);
        }
        const tagList = usagesByTag.get(tagNameLower) ?? [];
        tagList.push(usage);
        usagesByTag.set(tagNameLower, tagList);
      }

      // Traverse `<template>` document fragments as well
      if (isTemplate(node)) {
        for (const child of node.content.childNodes) {
          visitNode(child);
        }
      }
    }

    if ('childNodes' in node) {
      for (const child of node.childNodes) {
        visitNode(child);
      }
    }
  };

  visitNode(root);

  // Post-pass: scan `<script>` blocks for addEventListener bindings targeting extracted elements
  for (const script of scriptBlocks) {
    scanScriptForEventListeners(
      script.text,
      script.baseLine,
      script.baseColumn,
      fileName,
      usagesById,
      usagesByTag,
    );
  }

  return {
    componentUsages,
    styleDeclarations,
  };
}
