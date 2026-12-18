import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import {
  applyCompiledMarkdown,
  compileContractToMarkdown,
  computeContractHash,
  estimateTokenCount,
} from '@ds-linter/core';
import { normalizePosixPath } from '../config.js';
import { loadProject } from '../loader.js';
import type { CommandResult } from './init.js';

export interface CompileCommandOptions {
  cwd: string;
  configPath?: string;
  outputPath?: string;
  dryRun: boolean;
  includeDeprecated: boolean;
  includeCssParts?: boolean;
  includeTokens?: boolean;
  formatJson: boolean;
}

async function readOptionalFile(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    return undefined;
  }
}

export async function runCompileCommand(options: CompileCommandOptions): Promise<CommandResult> {
  const project = await loadProject(options.cwd, { configPath: options.configPath });
  const targetRelative = options.outputPath ?? project.config.compile.output;
  const targetAbsolute = resolve(options.cwd, targetRelative);
  const displayPath = normalizePosixPath(relative(options.cwd, targetAbsolute) || targetRelative);

  const compiledBlock = compileContractToMarkdown(project.contract, {
    includeTokens: options.includeTokens ?? project.config.compile.includeTokens ?? true,
    includeCssParts: options.includeCssParts ?? project.config.compile.includeCssParts ?? false,
    includeDeprecated: options.includeDeprecated,
  });

  const existingContent = await readOptionalFile(targetAbsolute);
  const applied = applyCompiledMarkdown(existingContent, compiledBlock, {
    title: `${project.contract.designSystem.name} — Agent Guidelines`,
  });

  if (!options.dryRun) {
    await mkdir(dirname(targetAbsolute), { recursive: true });
    await writeFile(targetAbsolute, applied.content, 'utf8');
  }

  const estimatedTokens = estimateTokenCount(applied.content);
  const contractHash = computeContractHash(project.contract);

  if (options.formatJson) {
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(
        {
          status: options.dryRun ? 'dry-run' : applied.action,
          output: displayPath,
          contractHash,
          components: project.contract.components.length,
          tokens: project.contract.tokens.length,
          estimatedTokens,
          ...(options.dryRun ? { preview: applied.content } : {}),
        },
        null,
        2,
      )}\n`,
      stderr: '',
    };
  }

  if (options.dryRun) {
    const header = [
      `ds-lint compile --dry-run (${applied.action} -> ${displayPath})`,
      `Components: ${project.contract.components.length} | Tokens: ${project.contract.tokens.length} | Est. Tokens: ${estimatedTokens}`,
      '---',
    ].join('\n');
    return {
      exitCode: 0,
      stdout: `${header}\n${applied.content}`,
      stderr: '',
    };
  }

  const lines = [
    `ds-lint compile — ${applied.action}: ${displayPath}`,
    `  Design System : ${project.contract.designSystem.name} (${project.contract.designSystem.framework})`,
    `  Components    : ${project.contract.components.length}`,
    `  Tokens        : ${project.contract.tokens.length}`,
    `  Est. Tokens   : ${estimatedTokens}`,
    '',
    'Run `ds-lint check` to verify your Context Health Score.',
  ];

  return {
    exitCode: 0,
    stdout: `${lines.join('\n')}\n`,
    stderr: '',
  };
}
