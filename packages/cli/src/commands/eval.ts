import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  COMPONENT_CONTRACT_SCHEMA_VERSION,
  checkContextDrift,
  computeContractHash,
} from '@ds-linter/core';
import {
  FileEvalCache,
  type MockEvalMode,
  SCOPED_PROMPT_VERSION,
  type ScopedEvalReport,
  analyzeChangedFiles,
  createEvalProvidersFromEnv,
  generateAgentsPatch,
  generateScopedPrompts,
  getGitChangedFiles,
  gradeCode,
  listPrChangedFiles,
  parseGitHubRepository,
  renderPrCommentMarkdown,
  runScopedBehavioralEval,
  upsertPrComment,
} from '@ds-linter/eval';
import { loadProject } from '../loader.js';
import type { CommandResult } from './init.js';

export interface EvalCommandOptions {
  cwd: string;
  configPath?: string;
  mode: 'scoped' | 'full';
  baseRef?: string;
  changedFiles?: string[];
  dryRun: boolean;
  mockMode?: MockEvalMode;
  failOnDrift: boolean;
  failOnRegression: boolean;
  passThreshold: number;
  baselineScore?: number;
  cacheDir: string;
  postComment: boolean;
  ci: boolean;
  reportOut?: string;
  summaryOut?: string;
  uploadUrl?: string;
  uploadToken?: string;
  formatJson: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}

async function readPullNumberFromEvent(eventPath: string | undefined): Promise<number | undefined> {
  if (!eventPath) return undefined;
  try {
    const raw = await readFile(eventPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      pull_request?: { number?: unknown };
      number?: unknown;
    };
    const prNumber = parsed.pull_request?.number ?? parsed.number;
    return typeof prNumber === 'number' && Number.isInteger(prNumber) && prNumber > 0
      ? prNumber
      : undefined;
  } catch {
    return undefined;
  }
}

async function readOptionalFile(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    return undefined;
  }
}

async function fetchCloudBaselineScore(params: {
  uploadUrl: string;
  uploadToken?: string;
  repoId: string;
  fetchImpl: typeof fetch;
}): Promise<number | undefined> {
  try {
    const baseUrl = params.uploadUrl.replace(/\/+$/, '').replace(/\/api\/runs$/, '');
    const endpoint = `${baseUrl}/api/repos/${encodeURIComponent(params.repoId)}/baseline`;
    const headers: Record<string, string> = { accept: 'application/json' };
    if (params.uploadToken) {
      headers.authorization = `Bearer ${params.uploadToken}`;
    }
    const res = await params.fetchImpl(endpoint, { method: 'GET', headers });
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      hasBaseline?: unknown;
      complianceScore?: unknown;
    };
    if (
      data.hasBaseline === true &&
      typeof data.complianceScore === 'number' &&
      Number.isFinite(data.complianceScore)
    ) {
      return data.complianceScore;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function runEvalCommand(options: EvalCommandOptions): Promise<CommandResult> {
  const env = options.env ?? process.env;
  const project = await loadProject(options.cwd, { configPath: options.configPath });
  const contractHash = computeContractHash(project.contract);

  // 1. Static Code-to-Context Drift Check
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

  // 2. Determine PR / Git Changed Files & Scoped Components
  const pullNumber = await readPullNumberFromEvent(env.GITHUB_EVENT_PATH);
  const githubToken = env.GITHUB_TOKEN;
  const githubRepository = env.GITHUB_REPOSITORY;

  let changedFiles: string[] = [];
  if (options.changedFiles && options.changedFiles.length > 0) {
    changedFiles = [...options.changedFiles];
  } else if (options.mode === 'scoped') {
    if (pullNumber !== undefined && githubToken && githubRepository) {
      try {
        const { owner, repo } = parseGitHubRepository(githubRepository);
        changedFiles = await listPrChangedFiles({
          token: githubToken,
          owner,
          repo,
          pullNumber,
        });
      } catch {
        changedFiles = await getGitChangedFiles(options.cwd, options.baseRef);
      }
    } else {
      changedFiles = await getGitChangedFiles(options.cwd, options.baseRef);
    }
  }

  let scopedComponents = project.contract.components.filter((c) => !c.deprecated);
  let tokensChanged = false;

  if (options.mode === 'scoped' && changedFiles.length > 0) {
    const scope = analyzeChangedFiles({
      contract: project.contract,
      changedFiles,
      contextFiles: project.config.context.files,
      tokenFiles: [...project.config.sources.dtcgTokens, ...project.config.sources.cssTokens],
      manifestFiles: project.config.sources.customElementsManifest,
    });
    if (scope.affectedComponents.length > 0) {
      scopedComponents = scope.affectedComponents;
    }
    tokensChanged = scope.tokenFilesChanged.length > 0;
  }

  const scopedComponentNames = scopedComponents.map((c) => c.tagName ?? c.name);

  // 3. Generate Scoped Prompts & Run Multi-Model Behavioral Evals
  const tasks = generateScopedPrompts({
    contract: project.contract,
    targetComponents: scopedComponents,
    tokensChanged,
  });

  const providers = createEvalProvidersFromEnv({
    dryRun: options.dryRun,
    env,
    mockMode: options.mockMode ?? 'compliant',
  });

  let behavioralReport: ScopedEvalReport | undefined;
  let behavioralSkippedReason: string | undefined;

  const resolvedRepoId =
    env.GITHUB_REPOSITORY ??
    project.contract.designSystem.packageName ??
    project.contract.designSystem.name;
  const resolvedUploadToken = options.uploadToken ?? env.DS_LINT_DASHBOARD_TOKEN;

  let effectiveBaselineScore = options.baselineScore;
  if (effectiveBaselineScore === undefined && options.uploadUrl) {
    effectiveBaselineScore = await fetchCloudBaselineScore({
      uploadUrl: options.uploadUrl,
      uploadToken: resolvedUploadToken,
      repoId: resolvedRepoId,
      fetchImpl: options.fetchImpl ?? globalThis.fetch,
    });
  }

  if (tasks.length === 0) {
    behavioralSkippedReason = 'No target components found in ComponentContract to evaluate.';
  } else if (providers.length === 0) {
    behavioralSkippedReason =
      'No model providers configured (set ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or OPENAI_BASE_URL). Pass --dry-run for offline evaluation.';
  } else {
    const resolvedCacheDir = resolve(options.cwd, options.cacheDir);
    const cache = new FileEvalCache(resolvedCacheDir);
    behavioralReport = await runScopedBehavioralEval({
      contract: project.contract,
      tasks,
      providers,
      contextFiles: project.contextFiles.map((f) => ({ path: f.path, content: f.content })),
      cache,
      promptVersion: SCOPED_PROMPT_VERSION,
      passThreshold: options.passThreshold,
      baselineScore: effectiveBaselineScore,
    });
  }

  // 4. Generate Suggested AGENTS.md Patch
  const targetContextFile = project.config.compile.output;
  const existingAgentsMd = await readOptionalFile(resolve(options.cwd, targetContextFile));
  const behavioralDiagnostics = behavioralReport
    ? behavioralReport.runs.flatMap((r) => r.diagnostics)
    : [];

  const suggestedPatch = generateAgentsPatch({
    contract: project.contract,
    existingAgentsMd,
    driftDiagnostics: drift.diagnostics,
    behavioralDiagnostics,
    targetFile: targetContextFile,
    includeTokens: project.config.compile.includeTokens,
    includeCssParts: project.config.compile.includeCssParts,
  });

  // 5. Render Sticky PR Comment / Step Summary Markdown
  const prCommentMarkdown = renderPrCommentMarkdown({
    designSystemName: project.contract.designSystem.name,
    framework: project.contract.designSystem.framework,
    scopedComponents: scopedComponentNames,
    drift: {
      healthScore: drift.health.score,
      grade: drift.health.grade,
      errorCount: drift.summary.errorCount,
      warningCount: drift.summary.warningCount,
      estimatedTokens: drift.summary.estimatedTokens,
      softLimit: drift.health.inputs.softLimit,
      diagnostics: drift.diagnostics,
    },
    ...(behavioralReport
      ? {
          behavioral: {
            score: behavioralReport.summary.score,
            grade: behavioralReport.summary.grade,
            passRate: behavioralReport.summary.passRate,
            baselineScore: behavioralReport.baselineScore,
            scoreDelta: behavioralReport.scoreDelta,
            regressed: behavioralReport.regressed,
            cacheHits: behavioralReport.cache.hits,
            cacheMisses: behavioralReport.cache.misses,
            models: behavioralReport.models.map((m) => ({
              modelId: m.modelId,
              provider: m.provider,
              model: m.model,
              score: m.summary.score,
              grade: m.summary.grade,
              passRate: m.summary.passRate,
              baselineScore: m.baselineScore,
              scoreDelta: m.scoreDelta,
            })),
            topHallucinations: behavioralReport.topHallucinations,
          },
        }
      : {}),
    suggestedPatch: {
      targetFile: suggestedPatch.targetFile,
      hasChanges: suggestedPatch.hasChanges,
      unifiedDiff: suggestedPatch.unifiedDiff,
      guardrailNotes: suggestedPatch.guardrailNotes,
    },
    failOnDrift: options.failOnDrift,
    failOnRegression: options.failOnRegression,
    ...(options.uploadUrl ? { dashboardUrl: options.uploadUrl } : {}),
  });

  // 6. Optionally Post/Update PR Comment when running inside GitHub PR CI
  let commentResult:
    | { action: 'created' | 'updated'; commentId: number; htmlUrl?: string }
    | undefined;
  if (options.postComment && pullNumber !== undefined && githubToken && githubRepository) {
    const { owner, repo } = parseGitHubRepository(githubRepository);
    commentResult = await upsertPrComment({
      token: githubToken,
      owner,
      repo,
      pullNumber,
      body: prCommentMarkdown,
    });
  }

  // 7. Build Report Payload & Write Optional Artifact Files
  const driftFailed = options.failOnDrift && drift.summary.errorCount > 0;
  const behavioralFailed =
    options.failOnRegression &&
    behavioralReport !== undefined &&
    (behavioralReport.regressed ||
      (behavioralReport.baselineScore === undefined &&
        behavioralReport.summary.score < options.passThreshold));

  const exitCode = driftFailed || behavioralFailed ? 1 : 0;

  const reportPayload = {
    schemaVersion: COMPONENT_CONTRACT_SCHEMA_VERSION,
    designSystem: project.contract.designSystem,
    contractHash,
    mode: options.mode,
    dryRun: options.dryRun,
    changedFiles,
    scopedComponents: scopedComponentNames,
    drift: {
      healthScore: drift.health.score,
      grade: drift.health.grade,
      errorCount: drift.summary.errorCount,
      warningCount: drift.summary.warningCount,
      estimatedTokens: drift.summary.estimatedTokens,
      health: drift.health,
      summary: drift.summary,
      diagnostics: drift.diagnostics,
    },
    ...(behavioralReport
      ? {
          behavioral: {
            score: behavioralReport.summary.score,
            grade: behavioralReport.summary.grade,
            passRate: behavioralReport.summary.passRate,
            baselineScore: behavioralReport.baselineScore,
            scoreDelta: behavioralReport.scoreDelta,
            regressed: behavioralReport.regressed,
            cache: behavioralReport.cache,
            models: behavioralReport.models,
            topHallucinations: behavioralReport.topHallucinations,
            taskRuns: behavioralReport.runs.length,
          },
        }
      : { behavioralSkippedReason }),
    suggestedPatch: {
      targetFile: suggestedPatch.targetFile,
      action: suggestedPatch.action,
      hasChanges: suggestedPatch.hasChanges,
      guardrailNotes: suggestedPatch.guardrailNotes,
      unifiedDiff: suggestedPatch.unifiedDiff,
    },
    ...(commentResult ? { prComment: commentResult } : {}),
    prCommentMarkdown,
  };

  if (options.reportOut) {
    const outPath = resolve(options.cwd, options.reportOut);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, `${JSON.stringify(reportPayload, null, 2)}\n`, 'utf8');
  }

  if (options.summaryOut) {
    const summaryPath = resolve(options.cwd, options.summaryOut);
    await mkdir(dirname(summaryPath), { recursive: true });
    await writeFile(summaryPath, `${prCommentMarkdown}\n`, 'utf8');
  }

  let uploadResult: { uploaded: boolean; url: string; status: number } | undefined;
  if (options.uploadUrl) {
    const fetchFn = options.fetchImpl ?? globalThis.fetch;
    const endpoint = options.uploadUrl.replace(/\/+$/, '').endsWith('/api/runs')
      ? options.uploadUrl
      : `${options.uploadUrl.replace(/\/+$/, '')}/api/runs`;
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    const token = options.uploadToken ?? env.DS_LINT_DASHBOARD_TOKEN;
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...reportPayload,
        repoId:
          env.GITHUB_REPOSITORY ??
          project.contract.designSystem.packageName ??
          project.contract.designSystem.name,
        repoName: project.contract.designSystem.name,
        branch: env.GITHUB_HEAD_REF ?? env.GITHUB_REF_NAME ?? 'main',
        commitSha: env.GITHUB_SHA,
        prNumber: pullNumber,
      }),
    });
    if (!response.ok) {
      throw new Error(`Failed to upload eval report to ${endpoint} (HTTP ${response.status}).`);
    }
    uploadResult = { uploaded: true, url: endpoint, status: response.status };
  }

  const finalPayload = uploadResult ? { ...reportPayload, upload: uploadResult } : reportPayload;

  if (options.formatJson) {
    return {
      exitCode,
      stdout: `${JSON.stringify(finalPayload, null, 2)}\n`,
      stderr: '',
    };
  }

  const lines: string[] = [
    `ds-lint eval — ${project.contract.designSystem.name} (${options.mode}${options.dryRun ? ', dry-run' : ''})`,
    `Scoped Components (${scopedComponentNames.length}): ${scopedComponentNames.join(', ') || '(none)'}`,
    '',
    `Static Drift      : ${drift.summary.errorCount} error(s), ${drift.summary.warningCount} warning(s) — Context Health ${drift.health.score}/100 (${drift.health.grade})`,
  ];

  if (behavioralReport) {
    const deltaPart =
      behavioralReport.scoreDelta !== undefined
        ? ` (${behavioralReport.scoreDelta >= 0 ? '+' : ''}${behavioralReport.scoreDelta} pts vs baseline ${behavioralReport.baselineScore})`
        : '';
    lines.push(
      `Behavioral Eval   : ${behavioralReport.summary.score}/100 (${behavioralReport.summary.grade})${deltaPart} | Pass Rate: ${behavioralReport.summary.passRate}% | Cache: ${behavioralReport.cache.hits} hit(s), ${behavioralReport.cache.misses} miss(es)`,
    );
  } else if (behavioralSkippedReason) {
    lines.push(`Behavioral Eval   : skipped (${behavioralSkippedReason})`);
  }

  if (suggestedPatch.hasChanges) {
    lines.push(
      `Suggested Patch   : ${suggestedPatch.targetFile} (${suggestedPatch.action}, ${suggestedPatch.guardrailNotes.length} guardrail note(s))`,
    );
  }

  if (commentResult) {
    lines.push(`PR Comment        : ${commentResult.action} (#${commentResult.commentId})`);
  }

  if (uploadResult) {
    lines.push(`Dashboard Upload  : synced (${uploadResult.url})`);
  }

  return {
    exitCode,
    stdout: `${lines.join('\n')}\n`,
    stderr: '',
  };
}
