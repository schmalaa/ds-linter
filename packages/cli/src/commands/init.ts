import { access, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DEFAULT_CONFIG_FILENAME, detectProjectConfig } from '../config.js';

export interface InitCommandOptions {
  cwd: string;
  force: boolean;
  formatJson: boolean;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function runInitCommand(options: InitCommandOptions): Promise<CommandResult> {
  const configPath = resolve(options.cwd, DEFAULT_CONFIG_FILENAME);
  const alreadyExists = await fileExists(configPath);

  if (alreadyExists && !options.force) {
    const message = `${DEFAULT_CONFIG_FILENAME} already exists. Pass --force to overwrite.`;
    if (options.formatJson) {
      return {
        exitCode: 1,
        stdout: `${JSON.stringify({ status: 'exists', configPath: DEFAULT_CONFIG_FILENAME, message }, null, 2)}\n`,
        stderr: '',
      };
    }
    return { exitCode: 1, stdout: '', stderr: `${message}\n` };
  }

  const { config, detected } = await detectProjectConfig(options.cwd);
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  if (options.formatJson) {
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(
        {
          status: alreadyExists ? 'overwritten' : 'created',
          configPath: DEFAULT_CONFIG_FILENAME,
          config,
          detected,
        },
        null,
        2,
      )}\n`,
      stderr: '',
    };
  }

  const lines = [
    `${alreadyExists ? 'Updated' : 'Created'} ${DEFAULT_CONFIG_FILENAME}`,
    '',
    `  Design System : ${config.designSystem.name} (${config.designSystem.framework})`,
    `  CEM Manifests : ${detected.cemFiles.length}`,
    `  React Sources : ${detected.reactFiles.length}`,
    `  DTCG Tokens   : ${detected.dtcgTokenFiles.length}`,
    `  CSS Tokens    : ${detected.cssTokenFiles.length}`,
    `  Context Files : ${detected.contextFiles.length > 0 ? detected.contextFiles.join(', ') : '(none found yet)'}`,
    '',
    'Next steps:',
    '  1. Run `ds-lint check` to measure your Context Health Score.',
    '  2. Run `ds-lint compile` to generate/sync token-optimized component docs in AGENTS.md.',
  ];

  return {
    exitCode: 0,
    stdout: `${lines.join('\n')}\n`,
    stderr: '',
  };
}
