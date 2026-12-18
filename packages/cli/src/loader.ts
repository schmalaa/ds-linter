import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  type ComponentContract,
  type ComponentDefinition,
  type ContractSource,
  type DesignToken,
  type ReactSourceFile,
  ingestCssVariables,
  ingestCustomElementsManifest,
  ingestDtcgTokens,
  ingestReactTypeScript,
  parseComponentContract,
} from '@ds-linter/core';
import {
  type DsLintConfig,
  detectProjectConfig,
  loadDsLintConfig,
  normalizePosixPath,
} from './config.js';

export interface LoadedContextFile {
  path: string;
  absolutePath: string;
  content: string;
}

export interface LoadedProject {
  cwd: string;
  config: DsLintConfig;
  configSource: 'file' | 'auto-detected';
  configFilePath?: string;
  contract: ComponentContract;
  contextFiles: LoadedContextFile[];
}

export interface LoadProjectOptions {
  configPath?: string;
}

interface ResolvedFile {
  relPath: string;
  absPath: string;
}

const ALWAYS_SKIPPED_DIRS = new Set<string>([
  'node_modules',
  '.git',
  'coverage',
  '.next',
  '.turbo',
  '.nuxt',
  '.svelte-kit',
  '.cache',
  '__tests__',
  '__mocks__',
  '__snapshots__',
]);

const BUILD_OUTPUT_DIRS = new Set<string>(['dist', 'build']);
const TEST_OR_STORY_FILE_PATTERN = /\.(?:test|spec|stories|story)\.[^./]+$/i;
const GLOB_MAGIC_PATTERN = /[*?{[]/;

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function hasGlobMagic(pattern: string): boolean {
  return GLOB_MAGIC_PATTERN.test(pattern);
}

/**
 * Compiles a POSIX glob pattern (supporting `*`, `**`, `?`, and `{a,b}`)
 * into an anchored `RegExp` without external dependencies.
 */
export function globToRegExp(pattern: string): RegExp {
  const normalized = normalizePosixPath(pattern);
  let regexStr = '^';
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === undefined) break;

    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 3;
        } else {
          regexStr += '.*';
          i += 2;
        }
      } else {
        regexStr += '[^/]*';
        i += 1;
      }
    } else if (ch === '?') {
      regexStr += '[^/]';
      i += 1;
    } else if (ch === '{') {
      const closeIdx = normalized.indexOf('}', i + 1);
      if (closeIdx !== -1) {
        const inner = normalized.slice(i + 1, closeIdx);
        const alternatives = inner
          .split(',')
          .map((alt) => alt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        regexStr += `(?:${alternatives.join('|')})`;
        i = closeIdx + 1;
      } else {
        regexStr += '\\{';
        i += 1;
      }
    } else if (/[.+^$()|[\]\\]/.test(ch)) {
      regexStr += `\\${ch}`;
      i += 1;
    } else {
      regexStr += ch;
      i += 1;
    }
  }

  regexStr += '$';
  return new RegExp(regexStr);
}

function getStaticGlobPrefix(normalizedPattern: string): string {
  const segments = normalizedPattern.split('/');
  const prefix: string[] = [];
  for (const segment of segments) {
    if (hasGlobMagic(segment)) {
      break;
    }
    prefix.push(segment);
  }
  return prefix.join('/');
}

function matchesAnyExtension(fileName: string, extensions: readonly string[]): boolean {
  if (extensions.length === 0) return true;
  const lower = fileName.toLowerCase();
  return extensions.some((ext) => lower.endsWith(ext));
}

async function walkDirectoryFiles(
  cwd: string,
  startDir: string,
  options: {
    skipBuildDirs: boolean;
    skipTestFiles: boolean;
    extensions: readonly string[];
  },
): Promise<ResolvedFile[]> {
  const results: ResolvedFile[] = [];

  async function visit(currentDir: string): Promise<void> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (ALWAYS_SKIPPED_DIRS.has(entry.name)) {
          continue;
        }
        if (options.skipBuildDirs && BUILD_OUTPUT_DIRS.has(entry.name)) {
          continue;
        }
        await visit(absPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (options.skipTestFiles && TEST_OR_STORY_FILE_PATTERN.test(entry.name)) {
        continue;
      }

      if (!matchesAnyExtension(entry.name, options.extensions)) {
        continue;
      }

      const relPath = normalizePosixPath(path.relative(cwd, absPath));
      results.push({ relPath, absPath });
    }
  }

  await visit(startDir);
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

async function resolveConfiguredPatterns(
  cwd: string,
  patterns: readonly string[],
  options: {
    allowedExtensions: readonly string[];
    allowMissing: boolean;
  },
): Promise<ResolvedFile[]> {
  const byRelPath = new Map<string, ResolvedFile>();

  for (const rawPattern of patterns) {
    const normalizedPattern = normalizePosixPath(rawPattern);

    if (hasGlobMagic(normalizedPattern)) {
      const staticPrefix = getStaticGlobPrefix(normalizedPattern);
      const startDir = staticPrefix.length > 0 ? path.resolve(cwd, staticPrefix) : cwd;
      const patternMentionsBuildDir = /(?:^|\/)(?:dist|build)(?:\/|$)/.test(normalizedPattern);
      const patternMentionsTest = /\.(?:test|spec|stories|story)\b/i.test(normalizedPattern);
      const regex = globToRegExp(normalizedPattern);

      const candidates = await walkDirectoryFiles(cwd, startDir, {
        skipBuildDirs: !patternMentionsBuildDir,
        skipTestFiles: !patternMentionsTest,
        extensions: options.allowedExtensions,
      });

      for (const candidate of candidates) {
        if (regex.test(candidate.relPath) && !byRelPath.has(candidate.relPath)) {
          byRelPath.set(candidate.relPath, candidate);
        }
      }
      continue;
    }

    const absPath = path.resolve(cwd, normalizedPattern);
    let fileStat: import('node:fs').Stats;
    try {
      fileStat = await stat(absPath);
    } catch {
      if (options.allowMissing) {
        continue;
      }
      throw new Error(
        `Configured source path not found: "${rawPattern}" (resolved to ${absPath}).`,
      );
    }

    if (fileStat.isDirectory()) {
      const dirFiles = await walkDirectoryFiles(cwd, absPath, {
        skipBuildDirs: false,
        skipTestFiles: true,
        extensions: options.allowedExtensions,
      });
      for (const file of dirFiles) {
        if (!byRelPath.has(file.relPath)) {
          byRelPath.set(file.relPath, file);
        }
      }
      continue;
    }

    if (fileStat.isFile()) {
      const relPath = normalizePosixPath(path.relative(cwd, absPath));
      if (!byRelPath.has(relPath)) {
        byRelPath.set(relPath, { relPath, absPath });
      }
    }
  }

  return [...byRelPath.values()];
}

function parseJsonFile(content: string, filePath: string, label: string): unknown {
  try {
    return JSON.parse(content);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse ${label} JSON at "${filePath}": ${reason}`);
  }
}

function deduplicateComponents(components: ComponentDefinition[]): ComponentDefinition[] {
  const result: ComponentDefinition[] = [];
  const seenNames = new Set<string>();
  const seenTagNames = new Set<string>();

  for (const component of components) {
    const normalizedTag = component.tagName?.toLowerCase();
    if (seenNames.has(component.name)) continue;
    if (normalizedTag !== undefined && seenTagNames.has(normalizedTag)) continue;

    seenNames.add(component.name);
    if (normalizedTag !== undefined) {
      seenTagNames.add(normalizedTag);
    }

    result.push(
      component.sourcePath !== undefined
        ? { ...component, sourcePath: normalizePosixPath(component.sourcePath) }
        : component,
    );
  }

  return result;
}

function deduplicateTokens(tokens: DesignToken[]): DesignToken[] {
  const result: DesignToken[] = [];
  const seenNames = new Set<string>();
  const seenCssVars = new Set<string>();

  for (const token of tokens) {
    if (seenNames.has(token.name)) continue;
    if (token.cssVariable !== undefined && seenCssVars.has(token.cssVariable)) continue;

    seenNames.add(token.name);
    if (token.cssVariable !== undefined) {
      seenCssVars.add(token.cssVariable);
    }
    result.push(token);
  }

  return result;
}

/**
 * Ingests all configured component and token sources for a project into a
 * deduplicated, SHA-256-tracked, schema-validated `ComponentContract`.
 */
export async function loadProjectContract(
  cwd: string,
  config: DsLintConfig,
): Promise<ComponentContract> {
  const resolvedCwd = path.resolve(cwd);
  const rawComponents: ComponentDefinition[] = [];
  const rawTokens: DesignToken[] = [];
  const sources: ContractSource[] = [];

  // 1. Custom Elements Manifest files
  const cemFiles = await resolveConfiguredPatterns(
    resolvedCwd,
    config.sources.customElementsManifest,
    { allowedExtensions: ['.json'], allowMissing: false },
  );
  for (const file of cemFiles) {
    const content = await readFile(file.absPath, 'utf8');
    const json = parseJsonFile(content, file.relPath, 'Custom Elements Manifest');
    const components = ingestCustomElementsManifest(json);
    rawComponents.push(...components);
    sources.push({
      kind: 'custom-elements-manifest',
      path: file.relPath,
      hash: sha256(content),
    });
  }

  // 2. React / TypeScript component source files (batched for cross-file type resolution)
  const reactFiles = await resolveConfiguredPatterns(resolvedCwd, config.sources.react, {
    allowedExtensions: ['.ts', '.tsx', '.d.ts', '.mts', '.cts'],
    allowMissing: false,
  });
  if (reactFiles.length > 0) {
    const reactSources: ReactSourceFile[] = [];
    for (const file of reactFiles) {
      const content = await readFile(file.absPath, 'utf8');
      reactSources.push({ filePath: file.relPath, content });
      sources.push({
        kind: 'react-typescript',
        path: file.relPath,
        hash: sha256(content),
      });
    }

    const reactComponents = ingestReactTypeScript(
      reactSources,
      config.designSystem.packageName ? { importPath: config.designSystem.packageName } : undefined,
    );
    rawComponents.push(...reactComponents);
  }

  // 3. W3C DTCG JSON token files
  const dtcgFiles = await resolveConfiguredPatterns(resolvedCwd, config.sources.dtcgTokens, {
    allowedExtensions: ['.json'],
    allowMissing: false,
  });
  for (const file of dtcgFiles) {
    const content = await readFile(file.absPath, 'utf8');
    const json = parseJsonFile(content, file.relPath, 'W3C DTCG tokens');
    const tokens = ingestDtcgTokens(json);
    rawTokens.push(...tokens);
    sources.push({
      kind: 'w3c-dtcg',
      path: file.relPath,
      hash: sha256(content),
    });
  }

  // 4. CSS custom property stylesheets
  const cssFiles = await resolveConfiguredPatterns(resolvedCwd, config.sources.cssTokens, {
    allowedExtensions: ['.css'],
    allowMissing: false,
  });
  for (const file of cssFiles) {
    const content = await readFile(file.absPath, 'utf8');
    const tokens = ingestCssVariables(content);
    rawTokens.push(...tokens);
    sources.push({
      kind: 'css-variables',
      path: file.relPath,
      hash: sha256(content),
    });
  }

  const components = deduplicateComponents(rawComponents);
  const tokens = deduplicateTokens(rawTokens);

  return parseComponentContract({
    designSystem: {
      name: config.designSystem.name,
      framework: config.designSystem.framework,
      ...(config.designSystem.version !== undefined
        ? { version: config.designSystem.version }
        : {}),
      ...(config.designSystem.packageName !== undefined
        ? { packageName: config.designSystem.packageName }
        : {}),
    },
    components,
    tokens,
    metadata: {
      sources,
    },
  });
}

/**
 * Loads a design system project from `cwd`:
 * - Uses `ds-lint.config.json` (or explicit `options.configPath`) if present,
 *   otherwise falls back cleanly to `detectProjectConfig(cwd)`.
 * - Ingests all component and token sources into a validated `ComponentContract`.
 * - Reads all existing agent context files from disk.
 */
export async function loadProject(
  cwd: string,
  options?: LoadProjectOptions,
): Promise<LoadedProject> {
  const resolvedCwd = path.resolve(cwd);
  const loadedConfig = await loadDsLintConfig(resolvedCwd, options?.configPath);

  let config: DsLintConfig;
  let configSource: 'file' | 'auto-detected';
  let configFilePath: string | undefined;

  if (loadedConfig !== null) {
    config = loadedConfig.config;
    configSource = 'file';
    configFilePath = loadedConfig.configFilePath;
  } else {
    const detected = await detectProjectConfig(resolvedCwd);
    config = detected.config;
    configSource = 'auto-detected';
  }

  const contract = await loadProjectContract(resolvedCwd, config);

  const contextPatterns =
    config.context.files.length > 0 ? config.context.files : [config.compile.output];
  const resolvedContextFiles = await resolveConfiguredPatterns(resolvedCwd, contextPatterns, {
    allowedExtensions: [],
    allowMissing: true,
  });

  const contextFiles: LoadedContextFile[] = [];
  for (const file of resolvedContextFiles) {
    const content = await readFile(file.absPath, 'utf8');
    contextFiles.push({
      path: file.relPath,
      absolutePath: file.absPath,
      content,
    });
  }

  return {
    cwd: resolvedCwd,
    config,
    configSource,
    ...(configFilePath !== undefined ? { configFilePath } : {}),
    contract,
    contextFiles,
  };
}
