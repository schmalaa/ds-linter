import { PR_COMMENT_MARKER } from './pr-comment.js';

export interface GitHubApiOptions {
  token: string;
  owner: string;
  repo: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

export class GitHubApiError extends Error {
  readonly status: number;
  readonly method: string;
  readonly url: string;
  readonly responseBody: string;

  constructor(params: {
    status: number;
    method: string;
    url: string;
    responseBody: string;
    message?: string;
  }) {
    super(
      params.message ??
        `GitHub API request failed (${params.method} ${params.url}): HTTP ${params.status}${params.responseBody ? ` — ${params.responseBody}` : ''}`,
    );
    this.name = 'GitHubApiError';
    this.status = params.status;
    this.method = params.method;
    this.url = params.url;
    this.responseBody = params.responseBody;
  }
}

const DEFAULT_API_BASE_URL = 'https://api.github.com';
const MAX_PAGINATION_PAGES = 10;
const PAGE_SIZE = 100;
const REPO_SEGMENT_PATTERN = /^[A-Za-z0-9_.-]+$/;

function normalizeBaseUrl(apiBaseUrl?: string): string {
  const raw = (apiBaseUrl ?? DEFAULT_API_BASE_URL).trim();
  return raw.replace(/\/+$/, '');
}

function assertValidToken(token: string): void {
  if (!token || token.trim().length === 0) {
    throw new Error('GitHub API token is required.');
  }
}

function assertPositivePullNumber(pullNumber: number): void {
  if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
    throw new Error(`Invalid pull request number "${pullNumber}". Expected a positive integer.`);
  }
}

function encodePathSegments(path: string): string {
  return path
    .replace(/^\.?\//, '')
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function repoBasePath(owner: string, repo: string): string {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

async function githubRequest<T>(
  options: GitHubApiOptions,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  assertValidToken(options.token);
  const fetchFn = options.fetchImpl ?? fetch;
  const method = init.method ?? 'GET';
  const url = `${normalizeBaseUrl(options.apiBaseUrl)}${path}`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${options.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ds-linter-eval',
  };

  let bodyText: string | undefined;
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyText = JSON.stringify(init.body);
  }

  const response = await fetchFn(url, {
    method,
    headers,
    ...(bodyText !== undefined ? { body: bodyText } : {}),
  });

  if (!response.ok) {
    const responseBody = await response.text().catch(() => '');
    throw new GitHubApiError({
      status: response.status,
      method,
      url,
      responseBody,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (text.trim().length === 0) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

/**
 * Parses a GitHub repository slug (`owner/repo`) into `{ owner, repo }`.
 * Throws a descriptive error if the slug is malformed.
 */
export function parseGitHubRepository(slug: string): { owner: string; repo: string } {
  const trimmed = slug.trim();
  const parts = trimmed.split('/');

  if (parts.length !== 2) {
    throw new Error(`Invalid GitHub repository "${slug}". Expected "owner/repo" format.`);
  }

  const owner = parts[0] ?? '';
  const repo = parts[1] ?? '';

  if (
    owner.length === 0 ||
    repo.length === 0 ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    !REPO_SEGMENT_PATTERN.test(owner) ||
    !REPO_SEGMENT_PATTERN.test(repo)
  ) {
    throw new Error(`Invalid GitHub repository "${slug}". Expected "owner/repo" format.`);
  }

  return { owner, repo };
}

interface GitHubPullFile {
  filename?: unknown;
}

/**
 * Lists all changed file paths for a pull request, paginating up to 10 pages (1,000 files).
 */
export async function listPrChangedFiles(
  options: GitHubApiOptions & { pullNumber: number },
): Promise<string[]> {
  assertPositivePullNumber(options.pullNumber);

  const files: string[] = [];
  const base = repoBasePath(options.owner, options.repo);

  for (let page = 1; page <= MAX_PAGINATION_PAGES; page++) {
    const pageItems = await githubRequest<GitHubPullFile[]>(
      options,
      `${base}/pulls/${options.pullNumber}/files?per_page=${PAGE_SIZE}&page=${page}`,
    );

    if (!Array.isArray(pageItems) || pageItems.length === 0) {
      break;
    }

    for (const item of pageItems) {
      if (typeof item.filename === 'string' && item.filename.length > 0) {
        files.push(item.filename);
      }
    }

    if (pageItems.length < PAGE_SIZE) {
      break;
    }
  }

  return files;
}

interface GitHubIssueComment {
  id?: unknown;
  body?: unknown;
  html_url?: unknown;
}

/**
 * Creates or idempotently updates the sticky DS-Linter report comment on a pull request
 * by scanning existing issue comments for `marker` (defaults to `PR_COMMENT_MARKER`).
 */
export async function upsertPrComment(
  options: GitHubApiOptions & {
    pullNumber: number;
    body: string;
    marker?: string;
  },
): Promise<{ action: 'created' | 'updated'; commentId: number; htmlUrl?: string }> {
  assertPositivePullNumber(options.pullNumber);

  const marker = options.marker ?? PR_COMMENT_MARKER;
  const base = repoBasePath(options.owner, options.repo);
  let existingCommentId: number | undefined;

  for (let page = 1; page <= MAX_PAGINATION_PAGES; page++) {
    const comments = await githubRequest<GitHubIssueComment[]>(
      options,
      `${base}/issues/${options.pullNumber}/comments?per_page=${PAGE_SIZE}&page=${page}`,
    );

    if (!Array.isArray(comments) || comments.length === 0) {
      break;
    }

    const match = comments.find(
      (c) => typeof c.id === 'number' && typeof c.body === 'string' && c.body.includes(marker),
    );
    if (match && typeof match.id === 'number') {
      existingCommentId = match.id;
      break;
    }

    if (comments.length < PAGE_SIZE) {
      break;
    }
  }

  if (existingCommentId !== undefined) {
    const updated = await githubRequest<GitHubIssueComment>(
      options,
      `${base}/issues/comments/${existingCommentId}`,
      {
        method: 'PATCH',
        body: { body: options.body },
      },
    );

    const commentId = typeof updated.id === 'number' ? updated.id : existingCommentId;
    return {
      action: 'updated',
      commentId,
      ...(typeof updated.html_url === 'string' ? { htmlUrl: updated.html_url } : {}),
    };
  }

  const created = await githubRequest<GitHubIssueComment>(
    options,
    `${base}/issues/${options.pullNumber}/comments`,
    {
      method: 'POST',
      body: { body: options.body },
    },
  );

  if (typeof created.id !== 'number') {
    throw new Error('GitHub API returned an unexpected comment response without a numeric id.');
  }

  return {
    action: 'created',
    commentId: created.id,
    ...(typeof created.html_url === 'string' ? { htmlUrl: created.html_url } : {}),
  };
}

interface GitHubGitRefResponse {
  object?: {
    sha?: unknown;
  };
}

interface GitHubContentResponse {
  sha?: unknown;
}

interface GitHubPullResponse {
  number?: unknown;
  html_url?: unknown;
}

/**
 * Opens a companion remediation pull request containing an updated context file
 * (e.g., `AGENTS.md`) via the GitHub Git Refs, Contents, and Pulls REST APIs.
 */
export async function createRemediationPr(
  options: GitHubApiOptions & {
    baseBranch: string;
    headBranch: string;
    targetFilePath: string;
    updatedContent: string;
    commitMessage: string;
    title: string;
    body: string;
  },
): Promise<{ pullNumber: number; htmlUrl?: string }> {
  const base = repoBasePath(options.owner, options.repo);
  const encodedBaseBranch = encodePathSegments(options.baseBranch);
  const encodedTargetFile = encodePathSegments(options.targetFilePath);

  if (encodedBaseBranch.length === 0) {
    throw new Error('baseBranch must be a non-empty branch name.');
  }
  if (options.headBranch.trim().length === 0) {
    throw new Error('headBranch must be a non-empty branch name.');
  }
  if (encodedTargetFile.length === 0) {
    throw new Error('targetFilePath must be a non-empty file path.');
  }

  // 1. Resolve base branch HEAD SHA
  const baseRef = await githubRequest<GitHubGitRefResponse>(
    options,
    `${base}/git/ref/heads/${encodedBaseBranch}`,
  );
  const baseSha = baseRef?.object?.sha;
  if (typeof baseSha !== 'string' || baseSha.length === 0) {
    throw new Error(`Unable to resolve commit SHA for base branch "${options.baseBranch}".`);
  }

  // 2. Create remediation branch ref from base SHA
  await githubRequest<unknown>(options, `${base}/git/refs`, {
    method: 'POST',
    body: {
      ref: `refs/heads/${options.headBranch}`,
      sha: baseSha,
    },
  });

  // 3. Look up existing file SHA (optional — 404 means we are creating a new file)
  let existingFileSha: string | undefined;
  try {
    const existingFile = await githubRequest<GitHubContentResponse>(
      options,
      `${base}/contents/${encodedTargetFile}?ref=${encodeURIComponent(options.headBranch)}`,
    );
    if (typeof existingFile?.sha === 'string' && existingFile.sha.length > 0) {
      existingFileSha = existingFile.sha;
    }
  } catch (error) {
    if (!(error instanceof GitHubApiError && error.status === 404)) {
      throw error;
    }
  }

  // 4. Commit updated base64-encoded content via Contents API
  const encodedContent = Buffer.from(options.updatedContent, 'utf8').toString('base64');
  await githubRequest<unknown>(options, `${base}/contents/${encodedTargetFile}`, {
    method: 'PUT',
    body: {
      message: options.commitMessage,
      content: encodedContent,
      branch: options.headBranch,
      ...(existingFileSha !== undefined ? { sha: existingFileSha } : {}),
    },
  });

  // 5. Open pull request
  const pr = await githubRequest<GitHubPullResponse>(options, `${base}/pulls`, {
    method: 'POST',
    body: {
      title: options.title,
      body: options.body,
      head: options.headBranch,
      base: options.baseBranch,
    },
  });

  if (typeof pr?.number !== 'number') {
    throw new Error('GitHub API returned an unexpected pull request response without a number.');
  }

  return {
    pullNumber: pr.number,
    ...(typeof pr.html_url === 'string' ? { htmlUrl: pr.html_url } : {}),
  };
}
