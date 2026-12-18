import { mkdtemp, rm } from 'node:fs/promises';
import { type Server, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRICING_PLANS, createCheckoutSession } from '../billing.js';
import { createDashboardServer, renderDefaultBadgeSvg } from '../server.js';
import { JsonFileDashboardStore, MemoryDashboardStore, seedDemoDashboardData } from '../store.js';

interface RunningServer {
  server: Server;
  baseUrl: string;
}

const activeServers: Server[] = [];
const tempDirs: string[] = [];

async function startTestServer(
  options: Parameters<typeof createDashboardServer>[0] = {},
): Promise<RunningServer> {
  const server = createDashboardServer(options);
  activeServers.push(server);

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Expected TCP address from ephemeral test server.');
  }

  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (!server) continue;
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
    });
  }

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('DashboardStore (Memory & JsonFile)', () => {
  it('seeds two demo repos with 6 historical PR runs each and computes trendDelta', async () => {
    const store = new MemoryDashboardStore();
    await seedDemoDashboardData(store);
    // Calling a second time should be idempotent
    await seedDemoDashboardData(store);

    const repos = await store.listRepos();
    expect(repos).toHaveLength(2);

    const wcRepo = repos.find((repo) => repo.repoId === 'acme/wc-design-system');
    const reactRepo = repos.find((repo) => repo.repoId === 'acme/react-ui');

    expect(wcRepo).toBeDefined();
    expect(wcRepo?.runCount).toBe(6);
    expect(wcRepo?.plan).toBe('team');
    expect(wcRepo?.latestRun?.complianceScore).toBe(98);
    expect(wcRepo?.latestRun?.complianceGrade).toBe('A');
    expect(wcRepo?.trendDelta).toBe(4); // 98 - 94

    expect(reactRepo).toBeDefined();
    expect(reactRepo?.runCount).toBe(6);
    expect(reactRepo?.plan).toBe('free');
    expect(reactRepo?.latestRun?.complianceScore).toBe(95);
    expect(reactRepo?.trendDelta).toBe(4); // 95 - 91

    const wcRuns = await store.getRepoRuns('acme/wc-design-system');
    expect(wcRuns.map((run) => run.complianceScore)).toEqual([62, 71, 84, 78, 94, 98]);
  });

  it('persists runs and plan updates atomically with JsonFileDashboardStore', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ds-linter-dashboard-'));
    tempDirs.push(dir);
    const filePath = join(dir, 'nested', 'store.json');

    const writerStore = new JsonFileDashboardStore(filePath);
    await writerStore.recordRun({
      repoId: 'org/design-system',
      repoName: 'org/design-system',
      framework: 'react',
      branch: 'main',
      prNumber: 12,
      healthScore: 92,
      driftErrors: 0,
      driftWarnings: 1,
      complianceScore: 89,
      passRate: 80,
      scopedComponents: ['Button'],
      models: [],
      topHallucinations: [],
    });
    await writerStore.updateRepoPlan('org/design-system', 'team');

    // Fresh store instance reading from the same persisted JSON file
    const readerStore = new JsonFileDashboardStore(filePath);
    const repos = await readerStore.listRepos();
    expect(repos).toHaveLength(1);
    expect(repos[0]?.repoId).toBe('org/design-system');
    expect(repos[0]?.plan).toBe('team');
    expect(repos[0]?.latestRun?.healthGrade).toBe('A');
    expect(repos[0]?.latestRun?.complianceGrade).toBe('B');
  });
});

describe('Billing & Stripe Checkout', () => {
  it('exports free, team ($99/mo), and enterprise ($499+/mo) pricing tiers', () => {
    expect(PRICING_PLANS.map((p) => p.id)).toEqual(['free', 'team', 'enterprise']);
    const team = PRICING_PLANS.find((p) => p.id === 'team');
    expect(team?.priceMonthlyUsd).toBe(99);
    expect(team?.priceDisplay).toContain('$99/mo');
  });

  it('creates a deterministic mock checkout session when Stripe credentials are omitted', async () => {
    const first = await createCheckoutSession({
      repoId: 'acme/react-ui',
      plan: 'team',
      successUrl: 'http://localhost:4174/?billing=success',
      cancelUrl: 'http://localhost:4174/?billing=cancel',
    });
    const second = await createCheckoutSession({
      repoId: 'acme/react-ui',
      plan: 'team',
      successUrl: 'http://localhost:4174/?billing=success',
      cancelUrl: 'http://localhost:4174/?billing=cancel',
    });

    expect(first.mode).toBe('mock');
    expect(first.sessionId).toMatch(/^cs_test_[a-f0-9]{24}$/);
    expect(first.sessionId).toBe(second.sessionId);
    expect(first.checkoutUrl).toContain('checkout=mock');
    expect(first.checkoutUrl).toContain('plan=team');
    expect(first.checkoutUrl).toContain(encodeURIComponent('acme/react-ui'));
  });

  it('calls Stripe Checkout REST API with form-urlencoded body when key & priceId are provided', async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          id: 'cs_live_abc123',
          url: 'https://checkout.stripe.com/c/pay/cs_live_abc123',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const result = await createCheckoutSession({
      repoId: 'acme/react-ui',
      plan: 'team',
      successUrl: 'https://dash.example.com/success',
      cancelUrl: 'https://dash.example.com/cancel',
      stripeSecretKey: 'sk_test_fake_secret',
      priceId: 'price_team_99',
      fetchImpl: mockFetch,
    });

    expect(result).toEqual({
      mode: 'stripe-live',
      sessionId: 'cs_live_abc123',
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_live_abc123',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer sk_test_fake_secret',
      'Content-Type': 'application/x-www-form-urlencoded',
    });

    const bodyParams = new URLSearchParams(String(init?.body ?? ''));
    expect(bodyParams.get('mode')).toBe('subscription');
    expect(bodyParams.get('line_items[0][price]')).toBe('price_team_99');
    expect(bodyParams.get('line_items[0][quantity]')).toBe('1');
    expect(bodyParams.get('metadata[repoId]')).toBe('acme/react-ui');
    expect(bodyParams.get('metadata[plan]')).toBe('team');
  });
});

describe('Dashboard HTTP Server', () => {
  it('serves /api/health, /api/repos, and URL-encoded /api/repos/:repoId/runs', async () => {
    const store = new MemoryDashboardStore();
    await seedDemoDashboardData(store);
    const { baseUrl } = await startTestServer({ store });

    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ status: 'ok', version: '0.0.1', storage: 'memory' });

    const reposRes = await fetch(`${baseUrl}/api/repos`);
    expect(reposRes.status).toBe(200);
    const reposJson = (await reposRes.json()) as { repos: Array<{ repoId: string }> };
    expect(reposJson.repos.map((r) => r.repoId).sort()).toEqual([
      'acme/react-ui',
      'acme/wc-design-system',
    ]);

    const runsRes = await fetch(`${baseUrl}/api/repos/${encodeURIComponent('acme/react-ui')}/runs`);
    expect(runsRes.status).toBe(200);
    const runsJson = (await runsRes.json()) as {
      repoId: string;
      runs: Array<{ complianceScore?: number }>;
    };
    expect(runsJson.repoId).toBe('acme/react-ui');
    expect(runsJson.runs).toHaveLength(6);
    expect(runsJson.runs[5]?.complianceScore).toBe(95);
  });

  it('ingests ds-lint eval --report-out payloads and enforces Bearer auth when apiToken is set', async () => {
    const store = new MemoryDashboardStore();
    const { baseUrl } = await startTestServer({
      store,
      apiToken: 'super-secret-ci-token',
    });

    const evalReportPayload = {
      schemaVersion: '1.0.0',
      repoId: 'acme/spectrum-wc',
      branch: 'feat/button-v2',
      commitSha: '9f8e7d6',
      prNumber: 204,
      designSystem: {
        name: 'Acme Spectrum WC',
        framework: 'web-components',
      },
      scopedComponents: ['sp-button', 'sp-dialog'],
      drift: {
        healthScore: 91,
        grade: 'A',
        errorCount: 0,
        warningCount: 1,
        estimatedTokens: 1850,
      },
      behavioral: {
        score: 88,
        grade: 'B',
        passRate: 80,
        models: [
          {
            modelId: 'anthropic/claude-sonnet-4',
            provider: 'anthropic',
            model: 'claude-sonnet-4',
            summary: { score: 90, grade: 'A', passRate: 100 },
          },
          {
            modelId: 'openai/gpt-4.1',
            provider: 'openai',
            model: 'gpt-4.1',
            summary: { score: 86, grade: 'B', passRate: 60 },
          },
        ],
        topHallucinations: [
          {
            ruleId: 'behavioral/hallucinated-prop',
            modelId: 'openai/gpt-4.1',
            component: 'sp-button',
            symbol: 'size',
            actual: 'size="lg"',
            expected: ['scale'],
            suggestion: 'Use scale="l" instead of size="lg".',
            occurrences: 2,
            totalTaskRuns: 5,
            sampleMessage: 'Attribute "size" does not exist on <sp-button>.',
          },
        ],
      },
      suggestedPatch: {
        targetFile: 'AGENTS.md',
        action: 'update',
        hasChanges: true,
        guardrailNotes: ['Use scale instead of size'],
        unifiedDiff: '--- a/AGENTS.md\n+++ b/AGENTS.md\n@@ -1 +1 @@\n-size\n+scale',
      },
    };

    // Missing token -> 401
    const unauthRes = await fetch(`${baseUrl}/api/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evalReportPayload),
    });
    expect(unauthRes.status).toBe(401);

    // Wrong token -> 401
    const wrongAuthRes = await fetch(`${baseUrl}/api/runs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-token',
      },
      body: JSON.stringify(evalReportPayload),
    });
    expect(wrongAuthRes.status).toBe(401);

    // Valid Bearer token -> 201
    const okRes = await fetch(`${baseUrl}/api/runs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer super-secret-ci-token',
      },
      body: JSON.stringify(evalReportPayload),
    });
    expect(okRes.status).toBe(201);
    const created = (await okRes.json()) as {
      run: {
        repoId: string;
        healthScore: number;
        complianceScore: number;
        models: Array<{ modelId: string; score: number }>;
        topHallucinations: Array<{ ruleId: string }>;
        suggestedPatchDiff?: string;
      };
    };

    expect(created.run.repoId).toBe('acme/spectrum-wc');
    expect(created.run.healthScore).toBe(91);
    expect(created.run.complianceScore).toBe(88);
    expect(created.run.models).toHaveLength(2);
    expect(created.run.models[0]?.score).toBe(90);
    expect(created.run.topHallucinations[0]?.ruleId).toBe('behavioral/hallucinated-prop');
    expect(created.run.suggestedPatchDiff).toContain('+scale');

    // Persisted & retrievable
    const runs = await store.getRepoRuns('acme/spectrum-wc');
    expect(runs).toHaveLength(1);
  });

  it('serves live SVG badges with image/svg+xml and supports custom renderBadgeSvg override', async () => {
    const store = new MemoryDashboardStore();
    await seedDemoDashboardData(store);

    const { baseUrl } = await startTestServer({ store });
    const badgeRes = await fetch(
      `${baseUrl}/api/badge/${encodeURIComponent('acme/wc-design-system')}.svg`,
    );
    expect(badgeRes.status).toBe(200);
    expect(badgeRes.headers.get('content-type')).toContain('image/svg+xml');
    expect(badgeRes.headers.get('cache-control')).toContain('no-cache');
    const svgText = await badgeRes.text();
    expect(svgText).toContain('<svg');
    expect(svgText).toContain('98/100 (A)');

    // Unknown repo returns 404
    const missingBadgeRes = await fetch(`${baseUrl}/api/badge/nonexistent%2Frepo.svg`);
    expect(missingBadgeRes.status).toBe(404);

    // Custom renderer override
    const customSvg = (score: number, label = 'Custom') =>
      `<svg data-custom="${label}">${score}</svg>`;
    const { baseUrl: customUrl } = await startTestServer({
      store,
      renderBadgeSvg: customSvg,
    });
    const customRes = await fetch(
      `${customUrl}/api/badge/${encodeURIComponent('acme/react-ui')}.svg?label=DS`,
    );
    expect(customRes.status).toBe(200);
    expect(await customRes.text()).toBe('<svg data-custom="DS">95</svg>');

    // Smoke-check fallback helper directly
    expect(renderDefaultBadgeSvg(74)).toContain('74/100 (C)');
  });

  it('handles /api/billing/plans and /api/billing/checkout in both mock and Stripe-live modes', async () => {
    const store = new MemoryDashboardStore();
    await seedDemoDashboardData(store);
    const { baseUrl } = await startTestServer({ store });

    const plansRes = await fetch(`${baseUrl}/api/billing/plans`);
    expect(plansRes.status).toBe(200);
    const plansJson = (await plansRes.json()) as { plans: Array<{ id: string }> };
    expect(plansJson.plans.map((p) => p.id)).toEqual(['free', 'team', 'enterprise']);

    // Mock checkout upgrades repo plan automatically
    const mockCheckoutRes = await fetch(`${baseUrl}/api/billing/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repoId: 'acme/react-ui',
        plan: 'team',
      }),
    });
    expect(mockCheckoutRes.status).toBe(200);
    const mockCheckout = (await mockCheckoutRes.json()) as {
      mode: string;
      sessionId: string;
      checkoutUrl: string;
      planUpdated: boolean;
      repo?: { plan: string };
    };
    expect(mockCheckout.mode).toBe('mock');
    expect(mockCheckout.sessionId).toMatch(/^cs_test_/);
    expect(mockCheckout.planUpdated).toBe(true);
    expect(mockCheckout.repo?.plan).toBe('team');

    // Live Stripe mode with mocked fetch
    const stripeFetch = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          id: 'cs_live_999',
          url: 'https://checkout.stripe.com/pay/cs_live_999',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const { baseUrl: liveUrl } = await startTestServer({
      store,
      stripeSecretKey: 'sk_live_test',
      stripeTeamPriceId: 'price_team_monthly',
      fetchImpl: stripeFetch,
    });

    const liveCheckoutRes = await fetch(`${liveUrl}/api/billing/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repoId: 'acme/wc-design-system',
        plan: 'team',
        successUrl: 'https://app.ds-linter.dev/success',
        cancelUrl: 'https://app.ds-linter.dev/cancel',
      }),
    });
    expect(liveCheckoutRes.status).toBe(200);
    const liveCheckout = (await liveCheckoutRes.json()) as {
      mode: string;
      sessionId: string;
      checkoutUrl: string;
      planUpdated: boolean;
    };
    expect(liveCheckout.mode).toBe('stripe-live');
    expect(liveCheckout.sessionId).toBe('cs_live_999');
    expect(liveCheckout.checkoutUrl).toBe('https://checkout.stripe.com/pay/cs_live_999');
    expect(liveCheckout.planUpdated).toBe(false);
    expect(stripeFetch).toHaveBeenCalledTimes(1);
  });

  it('serves static dashboard UI files and blocks path-traversal attempts', async () => {
    const { baseUrl } = await startTestServer();

    const indexRes = await fetch(`${baseUrl}/`);
    expect(indexRes.status).toBe(200);
    expect(indexRes.headers.get('content-type')).toContain('text/html');
    const html = await indexRes.text();
    expect(html).toContain('ds-linter — Agent-Readiness Dashboard');
    expect(html).toContain('trendline-svg');

    const cssRes = await fetch(`${baseUrl}/styles.css`);
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers.get('content-type')).toContain('text/css');

    const jsRes = await fetch(`${baseUrl}/dashboard.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('content-type')).toContain('text/javascript');

    // Raw path traversal attempts (using node:http options object to avoid client-side URL normalization) -> 403 Forbidden
    const parsedUrl = new URL(baseUrl);
    const rawTraversalStatus = await new Promise<number>((resolveStatus, rejectStatus) => {
      const req = httpRequest(
        {
          hostname: parsedUrl.hostname,
          port: Number(parsedUrl.port),
          path: '/%2e%2e/package.json',
          method: 'GET',
        },
        (res) => {
          res.resume();
          resolveStatus(res.statusCode ?? 0);
        },
      );
      req.on('error', rejectStatus);
      req.end();
    });
    expect(rawTraversalStatus).toBe(403);

    const dotDotTraversalStatus = await new Promise<number>((resolveStatus, rejectStatus) => {
      const req = httpRequest(
        {
          hostname: parsedUrl.hostname,
          port: Number(parsedUrl.port),
          path: '/../package.json',
          method: 'GET',
        },
        (res) => {
          res.resume();
          resolveStatus(res.statusCode ?? 0);
        },
      );
      req.on('error', rejectStatus);
      req.end();
    });
    expect(dotDotTraversalStatus).toBe(403);
  });
});
