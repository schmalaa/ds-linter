import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import {
  type BadgeStyle,
  checkContextDrift,
  renderAgentReadinessBadgeSvg,
  renderBadgeMarkdownSnippet,
  scoreToGrade,
} from '@ds-linter/core';
import { gradeCode } from '@ds-linter/eval';
import { normalizePosixPath } from '../config.js';
import { loadProject } from '../loader.js';
import type { CommandResult } from './init.js';

export interface BadgeCommandOptions {
  cwd: string;
  configPath?: string;
  score?: number;
  fromReport?: string;
  label?: string;
  style?: BadgeStyle;
  includeGrade?: boolean;
  outputPath?: string;
  targetUrl?: string;
  formatJson: boolean;
}

async function resolveScoreFromReport(reportPath: string): Promise<{
  score: number;
  source: 'report-behavioral' | 'report-health';
}> {
  const raw = await readFile(reportPath, 'utf8');
  const parsed = JSON.parse(raw) as {
    behavioral?: { score?: unknown };
    drift?: { healthScore?: unknown; health?: { score?: unknown } };
    health?: { score?: unknown };
  };

  if (typeof parsed.behavioral?.score === 'number' && Number.isFinite(parsed.behavioral.score)) {
    return { score: parsed.behavioral.score, source: 'report-behavioral' };
  }

  const healthScore =
    parsed.drift?.healthScore ?? parsed.drift?.health?.score ?? parsed.health?.score;
  if (typeof healthScore === 'number' && Number.isFinite(healthScore)) {
    return { score: healthScore, source: 'report-health' };
  }

  throw new Error(`Could not find a numeric score in report "${reportPath}".`);
}

export async function runBadgeCommand(options: BadgeCommandOptions): Promise<CommandResult> {
  let score: number;
  let scoreSource: 'explicit' | 'report-behavioral' | 'report-health' | 'live-check';

  if (options.score !== undefined) {
    score = options.score;
    scoreSource = 'explicit';
  } else if (options.fromReport !== undefined) {
    const resolved = await resolveScoreFromReport(resolve(options.cwd, options.fromReport));
    score = resolved.score;
    scoreSource = resolved.source;
  } else {
    const project = await loadProject(options.cwd, { configPath: options.configPath });
    const drift = checkContextDrift({
      contract: project.contract,
      files: project.contextFiles.map((f) => ({ path: f.path, content: f.content })),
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
    score = drift.health.score;
    scoreSource = 'live-check';
  }

  const clampedScore = Math.round(Math.min(100, Math.max(0, score)));
  const grade = scoreToGrade(clampedScore);
  const label = options.label ?? 'Agent-Ready';
  const style = options.style ?? 'flat';
  const includeGrade = options.includeGrade ?? true;

  const svg = renderAgentReadinessBadgeSvg({
    score: clampedScore,
    label,
    style,
    includeGrade,
  });

  let displayOutPath: string | undefined;
  if (options.outputPath) {
    const absOut = resolve(options.cwd, options.outputPath);
    await mkdir(dirname(absOut), { recursive: true });
    await writeFile(absOut, `${svg}\n`, 'utf8');
    displayOutPath = normalizePosixPath(relative(options.cwd, absOut) || options.outputPath);
  }

  const badgeRef = displayOutPath
    ? `./${displayOutPath.replace(/^\.\//, '')}`
    : './agent-readiness-badge.svg';
  const markdown = renderBadgeMarkdownSnippet({
    badgeUrl: badgeRef,
    targetUrl: options.targetUrl ?? 'https://github.com/schmalaa/ds-linter#leaderboard',
    altText: `${label}: ${clampedScore}/100`,
  });

  if (options.formatJson) {
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(
        {
          score: clampedScore,
          grade,
          source: scoreSource,
          label,
          style,
          ...(displayOutPath ? { output: displayOutPath } : {}),
          markdown,
          svg,
        },
        null,
        2,
      )}\n`,
      stderr: '',
    };
  }

  if (!displayOutPath) {
    return {
      exitCode: 0,
      stdout: `${svg}\n`,
      stderr: '',
    };
  }

  const lines = [
    `Generated Agent-Readiness badge: ${displayOutPath}`,
    `  Score    : ${clampedScore}/100 (${grade}) [${scoreSource}]`,
    `  Markdown : ${markdown}`,
  ];

  return {
    exitCode: 0,
    stdout: `${lines.join('\n')}\n`,
    stderr: '',
  };
}
