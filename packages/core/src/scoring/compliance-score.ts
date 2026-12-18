import type { DeterministicGradeResult } from '../rules/validators.js';
import { type ScoreGrade, scoreToGrade } from './health-score.js';

export const BEHAVIORAL_COMPLIANCE_WEIGHTS = {
  compilation: 0.2,
  apiAdherence: 0.6,
  tokenDiscipline: 0.2,
} as const;

export interface TaskComplianceInput {
  /** Output of `evaluateDeterministicRules` for the generated UI snippet. */
  gradeResult: DeterministicGradeResult;
  /**
   * Whether `tsc` / syntax compilation passed.
   * Set to `null` when typechecking was skipped (weight redistributes proportionally).
   */
  compilationPassed: boolean | null;
  /**
   * Whether the task required using at least one component from the design system.
   * Defaults to `true` so returning plain HTML `<div>`/`<button>` scores 0 on API adherence.
   */
  requiresDesignSystemUsage?: boolean;
}

export interface TaskComplianceBreakdown {
  score: number;
  grade: ScoreGrade;
  passed: boolean;
  subscores: {
    compilation: number | null;
    apiAdherence: number;
    tokenDiscipline: number;
  };
  apiErrorCount: number;
  rawStyleBypassCount: number;
}

export interface SuiteComplianceSummary {
  score: number;
  grade: ScoreGrade;
  min: number;
  max: number;
  taskCount: number;
  passCount: number;
  passRate: number;
  passThreshold: number;
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes the canonical 0-100 Behavioral Compliance Score for a single generated UI task:
 *
 *   - Compilation Gate (20%): 100 if `tsc`/syntax passes, 0 otherwise (omitted & renormalized if null)
 *   - API Adherence (60%): Fraction of inspected design system usages free of Rules 1–4 errors
 *   - Token Discipline (20%): Fraction of style declarations free of Rule 5 raw-style bypasses
 */
export function computeTaskComplianceScore(
  input: TaskComplianceInput,
  passThreshold = 90,
): TaskComplianceBreakdown {
  const { gradeResult, compilationPassed, requiresDesignSystemUsage = true } = input;
  const { metrics } = gradeResult;
  const { countsByRule } = metrics;

  const apiErrorCount =
    countsByRule.hallucinatedProp +
    countsByRule.invalidEnumValue +
    countsByRule.missingRequiredProp +
    countsByRule.invalidSlotOrEvent;

  const rawStyleBypassCount = countsByRule.rawStyleBypass;

  // API Adherence (Rules 1-4)
  let apiAdherence: number;
  if (metrics.recognizedComponentUsages === 0) {
    apiAdherence = requiresDesignSystemUsage ? 0 : 100;
  } else {
    const denom = Math.max(metrics.totalBindingsInspected, apiErrorCount, 1);
    apiAdherence = clamp(100 * (1 - apiErrorCount / denom));
  }

  // Token Discipline (Rule 5)
  let tokenDiscipline: number;
  if (metrics.totalStyleDeclarations === 0) {
    tokenDiscipline = 100;
  } else {
    const denom = Math.max(metrics.totalStyleDeclarations, rawStyleBypassCount, 1);
    tokenDiscipline = clamp(100 * (1 - rawStyleBypassCount / denom));
  }

  // Compilation Gate
  const compilation = compilationPassed === null ? null : compilationPassed ? 100 : 0;

  let activeWeightSum =
    BEHAVIORAL_COMPLIANCE_WEIGHTS.apiAdherence + BEHAVIORAL_COMPLIANCE_WEIGHTS.tokenDiscipline;
  let weightedSum =
    BEHAVIORAL_COMPLIANCE_WEIGHTS.apiAdherence * apiAdherence +
    BEHAVIORAL_COMPLIANCE_WEIGHTS.tokenDiscipline * tokenDiscipline;

  if (compilation !== null) {
    activeWeightSum += BEHAVIORAL_COMPLIANCE_WEIGHTS.compilation;
    weightedSum += BEHAVIORAL_COMPLIANCE_WEIGHTS.compilation * compilation;
  }

  const score = Math.round(clamp(weightedSum / activeWeightSum));

  return {
    score,
    grade: scoreToGrade(score),
    passed: score >= passThreshold,
    subscores: {
      compilation,
      apiAdherence: roundTwoDecimals(apiAdherence),
      tokenDiscipline: roundTwoDecimals(tokenDiscipline),
    },
    apiErrorCount,
    rawStyleBypassCount,
  };
}

/**
 * Aggregates multiple task compliance breakdowns into an overall suite / PR score.
 */
export function aggregateSuiteComplianceScore(
  tasks: TaskComplianceBreakdown[],
  passThreshold = 90,
): SuiteComplianceSummary {
  if (tasks.length === 0) {
    return {
      score: 0,
      grade: 'F',
      min: 0,
      max: 0,
      taskCount: 0,
      passCount: 0,
      passRate: 0,
      passThreshold,
    };
  }

  const scores = tasks.map((t) => t.score);
  const sum = scores.reduce((acc, n) => acc + n, 0);
  const mean = Math.round(sum / tasks.length);
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const passCount = scores.filter((s) => s >= passThreshold).length;
  const passRate = roundTwoDecimals((passCount / tasks.length) * 100);

  return {
    score: mean,
    grade: scoreToGrade(mean),
    min,
    max,
    taskCount: tasks.length,
    passCount,
    passRate,
    passThreshold,
  };
}
