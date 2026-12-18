import {
  type ComponentContract,
  type DeterministicGradeResult,
  type Diagnostic,
  type EvaluateUsageOptions,
  type TaskComplianceBreakdown,
  computeTaskComplianceScore,
  evaluateDeterministicRules,
} from '@ds-linter/core';
import {
  type CodeLanguage,
  type ExtractionResult,
  detectCodeLanguage,
  extractCodeFromMarkdown,
  extractCodeUsages,
} from '../extractors/index.js';
import { type TypecheckGateResult, runTypecheckGate } from './typecheck-gate.js';

export interface GradeCodeInput {
  /** Canonical ComponentContract representing the target design system. */
  contract: ComponentContract;
  /** Raw generated code or Markdown-fenced LLM response. */
  code: string;
  /** Target language parser, or `'auto'` (default) to detect from code / Markdown fence hint. */
  language?: CodeLanguage | 'auto';
  /** Optional file path to include in emitted diagnostics. */
  fileName?: string;
  /** Extract fenced code blocks from Markdown responses before grading (default: `true`). */
  extractMarkdown?: boolean;
  /** Run the deterministic TypeScript syntax/compilation gate (default: `true`). */
  runTypecheck?: boolean;
  /** Require at least one recognized design system component (default: `true`). */
  requiresDesignSystemUsage?: boolean;
  /** Minimum compliance score (0-100) considered passing (default: `90`). */
  passThreshold?: number;
  /** Optional rule evaluator overrides (extra allowed globals, events, exempt pixels). */
  evaluateOptions?: EvaluateUsageOptions;
}

export interface GradeCodeResult {
  language: CodeLanguage;
  extraction: ExtractionResult;
  typecheck: TypecheckGateResult;
  grade: DeterministicGradeResult;
  compliance: TaskComplianceBreakdown;
  diagnostics: Diagnostic[];
}

/**
 * End-to-end deterministic code grader:
 * 1. Extracts UI code from Markdown fences (when enabled)
 * 2. Detects TSX vs. HTML and extracts component usages, props, slots, events & style declarations
 * 3. Runs the deterministic `tsc` syntax/compilation gate (for TSX)
 * 4. Evaluates the 5 canonical deterministic behavioral grading rules against `ComponentContract`
 * 5. Computes the 0-100 Behavioral Compliance Score and combines all diagnostics
 */
export function gradeCode(input: GradeCodeInput): GradeCodeResult {
  let effectiveCode = input.code;
  let markdownLanguageHint: CodeLanguage | undefined;

  if (input.extractMarkdown !== false) {
    const extracted = extractCodeFromMarkdown(input.code);
    effectiveCode = extracted.code;
    markdownLanguageHint = extracted.languageHint;
  }

  const language: CodeLanguage =
    input.language === 'tsx' || input.language === 'html'
      ? input.language
      : (markdownLanguageHint ?? detectCodeLanguage(effectiveCode));

  const recognizedTags = input.contract.components
    .map((c) => c.tagName)
    .filter((tag): tag is string => tag !== undefined && tag.length > 0);

  const extraction = extractCodeUsages(effectiveCode, {
    language,
    fileName: input.fileName,
    recognizedTags,
  });

  const typecheck: TypecheckGateResult =
    input.runTypecheck === false
      ? { passed: null, diagnostics: [] }
      : runTypecheckGate(effectiveCode, {
          fileName: input.fileName,
          language,
        });

  const grade = evaluateDeterministicRules({
    contract: input.contract,
    componentUsages: extraction.componentUsages,
    styleDeclarations: extraction.styleDeclarations,
    options: input.evaluateOptions,
  });

  const compliance = computeTaskComplianceScore(
    {
      gradeResult: grade,
      compilationPassed: typecheck.passed,
      requiresDesignSystemUsage: input.requiresDesignSystemUsage ?? true,
    },
    input.passThreshold,
  );

  const diagnostics: Diagnostic[] = [...typecheck.diagnostics, ...grade.diagnostics];

  return {
    language,
    extraction,
    typecheck,
    grade,
    compliance,
    diagnostics,
  };
}
