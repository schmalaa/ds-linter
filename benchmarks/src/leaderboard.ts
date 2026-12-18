import {
  BEHAVIORAL_COMPLIANCE_WEIGHTS,
  BEHAVIORAL_RULES,
  CORE_FIVE_GRADING_RULE_IDS,
  type ComponentFramework,
  type RuleId,
} from '@ds-linter/core';
import type {
  BenchmarkRunReport,
  DesignSystemBenchmarkResult,
  ModelBenchmarkResult,
  ViolationSummary,
} from './runner.js';

export interface LeaderboardRankingEntry {
  rank: number;
  designSystemId: string;
  name: string;
  packageName: string;
  framework: ComponentFramework;
  contractHash: string;
  baselineScore?: number;
  baselineGrade?: string;
  baselinePassRate?: number;
  compiledScore?: number;
  compiledGrade?: string;
  compiledPassRate?: number;
  scoreDelta?: number;
  passRateDelta?: number;
  topViolation: ViolationSummary | null;
}

export interface LeaderboardJsonPayload {
  schemaVersion: '1.0.0';
  generatedAt: string;
  mode: BenchmarkRunReport['mode'];
  passThreshold: number;
  counts: {
    designSystems: number;
    tasksPerSystem: number;
    models: number;
    totalEvaluations: number;
  };
  overall: BenchmarkRunReport['overall'];
  rankings: LeaderboardRankingEntry[];
  models: ModelBenchmarkResult[];
  methodology: {
    deterministicOnly: true;
    weights: typeof BEHAVIORAL_COMPLIANCE_WEIGHTS;
    coreRules: Array<{
      id: RuleId;
      name: string;
      description: string;
    }>;
  };
}

function formatFrameworkLabel(framework: ComponentFramework): string {
  return framework === 'web-components' ? 'Web Components' : 'React';
}

function formatDeltaPoints(delta: number | undefined): string {
  if (delta === undefined) return '—';
  const rounded = Math.round(delta);
  if (rounded > 0) return `+${rounded} pts`;
  if (rounded < 0) return `${rounded} pts`;
  return '0 pts';
}

function formatPercent(value: number | undefined): string {
  if (value === undefined) return '—';
  const rounded = Math.round(value);
  return `${rounded}%`;
}

function formatPassRateCell(
  baselinePassRate: number | undefined,
  compiledPassRate: number | undefined,
): string {
  if (baselinePassRate !== undefined && compiledPassRate !== undefined) {
    return `${formatPercent(baselinePassRate)} -> ${formatPercent(compiledPassRate)}`;
  }
  return formatPercent(compiledPassRate ?? baselinePassRate);
}

function formatScoreCell(score: number | undefined, grade: string | undefined): string {
  if (score === undefined) return '—';
  return grade ? `${score} (${grade})` : `${score}`;
}

function escapeCell(text: string): string {
  return text.replace(/\|/g, '\\|');
}

function formatTopViolation(violations: readonly ViolationSummary[]): string {
  const top = violations[0];
  if (!top) return 'None';
  const shortRule = top.ruleId.replace(/^behavioral\//, '');
  if (top.sampleSymbol) {
    return escapeCell(`\`${shortRule}\` (\`${top.sampleSymbol}\`, ${top.count}x)`);
  }
  return escapeCell(`\`${shortRule}\` (${top.count}x)`);
}

function toRankingEntry(
  result: DesignSystemBenchmarkResult,
  index: number,
): LeaderboardRankingEntry {
  return {
    rank: index + 1,
    designSystemId: result.designSystemId,
    name: result.name,
    packageName: result.packageName,
    framework: result.framework,
    contractHash: result.contractHash,
    baselineScore: result.baseline?.summary.score,
    baselineGrade: result.baseline?.summary.grade,
    baselinePassRate: result.baseline?.summary.passRate,
    compiledScore: result.compiled?.summary.score,
    compiledGrade: result.compiled?.summary.grade,
    compiledPassRate: result.compiled?.summary.passRate,
    scoreDelta: result.scoreDelta,
    passRateDelta: result.passRateDelta,
    topViolation: result.topViolations[0] ?? null,
  };
}

/**
 * Generates a structured, machine-readable JSON leaderboard from a BenchmarkRunReport.
 */
export function generateLeaderboardJson(report: BenchmarkRunReport): string {
  const payload: LeaderboardJsonPayload = {
    schemaVersion: report.schemaVersion,
    generatedAt: report.generatedAt,
    mode: report.mode,
    passThreshold: report.passThreshold,
    counts: {
      designSystems: report.designSystemCount,
      tasksPerSystem: report.taskCount,
      models: report.modelCount,
      totalEvaluations: report.results.length,
    },
    overall: report.overall,
    rankings: report.designSystems.map(toRankingEntry),
    models: report.models,
    methodology: {
      deterministicOnly: true,
      weights: BEHAVIORAL_COMPLIANCE_WEIGHTS,
      coreRules: CORE_FIVE_GRADING_RULE_IDS.map((ruleId) => {
        const def = BEHAVIORAL_RULES[ruleId];
        return {
          id: def.id,
          name: def.name,
          description: def.description,
        };
      }),
    },
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Generates a publication-ready Markdown Agent-Readiness Leaderboard report.
 */
export function generateLeaderboardMarkdown(report: BenchmarkRunReport): string {
  const hasBaseline = report.mode === 'baseline' || report.mode === 'both';
  const hasCompiled = report.mode === 'compiled' || report.mode === 'both';
  const showDelta = hasBaseline && hasCompiled;

  const lines: string[] = [];

  lines.push('# Design System Agent-Readiness Leaderboard');
  lines.push('');

  const summaryBits: string[] = [
    `**Mode:** \`${report.mode}\``,
    `**Design Systems:** ${report.designSystemCount}`,
    `**Tasks / System:** ${report.taskCount}`,
    `**Models:** ${report.modelCount}`,
    `**Pass Threshold:** ${report.passThreshold}/100`,
  ];
  lines.push(summaryBits.join(' | '));
  lines.push('');

  if (showDelta && report.overall.baseline && report.overall.compiled) {
    const delta = report.overall.scoreDelta ?? 0;
    const verb =
      delta > 0 ? 'improved from' : delta < 0 ? 'regressed from' : 'remained steady from';
    lines.push(
      `> **Overall Agent-Readiness Lift:** Average compliance ${verb} **${report.overall.baseline.score}/100 (${report.overall.baseline.grade})** baseline to **${report.overall.compiled.score}/100 (${report.overall.compiled.grade})** with compiled \`AGENTS.md\` contracts (**${formatDeltaPoints(report.overall.scoreDelta)}**, pass rate ${formatPercent(report.overall.baseline.passRate)} -> ${formatPercent(report.overall.compiled.passRate)}).`,
    );
    lines.push('');
  } else if (report.overall.baseline) {
    lines.push(
      `> **Overall Baseline Compliance:** **${report.overall.baseline.score}/100 (${report.overall.baseline.grade})** (${formatPercent(report.overall.baseline.passRate)} pass rate).`,
    );
    lines.push('');
  } else if (report.overall.compiled) {
    lines.push(
      `> **Overall Compiled Compliance:** **${report.overall.compiled.score}/100 (${report.overall.compiled.grade})** (${formatPercent(report.overall.compiled.passRate)} pass rate).`,
    );
    lines.push('');
  }

  // Section 1: Design System Rankings
  lines.push('## Design System Rankings');
  lines.push('');

  if (showDelta) {
    lines.push(
      '| Rank | Design System | Framework | Baseline Score | Compiled Score | Delta | Pass Rate | Top Hallucination Trap |',
    );
    lines.push('| ---: | :--- | :--- | :---: | :---: | :---: | :---: | :--- |');
    for (let i = 0; i < report.designSystems.length; i += 1) {
      const ds = report.designSystems[i];
      if (!ds) continue;
      lines.push(
        `| ${i + 1} | ${escapeCell(ds.name)} | ${formatFrameworkLabel(ds.framework)} | ${formatScoreCell(ds.baseline?.summary.score, ds.baseline?.summary.grade)} | ${formatScoreCell(ds.compiled?.summary.score, ds.compiled?.summary.grade)} | **${formatDeltaPoints(ds.scoreDelta)}** | ${formatPassRateCell(ds.baseline?.summary.passRate, ds.compiled?.summary.passRate)} | ${formatTopViolation(ds.topViolations)} |`,
      );
    }
  } else if (hasBaseline) {
    lines.push(
      '| Rank | Design System | Framework | Baseline Score | Pass Rate | Top Hallucination Trap |',
    );
    lines.push('| ---: | :--- | :--- | :---: | :---: | :--- |');
    for (let i = 0; i < report.designSystems.length; i += 1) {
      const ds = report.designSystems[i];
      if (!ds) continue;
      lines.push(
        `| ${i + 1} | ${escapeCell(ds.name)} | ${formatFrameworkLabel(ds.framework)} | ${formatScoreCell(ds.baseline?.summary.score, ds.baseline?.summary.grade)} | ${formatPercent(ds.baseline?.summary.passRate)} | ${formatTopViolation(ds.topViolations)} |`,
      );
    }
  } else {
    lines.push(
      '| Rank | Design System | Framework | Compiled Score | Pass Rate | Top Hallucination Trap |',
    );
    lines.push('| ---: | :--- | :--- | :---: | :---: | :--- |');
    for (let i = 0; i < report.designSystems.length; i += 1) {
      const ds = report.designSystems[i];
      if (!ds) continue;
      lines.push(
        `| ${i + 1} | ${escapeCell(ds.name)} | ${formatFrameworkLabel(ds.framework)} | ${formatScoreCell(ds.compiled?.summary.score, ds.compiled?.summary.grade)} | ${formatPercent(ds.compiled?.summary.passRate)} | ${formatTopViolation(ds.topViolations)} |`,
      );
    }
  }

  lines.push('');

  // Section 2: Model-by-Model Comparison
  lines.push('## Model-by-Model Comparison');
  lines.push('');

  if (showDelta) {
    lines.push(
      '| Model | Provider | Baseline Score | Compiled Score | Delta | Pass Rate | Top Failure Mode |',
    );
    lines.push('| :--- | :--- | :---: | :---: | :---: | :---: | :--- |');
    for (const model of report.models) {
      lines.push(
        `| \`${escapeCell(model.model)}\` | ${escapeCell(model.name)} | ${formatScoreCell(model.baseline?.score, model.baseline?.grade)} | ${formatScoreCell(model.compiled?.score, model.compiled?.grade)} | **${formatDeltaPoints(model.scoreDelta)}** | ${formatPassRateCell(model.baseline?.passRate, model.compiled?.passRate)} | ${formatTopViolation(model.topViolations)} |`,
      );
    }
  } else if (hasBaseline) {
    lines.push('| Model | Provider | Baseline Score | Pass Rate | Top Failure Mode |');
    lines.push('| :--- | :--- | :---: | :---: | :--- |');
    for (const model of report.models) {
      lines.push(
        `| \`${escapeCell(model.model)}\` | ${escapeCell(model.name)} | ${formatScoreCell(model.baseline?.score, model.baseline?.grade)} | ${formatPercent(model.baseline?.passRate)} | ${formatTopViolation(model.topViolations)} |`,
      );
    }
  } else {
    lines.push('| Model | Provider | Compiled Score | Pass Rate | Top Failure Mode |');
    lines.push('| :--- | :--- | :---: | :---: | :--- |');
    for (const model of report.models) {
      lines.push(
        `| \`${escapeCell(model.model)}\` | ${escapeCell(model.name)} | ${formatScoreCell(model.compiled?.score, model.compiled?.grade)} | ${formatPercent(model.compiled?.passRate)} | ${formatTopViolation(model.topViolations)} |`,
      );
    }
  }

  lines.push('');

  // Section 3: Methodology
  lines.push('## Methodology');
  lines.push('');
  lines.push(
    `Every generated UI snippet is graded **100% deterministically** against each design system's canonical \`ComponentContract\` (zero LLM-as-a-judge). Task compliance scores (0–100, pass threshold ${report.passThreshold}) combine **Compilation Gate (${Math.round(BEHAVIORAL_COMPLIANCE_WEIGHTS.compilation * 100)}%)**, **API Adherence (${Math.round(BEHAVIORAL_COMPLIANCE_WEIGHTS.apiAdherence * 100)}%)**, and **Token Discipline (${Math.round(BEHAVIORAL_COMPLIANCE_WEIGHTS.tokenDiscipline * 100)}%)**.`,
  );
  lines.push('');
  lines.push('### Canonical Deterministic Grading Rules');
  lines.push('');
  for (const ruleId of CORE_FIVE_GRADING_RULE_IDS) {
    const def = BEHAVIORAL_RULES[ruleId];
    lines.push(`- **\`${def.id}\`** (${def.name}): ${def.description}`);
  }

  lines.push('');
  lines.push(`*Generated at \`${report.generatedAt}\` by \`@ds-linter/benchmarks\`.*`);

  return lines.join('\n');
}
