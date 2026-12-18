import { renderBadgeMarkdownSnippet, scoreToGrade } from '@ds-linter/core';

export type SubmissionFramework = 'react' | 'web-components' | 'mixed';

export interface LeaderboardSubmission {
  id: string;
  name: string;
  packageName: string;
  repository: string;
  framework: SubmissionFramework;
  baselineScore: number;
  compiledScore?: number;
  contextHealthScore?: number;
  passRate: number;
  topTrap?: string;
  contractHash?: string;
  submittedAt: string;
  verified: boolean;
}

export type LeaderboardSubmissionSafeParseResult =
  | { success: true; data: LeaderboardSubmission }
  | { success: false; error: LeaderboardSubmissionValidationError };

export class LeaderboardSubmissionValidationError extends Error {
  public readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid leaderboard submission: ${issues.join('; ')}`);
    this.name = 'LeaderboardSubmissionValidationError';
    this.issues = [...issues];
  }
}

const SLUG_REGEX = /^[a-z0-9-]+$/;
const ISO_DATE_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2}))?$/;
const VALID_FRAMEWORKS: readonly SubmissionFramework[] = ['react', 'web-components', 'mixed'];
const ALLOWED_REPOSITORY_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'gitlab.com',
  'www.gitlab.com',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoDateString(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() + 1 !== month ||
    calendarDate.getUTCDate() !== day
  ) {
    return false;
  }

  return Number.isFinite(Date.parse(value));
}

function isValidRepositoryUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (!ALLOWED_REPOSITORY_HOSTS.has(parsed.hostname.toLowerCase())) return false;

  const segments = parsed.pathname.split('/').filter((segment) => segment.length > 0);
  return segments.length >= 2;
}

function isScoreInRange(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

function isSubmissionFramework(value: unknown): value is SubmissionFramework {
  return typeof value === 'string' && VALID_FRAMEWORKS.includes(value as SubmissionFramework);
}

function validateSubmissionInput(input: unknown): LeaderboardSubmission {
  if (!isRecord(input)) {
    throw new LeaderboardSubmissionValidationError(['submission must be a JSON object']);
  }

  const issues: string[] = [];

  const rawId = input.id;
  let id = '';
  if (typeof rawId !== 'string' || !SLUG_REGEX.test(rawId)) {
    issues.push('id must be a lowercase slug matching ^[a-z0-9-]+$');
  } else {
    id = rawId;
  }

  const rawName = input.name;
  let name = '';
  if (typeof rawName !== 'string' || rawName.trim().length === 0) {
    issues.push('name must be a non-empty string');
  } else {
    name = rawName.trim();
  }

  const rawPackageName = input.packageName;
  let packageName = '';
  if (typeof rawPackageName !== 'string' || rawPackageName.trim().length === 0) {
    issues.push('packageName must be a non-empty string');
  } else {
    packageName = rawPackageName.trim();
  }

  const rawRepository = input.repository;
  let repository = '';
  if (typeof rawRepository !== 'string' || !isValidRepositoryUrl(rawRepository.trim())) {
    issues.push('repository must be a valid https:// GitHub or GitLab repository URL');
  } else {
    repository = rawRepository.trim();
  }

  const rawFramework = input.framework;
  let framework: SubmissionFramework = 'react';
  if (!isSubmissionFramework(rawFramework)) {
    issues.push("framework must be one of 'react', 'web-components', or 'mixed'");
  } else {
    framework = rawFramework;
  }

  const rawBaselineScore = input.baselineScore;
  let baselineScore = 0;
  if (!isScoreInRange(rawBaselineScore)) {
    issues.push('baselineScore must be a finite number between 0 and 100');
  } else {
    baselineScore = rawBaselineScore;
  }

  let compiledScore: number | undefined;
  if (input.compiledScore !== undefined) {
    if (!isScoreInRange(input.compiledScore)) {
      issues.push('compiledScore must be a finite number between 0 and 100');
    } else {
      compiledScore = input.compiledScore;
    }
  }

  let contextHealthScore: number | undefined;
  if (input.contextHealthScore !== undefined) {
    if (!isScoreInRange(input.contextHealthScore)) {
      issues.push('contextHealthScore must be a finite number between 0 and 100');
    } else {
      contextHealthScore = input.contextHealthScore;
    }
  }

  const rawPassRate = input.passRate;
  let passRate = 0;
  if (!isScoreInRange(rawPassRate)) {
    issues.push('passRate must be a finite number between 0 and 100');
  } else {
    passRate = rawPassRate;
  }

  let topTrap: string | undefined;
  if (input.topTrap !== undefined) {
    if (typeof input.topTrap !== 'string' || input.topTrap.trim().length === 0) {
      issues.push('topTrap must be a non-empty string when provided');
    } else {
      topTrap = input.topTrap.trim();
    }
  }

  let contractHash: string | undefined;
  if (input.contractHash !== undefined) {
    if (typeof input.contractHash !== 'string' || input.contractHash.trim().length === 0) {
      issues.push('contractHash must be a non-empty string when provided');
    } else {
      contractHash = input.contractHash.trim();
    }
  }

  const rawSubmittedAt = input.submittedAt;
  let submittedAt = '';
  if (typeof rawSubmittedAt !== 'string' || !isValidIsoDateString(rawSubmittedAt.trim())) {
    issues.push('submittedAt must be a valid ISO-8601 date or timestamp string');
  } else {
    submittedAt = rawSubmittedAt.trim();
  }

  const rawVerified = input.verified;
  let verified = false;
  if (typeof rawVerified !== 'boolean') {
    issues.push('verified must be a boolean');
  } else {
    verified = rawVerified;
  }

  if (issues.length > 0) {
    throw new LeaderboardSubmissionValidationError(issues);
  }

  const submission: LeaderboardSubmission = {
    id,
    name,
    packageName,
    repository,
    framework,
    baselineScore,
    passRate,
    submittedAt,
    verified,
  };

  if (compiledScore !== undefined) submission.compiledScore = compiledScore;
  if (contextHealthScore !== undefined) submission.contextHealthScore = contextHealthScore;
  if (topTrap !== undefined) submission.topTrap = topTrap;
  if (contractHash !== undefined) submission.contractHash = contractHash;

  return submission;
}

/**
 * Zero-dependency strict TypeScript schema validator for OSS leaderboard submissions.
 */
export const LeaderboardSubmissionSchema = {
  parse(input: unknown): LeaderboardSubmission {
    return validateSubmissionInput(input);
  },
  safeParse(input: unknown): LeaderboardSubmissionSafeParseResult {
    try {
      return { success: true, data: validateSubmissionInput(input) };
    } catch (error) {
      if (error instanceof LeaderboardSubmissionValidationError) {
        return { success: false, error };
      }
      return {
        success: false,
        error: new LeaderboardSubmissionValidationError([
          error instanceof Error ? error.message : String(error),
        ]),
      };
    }
  },
} as const;

/**
 * Parses and strictly validates an untrusted OSS leaderboard submission payload.
 */
export function parseLeaderboardSubmission(input: unknown): LeaderboardSubmission {
  return LeaderboardSubmissionSchema.parse(input);
}

/**
 * Computes the ranking score for a submission (best of compiled and baseline scores).
 */
export function getSubmissionBestScore(entry: LeaderboardSubmission): number {
  if (entry.compiledScore !== undefined) {
    return Math.max(entry.baselineScore, entry.compiledScore);
  }
  return entry.baselineScore;
}

function compareSubmissions(a: LeaderboardSubmission, b: LeaderboardSubmission): number {
  const scoreDiff = getSubmissionBestScore(b) - getSubmissionBestScore(a);
  if (scoreDiff !== 0) return scoreDiff;

  const nameDiff = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  if (nameDiff !== 0) return nameDiff;

  return a.id.localeCompare(b.id, 'en');
}

/**
 * Upserts a validated submission by `id` into an existing leaderboard collection
 * and sorts deterministically by best score descending, then `name` ascending.
 */
export function mergeLeaderboardSubmissions(
  existing: readonly LeaderboardSubmission[],
  incoming: LeaderboardSubmission,
): LeaderboardSubmission[] {
  const validatedIncoming = parseLeaderboardSubmission(incoming);
  const byId = new Map<string, LeaderboardSubmission>();

  for (const entry of existing) {
    byId.set(entry.id, entry);
  }
  byId.set(validatedIncoming.id, validatedIncoming);

  return [...byId.values()].sort(compareSubmissions);
}

function formatSubmissionFramework(framework: SubmissionFramework): string {
  if (framework === 'web-components') return 'Web Components';
  if (framework === 'mixed') return 'Mixed';
  return 'React';
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, '\\|');
}

function formatSubmissionScoreCell(entry: LeaderboardSubmission): string {
  const bestScore = Math.round(getSubmissionBestScore(entry));
  const grade = scoreToGrade(bestScore);
  if (entry.compiledScore !== undefined) {
    const baseline = Math.round(entry.baselineScore);
    const compiled = Math.round(entry.compiledScore);
    return `**${bestScore}/100 (${grade})** (${baseline} -> ${compiled})`;
  }
  return `**${bestScore}/100 (${grade})**`;
}

/**
 * Renders a self-serve OSS leaderboard Markdown table with deterministic ranking,
 * score/pass-rate summaries, copy-pasteable badge Markdown snippets, and verification status.
 */
export function renderSubmissionsLeaderboardMarkdown(
  entries: readonly LeaderboardSubmission[],
): string {
  const sorted = [...entries].sort(compareSubmissions);
  const lines: string[] = [
    '# Open-Source Design System Agent-Readiness Leaderboard',
    '',
    '| Rank | Design System | Framework | Score | Pass Rate | Badge Markdown | Verified |',
    '| ---: | :--- | :--- | :---: | :---: | :--- | :---: |',
  ];

  if (sorted.length === 0) {
    lines.push('| — | _No submissions yet_ | — | — | — | — | — |');
    return lines.join('\n');
  }

  for (let i = 0; i < sorted.length; i += 1) {
    const entry = sorted[i];
    if (!entry) continue;

    const bestScore = Math.round(getSubmissionBestScore(entry));
    const grade = scoreToGrade(bestScore);
    const badgeUrl = `https://ds-linter.dev/badges/${entry.id}.svg`;
    const badgeSnippet = renderBadgeMarkdownSnippet({
      badgeUrl,
      targetUrl: entry.repository,
      altText: `Agent-Ready: ${bestScore}/100 (${grade})`,
    });

    const designSystemCell = `[${escapeTableCell(entry.name)}](${entry.repository}) (\`${escapeTableCell(entry.packageName)}\`)`;
    const frameworkCell = formatSubmissionFramework(entry.framework);
    const scoreCell = formatSubmissionScoreCell(entry);
    const passRateCell = `${Math.round(entry.passRate)}%`;
    const badgeCell = `\`${escapeTableCell(badgeSnippet)}\``;
    const verifiedCell = entry.verified ? 'Verified' : 'Unverified';

    lines.push(
      `| ${i + 1} | ${designSystemCell} | ${frameworkCell} | ${scoreCell} | ${passRateCell} | ${badgeCell} | ${verifiedCell} |`,
    );
  }

  return lines.join('\n');
}
