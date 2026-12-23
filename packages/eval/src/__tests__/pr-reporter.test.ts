import type { Diagnostic } from '@ds-linter/core';
import { describe, expect, it } from 'vitest';
import {
  GitHubApiError,
  PR_COMMENT_MARKER,
  type PrCommentReportInput,
  createRemediationPr,
  listPrChangedFiles,
  parseGitHubRepository,
  renderPrCommentMarkdown,
  upsertPrComment,
} from '../reporters/index.js';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeDriftDiagnostics(count: number): Diagnostic[] {
  return Array.from({ length: count }, (_, idx) => ({
    ruleId: 'drift/hallucination-trap',
    severity: idx === 0 ? 'error' : 'warning',
    component: `Component${idx + 1}`,
    symbol: `oldProp${idx + 1}`,
    message: `Documented prop "oldProp${idx + 1}" does not exist on Component${idx + 1}.`,
    suggestion: `Remove oldProp${idx + 1} from AGENTS.md.`,
    location: { file: 'AGENTS.md', line: 10 + idx },
  }));
}

describe('renderPrCommentMarkdown', () => {
  it('renders a clean passing report with sticky marker and no baseline delta', () => {
    const input: PrCommentReportInput = {
      designSystemName: 'Spectrum Web Components',
      framework: 'web-components',
      scopedComponents: ['sp-button', 'sp-dialog'],
      drift: {
        healthScore: 100,
        grade: 'A',
        errorCount: 0,
        warningCount: 0,
        estimatedTokens: 1450,
        softLimit: 4000,
        diagnostics: [],
      },
      behavioral: {
        score: 94,
        grade: 'A',
        passRate: 100,
        regressed: false,
        cacheHits: 4,
        cacheMisses: 1,
        models: [
          {
            modelId: 'claude-3-7-sonnet',
            provider: 'anthropic',
            model: 'claude-3-7-sonnet-20250219',
            score: 94,
            grade: 'A',
            passRate: 100,
          },
        ],
        topHallucinations: [],
      },
    };

    const md = renderPrCommentMarkdown(input);

    expect(md.startsWith(`${PR_COMMENT_MARKER}\n`)).toBe(true);
    expect(md).toContain('DS-Linter Agent-Readiness Report — Passed');
    expect(md).toContain('`0 errors, 0 warnings` · Context Health **100/100 (A)**');
    expect(md).toContain('**94/100 (A)**');
    expect(md).toContain('Cache: `4 hits / 1 misses`');
    expect(md).toContain('`sp-button`, `sp-dialog`');
    expect(md).toContain('### Model-by-Model Breakdown');
    expect(md).toContain('| `claude-3-7-sonnet` | `anthropic` | **94/100 (A)** | — | `100%` |');
    expect(md).toContain('Stateless run (no baseline stored)');
    expect(md).toContain('Connect ds-linter Cloud');
    expect(md).not.toContain('### Top Hallucinations Detected');
    expect(md).not.toContain('### Static Drift Diagnostics');
    expect(md).not.toContain('Suggested `AGENTS.md` Patch');

    const connectedMd = renderPrCommentMarkdown({
      ...input,
      dashboardUrl: 'https://dashboard.acme.dev/api/runs',
    });
    expect(connectedMd).toContain(
      '<a href="https://dashboard.acme.dev">View score history &amp; Mistake Radar →</a>',
    );
    expect(connectedMd).not.toContain('Stateless run (no baseline stored)');
  });

  it('renders a static drift blocking failure with inline diagnostics (<= 5) and collapsible diagnostics (> 5)', () => {
    const inlineInput: PrCommentReportInput = {
      designSystemName: 'Primer React',
      framework: 'react',
      scopedComponents: ['Button'],
      drift: {
        healthScore: 62,
        grade: 'D',
        errorCount: 1,
        warningCount: 1,
        estimatedTokens: 3200,
        softLimit: 4000,
        diagnostics: makeDriftDiagnostics(2),
      },
      failOnDrift: true,
    };

    const inlineMd = renderPrCommentMarkdown(inlineInput);
    expect(inlineMd).toContain('Static Drift Blocking Failure');
    expect(inlineMd).toContain('| **Static Drift** | ❌ Fail |');
    expect(inlineMd).toContain('| **Behavioral Compliance** | ⏭️ Skipped |');
    expect(inlineMd).toContain('### Static Drift Diagnostics');
    expect(inlineMd).toContain('`AGENTS.md:10`');
    expect(inlineMd).not.toContain('View all 2 static drift diagnostics');

    const collapsibleInput: PrCommentReportInput = {
      ...inlineInput,
      drift: {
        ...inlineInput.drift,
        errorCount: 1,
        warningCount: 5,
        diagnostics: makeDriftDiagnostics(6),
      },
    };

    const collapsibleMd = renderPrCommentMarkdown(collapsibleInput);
    expect(collapsibleMd).toContain(
      '<summary>View all 6 static drift diagnostics (1 error, 5 warnings)</summary>',
    );
  });

  it('renders behavioral regression (96% -> 72%) with hallucinations and collapsible AGENTS.md patch', () => {
    const input: PrCommentReportInput = {
      designSystemName: 'Spectrum Web Components',
      framework: 'web-components',
      scopedComponents: ['sp-button'],
      drift: {
        healthScore: 100,
        grade: 'A',
        errorCount: 0,
        warningCount: 0,
        estimatedTokens: 1800,
        softLimit: 4000,
        diagnostics: [],
      },
      behavioral: {
        score: 72,
        grade: 'C',
        passRate: 60,
        baselineScore: 96,
        scoreDelta: -24,
        regressed: true,
        cacheHits: 1,
        cacheMisses: 4,
        models: [
          {
            modelId: 'claude-3-7-sonnet',
            provider: 'anthropic',
            model: 'claude-3-7-sonnet-20250219',
            score: 72,
            grade: 'C',
            passRate: 60,
            baselineScore: 96,
            scoreDelta: -24,
          },
          {
            modelId: 'gemini-2.5-pro',
            provider: 'google',
            model: 'gemini-2.5-pro',
            score: 88,
            grade: 'B',
            passRate: 80,
            baselineScore: 95,
          },
        ],
        topHallucinations: [
          {
            ruleId: 'behavioral/hallucinated-prop',
            modelId: 'claude-3-7-sonnet',
            component: 'sp-button',
            symbol: 'size',
            actual: 'size="lg"',
            expected: ['scale="l"'],
            suggestion: 'Document that <sp-button> uses `scale` ("s" | "m" | "l"), not `size`.',
            occurrences: 3,
            totalTaskRuns: 5,
            sampleMessage: 'Prop "size" does not exist on <sp-button>.',
          },
        ],
      },
      suggestedPatch: {
        targetFile: 'AGENTS.md',
        hasChanges: true,
        guardrailNotes: [
          'Added explicit note: use `scale="s" | "m" | "l"` instead of `size` on `<sp-button>`.',
        ],
        unifiedDiff: [
          '--- a/AGENTS.md',
          '+++ b/AGENTS.md',
          '@@ -12,3 +12,6 @@',
          ' ### `<sp-button>`',
          '+```html',
          '+<sp-button scale="l">Save</sp-button>',
          '+```',
        ].join('\n'),
      },
      failOnDrift: true,
      failOnRegression: false,
    };

    const md = renderPrCommentMarkdown(input);

    expect(md).toContain(PR_COMMENT_MARKER);
    expect(md).toContain('Behavioral Regression Advisory Warning');
    expect(md).toContain('`96% -> 72% (-24 pts)`');
    expect(md).toContain('`95% -> 88% (-7 pts)`');
    expect(md).toContain('### Top Hallucinations Detected');
    expect(md).toContain(
      '`claude-3-7-sonnet` hallucinated `size="lg"` instead of `scale="l"` on `<sp-button>` **(3/5 runs)**',
    );
    expect(md).toContain('<details>');
    expect(md).toContain('<summary>Suggested `AGENTS.md` Patch</summary>');
    expect(md).toContain('````diff');
    expect(md).toContain('+<sp-button scale="l">Save</sp-button>');
    expect(md).toContain('npx ds-lint compile');

    // Verify blocking headline when failOnRegression is enabled
    const blockingMd = renderPrCommentMarkdown({ ...input, failOnRegression: true });
    expect(blockingMd).toContain('Behavioral Regression Blocking Failure');
    expect(blockingMd).toContain('| **Behavioral Compliance** | ❌ Regressed |');
  });
});

describe('parseGitHubRepository', () => {
  it('parses valid owner/repo slugs', () => {
    expect(parseGitHubRepository('ds-linter/design-system')).toEqual({
      owner: 'ds-linter',
      repo: 'design-system',
    });
    expect(parseGitHubRepository('  acme_org/ui.kit-v2  ')).toEqual({
      owner: 'acme_org',
      repo: 'ui.kit-v2',
    });
  });

  it('throws clear errors on invalid repository slugs', () => {
    for (const invalid of ['', 'just-owner', 'a/b/c', '/repo', 'owner/', '../repo', 'a b/c']) {
      expect(() => parseGitHubRepository(invalid)).toThrow(/Invalid GitHub repository/);
    }
  });
});

describe('GitHub REST API client', () => {
  it('lists PR changed files across multiple paginated responses', async () => {
    const requestedUrls: string[] = [];
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      filename: `packages/ui/src/Component${i + 1}.tsx`,
    }));
    const page2 = [{ filename: 'AGENTS.md' }, { filename: 'tokens/colors.json' }];

    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      const page = new URL(url).searchParams.get('page');
      if (page === '1') return jsonResponse(page1);
      if (page === '2') return jsonResponse(page2);
      return jsonResponse([]);
    };

    const files = await listPrChangedFiles({
      token: 'ghp_test_token',
      owner: 'acme',
      repo: 'ds',
      pullNumber: 42,
      fetchImpl,
    });

    expect(requestedUrls).toHaveLength(2);
    expect(requestedUrls[0]).toContain('/repos/acme/ds/pulls/42/files?per_page=100&page=1');
    expect(requestedUrls[1]).toContain('/repos/acme/ds/pulls/42/files?per_page=100&page=2');
    expect(files).toHaveLength(102);
    expect(files[0]).toBe('packages/ui/src/Component1.tsx');
    expect(files[100]).toBe('AGENTS.md');
    expect(files[101]).toBe('tokens/colors.json');
  });

  it('creates a new PR comment when no existing sticky marker comment is found', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : undefined;
      calls.push({ url, method, ...(body !== undefined ? { body } : {}) });

      if (method === 'GET' && url.includes('/issues/15/comments')) {
        return jsonResponse([{ id: 101, body: 'Looks good to me!' }]);
      }
      if (method === 'POST' && url.includes('/issues/15/comments')) {
        return jsonResponse(
          {
            id: 202,
            html_url: 'https://github.com/acme/ds/pull/15#issuecomment-202',
          },
          201,
        );
      }
      return jsonResponse({ message: 'Not Found' }, 404);
    };

    const reportBody = `${PR_COMMENT_MARKER}\n## Report`;
    const result = await upsertPrComment({
      token: 'ghp_test_token',
      owner: 'acme',
      repo: 'ds',
      pullNumber: 15,
      body: reportBody,
      fetchImpl,
    });

    expect(result).toEqual({
      action: 'created',
      commentId: 202,
      htmlUrl: 'https://github.com/acme/ds/pull/15#issuecomment-202',
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]?.method).toBe('POST');
    expect(JSON.parse(calls[1]?.body ?? '{}')).toEqual({ body: reportBody });
  });

  it('updates an existing sticky PR comment via PATCH when marker is found', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : undefined;
      calls.push({ url, method, ...(body !== undefined ? { body } : {}) });

      if (method === 'GET' && url.includes('/issues/15/comments')) {
        return jsonResponse([
          { id: 101, body: 'Human review comment' },
          { id: 555, body: `${PR_COMMENT_MARKER}\nOld report` },
        ]);
      }
      if (method === 'PATCH' && url.includes('/issues/comments/555')) {
        return jsonResponse({
          id: 555,
          html_url: 'https://github.com/acme/ds/pull/15#issuecomment-555',
        });
      }
      return jsonResponse({ message: 'Not Found' }, 404);
    };

    const updatedBody = `${PR_COMMENT_MARKER}\n## Updated Report`;
    const result = await upsertPrComment({
      token: 'ghp_test_token',
      owner: 'acme',
      repo: 'ds',
      pullNumber: 15,
      body: updatedBody,
      fetchImpl,
    });

    expect(result).toEqual({
      action: 'updated',
      commentId: 555,
      htmlUrl: 'https://github.com/acme/ds/pull/15#issuecomment-555',
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]?.method).toBe('PATCH');
    expect(calls[1]?.url).toContain('/repos/acme/ds/issues/comments/555');
    expect(JSON.parse(calls[1]?.body ?? '{}')).toEqual({ body: updatedBody });
  });

  it('creates a remediation PR updating an existing file with base64 content and file SHA', async () => {
    const calls: Array<{ url: string; method: string; payload?: Record<string, unknown> }> = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const payload =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined;
      calls.push({ url, method, ...(payload ? { payload } : {}) });

      if (method === 'GET' && url.includes('/git/ref/heads/main')) {
        return jsonResponse({ object: { sha: 'base-sha-123' } });
      }
      if (method === 'POST' && url.endsWith('/git/refs')) {
        return jsonResponse({ ref: 'refs/heads/ds-lint/fix-agents-md' }, 201);
      }
      if (method === 'GET' && url.includes('/contents/AGENTS.md')) {
        return jsonResponse({ sha: 'existing-file-sha-999' });
      }
      if (method === 'PUT' && url.includes('/contents/AGENTS.md')) {
        return jsonResponse({ content: { sha: 'new-file-sha-000' } });
      }
      if (method === 'POST' && url.endsWith('/pulls')) {
        return jsonResponse(
          {
            number: 88,
            html_url: 'https://github.com/acme/ds/pull/88',
          },
          201,
        );
      }
      return jsonResponse({ message: 'Unexpected call' }, 500);
    };

    const updatedContent = '# AGENTS.md\nUse `scale="l"` on `<sp-button>`.\n';
    const pr = await createRemediationPr({
      token: 'ghp_test_token',
      owner: 'acme',
      repo: 'ds',
      baseBranch: 'main',
      headBranch: 'ds-lint/fix-agents-md',
      targetFilePath: 'AGENTS.md',
      updatedContent,
      commitMessage: 'docs(agents): clarify sp-button scale prop',
      title: 'docs: sync AGENTS.md with ComponentContract',
      body: 'Automated remediation PR from ds-linter.',
      fetchImpl,
    });

    expect(pr).toEqual({
      pullNumber: 88,
      htmlUrl: 'https://github.com/acme/ds/pull/88',
    });
    expect(calls).toHaveLength(5);
    expect(calls[1]?.payload).toEqual({
      ref: 'refs/heads/ds-lint/fix-agents-md',
      sha: 'base-sha-123',
    });
    expect(calls[3]?.method).toBe('PUT');
    expect(calls[3]?.payload).toEqual({
      message: 'docs(agents): clarify sp-button scale prop',
      content: Buffer.from(updatedContent, 'utf8').toString('base64'),
      branch: 'ds-lint/fix-agents-md',
      sha: 'existing-file-sha-999',
    });
    expect(calls[4]?.payload).toEqual({
      title: 'docs: sync AGENTS.md with ComponentContract',
      body: 'Automated remediation PR from ds-linter.',
      head: 'ds-lint/fix-agents-md',
      base: 'main',
    });
  });

  it('creates a remediation PR for a brand-new file when GET contents returns 404', async () => {
    let putPayload: Record<string, unknown> | undefined;

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/git/ref/heads/main')) {
        return jsonResponse({ object: { sha: 'base-sha-456' } });
      }
      if (method === 'POST' && url.endsWith('/git/refs')) {
        return jsonResponse({ ref: 'refs/heads/ds-lint/add-agents-md' }, 201);
      }
      if (method === 'GET' && url.includes('/contents/docs/AGENTS.md')) {
        return jsonResponse({ message: 'Not Found' }, 404);
      }
      if (method === 'PUT' && url.includes('/contents/docs/AGENTS.md')) {
        putPayload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse({ content: { sha: 'created-sha' } }, 201);
      }
      if (method === 'POST' && url.endsWith('/pulls')) {
        return jsonResponse({ number: 89, html_url: 'https://github.com/acme/ds/pull/89' }, 201);
      }
      return jsonResponse({ message: 'Unexpected call' }, 500);
    };

    const pr = await createRemediationPr({
      token: 'ghp_test_token',
      owner: 'acme',
      repo: 'ds',
      baseBranch: 'main',
      headBranch: 'ds-lint/add-agents-md',
      targetFilePath: 'docs/AGENTS.md',
      updatedContent: '# New AGENTS.md\n',
      commitMessage: 'docs: add AGENTS.md',
      title: 'docs: add AGENTS.md',
      body: 'Adds compiled agent instructions.',
      fetchImpl,
    });

    expect(pr.pullNumber).toBe(89);
    expect(putPayload).toBeDefined();
    expect(putPayload?.sha).toBeUndefined();
    expect(putPayload?.branch).toBe('ds-lint/add-agents-md');
  });

  it('throws GitHubApiError with HTTP status details when API returns an error', async () => {
    const fetchImpl: typeof fetch = async () => jsonResponse({ message: 'Bad credentials' }, 401);

    await expect(
      listPrChangedFiles({
        token: 'bad_token',
        owner: 'acme',
        repo: 'ds',
        pullNumber: 1,
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      name: 'GitHubApiError',
      status: 401,
    });

    try {
      await listPrChangedFiles({
        token: 'bad_token',
        owner: 'acme',
        repo: 'ds',
        pullNumber: 1,
        fetchImpl,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(GitHubApiError);
    }
  });
});
