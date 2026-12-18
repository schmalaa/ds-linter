import {
  type ComponentContract,
  type DeterministicGradeResult,
  type ObservedComponentUsage,
  type ObservedStyleDeclaration,
  type SuiteComplianceSummary,
  type TaskComplianceBreakdown,
  aggregateSuiteComplianceScore,
  computeTaskComplianceScore,
  evaluateDeterministicRules,
} from '@ds-linter/core';

export interface EvalTask {
  id: string;
  title: string;
  prompt: string;
  /** Component names expected to be relevant for this task. */
  targetComponents?: string[];
  requiresDesignSystemUsage?: boolean;
}

export interface EvalSubmission {
  taskId: string;
  model: string;
  code: string;
  componentUsages: ObservedComponentUsage[];
  styleDeclarations?: ObservedStyleDeclaration[];
  compilationPassed: boolean | null;
}

export interface EvalTaskResult {
  taskId: string;
  model: string;
  grade: DeterministicGradeResult;
  compliance: TaskComplianceBreakdown;
}

export interface EvalSuiteReport {
  designSystem: string;
  model: string;
  summary: SuiteComplianceSummary;
  tasks: EvalTaskResult[];
}

/**
 * Evaluates a single model submission deterministically against a ComponentContract.
 */
export function gradeEvalSubmission(
  contract: ComponentContract,
  submission: EvalSubmission,
  options?: { requiresDesignSystemUsage?: boolean; passThreshold?: number },
): EvalTaskResult {
  const grade = evaluateDeterministicRules({
    contract,
    componentUsages: submission.componentUsages,
    styleDeclarations: submission.styleDeclarations,
  });

  const compliance = computeTaskComplianceScore(
    {
      gradeResult: grade,
      compilationPassed: submission.compilationPassed,
      requiresDesignSystemUsage: options?.requiresDesignSystemUsage ?? true,
    },
    options?.passThreshold,
  );

  return {
    taskId: submission.taskId,
    model: submission.model,
    grade,
    compliance,
  };
}

/**
 * Evaluates a batch of task submissions for one model and aggregates a suite report.
 */
export function gradeEvalSuite(
  contract: ComponentContract,
  model: string,
  submissions: EvalSubmission[],
  passThreshold = 90,
): EvalSuiteReport {
  const tasks = submissions.map((submission) =>
    gradeEvalSubmission(contract, submission, { passThreshold }),
  );
  const summary = aggregateSuiteComplianceScore(
    tasks.map((t) => t.compliance),
    passThreshold,
  );

  return {
    designSystem: contract.designSystem.name,
    model,
    summary,
    tasks,
  };
}

export * from './extractors/index.js';
export * from './grader/index.js';
export * from './pr/index.js';
export * from './runner/index.js';
export * from './reporters/index.js';
