export type ScoreGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export const CONTEXT_HEALTH_WEIGHTS = {
  accuracy: 0.5,
  coverage: 0.35,
  conciseness: 0.15,
} as const;

export const DEFAULT_TOKEN_BUDGET = {
  softLimit: 4000,
  hardLimit: 12000,
} as const;

export interface ContextHealthInput {
  /** Total symbol references + code-example bindings inspected across context files. */
  totalDocumentedReferences: number;
  /** Number of hallucination traps + invalid code example errors detected. */
  hallucinationTrapCount: number;
  /** Total public contract surface units (non-deprecated components + required props). */
  totalContractSurfaceUnits: number;
  /** Number of contract surface units accurately documented in context files. */
  coveredContractSurfaceUnits: number;
  /** Estimated LLM token count across active agent context files. */
  estimatedTokens: number;
  /** Optional override for LLM context attention budget. */
  tokenBudget?: {
    softLimit?: number;
    hardLimit?: number;
  };
}

export interface ContextHealthBreakdown {
  score: number;
  grade: ScoreGrade;
  subscores: {
    accuracy: number;
    coverage: number;
    conciseness: number;
  };
  weights: typeof CONTEXT_HEALTH_WEIGHTS;
  inputs: {
    totalDocumentedReferences: number;
    hallucinationTrapCount: number;
    totalContractSurfaceUnits: number;
    coveredContractSurfaceUnits: number;
    estimatedTokens: number;
    softLimit: number;
    hardLimit: number;
  };
}

export function scoreToGrade(score: number): ScoreGrade {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes the canonical 0-100 Context Health Score for static drift linting:
 *
 *   score = round(0.50 * Accuracy + 0.35 * Coverage + 0.15 * Conciseness)
 *
 * - Accuracy (50%): Fraction of documented references that are valid against code.
 * - Coverage (35%): Fraction of public contract surface units documented without blind spots.
 * - Conciseness (15%): 100 within soft token budget, linear decay to 0 at hard token limit.
 */
export function computeContextHealthScore(input: ContextHealthInput): ContextHealthBreakdown {
  const softLimit = input.tokenBudget?.softLimit ?? DEFAULT_TOKEN_BUDGET.softLimit;
  const hardLimit = Math.max(
    softLimit + 1,
    input.tokenBudget?.hardLimit ?? DEFAULT_TOKEN_BUDGET.hardLimit,
  );

  const refs = Math.max(0, input.totalDocumentedReferences);
  const traps = Math.max(0, input.hallucinationTrapCount);
  const totalSurface = Math.max(0, input.totalContractSurfaceUnits);
  const coveredSurface = clamp(input.coveredContractSurfaceUnits, 0, totalSurface);
  const tokens = Math.max(0, input.estimatedTokens);

  // Accuracy: if context has no documented references yet while contract exists, accuracy is 0
  // unless there are also no contract surface units (empty project).
  let accuracy: number;
  if (refs === 0 && traps === 0) {
    accuracy = totalSurface === 0 ? 100 : 0;
  } else {
    const denom = Math.max(refs, traps, 1);
    accuracy = clamp(100 * (1 - traps / denom));
  }

  // Coverage
  const coverage = totalSurface === 0 ? 100 : clamp(100 * (coveredSurface / totalSurface));

  // Conciseness
  let conciseness: number;
  if (tokens <= softLimit) {
    conciseness = 100;
  } else if (tokens >= hardLimit) {
    conciseness = 0;
  } else {
    conciseness = clamp(100 * ((hardLimit - tokens) / (hardLimit - softLimit)));
  }

  const weighted =
    CONTEXT_HEALTH_WEIGHTS.accuracy * accuracy +
    CONTEXT_HEALTH_WEIGHTS.coverage * coverage +
    CONTEXT_HEALTH_WEIGHTS.conciseness * conciseness;

  const score = Math.round(clamp(weighted));

  return {
    score,
    grade: scoreToGrade(score),
    subscores: {
      accuracy: roundTwoDecimals(accuracy),
      coverage: roundTwoDecimals(coverage),
      conciseness: roundTwoDecimals(conciseness),
    },
    weights: CONTEXT_HEALTH_WEIGHTS,
    inputs: {
      totalDocumentedReferences: refs,
      hallucinationTrapCount: traps,
      totalContractSurfaceUnits: totalSurface,
      coveredContractSurfaceUnits: coveredSurface,
      estimatedTokens: tokens,
      softLimit,
      hardLimit,
    },
  };
}
