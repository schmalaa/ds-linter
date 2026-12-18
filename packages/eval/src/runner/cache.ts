import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Diagnostic, TaskComplianceBreakdown } from '@ds-linter/core';

export interface ContextFileInput {
  path: string;
  content: string;
}

export interface EvalCacheKeyInput {
  contractHash: string;
  contextHash: string;
  modelId: string;
  taskId: string;
  promptVersion: string;
}

export interface EvalCacheEntry {
  cacheKey: string;
  cachedAt: string;
  modelId: string;
  taskId: string;
  code: string;
  compliance: TaskComplianceBreakdown;
  diagnostics: Diagnostic[];
}

export interface EvalCacheStore {
  get(key: string): Promise<EvalCacheEntry | null>;
  set(entry: EvalCacheEntry): Promise<void>;
}

function compareStrings(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidComplianceBreakdown(value: unknown): value is TaskComplianceBreakdown {
  if (!isRecord(value)) {
    return false;
  }
  if (
    typeof value.score !== 'number' ||
    typeof value.grade !== 'string' ||
    typeof value.passed !== 'boolean' ||
    typeof value.apiErrorCount !== 'number' ||
    typeof value.rawStyleBypassCount !== 'number' ||
    !isRecord(value.subscores)
  ) {
    return false;
  }

  const { compilation, apiAdherence, tokenDiscipline } = value.subscores;
  const validCompilation = compilation === null || typeof compilation === 'number';
  return (
    validCompilation && typeof apiAdherence === 'number' && typeof tokenDiscipline === 'number'
  );
}

function isValidEvalCacheEntry(value: unknown, expectedKey: string): value is EvalCacheEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.cacheKey === expectedKey &&
    typeof value.cachedAt === 'string' &&
    typeof value.modelId === 'string' &&
    typeof value.taskId === 'string' &&
    typeof value.code === 'string' &&
    isValidComplianceBreakdown(value.compliance) &&
    Array.isArray(value.diagnostics)
  );
}

/**
 * Computes an order-independent SHA-256 hash over a set of agent context files.
 * Mutating any file's path or content invalidates the resulting digest.
 */
export function computeContextHash(files: readonly ContextFileInput[]): string {
  const canonicalFiles = [...files]
    .map((file) => ({ path: file.path, content: file.content }))
    .sort((a, b) => compareStrings(a.path, b.path) || compareStrings(a.content, b.content));

  return createHash('sha256').update(JSON.stringify(canonicalFiles)).digest('hex');
}

/**
 * Computes a deterministic 64-character SHA-256 cache key for a single
 * `(contract, context, model, task, promptVersion)` behavioral eval run.
 */
export function computeEvalCacheKey(input: EvalCacheKeyInput): string {
  const canonicalPayload = {
    contextHash: input.contextHash,
    contractHash: input.contractHash,
    modelId: input.modelId,
    promptVersion: input.promptVersion,
    taskId: input.taskId,
  };

  return createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
}

/**
 * In-memory implementation of `EvalCacheStore` for unit tests and single-process runs.
 */
export class MemoryEvalCache implements EvalCacheStore {
  private readonly entries = new Map<string, EvalCacheEntry>();

  get size(): number {
    return this.entries.size;
  }

  async get(key: string): Promise<EvalCacheEntry | null> {
    return this.entries.get(key) ?? null;
  }

  async set(entry: EvalCacheEntry): Promise<void> {
    this.entries.set(entry.cacheKey, entry);
  }

  clear(): void {
    this.entries.clear();
  }
}

function sanitizeCacheFileName(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Filesystem-backed `EvalCacheStore` persisting entries as `<cacheDir>/<cacheKey>.json`.
 * Automatically creates directories on write and safely ignores missing or corrupt JSON files.
 */
export class FileEvalCache implements EvalCacheStore {
  readonly cacheDir: string;

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
  }

  private getEntryPath(key: string): string {
    return join(this.cacheDir, `${sanitizeCacheFileName(key)}.json`);
  }

  async get(key: string): Promise<EvalCacheEntry | null> {
    const filePath = this.getEntryPath(key);
    try {
      const raw = await readFile(filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isValidEvalCacheEntry(parsed, key)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async set(entry: EvalCacheEntry): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true });
    const targetPath = this.getEntryPath(entry.cacheKey);
    const tempPath = `${targetPath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    const serialized = `${JSON.stringify(entry, null, 2)}\n`;

    try {
      await writeFile(tempPath, serialized, 'utf8');
      await rename(tempPath, targetPath);
    } catch (error) {
      await unlink(tempPath).catch(() => {});
      throw error;
    }
  }
}
