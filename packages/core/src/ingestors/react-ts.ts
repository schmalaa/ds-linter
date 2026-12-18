import ts from 'typescript';
import {
  type ComponentContract,
  type ComponentDefinition,
  type Deprecation,
  type DesignSystemInfo,
  type DesignToken,
  type EventDefinition,
  type PropDefinition,
  parseComponentContract,
} from '../schema/component-contract.js';
import { parsePropType } from './type-parser.js';

export interface ReactSourceFile {
  filePath: string;
  content: string;
}

export interface ReactIngestOptions {
  /** Optional package import path attached to extracted components (e.g. `@primer/react`). */
  importPath?: string;
}

interface ParsedFile {
  filePath: string;
  sourceFile: ts.SourceFile;
  interfaces: Map<string, ts.InterfaceDeclaration>;
  typeAliases: Map<string, ts.TypeAliasDeclaration>;
}

interface TypeRegistry {
  currentFile: ParsedFile;
  allInterfaces: Map<string, { decl: ts.InterfaceDeclaration; file: ParsedFile }>;
  allTypeAliases: Map<string, { decl: ts.TypeAliasDeclaration; file: ParsedFile }>;
}

interface JsDocMetadata {
  description?: string;
  deprecated?: Deprecation;
  defaultValue?: string;
}

interface ComponentCandidate {
  name: string;
  propsTypeNode?: ts.TypeNode;
  destructuredDefaults: Map<string, string>;
  jsdoc: JsDocMetadata;
  file: ParsedFile;
  isDirectlyExported: boolean;
  inlineSubcomponents: string[];
}

const COMPONENT_NAME_REGEX = /^[A-Z][A-Za-z0-9_]*$/;
const EVENT_PROP_NAME_REGEX = /^on[A-Z]/;

const FC_TYPE_NAMES = new Set<string>([
  'FC',
  'FunctionComponent',
  'ForwardRefExoticComponent',
  'NamedExoticComponent',
  'ExoticComponent',
]);

const DISALLOWED_COMPONENT_RETURN_TYPES = new Set<string>([
  'string',
  'number',
  'boolean',
  'void',
  'undefined',
  'null',
  'never',
  'symbol',
  'bigint',
]);

const IGNORED_STATIC_PROPERTIES = new Set<string>([
  'displayName',
  'defaultProps',
  'propTypes',
  'contextTypes',
  'childContextTypes',
]);

function getScriptKind(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts')) {
    return ts.ScriptKind.TS;
  }
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TSX;
}

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const modifiers = ts.getModifiers(node);
  if (!modifiers) return false;
  return modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function getPropertyNameText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return undefined;
}

function getEntityRightmostName(entity: ts.EntityName): string {
  if (ts.isIdentifier(entity)) return entity.text;
  return entity.right.text;
}

function cleanJsDocComment(comment: string | ts.NodeArray<ts.JSDocComment> | undefined): string {
  const text = ts.getTextOfJSDocComment(comment);
  if (!text) return '';
  return text.trim().replace(/\s+/g, ' ');
}

function extractJsDoc(node: ts.Node): JsDocMetadata {
  const result: JsDocMetadata = {};
  const commentsAndTags = ts.getJSDocCommentsAndTags(node);

  for (const item of commentsAndTags) {
    if (ts.isJSDoc(item)) {
      const desc = cleanJsDocComment(item.comment);
      if (desc.length > 0 && result.description === undefined) {
        result.description = desc;
      }
      if (item.tags) {
        for (const tag of item.tags) {
          applyJsDocTag(tag, result);
        }
      }
    } else {
      applyJsDocTag(item, result);
    }
  }

  return result;
}

function applyJsDocTag(tag: ts.JSDocTag, result: JsDocMetadata): void {
  const tagName = tag.tagName.text.toLowerCase();
  const comment = cleanJsDocComment(tag.comment);

  if (tagName === 'deprecated') {
    result.deprecated = comment.length > 0 ? comment : true;
  } else if (tagName === 'default' || tagName === 'defaultvalue') {
    if (comment.length > 0 && result.defaultValue === undefined) {
      result.defaultValue = comment.replace(/^`(.*)`$/, '$1').trim();
    }
  }
}

function extractJsDocWithParents(node: ts.Node): JsDocMetadata {
  const direct = extractJsDoc(node);
  if (
    direct.description !== undefined ||
    direct.deprecated !== undefined ||
    direct.defaultValue !== undefined
  ) {
    return direct;
  }
  if (node.parent && ts.isVariableDeclarationList(node.parent) && node.parent.parent) {
    return extractJsDoc(node.parent.parent);
  }
  return direct;
}

function extractDestructuredDefaults(
  param: ts.ParameterDeclaration | undefined,
  sourceFile: ts.SourceFile,
): Map<string, string> {
  const defaults = new Map<string, string>();
  if (!param || !ts.isObjectBindingPattern(param.name)) {
    return defaults;
  }

  for (const element of param.name.elements) {
    if (!element.initializer) continue;
    let propName: string | undefined;
    if (element.propertyName) {
      propName = getPropertyNameText(element.propertyName);
    } else if (ts.isIdentifier(element.name)) {
      propName = element.name.text;
    }
    if (!propName) continue;

    const rawDefault = element.initializer.getText(sourceFile).trim();
    if (rawDefault.length > 0) {
      defaults.set(propName, rawDefault);
    }
  }

  return defaults;
}

function isDisallowedReturnType(
  returnType: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
): boolean {
  if (!returnType) return false;
  const text = returnType.getText(sourceFile).trim();
  return DISALLOWED_COMPONENT_RETURN_TYPES.has(text);
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function getCalleeRightmostName(expr: ts.Expression): string | undefined {
  const unwrapped = unwrapExpression(expr);
  if (ts.isIdentifier(unwrapped)) return unwrapped.text;
  if (ts.isPropertyAccessExpression(unwrapped)) return unwrapped.name.text;
  return undefined;
}

function isObjectAssignCall(expr: ts.Expression): expr is ts.CallExpression {
  const unwrapped = unwrapExpression(expr);
  if (!ts.isCallExpression(unwrapped)) return false;
  if (!ts.isPropertyAccessExpression(unwrapped.expression)) return false;
  return (
    ts.isIdentifier(unwrapped.expression.expression) &&
    unwrapped.expression.expression.text === 'Object' &&
    unwrapped.expression.name.text === 'assign'
  );
}

function extractObjectAssignSubcomponentNames(
  parentName: string,
  arg: ts.Expression | undefined,
): string[] {
  if (!arg) return [];
  const unwrapped = unwrapExpression(arg);
  if (!ts.isObjectLiteralExpression(unwrapped)) return [];

  const names: string[] = [];
  for (const prop of unwrapped.properties) {
    let key: string | undefined;
    if (ts.isPropertyAssignment(prop)) {
      key = getPropertyNameText(prop.name);
    } else if (ts.isShorthandPropertyAssignment(prop)) {
      key = prop.name.text;
    }
    if (key && COMPONENT_NAME_REGEX.test(key) && !IGNORED_STATIC_PROPERTIES.has(key)) {
      names.push(`${parentName}.${key}`);
    }
  }
  return names;
}

function lookupInterface(
  name: string,
  registry: TypeRegistry,
): { decl: ts.InterfaceDeclaration; file: ParsedFile } | undefined {
  const local = registry.currentFile.interfaces.get(name);
  if (local) return { decl: local, file: registry.currentFile };
  return registry.allInterfaces.get(name);
}

function lookupTypeAlias(
  name: string,
  registry: TypeRegistry,
): { decl: ts.TypeAliasDeclaration; file: ParsedFile } | undefined {
  const local = registry.currentFile.typeAliases.get(name);
  if (local) return { decl: local, file: registry.currentFile };
  return registry.allTypeAliases.get(name);
}

/**
 * Resolves a `ts.TypeNode` to a type string, expanding local/batch simple type aliases
 * (such as `type ButtonVariant = 'primary' | 'danger'`) so `parsePropType` can classify enums.
 */
function resolveTypeNodeText(
  typeNode: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  registry: TypeRegistry,
  visited: Set<string>,
): string {
  if (!typeNode) return 'unknown';

  if (ts.isParenthesizedTypeNode(typeNode)) {
    return `(${resolveTypeNodeText(typeNode.type, sourceFile, registry, visited)})`;
  }

  if (ts.isUnionTypeNode(typeNode)) {
    return typeNode.types
      .map((member) => resolveTypeNodeText(member, sourceFile, registry, visited))
      .join(' | ');
  }

  if (ts.isTypeReferenceNode(typeNode) && !typeNode.typeArguments) {
    const typeName = getEntityRightmostName(typeNode.typeName);
    if (!visited.has(typeName)) {
      const aliasEntry = lookupTypeAlias(typeName, registry);
      if (aliasEntry) {
        const nextVisited = new Set(visited);
        nextVisited.add(typeName);
        return resolveTypeNodeText(
          aliasEntry.decl.type,
          aliasEntry.file.sourceFile,
          { ...registry, currentFile: aliasEntry.file },
          nextVisited,
        );
      }
    }
  }

  return typeNode.getText(sourceFile).trim();
}

function extractStringLiteralKeys(
  typeNode: ts.TypeNode | undefined,
  registry: TypeRegistry,
  visited: Set<string>,
): Set<string> {
  const keys = new Set<string>();
  if (!typeNode) return keys;

  if (ts.isParenthesizedTypeNode(typeNode)) {
    return extractStringLiteralKeys(typeNode.type, registry, visited);
  }
  if (ts.isLiteralTypeNode(typeNode) && ts.isStringLiteral(typeNode.literal)) {
    keys.add(typeNode.literal.text);
    return keys;
  }
  if (ts.isUnionTypeNode(typeNode)) {
    for (const member of typeNode.types) {
      for (const k of extractStringLiteralKeys(member, registry, visited)) {
        keys.add(k);
      }
    }
    return keys;
  }
  if (ts.isTypeReferenceNode(typeNode)) {
    const typeName = getEntityRightmostName(typeNode.typeName);
    if (!visited.has(typeName)) {
      const aliasEntry = lookupTypeAlias(typeName, registry);
      if (aliasEntry) {
        const nextVisited = new Set(visited);
        nextVisited.add(typeName);
        return extractStringLiteralKeys(
          aliasEntry.decl.type,
          { ...registry, currentFile: aliasEntry.file },
          nextVisited,
        );
      }
    }
  }

  return keys;
}

function extractMembersToMap(
  members: ts.NodeArray<ts.TypeElement>,
  sourceFile: ts.SourceFile,
  registry: TypeRegistry,
  target: Map<string, PropDefinition>,
): void {
  for (const member of members) {
    if (ts.isPropertySignature(member)) {
      const name = getPropertyNameText(member.name);
      if (!name) continue;

      const resolvedText = resolveTypeNodeText(member.type, sourceFile, registry, new Set());
      const jsdoc = extractJsDoc(member);

      const prop: PropDefinition = {
        name,
        type: parsePropType(resolvedText),
        required: member.questionToken === undefined,
      };
      if (jsdoc.defaultValue !== undefined) prop.defaultValue = jsdoc.defaultValue;
      if (jsdoc.description !== undefined) prop.description = jsdoc.description;
      if (jsdoc.deprecated !== undefined) prop.deprecated = jsdoc.deprecated;

      target.set(name, prop);
    } else if (ts.isMethodSignature(member)) {
      const name = getPropertyNameText(member.name);
      if (!name) continue;

      const paramsText = member.parameters.map((p) => p.getText(sourceFile)).join(', ');
      const returnText = member.type ? member.type.getText(sourceFile) : 'void';
      const fnTypeText = `(${paramsText}) => ${returnText}`;
      const jsdoc = extractJsDoc(member);

      const prop: PropDefinition = {
        name,
        type: parsePropType(fnTypeText),
        required: member.questionToken === undefined,
      };
      if (jsdoc.defaultValue !== undefined) prop.defaultValue = jsdoc.defaultValue;
      if (jsdoc.description !== undefined) prop.description = jsdoc.description;
      if (jsdoc.deprecated !== undefined) prop.deprecated = jsdoc.deprecated;

      target.set(name, prop);
    }
  }
}

function resolvePropsFromInterface(
  decl: ts.InterfaceDeclaration,
  file: ParsedFile,
  registry: TypeRegistry,
  visited: Set<string>,
): Map<string, PropDefinition> {
  const result = new Map<string, PropDefinition>();
  const scopedRegistry: TypeRegistry = { ...registry, currentFile: file };

  if (decl.heritageClauses) {
    for (const clause of decl.heritageClauses) {
      if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
      for (const exprWithTypeArgs of clause.types) {
        const baseName = getCalleeRightmostName(exprWithTypeArgs.expression);
        if (!baseName) continue;

        const baseProps = resolveNamedPropsType(
          baseName,
          exprWithTypeArgs.typeArguments,
          scopedRegistry,
          visited,
        );
        for (const [k, v] of baseProps) {
          result.set(k, v);
        }
      }
    }
  }

  extractMembersToMap(decl.members, file.sourceFile, scopedRegistry, result);
  return result;
}

function resolveNamedPropsType(
  typeName: string,
  typeArguments: ts.NodeArray<ts.TypeNode> | undefined,
  registry: TypeRegistry,
  visited: Set<string>,
): Map<string, PropDefinition> {
  // Handle standard TypeScript utility types wrapping props interfaces
  if (typeArguments && typeArguments.length >= 1) {
    const targetArg = typeArguments[0];
    if (typeName === 'Partial' && targetArg) {
      const inner = resolvePropsFromTypeNode(targetArg, registry, visited);
      const out = new Map<string, PropDefinition>();
      for (const [k, v] of inner) {
        out.set(k, { ...v, required: false });
      }
      return out;
    }
    if (typeName === 'Required' && targetArg) {
      const inner = resolvePropsFromTypeNode(targetArg, registry, visited);
      const out = new Map<string, PropDefinition>();
      for (const [k, v] of inner) {
        out.set(k, { ...v, required: true });
      }
      return out;
    }
    if ((typeName === 'Readonly' || typeName === 'PropsWithChildren') && targetArg) {
      return resolvePropsFromTypeNode(targetArg, registry, visited);
    }
    if (typeName === 'Omit' && targetArg) {
      const inner = resolvePropsFromTypeNode(targetArg, registry, visited);
      const omittedKeys = extractStringLiteralKeys(typeArguments[1], registry, visited);
      const out = new Map<string, PropDefinition>();
      for (const [k, v] of inner) {
        if (!omittedKeys.has(k)) {
          out.set(k, v);
        }
      }
      return out;
    }
    if (typeName === 'Pick' && targetArg) {
      const inner = resolvePropsFromTypeNode(targetArg, registry, visited);
      const pickedKeys = extractStringLiteralKeys(typeArguments[1], registry, visited);
      const out = new Map<string, PropDefinition>();
      for (const [k, v] of inner) {
        if (pickedKeys.has(k)) {
          out.set(k, v);
        }
      }
      return out;
    }
  }

  if (visited.has(typeName)) {
    return new Map();
  }
  const nextVisited = new Set(visited);
  nextVisited.add(typeName);

  const ifaceEntry = lookupInterface(typeName, registry);
  if (ifaceEntry) {
    return resolvePropsFromInterface(ifaceEntry.decl, ifaceEntry.file, registry, nextVisited);
  }

  const aliasEntry = lookupTypeAlias(typeName, registry);
  if (aliasEntry) {
    return resolvePropsFromTypeNode(
      aliasEntry.decl.type,
      { ...registry, currentFile: aliasEntry.file },
      nextVisited,
    );
  }

  return new Map();
}

function resolvePropsFromTypeNode(
  typeNode: ts.TypeNode | undefined,
  registry: TypeRegistry,
  visited: Set<string>,
): Map<string, PropDefinition> {
  if (!typeNode) return new Map();

  if (ts.isParenthesizedTypeNode(typeNode)) {
    return resolvePropsFromTypeNode(typeNode.type, registry, visited);
  }

  if (ts.isTypeLiteralNode(typeNode)) {
    const result = new Map<string, PropDefinition>();
    extractMembersToMap(typeNode.members, registry.currentFile.sourceFile, registry, result);
    return result;
  }

  if (ts.isTypeReferenceNode(typeNode)) {
    const typeName = getEntityRightmostName(typeNode.typeName);
    return resolveNamedPropsType(typeName, typeNode.typeArguments, registry, visited);
  }

  if (ts.isIntersectionTypeNode(typeNode)) {
    const merged = new Map<string, PropDefinition>();
    for (const part of typeNode.types) {
      const partProps = resolvePropsFromTypeNode(part, registry, visited);
      for (const [k, v] of partProps) {
        merged.set(k, v);
      }
    }
    return merged;
  }

  return new Map();
}

function extractPropsTypeFromFcAnnotation(
  typeNode: ts.TypeNode | undefined,
): ts.TypeNode | undefined {
  if (!typeNode) return undefined;
  if (ts.isParenthesizedTypeNode(typeNode)) {
    return extractPropsTypeFromFcAnnotation(typeNode.type);
  }
  if (ts.isTypeReferenceNode(typeNode)) {
    const name = getEntityRightmostName(typeNode.typeName);
    if (FC_TYPE_NAMES.has(name)) {
      return typeNode.typeArguments?.[0];
    }
  }
  return undefined;
}

interface InitializerExtraction {
  isComponent: boolean;
  propsTypeNode?: ts.TypeNode;
  destructuredDefaults: Map<string, string>;
  objectAssignTargetName?: string;
  inlineSubcomponents: string[];
}

function inspectComponentInitializer(
  componentName: string,
  initializer: ts.Expression | undefined,
  sourceFile: ts.SourceFile,
): InitializerExtraction {
  if (!initializer) {
    return {
      isComponent: false,
      destructuredDefaults: new Map(),
      inlineSubcomponents: [],
    };
  }

  const expr = unwrapExpression(initializer);

  // `Object.assign(DialogRoot, { Content: DialogContent })`
  if (isObjectAssignCall(expr) && expr.arguments.length >= 2) {
    const targetArg = expr.arguments[0];
    const targetName =
      targetArg && ts.isIdentifier(unwrapExpression(targetArg))
        ? (unwrapExpression(targetArg) as ts.Identifier).text
        : undefined;
    const inlineSubcomponents: string[] = [];
    for (let i = 1; i < expr.arguments.length; i++) {
      inlineSubcomponents.push(
        ...extractObjectAssignSubcomponentNames(componentName, expr.arguments[i]),
      );
    }
    return {
      isComponent: targetName !== undefined,
      destructuredDefaults: new Map(),
      objectAssignTargetName: targetName,
      inlineSubcomponents,
    };
  }

  // `memo(...)` / `React.memo(...)` wrapper
  if (ts.isCallExpression(expr)) {
    const calleeName = getCalleeRightmostName(expr.expression);
    if (calleeName === 'memo') {
      const inner = inspectComponentInitializer(componentName, expr.arguments[0], sourceFile);
      return {
        ...inner,
        isComponent: true,
      };
    }

    // `forwardRef<Ref, Props>((props, ref) => ...)` / `React.forwardRef<Ref, Props>(...)`
    if (calleeName === 'forwardRef') {
      const renderArg = expr.arguments[0] ? unwrapExpression(expr.arguments[0]) : undefined;
      const renderFn =
        renderArg && (ts.isArrowFunction(renderArg) || ts.isFunctionExpression(renderArg))
          ? renderArg
          : undefined;
      const firstParam = renderFn?.parameters[0];
      const propsTypeFromGeneric =
        expr.typeArguments && expr.typeArguments.length >= 2 ? expr.typeArguments[1] : undefined;
      const propsTypeNode = propsTypeFromGeneric ?? firstParam?.type;
      return {
        isComponent: true,
        propsTypeNode,
        destructuredDefaults: extractDestructuredDefaults(firstParam, sourceFile),
        inlineSubcomponents: [],
      };
    }
  }

  // Arrow function or function expression component
  if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) {
    if (isDisallowedReturnType(expr.type, sourceFile)) {
      return {
        isComponent: false,
        destructuredDefaults: new Map(),
        inlineSubcomponents: [],
      };
    }
    const firstParam = expr.parameters[0];
    return {
      isComponent: true,
      propsTypeNode: firstParam?.type,
      destructuredDefaults: extractDestructuredDefaults(firstParam, sourceFile),
      inlineSubcomponents: [],
    };
  }

  return {
    isComponent: false,
    destructuredDefaults: new Map(),
    inlineSubcomponents: [],
  };
}

function parseSourceFiles(sources: ReactSourceFile[]): {
  parsedFiles: ParsedFile[];
  allInterfaces: Map<string, { decl: ts.InterfaceDeclaration; file: ParsedFile }>;
  allTypeAliases: Map<string, { decl: ts.TypeAliasDeclaration; file: ParsedFile }>;
} {
  const parsedFiles: ParsedFile[] = [];
  const allInterfaces = new Map<string, { decl: ts.InterfaceDeclaration; file: ParsedFile }>();
  const allTypeAliases = new Map<string, { decl: ts.TypeAliasDeclaration; file: ParsedFile }>();

  for (const src of sources) {
    const sourceFile = ts.createSourceFile(
      src.filePath,
      src.content,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(src.filePath),
    );
    const interfaces = new Map<string, ts.InterfaceDeclaration>();
    const typeAliases = new Map<string, ts.TypeAliasDeclaration>();

    const parsed: ParsedFile = {
      filePath: src.filePath,
      sourceFile,
      interfaces,
      typeAliases,
    };

    for (const stmt of sourceFile.statements) {
      if (ts.isInterfaceDeclaration(stmt)) {
        interfaces.set(stmt.name.text, stmt);
        if (!allInterfaces.has(stmt.name.text)) {
          allInterfaces.set(stmt.name.text, { decl: stmt, file: parsed });
        }
      } else if (ts.isTypeAliasDeclaration(stmt)) {
        typeAliases.set(stmt.name.text, stmt);
        if (!allTypeAliases.has(stmt.name.text)) {
          allTypeAliases.set(stmt.name.text, { decl: stmt, file: parsed });
        }
      }
    }

    parsedFiles.push(parsed);
  }

  return { parsedFiles, allInterfaces, allTypeAliases };
}

function buildComponentDefinition(
  exportName: string,
  candidate: ComponentCandidate,
  subcomponents: string[],
  registry: TypeRegistry,
  options?: ReactIngestOptions,
): ComponentDefinition {
  const scopedRegistry: TypeRegistry = { ...registry, currentFile: candidate.file };
  const propMap = resolvePropsFromTypeNode(candidate.propsTypeNode, scopedRegistry, new Set());

  const props: PropDefinition[] = [];
  const events: EventDefinition[] = [];
  const seenEvents = new Set<string>();

  for (const prop of propMap.values()) {
    const hydratedProp: PropDefinition = { ...prop };
    if (hydratedProp.defaultValue === undefined) {
      const destructuredDefault = candidate.destructuredDefaults.get(prop.name);
      if (destructuredDefault !== undefined) {
        hydratedProp.defaultValue = destructuredDefault;
      }
    }
    props.push(hydratedProp);

    // Record React event handler props (`on*` with function type) in `events[]` as well
    if (
      EVENT_PROP_NAME_REGEX.test(hydratedProp.name) &&
      hydratedProp.type.kind === 'function' &&
      !seenEvents.has(hydratedProp.name)
    ) {
      seenEvents.add(hydratedProp.name);
      const eventDef: EventDefinition = {
        name: hydratedProp.name,
        detailType: hydratedProp.type.raw,
      };
      if (hydratedProp.description !== undefined) eventDef.description = hydratedProp.description;
      if (hydratedProp.deprecated !== undefined) eventDef.deprecated = hydratedProp.deprecated;
      events.push(eventDef);
    }
  }

  const component: ComponentDefinition = {
    name: exportName,
    framework: 'react',
    props,
    slots: [],
    events,
    cssParts: [],
    cssProperties: [],
    sourcePath: candidate.file.filePath,
  };

  if (options?.importPath) component.importPath = options.importPath;
  if (candidate.jsdoc.description !== undefined)
    component.description = candidate.jsdoc.description;
  if (candidate.jsdoc.deprecated !== undefined) component.deprecated = candidate.jsdoc.deprecated;
  if (subcomponents.length > 0) component.subcomponents = subcomponents;

  return component;
}

/**
 * Ingests TypeScript/React source files using the official TypeScript Compiler API
 * and extracts normalized `ComponentDefinition[]`.
 */
export function ingestReactTypeScript(
  sources: ReactSourceFile[],
  options?: ReactIngestOptions,
): ComponentDefinition[] {
  const { parsedFiles, allInterfaces, allTypeAliases } = parseSourceFiles(sources);
  const components: ComponentDefinition[] = [];

  for (const file of parsedFiles) {
    const candidatesByLocalName = new Map<string, ComponentCandidate>();
    const objectAssignLinks = new Map<string, string>();
    const deferredExports = new Map<string, string[]>(); // localName -> exportedNames
    const compoundMap = new Map<string, Set<string>>();

    const addCompound = (parentName: string, subcomponent: string) => {
      let set = compoundMap.get(parentName);
      if (!set) {
        set = new Set<string>();
        compoundMap.set(parentName, set);
      }
      set.add(subcomponent);
    };

    const addDeferredExport = (localName: string, exportedName: string) => {
      const list = deferredExports.get(localName) ?? [];
      if (!list.includes(exportedName)) {
        list.push(exportedName);
      }
      deferredExports.set(localName, list);
    };

    for (const stmt of file.sourceFile.statements) {
      // 1. Function declaration components: `export function Button(props: ButtonProps)`
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        const name = stmt.name.text;
        if (
          COMPONENT_NAME_REGEX.test(name) &&
          !isDisallowedReturnType(stmt.type, file.sourceFile)
        ) {
          const firstParam = stmt.parameters[0];
          candidatesByLocalName.set(name, {
            name,
            propsTypeNode: firstParam?.type,
            destructuredDefaults: extractDestructuredDefaults(firstParam, file.sourceFile),
            jsdoc: extractJsDoc(stmt),
            file,
            isDirectlyExported: hasExportModifier(stmt),
            inlineSubcomponents: [],
          });
        }
        continue;
      }

      // 2. Variable declaration components: FC, forwardRef, memo, arrow/function expr, Object.assign
      if (ts.isVariableStatement(stmt)) {
        const isExported = hasExportModifier(stmt);
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) continue;
          const name = decl.name.text;
          if (!COMPONENT_NAME_REGEX.test(name)) continue;

          const fcPropsType = extractPropsTypeFromFcAnnotation(decl.type);
          const initInfo = inspectComponentInitializer(name, decl.initializer, file.sourceFile);

          if (!fcPropsType && !initInfo.isComponent) {
            continue;
          }

          if (initInfo.objectAssignTargetName) {
            objectAssignLinks.set(name, initInfo.objectAssignTargetName);
          }
          for (const sub of initInfo.inlineSubcomponents) {
            addCompound(name, sub);
          }

          candidatesByLocalName.set(name, {
            name,
            propsTypeNode: fcPropsType ?? initInfo.propsTypeNode,
            destructuredDefaults: initInfo.destructuredDefaults,
            jsdoc: extractJsDocWithParents(decl),
            file,
            isDirectlyExported: isExported,
            inlineSubcomponents: initInfo.inlineSubcomponents,
          });
        }
        continue;
      }

      // 3. Compound component assignments: `Dialog.Content = DialogContent;` or `Object.assign(Dialog, { ... })`
      if (ts.isExpressionStatement(stmt)) {
        const expr = stmt.expression;
        if (
          ts.isBinaryExpression(expr) &&
          expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          ts.isPropertyAccessExpression(expr.left) &&
          ts.isIdentifier(expr.left.expression)
        ) {
          const parentName = expr.left.expression.text;
          const propName = expr.left.name.text;
          if (
            COMPONENT_NAME_REGEX.test(parentName) &&
            COMPONENT_NAME_REGEX.test(propName) &&
            !IGNORED_STATIC_PROPERTIES.has(propName)
          ) {
            addCompound(parentName, `${parentName}.${propName}`);
          }
        } else if (isObjectAssignCall(expr) && expr.arguments.length >= 2) {
          const firstArg = expr.arguments[0] ? unwrapExpression(expr.arguments[0]) : undefined;
          if (firstArg && ts.isIdentifier(firstArg) && COMPONENT_NAME_REGEX.test(firstArg.text)) {
            const parentName = firstArg.text;
            for (let i = 1; i < expr.arguments.length; i++) {
              for (const sub of extractObjectAssignSubcomponentNames(
                parentName,
                expr.arguments[i],
              )) {
                addCompound(parentName, sub);
              }
            }
          }
        }
        continue;
      }

      // 4. Deferred named exports: `export { Button, Dialog as Modal }`
      if (
        ts.isExportDeclaration(stmt) &&
        !stmt.moduleSpecifier &&
        stmt.exportClause &&
        ts.isNamedExports(stmt.exportClause)
      ) {
        for (const spec of stmt.exportClause.elements) {
          const localName = spec.propertyName ? spec.propertyName.text : spec.name.text;
          const exportedName = spec.name.text;
          addDeferredExport(localName, exportedName);
        }
        continue;
      }

      // 5. Default export of local identifier: `export default Button;`
      if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
        const unwrapped = unwrapExpression(stmt.expression);
        if (ts.isIdentifier(unwrapped)) {
          addDeferredExport(unwrapped.text, unwrapped.text);
        }
      }
    }

    // Resolve `Object.assign(DialogRoot, { ... })` links to inherit props/JSDoc from the root candidate
    for (const [wrapperName, targetName] of objectAssignLinks) {
      const wrapper = candidatesByLocalName.get(wrapperName);
      const target = candidatesByLocalName.get(targetName);
      if (wrapper && target) {
        if (!wrapper.propsTypeNode) wrapper.propsTypeNode = target.propsTypeNode;
        if (wrapper.destructuredDefaults.size === 0) {
          wrapper.destructuredDefaults = target.destructuredDefaults;
        }
        if (wrapper.jsdoc.description === undefined) {
          wrapper.jsdoc.description = target.jsdoc.description;
        }
        if (wrapper.jsdoc.deprecated === undefined) {
          wrapper.jsdoc.deprecated = target.jsdoc.deprecated;
        }
      }
    }

    const baseRegistry: TypeRegistry = {
      currentFile: file,
      allInterfaces,
      allTypeAliases,
    };

    const emittedInFile = new Set<string>();

    for (const [localName, candidate] of candidatesByLocalName) {
      const exportNames: string[] = [];
      if (candidate.isDirectlyExported) {
        exportNames.push(localName);
      }
      const deferred = deferredExports.get(localName);
      if (deferred) {
        for (const expName of deferred) {
          if (!exportNames.includes(expName)) {
            exportNames.push(expName);
          }
        }
      }

      for (const exportName of exportNames) {
        if (emittedInFile.has(exportName)) continue;
        emittedInFile.add(exportName);

        const subSet = new Set<string>([
          ...(compoundMap.get(localName) ?? []),
          ...(compoundMap.get(exportName) ?? []),
        ]);

        components.push(
          buildComponentDefinition(exportName, candidate, [...subSet], baseRegistry, options),
        );
      }
    }
  }

  return components;
}

/**
 * Ingests TypeScript/React source files together with design system metadata
 * and optional design tokens into a validated canonical `ComponentContract`.
 */
export function ingestReactContract(
  sources: ReactSourceFile[],
  designSystem: DesignSystemInfo,
  tokens: DesignToken[] = [],
  options?: ReactIngestOptions,
): ComponentContract {
  const components = ingestReactTypeScript(sources, options);

  return parseComponentContract({
    designSystem,
    components,
    tokens,
    metadata: {
      sources: sources.map((src) => ({
        kind: 'react-typescript' as const,
        path: src.filePath,
      })),
    },
  });
}
