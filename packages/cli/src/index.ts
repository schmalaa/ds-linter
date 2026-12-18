#!/usr/bin/env node
import { resolve } from 'node:path';
import {
  ALL_RULES,
  COMPONENT_CONTRACT_SCHEMA_VERSION,
  CORE_FIVE_GRADING_RULE_IDS,
  exportComponentContractJsonSchema,
} from '@ds-linter/core';
import { runCheckCommand } from './commands/check.js';
import { runCompileCommand } from './commands/compile.js';
import { runInitCommand } from './commands/init.js';

export * from './config.js';
export * from './loader.js';

export type CliCommand = 'init' | 'check' | 'compile' | 'schema' | 'rules' | 'help';

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RunCliOptions {
  cwd?: string;
}

const CLI_VERSION = '0.0.1';

const HELP_TEXT = `ds-lint — Agent-Readiness Linter & Eval CLI for Design Systems

Usage:
  ds-lint <command> [options]

Commands:
  init       Auto-detect framework, tokens, and context files; write ds-lint.config.json
  check      Run deterministic code-to-context drift checks and score Context Health (0-100)
  compile    Generate or update token-optimized component docs inside managed AGENTS.md markers
  schema     Print the canonical ComponentContract JSON Schema (v${COMPONENT_CONTRACT_SCHEMA_VERSION})
  rules      List all registered deterministic grading and drift rules
  help       Show this help message

Options:
  --dir <path>            Target project directory (defaults to current working directory)
  --config <path>         Path to ds-lint.config.json
  --out <path>            Output file path for \`compile\`
  --format json           Output structured JSON (agent-friendly)
  --strict                Exit non-zero on warnings as well as errors (\`check\`)
  --force                 Overwrite existing ds-lint.config.json (\`init\`)
  --dry-run               Preview compiled Markdown without writing to disk (\`compile\`)
  --include-deprecated    Include deprecated components/props/tokens in compiled docs
  --include-css-parts     Include CSS ::part() entries in compiled docs
  --version, -v           Show CLI version
  --help, -h              Show help
`;

function getFlagValue(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  return args[idx + 1];
}

function hasFlag(args: readonly string[], ...flags: string[]): boolean {
  return flags.some((flag) => args.includes(flag));
}

function runSyncBuiltins(rawCommand: string | undefined, rest: string[]): CliResult | null {
  const formatJson = getFlagValue(rest, '--format') === 'json';

  if (
    !rawCommand ||
    rawCommand === 'help' ||
    rawCommand === '--help' ||
    rawCommand === '-h' ||
    hasFlag(rest, '--help', '-h')
  ) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: '' };
  }

  if (rawCommand === '--version' || rawCommand === '-v') {
    return { exitCode: 0, stdout: `${CLI_VERSION}\n`, stderr: '' };
  }

  if (rawCommand === 'schema') {
    const schema = exportComponentContractJsonSchema();
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(schema, null, 2)}\n`,
      stderr: '',
    };
  }

  if (rawCommand === 'rules') {
    const rules = Object.values(ALL_RULES);
    if (formatJson) {
      return {
        exitCode: 0,
        stdout: `${JSON.stringify({ coreGradingRules: CORE_FIVE_GRADING_RULE_IDS, rules }, null, 2)}\n`,
        stderr: '',
      };
    }

    const lines = rules.map(
      (r) => `[${r.defaultSeverity.toUpperCase()}] ${r.id} — ${r.name}\n  ${r.description}`,
    );
    return {
      exitCode: 0,
      stdout: `${lines.join('\n\n')}\n`,
      stderr: '',
    };
  }

  return null;
}

/**
 * Synchronous entrypoint for metadata commands (`help`, `schema`, `rules`, `--version`).
 * Use `runCliAsync` for filesystem commands (`init`, `check`, `compile`).
 */
export function runCli(argv: string[]): CliResult {
  const [rawCommand, ...rest] = argv;
  const builtin = runSyncBuiltins(rawCommand, rest);
  if (builtin) return builtin;

  if (rawCommand === 'init' || rawCommand === 'check' || rawCommand === 'compile') {
    return {
      exitCode: 1,
      stdout: '',
      stderr: `Command "${rawCommand}" requires async execution via runCliAsync().\n`,
    };
  }

  return {
    exitCode: 1,
    stdout: '',
    stderr: `Unknown command "${rawCommand}". Run "ds-lint help" for available commands.\n`,
  };
}

/**
 * Full async CLI entrypoint supporting all commands: `init`, `check`, `compile`, `schema`, `rules`, `help`.
 */
export async function runCliAsync(argv: string[], options?: RunCliOptions): Promise<CliResult> {
  const [rawCommand, ...rest] = argv;
  const builtin = runSyncBuiltins(rawCommand, rest);
  if (builtin) return builtin;

  const baseCwd = options?.cwd ?? process.cwd();
  const dirArg = getFlagValue(rest, '--dir');
  const cwd = dirArg ? resolve(baseCwd, dirArg) : baseCwd;
  const formatJson = getFlagValue(rest, '--format') === 'json';

  try {
    if (rawCommand === 'init') {
      return await runInitCommand({
        cwd,
        force: hasFlag(rest, '--force'),
        formatJson,
      });
    }

    if (rawCommand === 'check') {
      return await runCheckCommand({
        cwd,
        configPath: getFlagValue(rest, '--config'),
        formatJson,
        strict: hasFlag(rest, '--strict'),
      });
    }

    if (rawCommand === 'compile') {
      return await runCompileCommand({
        cwd,
        configPath: getFlagValue(rest, '--config'),
        outputPath: getFlagValue(rest, '--out'),
        dryRun: hasFlag(rest, '--dry-run'),
        includeDeprecated: hasFlag(rest, '--include-deprecated'),
        includeCssParts: hasFlag(rest, '--include-css-parts') ? true : undefined,
        formatJson,
      });
    }

    return {
      exitCode: 1,
      stdout: '',
      stderr: `Unknown command "${rawCommand}". Run "ds-lint help" for available commands.\n`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (formatJson) {
      return {
        exitCode: 1,
        stdout: `${JSON.stringify({ status: 'error', command: rawCommand, error: message }, null, 2)}\n`,
        stderr: '',
      };
    }
    return {
      exitCode: 1,
      stdout: '',
      stderr: `Error: ${message}\n`,
    };
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  runCliAsync(process.argv.slice(2))
    .then((result) => {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      process.exitCode = result.exitCode;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Fatal error: ${message}\n`);
      process.exitCode = 1;
    });
}
