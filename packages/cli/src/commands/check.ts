import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import {
  COMPONENT_CONTRACT_SCHEMA_VERSION,
  type Diagnostic,
  checkContextDrift,
  computeContractHash,
} from '@ds-linter/core';
import { gradeCode } from '@ds-linter/eval';
import { loadProject } from '../loader.js';
import { renderBaselineHtmlReport, renderBaselineMarkdownReport } from '../report.js';
import type { CommandResult } from './init.js';

export interface CheckCommandOptions {
  cwd: string;
  configPath?: string;
  formatJson: boolean;
  strict: boolean;
  reportPath?: string;
}

function formatLocation(diag: Diagnostic): string {
  if (!diag.location?.file) return '';
  if (diag.location.line !== undefined) {
    const col = diag.location.column !== undefined ? `:${diag.location.column}` : '';
    return `${diag.location.file}:${diag.location.line}${col}`;
  }
  return diag.location.file;
}

export async function runCheckCommand(options: CheckCommandOptions): Promise<CommandResult> {
  const project = await loadProject(options.cwd, { configPath: options.configPath });
  const contractHash = computeContractHash(project.contract);

  const drift = checkContextDrift({
    contract: project.contract,
    files: project.contextFiles.map((file) => ({
      path: file.path,
      content: file.content,
    })),
    tokenBudget: project.config.context.tokenBudget,
    validateCodeExample: ({ contract, code, language, fileName }) => {
      const graded = gradeCode({
        contract,
        code,
        language,
        fileName,
        extractMarkdown: false,
        runTypecheck: true,
        requiresDesignSystemUsage: false,
      });
      return { diagnostics: graded.diagnostics };
    },
  });

  const failed = drift.summary.errorCount > 0 || (options.strict && drift.summary.warningCount > 0);
  const exitCode = failed ? 1 : 0;

  let writtenReportPath: string | undefined;
  if (options.reportPath) {
    const targetPath = resolve(options.cwd, options.reportPath);
    const reportInput = {
      designSystemName: project.contract.designSystem.name,
      framework: project.contract.designSystem.framework,
      contractHash,
      componentCount: project.contract.components.length,
      tokenCount: project.contract.tokens.length,
      contextFilePaths: project.contextFiles.map((file) => file.path),
      drift,
    };
    const isHtml = extname(targetPath).toLowerCase() === '.html';
    const reportContent = isHtml
      ? renderBaselineHtmlReport(reportInput)
      : renderBaselineMarkdownReport(reportInput);
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, reportContent, 'utf8');
    writtenReportPath = options.reportPath;
  }

  if (options.formatJson) {
    const payload = {
      schemaVersion: COMPONENT_CONTRACT_SCHEMA_VERSION,
      designSystem: project.contract.designSystem,
      contractHash,
      configSource: project.configSource,
      counts: {
        components: project.contract.components.length,
        tokens: project.contract.tokens.length,
        contextFiles: project.contextFiles.length,
      },
      health: drift.health,
      summary: drift.summary,
      diagnostics: drift.diagnostics,
      ...(writtenReportPath ? { reportPath: writtenReportPath } : {}),
    };
    return {
      exitCode,
      stdout: `${JSON.stringify(payload, null, 2)}\n`,
      stderr: '',
    };
  }

  const lines: string[] = [
    `ds-lint check — ${project.contract.designSystem.name} (${project.contract.designSystem.framework})`,
    `Config: ${project.configSource}${project.configFilePath ? ` (${project.configFilePath})` : ''} | Contract: ${project.contract.components.length} components, ${project.contract.tokens.length} tokens`,
    '',
    `Context Health Score: ${drift.health.score}/100 (${drift.health.grade})`,
    `  Accuracy    : ${drift.health.subscores.accuracy}%`,
    `  Coverage    : ${drift.health.subscores.coverage}%`,
    `  Conciseness : ${drift.health.subscores.conciseness}% (${drift.summary.estimatedTokens} / ${drift.health.inputs.softLimit} est. tokens)`,
  ];

  if (drift.diagnostics.length === 0) {
    lines.push('', 'No code-to-context drift detected.');
  } else {
    lines.push(
      '',
      `Diagnostics (${drift.summary.errorCount} error(s), ${drift.summary.warningCount} warning(s)):`,
    );
    for (const diag of drift.diagnostics) {
      const tag =
        diag.severity === 'error' ? 'ERROR' : diag.severity === 'warning' ? 'WARN ' : 'INFO ';
      const loc = formatLocation(diag);
      const locPrefix = loc.length > 0 ? `${loc} ` : '';
      lines.push(`  [${tag}] ${locPrefix}${diag.ruleId}`);
      lines.push(`          ${diag.message}`);
      if (diag.suggestion) {
        lines.push(`          -> ${diag.suggestion}`);
      }
    }
  }

  if (writtenReportPath) {
    lines.push('', `Baseline report written to ${writtenReportPath}`);
  }

  lines.push(
    '',
    'Tip: Static check verifies docs match code, not live AI behavior on PRs.',
    '     Test Claude, Gemini & GPT in CI and track 12-month score history: https://ds-linter-web.vercel.app/#pricing',
  );

  return {
    exitCode,
    stdout: `${lines.join('\n')}\n`,
    stderr: '',
  };
}
