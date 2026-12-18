import type { Diagnostic, SourceLocation } from '@ds-linter/core';
import ts from 'typescript';
import type { CodeLanguage } from '../extractors/index.js';

export interface TypecheckGateOptions {
  /** Optional file name reported in diagnostics. */
  fileName?: string;
  /** Target language (`'tsx'` runs TypeScript syntax/transpile gate; `'html'` returns `passed: null`). */
  language?: CodeLanguage;
}

export interface TypecheckGateResult {
  /**
   * `true` if TypeScript syntax/transpile compilation succeeded with zero errors,
   * `false` if one or more compilation errors were found, or `null` when skipped (e.g. HTML).
   */
  passed: boolean | null;
  diagnostics: Diagnostic[];
}

function toTsxFileName(fileName?: string): string {
  if (!fileName) {
    return 'submission.tsx';
  }
  if (/\.(tsx|jsx)$/i.test(fileName)) {
    return fileName;
  }
  return `${fileName}.tsx`;
}

/**
 * Deterministic compilation gate for generated UI code.
 *
 * For `'tsx'`, runs TypeScript's TSX parser & `transpileModule` diagnostics without requiring
 * external `node_modules` for the target design system.
 * For `'html'`, returns `{ passed: null, diagnostics: [] }` so Behavioral Compliance weights
 * renormalize cleanly across API Adherence and Token Discipline.
 */
export function runTypecheckGate(
  code: string,
  options?: TypecheckGateOptions,
): TypecheckGateResult {
  const language: CodeLanguage = options?.language ?? 'tsx';

  if (language === 'html') {
    return {
      passed: null,
      diagnostics: [],
    };
  }

  const tsxFileName = toTsxFileName(options?.fileName);
  const transpiled = ts.transpileModule(code, {
    fileName: tsxFileName,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      allowJs: true,
    },
  });

  const tsDiagnostics = transpiled.diagnostics ?? [];
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();

  for (const tsDiag of tsDiagnostics) {
    const message = ts.flattenDiagnosticMessageText(tsDiag.messageText, '\n');
    let location: SourceLocation | undefined;

    if (tsDiag.file && tsDiag.start !== undefined) {
      const { line, character } = tsDiag.file.getLineAndCharacterOfPosition(tsDiag.start);
      location = {
        ...(options?.fileName !== undefined ? { file: options.fileName } : {}),
        line: line + 1,
        column: character + 1,
      };
    } else if (options?.fileName !== undefined) {
      location = { file: options.fileName };
    }

    const symbol = `TS${tsDiag.code}`;
    const dedupeKey = `${symbol}:${location?.line ?? 0}:${location?.column ?? 0}:${message}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    diagnostics.push({
      ruleId: 'behavioral/typecheck-error',
      severity: tsDiag.category === ts.DiagnosticCategory.Warning ? 'warning' : 'error',
      symbol,
      message: `${symbol}: ${message}`,
      suggestion: 'Fix the TypeScript/TSX syntax error so the generated code compiles cleanly.',
      ...(location !== undefined ? { location } : {}),
    });
  }

  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  return {
    passed: !hasErrors,
    diagnostics,
  };
}
