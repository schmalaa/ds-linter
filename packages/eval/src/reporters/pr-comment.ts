import type { Diagnostic, RuleId, ScoreGrade } from '@ds-linter/core';

export const PR_COMMENT_MARKER = '<!-- ds-lint:pr-report -->';

export interface PrCommentHallucinationItem {
  ruleId: RuleId;
  modelId: string;
  component?: string;
  symbol?: string;
  actual?: string;
  expected?: string[];
  suggestion?: string;
  occurrences: number;
  totalTaskRuns: number;
  sampleMessage: string;
}

export interface PrCommentModelSummary {
  modelId: string;
  provider: string;
  model: string;
  score: number;
  grade: ScoreGrade;
  passRate: number;
  baselineScore?: number;
  scoreDelta?: number;
}

export interface PrCommentReportInput {
  designSystemName: string;
  framework: string;
  scopedComponents: string[];
  drift: {
    healthScore: number;
    grade: ScoreGrade;
    errorCount: number;
    warningCount: number;
    estimatedTokens: number;
    softLimit: number;
    diagnostics: readonly Diagnostic[];
  };
  behavioral?: {
    score: number;
    grade: ScoreGrade;
    passRate: number;
    baselineScore?: number;
    scoreDelta?: number;
    regressed: boolean;
    cacheHits: number;
    cacheMisses: number;
    models: readonly PrCommentModelSummary[];
    topHallucinations: readonly PrCommentHallucinationItem[];
  };
  suggestedPatch?: {
    targetFile: string;
    hasChanges: boolean;
    unifiedDiff: string;
    guardrailNotes?: readonly string[];
  };
  failOnDrift?: boolean;
  failOnRegression?: boolean;
  dashboardUrl?: string;
}

const MAX_INLINE_DIAGNOSTICS = 5;
const MAX_SCOPED_COMPONENTS_INLINE = 10;
const MAX_EXPECTED_VALUES_INLINE = 4;

function escapeTableCell(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function formatPercent(value: number): string {
  const normalized = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
  return `${normalized}%`;
}

function formatDelta(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  const rounded = Number.isInteger(delta) ? String(delta) : String(Number(delta.toFixed(1)));
  return `${sign}${rounded} pts`;
}

function formatScoreWithBaseline(
  score: number,
  grade: ScoreGrade,
  baselineScore?: number,
  scoreDelta?: number,
): string {
  if (baselineScore !== undefined) {
    const delta = scoreDelta ?? score - baselineScore;
    return `\`${baselineScore}% -> ${score}% (${formatDelta(delta)})\` · Grade **${grade}**`;
  }
  if (scoreDelta !== undefined) {
    return `**${score}/100 (${grade})** (\`${formatDelta(scoreDelta)}\`)`;
  }
  return `**${score}/100 (${grade})**`;
}

function formatModelBaselineCell(model: PrCommentModelSummary): string {
  if (model.baselineScore !== undefined) {
    const delta = model.scoreDelta ?? model.score - model.baselineScore;
    return `\`${model.baselineScore}% -> ${model.score}% (${formatDelta(delta)})\``;
  }
  if (model.scoreDelta !== undefined) {
    return `\`${formatDelta(model.scoreDelta)}\``;
  }
  return '—';
}

function formatScopedComponents(components: readonly string[]): string {
  if (components.length === 0) {
    return 'None';
  }
  const shown = components
    .slice(0, MAX_SCOPED_COMPONENTS_INLINE)
    .map((name) => `\`${escapeTableCell(name)}\``);
  const remaining = components.length - shown.length;
  return remaining > 0 ? `${shown.join(', ')} (+${remaining} more)` : shown.join(', ');
}

function formatComponentTag(component: string): string {
  const trimmed = component.trim();
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    return `\`${trimmed}\``;
  }
  return `\`<${trimmed}>\``;
}

function formatExpectedList(expected: readonly string[]): string {
  const shown = expected.slice(0, MAX_EXPECTED_VALUES_INLINE).map((item) => `\`${item}\``);
  const remaining = expected.length - shown.length;
  if (remaining > 0) {
    return `${shown.join(', ')} (+${remaining} more)`;
  }
  return shown.join(', ');
}

function formatHallucinationBullet(item: PrCommentHallucinationItem): string {
  const componentSuffix = item.component ? ` on ${formatComponentTag(item.component)}` : '';
  const runsLabel = `(${item.occurrences}/${item.totalTaskRuns} runs)`;

  let detail: string;
  if (item.actual !== undefined && item.expected !== undefined && item.expected.length > 0) {
    const actualExpr =
      item.ruleId === 'behavioral/invalid-enum-value' &&
      item.symbol !== undefined &&
      !item.actual.includes('=')
        ? `${item.symbol}="${item.actual}"`
        : item.actual;
    detail = `hallucinated \`${actualExpr}\` instead of ${formatExpectedList(item.expected)}`;
  } else if (item.actual !== undefined) {
    detail = `hallucinated \`${item.actual}\``;
  } else if (item.symbol !== undefined) {
    detail = `failed on \`${item.symbol}\` — ${item.sampleMessage}`;
  } else {
    detail = item.sampleMessage;
  }

  const suggestionSuffix =
    item.suggestion && item.suggestion.trim().length > 0
      ? ` — *Fix:* ${item.suggestion.trim()}`
      : '';

  return `- **[\`${item.ruleId}\`]** \`${item.modelId}\` ${detail}${componentSuffix} **${runsLabel}**${suggestionSuffix}`;
}

function resolveHeadline(input: PrCommentReportInput): string {
  const failOnDrift = input.failOnDrift ?? true;
  const failOnRegression = input.failOnRegression ?? false;

  const driftFailed = failOnDrift && input.drift.errorCount > 0;
  const regressionFailed = failOnRegression && input.behavioral?.regressed === true;
  const regressionAdvisory = !failOnRegression && input.behavioral?.regressed === true;
  const driftNonBlockingIssues =
    (!failOnDrift && input.drift.errorCount > 0) || input.drift.warningCount > 0;

  if (driftFailed && regressionFailed) {
    return '## ❌ DS-Linter Agent-Readiness Report — Static Drift & Behavioral Regression (Blocking)';
  }
  if (driftFailed) {
    return '## ❌ DS-Linter Agent-Readiness Report — Static Drift Blocking Failure';
  }
  if (regressionFailed) {
    return '## ❌ DS-Linter Agent-Readiness Report — Behavioral Regression Blocking Failure';
  }
  if (regressionAdvisory) {
    return '## ⚠️ DS-Linter Agent-Readiness Report — Behavioral Regression Advisory Warning';
  }
  if (driftNonBlockingIssues) {
    return '## ⚠️ DS-Linter Agent-Readiness Report — Passed with Warnings';
  }
  return '## ✅ DS-Linter Agent-Readiness Report — Passed';
}

function formatDiagnosticLocation(diag: Diagnostic): string {
  if (diag.location?.file) {
    const linePart = diag.location.line !== undefined ? `:${diag.location.line}` : '';
    return `\`${escapeTableCell(`${diag.location.file}${linePart}`)}\``;
  }
  if (diag.component) {
    return formatComponentTag(diag.component);
  }
  return '—';
}

function renderDriftDiagnosticsTable(diagnostics: readonly Diagnostic[]): string {
  const rows = diagnostics.map((diag) => {
    const severityBadge =
      diag.severity === 'error' ? '❌ error' : diag.severity === 'warning' ? '⚠️ warning' : 'ℹ️ info';
    const messageParts = [escapeTableCell(diag.message)];
    if (diag.suggestion && diag.suggestion.trim().length > 0) {
      messageParts.push(`*Suggestion:* ${escapeTableCell(diag.suggestion)}`);
    }
    return `| ${severityBadge} | \`${diag.ruleId}\` | ${formatDiagnosticLocation(diag)} | ${messageParts.join(' ')} |`;
  });

  return [
    '| Severity | Rule | Location | Message |',
    '| :--- | :--- | :--- | :--- |',
    ...rows,
  ].join('\n');
}

function pickCodeFence(content: string): string {
  let fence = '```';
  while (content.includes(fence)) {
    fence += '`';
  }
  return fence;
}

/**
 * Renders a deterministic, GitHub-flavored Markdown PR comment report summarizing
 * static code-to-context drift, behavioral compliance evals, detected hallucinations,
 * and an optional collapsible `AGENTS.md` remediation diff.
 */
export function renderPrCommentMarkdown(input: PrCommentReportInput): string {
  const sections: string[] = [];

  sections.push(PR_COMMENT_MARKER);
  sections.push(resolveHeadline(input));
  sections.push(
    `**Design System:** \`${input.designSystemName}\` (${input.framework}) · **Scoped Components:** ${formatScopedComponents(input.scopedComponents)}`,
  );

  // Top-level summary table
  const driftStatus =
    input.drift.errorCount > 0
      ? (input.failOnDrift ?? true)
        ? '❌ Fail'
        : '⚠️ Warn'
      : input.drift.warningCount > 0
        ? '⚠️ Warn'
        : '✅ Pass';

  const errorLabel = `${input.drift.errorCount} ${input.drift.errorCount === 1 ? 'error' : 'errors'}`;
  const warningLabel = `${input.drift.warningCount} ${input.drift.warningCount === 1 ? 'warning' : 'warnings'}`;
  const driftDetails = `\`${errorLabel}, ${warningLabel}\` · Context Health **${input.drift.healthScore}/100 (${input.drift.grade})** · ~${formatNumber(input.drift.estimatedTokens)} / ${formatNumber(input.drift.softLimit)} tokens`;

  const summaryRows: string[] = [
    '| Check | Status | Details |',
    '| :--- | :--- | :--- |',
    `| **Static Drift** | ${driftStatus} | ${driftDetails} |`,
  ];

  if (input.behavioral) {
    const b = input.behavioral;
    const behavioralStatus = b.regressed
      ? (input.failOnRegression ?? false)
        ? '❌ Regressed'
        : '⚠️ Regressed'
      : '✅ Pass';
    const scoreSummary = formatScoreWithBaseline(b.score, b.grade, b.baselineScore, b.scoreDelta);
    const cacheSummary = `Cache: \`${b.cacheHits} hits / ${b.cacheMisses} misses\``;
    const behavioralDetails = `${scoreSummary} · Pass rate \`${formatPercent(b.passRate)}\` · ${cacheSummary}`;
    summaryRows.push(`| **Behavioral Compliance** | ${behavioralStatus} | ${behavioralDetails} |`);
  } else {
    summaryRows.push(
      '| **Behavioral Compliance** | ⏭️ Skipped | Not run (static drift check only) |',
    );
  }

  summaryRows.push(
    `| **Scoped Components** | ℹ️ Scope | ${formatScopedComponents(input.scopedComponents)} |`,
  );

  sections.push(summaryRows.join('\n'));

  // Model-by-Model Breakdown
  if (input.behavioral && input.behavioral.models.length > 0) {
    const modelRows = input.behavioral.models.map(
      (model) =>
        `| \`${escapeTableCell(model.modelId)}\` | \`${escapeTableCell(model.provider)}\` | **${model.score}/100 (${model.grade})** | ${formatModelBaselineCell(model)} | \`${formatPercent(model.passRate)}\` |`,
    );

    sections.push(
      [
        '### Model-by-Model Breakdown',
        '',
        '| Model | Provider | Score | Baseline / Delta | Pass Rate |',
        '| :--- | :--- | :--- | :--- | :--- |',
        ...modelRows,
      ].join('\n'),
    );
  }

  // Top Hallucinations Detected
  if (input.behavioral && input.behavioral.topHallucinations.length > 0) {
    const bullets = input.behavioral.topHallucinations.map(formatHallucinationBullet);
    sections.push(['### Top Hallucinations Detected', '', ...bullets].join('\n'));
  }

  // Static Drift Diagnostics
  if (input.drift.diagnostics.length > 0) {
    const table = renderDriftDiagnosticsTable(input.drift.diagnostics);
    if (input.drift.diagnostics.length > MAX_INLINE_DIAGNOSTICS) {
      sections.push(
        [
          '### Static Drift Diagnostics',
          '',
          '<details>',
          `<summary>View all ${input.drift.diagnostics.length} static drift diagnostics (${errorLabel}, ${warningLabel})</summary>`,
          '',
          table,
          '',
          '</details>',
        ].join('\n'),
      );
    } else {
      sections.push(['### Static Drift Diagnostics', '', table].join('\n'));
    }
  }

  // Suggested Patch
  if (input.suggestedPatch?.hasChanges) {
    const patch = input.suggestedPatch;
    const diffContent = patch.unifiedDiff.trimEnd();
    const fence = pickCodeFence(diffContent);

    const patchParts: string[] = [
      '<details>',
      `<summary>Suggested \`${patch.targetFile}\` Patch</summary>`,
      '',
    ];

    if (patch.guardrailNotes && patch.guardrailNotes.length > 0) {
      patchParts.push('**Guardrail Notes:**');
      for (const note of patch.guardrailNotes) {
        patchParts.push(note.startsWith('- ') ? note : `- ${note}`);
      }
      patchParts.push('');
    }

    patchParts.push(`${fence}diff`);
    patchParts.push(diffContent);
    patchParts.push(fence);
    patchParts.push('');
    patchParts.push('Apply locally with:');
    patchParts.push('');
    patchParts.push('```bash');
    patchParts.push('npx ds-lint compile');
    patchParts.push('```');
    patchParts.push('');
    patchParts.push('</details>');

    sections.push(patchParts.join('\n'));
  }

  const cleanDashboardUrl = input.dashboardUrl?.trim().replace(/\/api\/runs\/?$/, '');
  if (cleanDashboardUrl) {
    const safeHref = cleanDashboardUrl.replaceAll('"', '&quot;');
    sections.push(
      `<sub>Generated deterministically by <strong>ds-linter</strong> · AST &amp; token grading (no LLM-as-a-judge) · <a href="${safeHref}">View score history &amp; Mistake Radar →</a></sub>`,
    );
  } else if (input.behavioral?.baselineScore === undefined) {
    sections.push(
      '<sub>Generated deterministically by <strong>ds-linter</strong> · AST &amp; token grading (no LLM-as-a-judge) · Stateless run (no baseline stored): <a href="https://dashboard-schmalaas-projects.vercel.app/">Connect ds-linter Cloud</a> for 12-month ROI history, managed 3-model evals (0 API keys) &amp; 1-click Fix PRs.</sub>',
    );
  } else {
    sections.push(
      '<sub>Generated deterministically by <strong>ds-linter</strong> · AST &amp; token grading (no LLM-as-a-judge).</sub>',
    );
  }

  return `${sections.join('\n\n')}\n`;
}
