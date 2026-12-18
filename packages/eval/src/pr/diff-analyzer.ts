import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ComponentContract, ComponentDefinition } from '@ds-linter/core';

const execFileAsync = promisify(execFile);

export type ScopeReason =
  | 'component-source'
  | 'manifest-diff'
  | 'context-changed'
  | 'tokens-changed'
  | 'full-fallback';

export interface PrDiffScope {
  changedFiles: string[];
  affectedComponents: ComponentDefinition[];
  reasonsByComponent: Record<string, ScopeReason[]>;
  contextFilesChanged: string[];
  tokenFilesChanged: string[];
  manifestFilesChanged: string[];
  truncatedCount: number;
}

export interface AnalyzeChangedFilesInput {
  contract: ComponentContract;
  changedFiles: readonly string[];
  baseContract?: ComponentContract;
  contextFiles?: readonly string[];
  tokenFiles?: readonly string[];
  manifestFiles?: readonly string[];
  maxScopedComponents?: number;
}

const DEFAULT_MAX_SCOPED_COMPONENTS = 5;

const REASON_ORDER: readonly ScopeReason[] = [
  'component-source',
  'manifest-diff',
  'context-changed',
  'tokens-changed',
  'full-fallback',
];

const GENERIC_FILENAMES = new Set<string>([
  'index',
  'main',
  'types',
  'type',
  'utils',
  'util',
  'helpers',
  'helper',
  'constants',
  'constant',
  'styles',
  'style',
  'theme',
  'tokens',
  'token',
  'stories',
  'test',
  'spec',
  'readme',
  'package',
  'tsconfig',
  'vitest',
  'config',
]);

const GENERIC_DIRECTORIES = new Set<string>([
  'src',
  'dist',
  'lib',
  'build',
  'packages',
  'package',
  'components',
  'component',
  'elements',
  'element',
  'primitives',
  'ui',
  'core',
  'shared',
  'common',
  'internal',
  '__tests__',
  'tests',
  'test',
  'stories',
  'docs',
  'styles',
]);

const DEFAULT_CONTEXT_FILENAMES = new Set<string>([
  'agents.md',
  'design.md',
  'claude.md',
  'llms.txt',
  'llms-full.txt',
]);

const DEFAULT_MANIFEST_FILENAMES = new Set<string>([
  'custom-elements.json',
  'custom-elements-manifest.json',
  'component-contract.json',
]);

const CODE_EXTENSIONS_REGEX = /\.(?:d\.ts|tsx|ts|jsx|js|mjs|cjs)$/i;
const MULTI_SUFFIX_REGEX =
  /\.(?:test|spec|stories|story|styles|style|types|component|element|directive|mixin)\.[a-z0-9]+$/i;
const SINGLE_EXT_REGEX = /\.[a-z0-9]+$/i;

function normalizePath(filePath: string): string {
  return filePath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/\/+/g, '/');
}

function getBaseName(normalizedPath: string): string {
  const slashIdx = normalizedPath.lastIndexOf('/');
  return slashIdx === -1 ? normalizedPath : normalizedPath.slice(slashIdx + 1);
}

function matchesConfiguredPath(file: string, configuredPaths: readonly string[]): boolean {
  const lowerFile = file.toLowerCase();
  for (const rawConfigured of configuredPaths) {
    const normalized = normalizePath(rawConfigured).toLowerCase();
    if (normalized.length === 0) continue;
    if (
      lowerFile === normalized ||
      lowerFile.endsWith(`/${normalized}`) ||
      normalized.endsWith(`/${lowerFile}`)
    ) {
      return true;
    }
  }
  return false;
}

function isContextFile(file: string, configuredContextFiles: readonly string[]): boolean {
  if (matchesConfiguredPath(file, configuredContextFiles)) {
    return true;
  }
  const lowerFile = file.toLowerCase();
  const baseName = getBaseName(lowerFile);
  if (DEFAULT_CONTEXT_FILENAMES.has(baseName)) {
    return true;
  }
  if (/(?:^|\/)skills\/.+\.md$/i.test(file)) {
    return true;
  }
  return false;
}

function isTokenFile(
  file: string,
  configuredTokenFiles: readonly string[],
  contractTokenSources: readonly string[],
): boolean {
  if (
    matchesConfiguredPath(file, configuredTokenFiles) ||
    matchesConfiguredPath(file, contractTokenSources)
  ) {
    return true;
  }
  const baseName = getBaseName(file).toLowerCase();
  if (baseName.endsWith('.tokens.json') || baseName.endsWith('.token.json')) {
    return true;
  }
  if (baseName === 'tokens.json' || baseName === 'design-tokens.json') {
    return true;
  }
  if (/tokens?[^/]*\.(?:css|scss|less)$/i.test(baseName)) {
    return true;
  }
  return false;
}

function isManifestFile(
  file: string,
  configuredManifestFiles: readonly string[],
  contractManifestSources: readonly string[],
): boolean {
  if (
    matchesConfiguredPath(file, configuredManifestFiles) ||
    matchesConfiguredPath(file, contractManifestSources)
  ) {
    return true;
  }
  const baseName = getBaseName(file).toLowerCase();
  if (DEFAULT_MANIFEST_FILENAMES.has(baseName) || baseName.endsWith('.cem.json')) {
    return true;
  }
  return false;
}

function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/[_\s.]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

function stripCodeExtension(filePath: string): string {
  return filePath.replace(CODE_EXTENSIONS_REGEX, '');
}

function matchesSourcePath(changedFile: string, sourcePath: string): boolean {
  const normalizedSource = normalizePath(sourcePath);
  if (normalizedSource.length === 0) return false;

  const lowerFile = changedFile.toLowerCase();
  const lowerSource = normalizedSource.toLowerCase();

  if (
    lowerFile === lowerSource ||
    lowerFile.endsWith(`/${lowerSource}`) ||
    lowerSource.endsWith(`/${lowerFile}`)
  ) {
    return true;
  }

  // Match compiled `.js`/`.d.ts` source paths in manifests against `.ts`/`.tsx` source edits
  if (CODE_EXTENSIONS_REGEX.test(lowerFile) && CODE_EXTENSIONS_REGEX.test(lowerSource)) {
    const fileStem = stripCodeExtension(lowerFile);
    const sourceStem = stripCodeExtension(lowerSource);
    if (
      fileStem === sourceStem ||
      fileStem.endsWith(`/${sourceStem}`) ||
      sourceStem.endsWith(`/${fileStem}`)
    ) {
      return true;
    }
  }

  return false;
}

function extractFileSlugs(file: string): {
  dirSlugs: Set<string>;
  stemSlugs: Set<string>;
} {
  const segments = file.split('/').filter((s) => s.length > 0);
  const dirSlugs = new Set<string>();
  const stemSlugs = new Set<string>();

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (!seg) continue;
    const lower = seg.toLowerCase();
    const kebab = toKebabCase(seg);
    if (!GENERIC_DIRECTORIES.has(lower)) {
      dirSlugs.add(lower);
    }
    if (kebab.length > 0 && !GENERIC_DIRECTORIES.has(kebab)) {
      dirSlugs.add(kebab);
    }
  }

  const baseName = segments[segments.length - 1];
  if (baseName) {
    const strippedMulti = baseName.replace(MULTI_SUFFIX_REGEX, '');
    const strippedSingle = baseName.replace(SINGLE_EXT_REGEX, '');
    for (const candidate of [strippedMulti, strippedSingle]) {
      if (candidate.length === 0) continue;
      const lower = candidate.toLowerCase();
      const kebab = toKebabCase(candidate);
      if (!GENERIC_FILENAMES.has(lower)) {
        stemSlugs.add(lower);
      }
      if (kebab.length > 0 && !GENERIC_FILENAMES.has(kebab)) {
        stemSlugs.add(kebab);
      }
    }
  }

  return { dirSlugs, stemSlugs };
}

function getExactComponentSlugs(component: ComponentDefinition): Set<string> {
  const slugs = new Set<string>();
  const nameLower = component.name.toLowerCase();
  const nameKebab = toKebabCase(component.name);
  if (nameLower.length > 0) slugs.add(nameLower);
  if (nameKebab.length > 0) slugs.add(nameKebab);

  if (component.tagName) {
    const tagLower = component.tagName.toLowerCase();
    const tagKebab = toKebabCase(component.tagName);
    if (tagLower.length > 0) slugs.add(tagLower);
    if (tagKebab.length > 0) slugs.add(tagKebab);
  }
  return slugs;
}

function getUnprefixedTagSlug(component: ComponentDefinition): string | undefined {
  if (!component.tagName) return undefined;
  const match = component.tagName.toLowerCase().match(/^[a-z0-9]+-(.+)$/);
  const rest = match?.[1];
  if (!rest || rest.length < 3 || GENERIC_FILENAMES.has(rest) || GENERIC_DIRECTORIES.has(rest)) {
    return undefined;
  }
  return rest;
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

function canonicalizeComponent(component: ComponentDefinition): string {
  const normalized = {
    ...component,
    props: [...component.props].sort((a, b) => a.name.localeCompare(b.name)),
    slots: [...component.slots].sort((a, b) => a.name.localeCompare(b.name)),
    events: [...component.events].sort((a, b) => a.name.localeCompare(b.name)),
    cssParts: [...component.cssParts].sort((a, b) => a.name.localeCompare(b.name)),
    cssProperties: [...component.cssProperties].sort((a, b) => a.name.localeCompare(b.name)),
    ...(component.subcomponents
      ? { subcomponents: [...component.subcomponents].sort((a, b) => a.localeCompare(b)) }
      : {}),
  };
  return JSON.stringify(canonicalizeValue(normalized));
}

function sortReasons(reasons: Set<ScopeReason>): ScopeReason[] {
  return REASON_ORDER.filter((reason) => reasons.has(reason));
}

function isDirectMatch(reasons: Set<ScopeReason>): boolean {
  return reasons.has('component-source') || reasons.has('manifest-diff');
}

/**
 * Maps a PR's changed files to the minimal deterministic set of affected design system
 * components, supporting direct source/slug mapping, per-component manifest diffing,
 * and bounded fallback when context or token files change.
 */
export function analyzeChangedFiles(input: AnalyzeChangedFilesInput): PrDiffScope {
  const { contract, baseContract, contextFiles = [], tokenFiles = [], manifestFiles = [] } = input;

  const maxScoped = Math.max(
    0,
    Math.floor(input.maxScopedComponents ?? DEFAULT_MAX_SCOPED_COMPONENTS),
  );

  // Deduplicate and normalize changed file paths
  const changedFilesSet = new Set<string>();
  for (const rawFile of input.changedFiles) {
    const normalized = normalizePath(rawFile);
    if (normalized.length > 0) {
      changedFilesSet.add(normalized);
    }
  }
  const changedFiles = [...changedFilesSet];

  // Collect metadata source paths from the contract for smarter classification
  const contractManifestSources: string[] = [];
  const contractTokenSources: string[] = [];
  for (const source of contract.metadata?.sources ?? []) {
    if (source.kind === 'custom-elements-manifest') {
      contractManifestSources.push(source.path);
    } else if (source.kind === 'w3c-dtcg' || source.kind === 'css-variables') {
      contractTokenSources.push(source.path);
    }
  }

  const contextFilesChanged: string[] = [];
  const tokenFilesChanged: string[] = [];
  const manifestFilesChanged: string[] = [];
  const componentCandidateFiles: string[] = [];

  for (const file of changedFiles) {
    const matchedContext = isContextFile(file, contextFiles);
    const matchedToken = isTokenFile(file, tokenFiles, contractTokenSources);
    const matchedManifest = isManifestFile(file, manifestFiles, contractManifestSources);

    if (matchedContext) contextFilesChanged.push(file);
    if (matchedToken) tokenFilesChanged.push(file);
    if (matchedManifest) manifestFilesChanged.push(file);

    if (!matchedContext && !matchedToken && !matchedManifest) {
      componentCandidateFiles.push(file);
    }
  }

  const componentByName = new Map<string, ComponentDefinition>();
  for (const component of contract.components) {
    componentByName.set(component.name, component);
  }

  const reasonsMap = new Map<string, Set<ScopeReason>>();
  const addReason = (componentName: string, reason: ScopeReason): void => {
    let set = reasonsMap.get(componentName);
    if (!set) {
      set = new Set<ScopeReason>();
      reasonsMap.set(componentName, set);
    }
    set.add(reason);
  };

  // Precompute slugs for each component
  const exactSlugsByComponent = new Map<string, Set<string>>();
  const unprefixedSlugByComponent = new Map<string, string | undefined>();
  for (const component of contract.components) {
    exactSlugsByComponent.set(component.name, getExactComponentSlugs(component));
    unprefixedSlugByComponent.set(component.name, getUnprefixedTagSlug(component));
  }

  // 1 & 2. Match changed files directly via sourcePath or filename/directory slugs
  for (const file of componentCandidateFiles) {
    const matchedForFile = new Set<string>();

    // First pass: exact/suffix sourcePath match
    for (const component of contract.components) {
      if (component.sourcePath && matchesSourcePath(file, component.sourcePath)) {
        matchedForFile.add(component.name);
      }
    }

    // Second pass: filename stem or directory slug match against name / tagName
    const { dirSlugs, stemSlugs } = extractFileSlugs(file);
    for (const component of contract.components) {
      const exactSlugs = exactSlugsByComponent.get(component.name);
      if (!exactSlugs) continue;
      for (const slug of exactSlugs) {
        if (dirSlugs.has(slug) || stemSlugs.has(slug)) {
          matchedForFile.add(component.name);
          break;
        }
      }
    }

    // Third pass (fallback only if no exact match for this file): unprefixed tagName slug
    if (matchedForFile.size === 0) {
      for (const component of contract.components) {
        const unprefixed = unprefixedSlugByComponent.get(component.name);
        if (unprefixed && (dirSlugs.has(unprefixed) || stemSlugs.has(unprefixed))) {
          matchedForFile.add(component.name);
        }
      }
    }

    for (const componentName of matchedForFile) {
      addReason(componentName, 'component-source');
    }
  }

  // 3. Manifest diffing when a manifest file changed
  if (manifestFilesChanged.length > 0) {
    if (baseContract) {
      const baseCanonicalByName = new Map<string, string>();
      for (const baseComp of baseContract.components) {
        baseCanonicalByName.set(baseComp.name, canonicalizeComponent(baseComp));
      }

      for (const headComp of contract.components) {
        const baseCanonical = baseCanonicalByName.get(headComp.name);
        const headCanonical = canonicalizeComponent(headComp);
        if (baseCanonical === undefined || baseCanonical !== headCanonical) {
          addReason(headComp.name, 'manifest-diff');
        }
      }
    } else {
      // No baseContract available to isolate per-component manifest changes -> bounded fallback
      const nonDeprecated = contract.components.filter((c) => !c.deprecated);
      const fallbackPool = nonDeprecated.length > 0 ? nonDeprecated : contract.components;
      for (const component of fallbackPool) {
        addReason(component.name, 'full-fallback');
      }
    }
  }

  // 4. Context-only or token-only change fallback when no specific component matched
  if (reasonsMap.size === 0 && (contextFilesChanged.length > 0 || tokenFilesChanged.length > 0)) {
    const nonDeprecated = contract.components.filter((c) => !c.deprecated);
    const fallbackPool = nonDeprecated.length > 0 ? nonDeprecated : contract.components;
    for (const component of fallbackPool) {
      if (contextFilesChanged.length > 0) {
        addReason(component.name, 'context-changed');
      }
      if (tokenFilesChanged.length > 0) {
        addReason(component.name, 'tokens-changed');
      }
    }
  }

  // Order deterministically: direct matches first, then fallback matches; alphabetically within tier
  const allMatchedNames = [...reasonsMap.keys()].sort((a, b) => {
    const reasonsA = reasonsMap.get(a);
    const reasonsB = reasonsMap.get(b);
    const directA = reasonsA ? isDirectMatch(reasonsA) : false;
    const directB = reasonsB ? isDirectMatch(reasonsB) : false;
    if (directA !== directB) {
      return directA ? -1 : 1;
    }
    return a.localeCompare(b);
  });

  const scopedNames = allMatchedNames.slice(0, maxScoped);
  const truncatedCount = Math.max(0, allMatchedNames.length - scopedNames.length);

  const affectedComponents: ComponentDefinition[] = [];
  const reasonsByComponent: Record<string, ScopeReason[]> = {};

  for (const name of scopedNames) {
    const component = componentByName.get(name);
    const reasons = reasonsMap.get(name);
    if (!component || !reasons) continue;
    affectedComponents.push(component);
    reasonsByComponent[name] = sortReasons(reasons);
  }

  return {
    changedFiles,
    affectedComponents,
    reasonsByComponent,
    contextFilesChanged,
    tokenFilesChanged,
    manifestFilesChanged,
    truncatedCount,
  };
}

function isNotGitRepoError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const errWithDetails = error as Error & { code?: string | number; stderr?: string };
  if (errWithDetails.code === 'ENOENT') return true;
  const combined = `${error.message} ${errWithDetails.stderr ?? ''}`.toLowerCase();
  return (
    combined.includes('not a git repository') ||
    combined.includes('cannot change to') ||
    combined.includes('no such file or directory')
  );
}

function parseGitNameOnlyOutput(stdout: string): string[] {
  const files = new Set<string>();
  for (const line of stdout.split(/\r?\n/)) {
    const normalized = normalizePath(line);
    if (normalized.length > 0) {
      files.add(normalized);
    }
  }
  return [...files];
}

/**
 * Returns the list of changed files in a Git repository relative to `baseRef`
 * (or `HEAD` when omitted) using `execFile('git', ...)` without shell interpolation.
 * Returns `[]` cleanly when `cwd` is not a git repository.
 */
export async function getGitChangedFiles(cwd: string, baseRef?: string): Promise<string[]> {
  if (baseRef !== undefined) {
    const trimmedRef = baseRef.trim();
    if (trimmedRef.startsWith('-')) {
      throw new Error(`Invalid git baseRef "${baseRef}": ref must not start with "-".`);
    }

    if (trimmedRef.length > 0) {
      try {
        const { stdout } = await execFileAsync(
          'git',
          ['diff', '--name-only', `${trimmedRef}...HEAD`],
          { cwd },
        );
        return parseGitNameOnlyOutput(stdout);
      } catch (tripleDotError) {
        if (isNotGitRepoError(tripleDotError)) {
          return [];
        }
        try {
          const { stdout } = await execFileAsync('git', ['diff', '--name-only', trimmedRef], {
            cwd,
          });
          return parseGitNameOnlyOutput(stdout);
        } catch (fallbackError) {
          if (isNotGitRepoError(fallbackError)) {
            return [];
          }
          const detail =
            fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
          throw new Error(`Failed to read git diff against "${trimmedRef}": ${detail}`);
        }
      }
    }
  }

  try {
    const { stdout } = await execFileAsync('git', ['diff', '--name-only', 'HEAD'], { cwd });
    return parseGitNameOnlyOutput(stdout);
  } catch (error) {
    if (isNotGitRepoError(error)) {
      return [];
    }
    // Handle initial repository with no HEAD commit yet
    const errWithDetails = error as Error & { stderr?: string };
    const stderr = `${error instanceof Error ? error.message : ''} ${errWithDetails.stderr ?? ''}`;
    if (
      stderr.toLowerCase().includes('unknown revision') ||
      stderr.toLowerCase().includes('bad revision')
    ) {
      return [];
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read git diff in "${cwd}": ${detail}`);
  }
}
