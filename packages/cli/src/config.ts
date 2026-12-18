import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Framework } from '@ds-linter/core';

export const DEFAULT_CONFIG_FILENAME = 'ds-lint.config.json' as const;

export interface DsLintConfig {
  designSystem: {
    name: string;
    version?: string;
    packageName?: string;
    framework: Framework;
  };
  sources: {
    customElementsManifest: string[];
    react: string[];
    dtcgTokens: string[];
    cssTokens: string[];
  };
  context: {
    files: string[];
    tokenBudget?: {
      softLimit?: number;
      hardLimit?: number;
    };
  };
  compile: {
    output: string;
    includeTokens?: boolean;
    includeCssParts?: boolean;
  };
}

export interface DetectedProjectFiles {
  packageJsonFound: boolean;
  cemFiles: string[];
  reactFiles: string[];
  dtcgTokenFiles: string[];
  cssTokenFiles: string[];
  contextFiles: string[];
}

export interface DetectedProjectConfig {
  config: DsLintConfig;
  detected: DetectedProjectFiles;
}

export interface LoadedConfigFile {
  config: DsLintConfig;
  configFilePath: string;
}

export type SafeParseConfigResult =
  | { success: true; data: DsLintConfig }
  | { success: false; error: Error };

const VALID_FRAMEWORKS = new Set<Framework>(['react', 'web-components', 'mixed']);

const IGNORED_DIRECTORY_NAMES = new Set<string>([
  'node_modules',
  '.git',
  'dist',
  'build',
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

const IGNORED_FILE_PATTERN = /\.(?:test|spec|stories|story)\.[^./]+$/i;
const CSS_TOKEN_FILENAME_PATTERN = /(?:tokens|variables|theme)/i;
const CSS_CUSTOM_PROP_DECL_PATTERN = /--[a-zA-Z0-9_-]+\s*:/;
const NON_TOKEN_JSON_FILENAMES = new Set<string>([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'custom-elements.json',
  DEFAULT_CONFIG_FILENAME,
]);

/**
 * Normalizes a filesystem path or relative pattern to use POSIX forward slashes (`/`),
 * trimming whitespace and removing leading `./` segments.
 */
export function normalizePosixPath(inputPath: string): string {
  const replaced = inputPath.trim().replace(/\\/g, '/');
  return replaced.replace(/^(?:\.\/)+/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readRequiredString(obj: Record<string, unknown>, key: string, fieldPath: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ds-lint config: "${fieldPath}" must be a non-empty string.`);
  }
  return value.trim();
}

function readOptionalString(
  obj: Record<string, unknown>,
  key: string,
  fieldPath: string,
): string | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ds-lint config: "${fieldPath}" must be a non-empty string.`);
  }
  return value.trim();
}

function readOptionalBoolean(
  obj: Record<string, unknown>,
  key: string,
  fieldPath: string,
): boolean | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new Error(`Invalid ds-lint config: "${fieldPath}" must be a boolean.`);
  }
  return value;
}

function readOptionalPositiveInt(
  obj: Record<string, unknown>,
  key: string,
  fieldPath: string,
): number | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid ds-lint config: "${fieldPath}" must be a positive integer.`);
  }
  return value;
}

function readNormalizedPathArray(
  obj: Record<string, unknown>,
  key: string,
  fieldPath: string,
): string[] {
  const value = obj[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`Invalid ds-lint config: "${fieldPath}" must be an array of strings.`);
  }

  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new Error(`Invalid ds-lint config: "${fieldPath}[${i}]" must be a non-empty string.`);
    }
    const normalized = normalizePosixPath(item);
    if (normalized.length === 0) {
      throw new Error(`Invalid ds-lint config: "${fieldPath}[${i}]" must be a non-empty path.`);
    }
    out.push(normalized);
  }
  return out;
}

/**
 * Strictly validates and normalizes an unknown config payload into a `DsLintConfig`.
 */
export function parseDsLintConfig(input: unknown): DsLintConfig {
  if (!isRecord(input)) {
    throw new Error('Invalid ds-lint config: root value must be a JSON object.');
  }

  // 1. designSystem (required)
  const rawDesignSystem = input.designSystem;
  if (!isRecord(rawDesignSystem)) {
    throw new Error('Invalid ds-lint config: "designSystem" must be an object.');
  }

  const name = readRequiredString(rawDesignSystem, 'name', 'designSystem.name');
  const version = readOptionalString(rawDesignSystem, 'version', 'designSystem.version');
  const packageName = readOptionalString(
    rawDesignSystem,
    'packageName',
    'designSystem.packageName',
  );

  const rawFramework = rawDesignSystem.framework;
  if (typeof rawFramework !== 'string' || !VALID_FRAMEWORKS.has(rawFramework as Framework)) {
    throw new Error(
      'Invalid ds-lint config: "designSystem.framework" must be one of "react", "web-components", or "mixed".',
    );
  }
  const framework = rawFramework as Framework;

  // 2. sources (optional object; defaults to empty arrays)
  const rawSources = input.sources;
  if (rawSources !== undefined && !isRecord(rawSources)) {
    throw new Error('Invalid ds-lint config: "sources" must be an object.');
  }
  const sourcesObj = rawSources ?? {};
  const sources: DsLintConfig['sources'] = {
    customElementsManifest: readNormalizedPathArray(
      sourcesObj,
      'customElementsManifest',
      'sources.customElementsManifest',
    ),
    react: readNormalizedPathArray(sourcesObj, 'react', 'sources.react'),
    dtcgTokens: readNormalizedPathArray(sourcesObj, 'dtcgTokens', 'sources.dtcgTokens'),
    cssTokens: readNormalizedPathArray(sourcesObj, 'cssTokens', 'sources.cssTokens'),
  };

  // 3. context (optional object; defaults to `{ files: [] }`)
  const rawContext = input.context;
  if (rawContext !== undefined && !isRecord(rawContext)) {
    throw new Error('Invalid ds-lint config: "context" must be an object.');
  }
  const contextObj = rawContext ?? {};
  const contextFiles = readNormalizedPathArray(contextObj, 'files', 'context.files');

  let tokenBudget: DsLintConfig['context']['tokenBudget'];
  if (contextObj.tokenBudget !== undefined) {
    if (!isRecord(contextObj.tokenBudget)) {
      throw new Error('Invalid ds-lint config: "context.tokenBudget" must be an object.');
    }
    const softLimit = readOptionalPositiveInt(
      contextObj.tokenBudget,
      'softLimit',
      'context.tokenBudget.softLimit',
    );
    const hardLimit = readOptionalPositiveInt(
      contextObj.tokenBudget,
      'hardLimit',
      'context.tokenBudget.hardLimit',
    );
    if (softLimit !== undefined && hardLimit !== undefined && softLimit > hardLimit) {
      throw new Error(
        'Invalid ds-lint config: "context.tokenBudget.softLimit" cannot exceed "hardLimit".',
      );
    }
    tokenBudget = {
      ...(softLimit !== undefined ? { softLimit } : {}),
      ...(hardLimit !== undefined ? { hardLimit } : {}),
    };
  }

  const context: DsLintConfig['context'] = {
    files: contextFiles,
    ...(tokenBudget !== undefined ? { tokenBudget } : {}),
  };

  // 4. compile (optional object; defaults to `{ output: 'AGENTS.md' }`)
  const rawCompile = input.compile;
  if (rawCompile !== undefined && !isRecord(rawCompile)) {
    throw new Error('Invalid ds-lint config: "compile" must be an object.');
  }
  const compileObj = rawCompile ?? {};
  const rawOutput = readOptionalString(compileObj, 'output', 'compile.output');
  const output = rawOutput !== undefined ? normalizePosixPath(rawOutput) : 'AGENTS.md';
  if (output.length === 0) {
    throw new Error('Invalid ds-lint config: "compile.output" must be a non-empty path.');
  }
  const includeTokens = readOptionalBoolean(compileObj, 'includeTokens', 'compile.includeTokens');
  const includeCssParts = readOptionalBoolean(
    compileObj,
    'includeCssParts',
    'compile.includeCssParts',
  );

  const compile: DsLintConfig['compile'] = {
    output,
    ...(includeTokens !== undefined ? { includeTokens } : {}),
    ...(includeCssParts !== undefined ? { includeCssParts } : {}),
  };

  return {
    designSystem: {
      name,
      framework,
      ...(version !== undefined ? { version } : {}),
      ...(packageName !== undefined ? { packageName } : {}),
    },
    sources,
    context,
    compile,
  };
}

/**
 * Safely validates an unknown config payload without throwing.
 */
export function safeParseDsLintConfig(input: unknown): SafeParseConfigResult {
  try {
    return { success: true, data: parseDsLintConfig(input) };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

/**
 * Runtime validator facade for `ds-lint.config.json`.
 */
export const DsLintConfigSchema = {
  parse: parseDsLintConfig,
  safeParse: safeParseDsLintConfig,
} as const;

function isEnoentError(err: unknown): boolean {
  return (
    err !== null &&
    typeof err === 'object' &&
    'code' in err &&
    (err as { code?: unknown }).code === 'ENOENT'
  );
}

/**
 * Loads and validates `ds-lint.config.json` from `cwd` (or an explicit `configPath`).
 * Returns `null` when no explicit `configPath` is provided and the default file does not exist.
 */
export async function loadDsLintConfig(
  cwd: string,
  configPath?: string,
): Promise<LoadedConfigFile | null> {
  const resolvedCwd = path.resolve(cwd);
  const targetPath = configPath
    ? path.resolve(resolvedCwd, configPath)
    : path.resolve(resolvedCwd, DEFAULT_CONFIG_FILENAME);

  let rawText: string;
  try {
    rawText = await readFile(targetPath, 'utf8');
  } catch (err) {
    if (isEnoentError(err) && configPath === undefined) {
      return null;
    }
    if (isEnoentError(err)) {
      throw new Error(`Configuration file not found: "${targetPath}".`);
    }
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to read configuration file "${targetPath}": ${reason}`);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Malformed JSON in configuration file "${targetPath}": ${reason}`);
  }

  try {
    const config = parseDsLintConfig(parsedJson);
    return { config, configFilePath: targetPath };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid configuration in "${targetPath}": ${reason}`);
  }
}

interface PackageJsonHints {
  found: boolean;
  name?: string;
  version?: string;
  hasReactDep: boolean;
  hasWebComponentsDep: boolean;
}

async function readPackageJsonHints(cwd: string): Promise<PackageJsonHints> {
  const pkgPath = path.join(cwd, 'package.json');
  try {
    const raw = await readFile(pkgPath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return { found: true, hasReactDep: false, hasWebComponentsDep: false };
    }

    const name =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? parsed.name.trim()
        : undefined;
    const version =
      typeof parsed.version === 'string' && parsed.version.trim().length > 0
        ? parsed.version.trim()
        : undefined;

    const depNames = new Set<string>();
    for (const field of ['dependencies', 'peerDependencies', 'devDependencies'] as const) {
      const group = parsed[field];
      if (isRecord(group)) {
        for (const dep of Object.keys(group)) {
          depNames.add(dep);
        }
      }
    }

    const hasReactDep = depNames.has('react') || depNames.has('react-dom');
    const hasWebComponentsDep =
      depNames.has('lit') ||
      depNames.has('lit-element') ||
      depNames.has('@lit/reactive-element') ||
      depNames.has('@stencil/core') ||
      depNames.has('@custom-elements-manifest/analyzer');

    return {
      found: true,
      ...(name !== undefined ? { name } : {}),
      ...(version !== undefined ? { version } : {}),
      hasReactDep,
      hasWebComponentsDep,
    };
  } catch {
    return { found: false, hasReactDep: false, hasWebComponentsDep: false };
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function looksLikeReactComponentFile(absPath: string, fileName: string): Promise<boolean> {
  let content: string;
  try {
    content = await readFile(absPath, 'utf8');
  } catch {
    return false;
  }

  if (!/\bexport\b/.test(content)) {
    return false;
  }

  const isIndexFile = /^index\.tsx$/i.test(fileName);
  const hasComponentDeclaration =
    /\b(?:function|class)\s+[A-Z][A-Za-z0-9_]*\b/.test(content) ||
    /\bconst\s+[A-Z][A-Za-z0-9_]*\s*(?::[^=]+)?=/.test(content) ||
    /\b(?:React\.)?(?:forwardRef|memo)\s*(?:<|\()/.test(content);

  if (isIndexFile) {
    // Ignore pure barrel re-export `index.tsx` files unless they declare a component.
    return hasComponentDeclaration;
  }

  return hasComponentDeclaration;
}

function isUnderDirectorySegment(relPath: string, segments: readonly string[]): boolean {
  const parts = relPath.split('/');
  if (parts.length < 2) return false;
  const dirParts = parts.slice(0, -1);
  return dirParts.some((seg) => segments.includes(seg.toLowerCase()));
}

function isDtcgTokenCandidate(relPath: string, fileName: string): boolean {
  const lowerName = fileName.toLowerCase();
  if (!lowerName.endsWith('.json')) return false;
  if (NON_TOKEN_JSON_FILENAMES.has(lowerName)) return false;
  if (lowerName.startsWith('tsconfig.') || lowerName.endsWith('.schema.json')) return false;

  if (lowerName.endsWith('.tokens.json') || lowerName === 'tokens.json') {
    return true;
  }

  return isUnderDirectorySegment(relPath, ['tokens']);
}

async function isCssTokenCandidate(
  absPath: string,
  relPath: string,
  fileName: string,
): Promise<boolean> {
  if (!fileName.toLowerCase().endsWith('.css')) return false;
  if (CSS_TOKEN_FILENAME_PATTERN.test(fileName)) {
    return true;
  }

  if (!isUnderDirectorySegment(relPath, ['src', 'styles', 'tokens'])) {
    return false;
  }

  try {
    const content = await readFile(absPath, 'utf8');
    return CSS_CUSTOM_PROP_DECL_PATTERN.test(content);
  } catch {
    return false;
  }
}

function getContextFilePriority(relPath: string): number | null {
  const lower = relPath.toLowerCase();
  if (lower === 'agents.md') return 0;
  if (lower === 'design.md') return 1;
  if (lower.startsWith('skills/') && lower.endsWith('.md')) return 2;
  if (lower === 'claude.md') return 3;
  if (lower === '.github/copilot-instructions.md') return 4;
  return null;
}

/**
 * Walks a project directory safely and auto-detects framework, component/token sources,
 * and existing agent context files to produce a ready-to-use `DsLintConfig`.
 */
export async function detectProjectConfig(cwd: string): Promise<DetectedProjectConfig> {
  const resolvedCwd = path.resolve(cwd);
  const pkgHints = await readPackageJsonHints(resolvedCwd);

  const cemSet = new Set<string>();
  const reactFiles: string[] = [];
  const dtcgTokenFiles: string[] = [];
  const cssTokenFiles: string[] = [];
  const contextEntries: Array<{ path: string; priority: number }> = [];

  // Explicitly probe `dist/custom-elements.json` at repo root even though `dist` is skipped
  const rootDistCem = path.join(resolvedCwd, 'dist', 'custom-elements.json');
  if (await fileExists(rootDistCem)) {
    cemSet.add('dist/custom-elements.json');
  }

  async function walk(currentDir: string): Promise<void> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absPath = path.join(currentDir, entry.name);
      const relPath = normalizePosixPath(path.relative(resolvedCwd, absPath));

      if (entry.isDirectory()) {
        // Check `dist/custom-elements.json` inside nested dist folders before skipping
        if (entry.name === 'dist') {
          const nestedDistCem = path.join(absPath, 'custom-elements.json');
          if (await fileExists(nestedDistCem)) {
            cemSet.add(normalizePosixPath(path.relative(resolvedCwd, nestedDistCem)));
          }
          continue;
        }

        if (IGNORED_DIRECTORY_NAMES.has(entry.name)) {
          continue;
        }

        // Skip hidden directories except `.github` (for `.github/copilot-instructions.md`)
        if (entry.name.startsWith('.') && entry.name !== '.github') {
          continue;
        }

        await walk(absPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (IGNORED_FILE_PATTERN.test(entry.name)) {
        continue;
      }

      // 1. Custom Elements Manifest
      if (entry.name === 'custom-elements.json') {
        cemSet.add(relPath);
        continue;
      }

      // 2. Context files (AGENTS.md, DESIGN.md, CLAUDE.md, skills/**/*.md, .github/copilot-instructions.md)
      const contextPriority = getContextFilePriority(relPath);
      if (contextPriority !== null) {
        contextEntries.push({ path: relPath, priority: contextPriority });
        continue;
      }

      // 3. React component `.tsx` files under `src/` or `components/`
      if (
        entry.name.toLowerCase().endsWith('.tsx') &&
        isUnderDirectorySegment(relPath, ['src', 'components'])
      ) {
        if (await looksLikeReactComponentFile(absPath, entry.name)) {
          reactFiles.push(relPath);
        }
        continue;
      }

      // 4. W3C DTCG token JSON files
      if (isDtcgTokenCandidate(relPath, entry.name)) {
        dtcgTokenFiles.push(relPath);
        continue;
      }

      // 5. CSS token files
      if (await isCssTokenCandidate(absPath, relPath, entry.name)) {
        cssTokenFiles.push(relPath);
      }
    }
  }

  await walk(resolvedCwd);

  const cemFiles = [...cemSet].sort((a, b) => a.localeCompare(b));
  reactFiles.sort((a, b) => a.localeCompare(b));
  dtcgTokenFiles.sort((a, b) => a.localeCompare(b));
  cssTokenFiles.sort((a, b) => a.localeCompare(b));

  contextEntries.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.path.localeCompare(b.path);
  });
  const contextFiles = contextEntries.map((entry) => entry.path);

  // Infer framework deterministically from detected sources, falling back to package.json hints
  const hasCem = cemFiles.length > 0;
  const hasReact = reactFiles.length > 0;
  let framework: Framework;
  if (hasCem && hasReact) {
    framework = 'mixed';
  } else if (hasCem) {
    framework = 'web-components';
  } else if (hasReact) {
    framework = 'react';
  } else if (pkgHints.hasWebComponentsDep && pkgHints.hasReactDep) {
    framework = 'mixed';
  } else if (pkgHints.hasWebComponentsDep) {
    framework = 'web-components';
  } else if (pkgHints.hasReactDep) {
    framework = 'react';
  } else {
    framework = 'mixed';
  }

  const existingAgentsMd = contextFiles.find((file) => file.toLowerCase() === 'agents.md');
  const fallbackName = path.basename(resolvedCwd) || 'design-system';

  const config: DsLintConfig = {
    designSystem: {
      name: pkgHints.name ?? fallbackName,
      framework,
      ...(pkgHints.version !== undefined ? { version: pkgHints.version } : {}),
      ...(pkgHints.name !== undefined ? { packageName: pkgHints.name } : {}),
    },
    sources: {
      customElementsManifest: cemFiles,
      react: reactFiles,
      dtcgTokens: dtcgTokenFiles,
      cssTokens: cssTokenFiles,
    },
    context: {
      files: contextFiles,
    },
    compile: {
      output: existingAgentsMd ?? 'AGENTS.md',
    },
  };

  return {
    config,
    detected: {
      packageJsonFound: pkgHints.found,
      cemFiles,
      reactFiles,
      dtcgTokenFiles,
      cssTokenFiles,
      contextFiles,
    },
  };
}
