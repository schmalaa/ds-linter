#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_RULES,
  COMPONENT_CONTRACT_SCHEMA_VERSION,
  CORE_FIVE_GRADING_RULE_IDS,
  exportComponentContractJsonSchema,
} from '@ds-linter/core';
import { runBadgeCommand } from './commands/badge.js';
import { runCheckCommand } from './commands/check.js';
import { runCompileCommand } from './commands/compile.js';
import { runEvalCommand } from './commands/eval.js';
import { runInitCommand } from './commands/init.js';

export * from './config.js';
export * from './loader.js';
export * from './report.js';

export type CliCommand =
  | 'init'
  | 'check'
  | 'compile'
  | 'eval'
  | 'badge'
  | 'schema'
  | 'rules'
  | 'help';

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RunCliOptions {
  cwd?: string;
}

const CLI_VERSION = '0.1.1';

const HELP_TEXT = `ds-lint — Agent-Readiness Linter & Eval CLI for Design Systems

Usage:
  ds-lint <command> [options]

Commands:
  init       Auto-detect framework, tokens, and context files; write ds-lint.config.json
  check      Run deterministic code-to-context drift checks and score Context Health (0-100)
  compile    Generate or update token-optimized component docs inside managed AGENTS.md markers
  eval       Run PR-scoped behavioral evals, hash caching, and PR comment / patch generation
  badge      Generate an accessible Agent-Ready SVG badge & README Markdown snippet
  schema     Print the canonical ComponentContract JSON Schema (v${COMPONENT_CONTRACT_SCHEMA_VERSION})
  rules      List all registered deterministic grading and drift rules
  help       Show this help message

Options:
  --dir <path>            Target project directory (defaults to current working directory)
  --config <path>         Path to ds-lint.config.json
  --out <path>            Output file path for \`compile\`
  --format json           Output structured JSON (agent-friendly)
  --strict                Exit non-zero on warnings as well as errors (\`check\`)
  --report [path]         Write a shareable baseline audit report (.md or .html, default: ds-lint-report.md) (\`check\`)
  --force                 Overwrite existing ds-lint.config.json (\`init\`)
  --dry-run               Preview compiled Markdown (\`compile\`) or run mock eval providers (\`eval\`)
  --mode <scoped|full>    Evaluation scoping mode (\`eval\`, default: scoped)
  --base-ref <ref>        Git base ref for PR diff scoping (\`eval\`)
  --changed-files <list>  Comma-separated changed files override (\`eval\`)
  --cache-dir <path>      Hash-based eval cache directory (\`eval\`, default: .ds-lint-cache)
  --pass-threshold <0-100> Minimum task compliance pass threshold (\`eval\`, default: 90)
  --baseline-score <0-100> Optional baseline compliance score for regression detection (\`eval\`)
  --fail-on-drift         Exit non-zero on static drift errors (\`eval\`, default: true)
  --no-fail-on-drift      Do not exit non-zero on static drift errors (\`eval\`)
  --fail-on-regression    Exit non-zero on behavioral compliance regression (\`eval\`, default: false)
  --post-comment          Post/update sticky GitHub PR comment when running in PR CI (\`eval\`)
  --report-out <path>     Write full JSON eval report to file (\`eval\`)
  --summary-out <path>    Write PR comment / step summary Markdown to file (\`eval\`)
  --upload-url <url>      Upload eval report JSON to a DS-Linter dashboard server (\`eval\`)
  --upload-token <token>  Optional bearer token for dashboard upload (\`eval\`)
  --score <0-100>         Explicit score override (\`badge\`)
  --from-report <path>    Read score from a saved \`ds-lint eval\` JSON report (\`badge\`)
  --label <text>          Custom badge label (\`badge\`, default: Agent-Ready)
  --style <flat|flat-square> Badge SVG style (\`badge\`, default: flat)
  --no-grade              Omit letter grade from badge text (\`badge\`)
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

  if (
    rawCommand === 'init' ||
    rawCommand === 'check' ||
    rawCommand === 'compile' ||
    rawCommand === 'eval' ||
    rawCommand === 'badge'
  ) {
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
      let reportPath: string | undefined;
      const reportIdx = rest.indexOf('--report');
      if (reportIdx !== -1) {
        const nextArg = rest[reportIdx + 1];
        reportPath = nextArg && !nextArg.startsWith('-') ? nextArg : 'ds-lint-report.md';
      }
      return await runCheckCommand({
        cwd,
        configPath: getFlagValue(rest, '--config'),
        formatJson,
        strict: hasFlag(rest, '--strict'),
        reportPath,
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

    if (rawCommand === 'eval') {
      const modeArg = getFlagValue(rest, '--mode');
      if (modeArg !== undefined && modeArg !== 'scoped' && modeArg !== 'full') {
        throw new Error(`Invalid --mode "${modeArg}". Expected "scoped" or "full".`);
      }

      const passThresholdArg = getFlagValue(rest, '--pass-threshold');
      const passThreshold = passThresholdArg !== undefined ? Number(passThresholdArg) : 90;
      if (!Number.isFinite(passThreshold) || passThreshold < 0 || passThreshold > 100) {
        throw new Error(
          `Invalid --pass-threshold "${passThresholdArg ?? ''}". Expected a number 0-100.`,
        );
      }

      const baselineScoreArg = getFlagValue(rest, '--baseline-score');
      const baselineScore = baselineScoreArg !== undefined ? Number(baselineScoreArg) : undefined;
      if (
        baselineScore !== undefined &&
        (!Number.isFinite(baselineScore) || baselineScore < 0 || baselineScore > 100)
      ) {
        throw new Error(
          `Invalid --baseline-score "${baselineScoreArg ?? ''}". Expected a number 0-100.`,
        );
      }

      const mockModeArg = getFlagValue(rest, '--mock-mode');
      if (
        mockModeArg !== undefined &&
        mockModeArg !== 'compliant' &&
        mockModeArg !== 'hallucinating'
      ) {
        throw new Error(
          `Invalid --mock-mode "${mockModeArg}". Expected "compliant" or "hallucinating".`,
        );
      }

      const changedFilesRaw = getFlagValue(rest, '--changed-files');
      const changedFiles = changedFilesRaw
        ? changedFilesRaw
            .split(',')
            .map((f) => f.trim())
            .filter((f) => f.length > 0)
        : undefined;

      const failOnDrift = !hasFlag(rest, '--no-fail-on-drift');
      const postComment = hasFlag(rest, '--post-comment') && !hasFlag(rest, '--no-post-comment');

      return await runEvalCommand({
        cwd,
        configPath: getFlagValue(rest, '--config'),
        mode: modeArg ?? 'scoped',
        baseRef: getFlagValue(rest, '--base-ref'),
        changedFiles,
        dryRun: hasFlag(rest, '--dry-run'),
        mockMode: mockModeArg,
        failOnDrift,
        failOnRegression: hasFlag(rest, '--fail-on-regression'),
        passThreshold,
        baselineScore,
        cacheDir: getFlagValue(rest, '--cache-dir') ?? '.ds-lint-cache',
        postComment,
        ci: hasFlag(rest, '--ci'),
        reportOut: getFlagValue(rest, '--report-out'),
        summaryOut: getFlagValue(rest, '--summary-out'),
        uploadUrl: getFlagValue(rest, '--upload-url'),
        uploadToken: getFlagValue(rest, '--upload-token'),
        formatJson,
      });
    }

    if (rawCommand === 'badge') {
      const scoreArg = getFlagValue(rest, '--score');
      const score = scoreArg !== undefined ? Number(scoreArg) : undefined;
      if (score !== undefined && (!Number.isFinite(score) || score < 0 || score > 100)) {
        throw new Error(`Invalid --score "${scoreArg ?? ''}". Expected a number 0-100.`);
      }

      const styleArg = getFlagValue(rest, '--style');
      if (styleArg !== undefined && styleArg !== 'flat' && styleArg !== 'flat-square') {
        throw new Error(`Invalid --style "${styleArg}". Expected "flat" or "flat-square".`);
      }

      return await runBadgeCommand({
        cwd,
        configPath: getFlagValue(rest, '--config'),
        score,
        fromReport: getFlagValue(rest, '--from-report'),
        label: getFlagValue(rest, '--label'),
        style: styleArg,
        includeGrade: !hasFlag(rest, '--no-grade'),
        outputPath: getFlagValue(rest, '--out'),
        targetUrl: getFlagValue(rest, '--url'),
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

function checkIsDirectExecution(): boolean {
  if (!process.argv[1]) return false;
  try {
    const argvPath = realpathSync(process.argv[1]);
    const selfPath = realpathSync(fileURLToPath(import.meta.url));
    return process.platform === 'win32'
      ? argvPath.toLowerCase() === selfPath.toLowerCase()
      : argvPath === selfPath;
  } catch {
    return false;
  }
}

if (checkIsDirectExecution()) {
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
