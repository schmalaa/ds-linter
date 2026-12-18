import { timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ScoreGrade, renderAgentReadinessBadgeSvg, scoreToGrade } from '@ds-linter/core';
import { PRICING_PLANS, createCheckoutSession } from './billing.js';
import {
  type DashboardHallucination,
  type DashboardModelScore,
  type DashboardRunInput,
  type DashboardStore,
  MemoryDashboardStore,
} from './store.js';

export const DASHBOARD_API_VERSION = '0.0.1' as const;

export interface DashboardServerOptions {
  store?: DashboardStore;
  storageBackend?: 'postgres' | 'file' | 'memory';
  apiToken?: string;
  stripeSecretKey?: string;
  stripeTeamPriceId?: string;
  stripeEnterprisePriceId?: string;
  renderBadgeSvg?: (score: number, label?: string) => string;
  publicDir?: string;
  fetchImpl?: typeof fetch;
}

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScoreGrade(value: unknown): value is ScoreGrade {
  return value === 'A' || value === 'B' || value === 'C' || value === 'D' || value === 'F';
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Clean built-in fallback SVG badge renderer used when no custom `renderBadgeSvg`
 * implementation is injected into `createDashboardServer`.
 */
export function renderDefaultBadgeSvg(score: number, label = 'Agent-Ready'): string {
  const safeScore = Number.isFinite(score) ? Math.round(Math.min(100, Math.max(0, score))) : 0;
  const grade = scoreToGrade(safeScore);
  const valueText = `${safeScore}/100 (${grade})`;

  let badgeColor = '#f43f5e';
  if (safeScore >= 90) {
    badgeColor = '#10b981';
  } else if (safeScore >= 80) {
    badgeColor = '#0ea5e9';
  } else if (safeScore >= 70) {
    badgeColor = '#f59e0b';
  }

  const cleanLabel = label.trim() || 'Agent-Ready';
  const leftWidth = Math.max(76, cleanLabel.length * 7 + 18);
  const rightWidth = Math.max(74, valueText.length * 7 + 16);
  const totalWidth = leftWidth + rightWidth;
  const leftX = Math.round(leftWidth / 2);
  const rightX = Math.round(leftWidth + rightWidth / 2);

  const escapedLabel = escapeXml(cleanLabel);
  const escapedValue = escapeXml(valueText);
  const ariaLabel = `${escapedLabel}: ${escapedValue}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${ariaLabel}">`,
    `  <title>${ariaLabel}</title>`,
    '  <linearGradient id="ds-badge-grad" x2="0" y2="100%">',
    '    <stop offset="0" stop-color="#ffffff" stop-opacity=".12"/>',
    '    <stop offset="1" stop-opacity=".12"/>',
    '  </linearGradient>',
    '  <clipPath id="ds-badge-clip">',
    `    <rect width="${totalWidth}" height="20" rx="4" fill="#ffffff"/>`,
    '  </clipPath>',
    '  <g clip-path="url(#ds-badge-clip)">',
    `    <rect width="${leftWidth}" height="20" fill="#1e2636"/>`,
    `    <rect x="${leftWidth}" width="${rightWidth}" height="20" fill="${badgeColor}"/>`,
    `    <rect width="${totalWidth}" height="20" fill="url(#ds-badge-grad)"/>`,
    '  </g>',
    '  <g fill="#f8fafc" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">',
    `    <text x="${leftX}" y="14" fill="#090b10" fill-opacity=".35">${escapedLabel}</text>`,
    `    <text x="${leftX}" y="13">${escapedLabel}</text>`,
    `    <text x="${rightX}" y="14" fill="#090b10" fill-opacity=".35" font-weight="600">${escapedValue}</text>`,
    `    <text x="${rightX}" y="13" font-weight="600">${escapedValue}</text>`,
    '  </g>',
    '</svg>',
  ].join('\n');
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = Buffer.from(`${JSON.stringify(payload)}\n`, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.byteLength,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res: ServerResponse, statusCode: number, text: string): void {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.byteLength,
  });
  res.end(body);
}

function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader) {
    return false;
  }
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) {
    return false;
  }
  const provided = Buffer.from(authHeader.slice(prefix.length), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (provided.byteLength !== expected.byteLength) {
    return false;
  }
  return timingSafeEqual(provided, expected);
}

async function readJsonBody(
  req: IncomingMessage,
): Promise<{ ok: true; value: unknown } | { ok: false; statusCode: number; error: string }> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        error: `Request body exceeds maximum size of ${MAX_BODY_BYTES} bytes.`,
      };
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (raw.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Request body must be a non-empty JSON object.',
    };
  }

  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, statusCode: 400, error: 'Malformed JSON request body.' };
  }
}

function slugifyRepoId(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9/_-]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  return cleaned || 'design-system';
}

function parseModelScores(raw: unknown): DashboardModelScore[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const result: DashboardModelScore[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      continue;
    }
    const modelId = typeof item.modelId === 'string' ? item.modelId.trim() : '';
    const provider = typeof item.provider === 'string' ? item.provider.trim() : '';
    const model = typeof item.model === 'string' ? item.model.trim() : '';
    if (!modelId || !provider || !model) {
      continue;
    }

    // Supports both flat DashboardModelScore and ds-lint eval's nested ModelEvalSummary ({ summary: { score, grade, passRate } })
    const summaryObj = isRecord(item.summary) ? item.summary : undefined;
    const rawScore =
      typeof item.score === 'number'
        ? item.score
        : summaryObj && typeof summaryObj.score === 'number'
          ? summaryObj.score
          : undefined;
    if (rawScore === undefined || !Number.isFinite(rawScore)) {
      continue;
    }

    const rawPassRate =
      typeof item.passRate === 'number'
        ? item.passRate
        : summaryObj && typeof summaryObj.passRate === 'number'
          ? summaryObj.passRate
          : rawScore;

    const rawGrade = isScoreGrade(item.grade)
      ? item.grade
      : summaryObj && isScoreGrade(summaryObj.grade)
        ? summaryObj.grade
        : scoreToGrade(rawScore);

    result.push({
      modelId,
      provider,
      model,
      score: rawScore,
      grade: rawGrade,
      passRate: Number.isFinite(rawPassRate) ? rawPassRate : rawScore,
    });
  }

  return result;
}

function parseHallucinations(raw: unknown): DashboardHallucination[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const result: DashboardHallucination[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      continue;
    }
    if (
      typeof item.ruleId !== 'string' ||
      typeof item.modelId !== 'string' ||
      typeof item.occurrences !== 'number' ||
      typeof item.totalTaskRuns !== 'number' ||
      typeof item.sampleMessage !== 'string'
    ) {
      continue;
    }

    result.push({
      ruleId: item.ruleId,
      modelId: item.modelId,
      ...(typeof item.component === 'string' ? { component: item.component } : {}),
      ...(typeof item.symbol === 'string' ? { symbol: item.symbol } : {}),
      ...(typeof item.actual === 'string' ? { actual: item.actual } : {}),
      ...(Array.isArray(item.expected)
        ? { expected: item.expected.filter((entry): entry is string => typeof entry === 'string') }
        : {}),
      ...(typeof item.suggestion === 'string' ? { suggestion: item.suggestion } : {}),
      occurrences: Math.max(0, Math.floor(item.occurrences)),
      totalTaskRuns: Math.max(0, Math.floor(item.totalTaskRuns)),
      sampleMessage: item.sampleMessage,
    });
  }

  return result;
}

function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
}

/**
 * Normalizes and validates both direct `DashboardRunInput` payloads AND the exact JSON
 * report format emitted by `ds-lint eval --report-out`.
 */
export function parseDashboardRunPayload(
  body: unknown,
): { ok: true; value: DashboardRunInput } | { ok: false; error: string } {
  if (!isRecord(body)) {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }

  // Detect `ds-lint eval --report-out` payload shape (`drift` + `designSystem`)
  const isEvalReport = isRecord(body.drift) && isRecord(body.designSystem);

  if (isEvalReport) {
    const ds = body.designSystem as Record<string, unknown>;
    const drift = body.drift as Record<string, unknown>;
    const behavioral = isRecord(body.behavioral) ? body.behavioral : undefined;
    const suggestedPatch = isRecord(body.suggestedPatch) ? body.suggestedPatch : undefined;

    const dsName = typeof ds.name === 'string' ? ds.name.trim() : '';
    const repoName =
      typeof body.repoName === 'string' && body.repoName.trim().length > 0
        ? body.repoName.trim()
        : dsName;
    const repoId =
      typeof body.repoId === 'string' && body.repoId.trim().length > 0
        ? body.repoId.trim()
        : slugifyRepoId(repoName);

    if (!repoId || !repoName) {
      return {
        ok: false,
        error: 'Eval report payload must include designSystem.name or repoId/repoName.',
      };
    }

    if (typeof drift.healthScore !== 'number' || !Number.isFinite(drift.healthScore)) {
      return {
        ok: false,
        error: 'Eval report payload must include a numeric drift.healthScore.',
      };
    }

    const framework =
      typeof ds.framework === 'string' && ds.framework.trim().length > 0
        ? ds.framework.trim()
        : 'mixed';
    const branch =
      typeof body.branch === 'string' && body.branch.trim().length > 0
        ? body.branch.trim()
        : 'main';

    const complianceScore =
      behavioral && typeof behavioral.score === 'number' && Number.isFinite(behavioral.score)
        ? behavioral.score
        : undefined;
    const complianceGrade =
      behavioral && isScoreGrade(behavioral.grade) ? behavioral.grade : undefined;
    const passRate =
      behavioral && typeof behavioral.passRate === 'number' && Number.isFinite(behavioral.passRate)
        ? behavioral.passRate
        : undefined;

    const unifiedDiff =
      suggestedPatch &&
      typeof suggestedPatch.unifiedDiff === 'string' &&
      suggestedPatch.unifiedDiff.trim().length > 0
        ? suggestedPatch.unifiedDiff
        : undefined;

    return {
      ok: true,
      value: {
        ...(typeof body.id === 'string' ? { id: body.id } : {}),
        repoId,
        repoName,
        framework,
        branch,
        ...(typeof body.commitSha === 'string' ? { commitSha: body.commitSha } : {}),
        ...(typeof body.prNumber === 'number' && Number.isInteger(body.prNumber)
          ? { prNumber: body.prNumber }
          : {}),
        ...(typeof body.recordedAt === 'string' ? { recordedAt: body.recordedAt } : {}),
        healthScore: drift.healthScore,
        ...(isScoreGrade(drift.grade) ? { healthGrade: drift.grade } : {}),
        driftErrors: typeof drift.errorCount === 'number' ? drift.errorCount : 0,
        driftWarnings: typeof drift.warningCount === 'number' ? drift.warningCount : 0,
        ...(complianceScore !== undefined ? { complianceScore } : {}),
        ...(complianceGrade !== undefined ? { complianceGrade } : {}),
        ...(passRate !== undefined ? { passRate } : {}),
        scopedComponents: parseStringArray(body.scopedComponents),
        models: behavioral ? parseModelScores(behavioral.models) : [],
        topHallucinations: behavioral ? parseHallucinations(behavioral.topHallucinations) : [],
        ...(unifiedDiff !== undefined ? { suggestedPatchDiff: unifiedDiff } : {}),
      },
    };
  }

  // Direct DashboardRunInput payload
  const repoId = typeof body.repoId === 'string' ? body.repoId.trim() : '';
  if (!repoId) {
    return { ok: false, error: 'Field "repoId" must be a non-empty string.' };
  }

  const repoName =
    typeof body.repoName === 'string' && body.repoName.trim().length > 0
      ? body.repoName.trim()
      : repoId;

  if (typeof body.healthScore !== 'number' || !Number.isFinite(body.healthScore)) {
    return { ok: false, error: 'Field "healthScore" must be a finite number (0-100).' };
  }

  const framework =
    typeof body.framework === 'string' && body.framework.trim().length > 0
      ? body.framework.trim()
      : 'mixed';
  const branch =
    typeof body.branch === 'string' && body.branch.trim().length > 0 ? body.branch.trim() : 'main';

  const complianceScore =
    typeof body.complianceScore === 'number' && Number.isFinite(body.complianceScore)
      ? body.complianceScore
      : undefined;
  const passRate =
    typeof body.passRate === 'number' && Number.isFinite(body.passRate) ? body.passRate : undefined;

  return {
    ok: true,
    value: {
      ...(typeof body.id === 'string' ? { id: body.id } : {}),
      repoId,
      repoName,
      framework,
      branch,
      ...(typeof body.commitSha === 'string' ? { commitSha: body.commitSha } : {}),
      ...(typeof body.prNumber === 'number' && Number.isInteger(body.prNumber)
        ? { prNumber: body.prNumber }
        : {}),
      ...(typeof body.recordedAt === 'string' ? { recordedAt: body.recordedAt } : {}),
      healthScore: body.healthScore,
      ...(isScoreGrade(body.healthGrade) ? { healthGrade: body.healthGrade } : {}),
      driftErrors: typeof body.driftErrors === 'number' ? body.driftErrors : 0,
      driftWarnings: typeof body.driftWarnings === 'number' ? body.driftWarnings : 0,
      ...(complianceScore !== undefined ? { complianceScore } : {}),
      ...(isScoreGrade(body.complianceGrade) ? { complianceGrade: body.complianceGrade } : {}),
      ...(passRate !== undefined ? { passRate } : {}),
      scopedComponents: parseStringArray(body.scopedComponents),
      models: parseModelScores(body.models),
      topHallucinations: parseHallucinations(body.topHallucinations),
      ...(typeof body.suggestedPatchDiff === 'string'
        ? { suggestedPatchDiff: body.suggestedPatchDiff }
        : {}),
    },
  };
}

function resolveSafeStaticPath(
  publicDir: string,
  rawUrlPath: string,
): { ok: true; filePath: string } | { ok: false; statusCode: number } {
  const pathOnly = rawUrlPath.split('?')[0] ?? '/';
  if (pathOnly.includes('\0')) {
    return { ok: false, statusCode: 403 };
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathOnly);
  } catch {
    return { ok: false, statusCode: 400 };
  }

  if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
    return { ok: false, statusCode: 403 };
  }

  const segments = decodedPath.split('/');
  if (segments.some((segment) => segment === '..')) {
    return { ok: false, statusCode: 403 };
  }

  const resolvedRoot = resolve(publicDir);
  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const fullPath = resolve(resolvedRoot, relativePath);
  const rootPrefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;

  if (fullPath !== resolvedRoot && !fullPath.startsWith(rootPrefix)) {
    return { ok: false, statusCode: 403 };
  }

  return { ok: true, filePath: fullPath };
}

function decodeRouteParam(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw).trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * Creates a reusable Node `(req, res)` request listener serving the Agent-Readiness REST API,
 * SVG badge generator, Stripe Checkout integration, and static dashboard UI.
 * Used both by `createDashboardServer` (local HTTP server) and Vercel Serverless Functions.
 */
export function createDashboardRequestListener(
  options: DashboardServerOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const store: DashboardStore = options.store ?? new MemoryDashboardStore();
  const renderBadgeSvg =
    options.renderBadgeSvg ??
    ((score: number, label?: string) =>
      renderAgentReadinessBadgeSvg({
        score,
        ...(label !== undefined ? { label } : {}),
      }));
  const publicDir = options.publicDir ?? fileURLToPath(new URL('../public', import.meta.url));
  const apiToken = options.apiToken?.trim() || undefined;
  const storageBackend = options.storageBackend ?? 'memory';

  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const method = (req.method ?? 'GET').toUpperCase();
      const rawUrl = req.url ?? '/';
      const host = req.headers.host ?? '127.0.0.1';
      const parsedUrl = new URL(rawUrl, `http://${host}`);
      const pathname = parsedUrl.pathname;

      // 1. Health endpoint
      if (pathname === '/api/health') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        sendJson(res, 200, {
          status: 'ok',
          version: DASHBOARD_API_VERSION,
          storage: storageBackend,
        });
        return;
      }

      // 2. Repository list
      if (pathname === '/api/repos') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        const repos = await store.listRepos();
        sendJson(res, 200, { repos });
        return;
      }

      // 3. Repository run history: GET /api/repos/:repoId/runs
      const repoRunsMatch = /^\/api\/repos\/(.+)\/runs$/.exec(pathname);
      if (repoRunsMatch?.[1]) {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        const repoId = decodeRouteParam(repoRunsMatch[1]);
        if (!repoId) {
          sendJson(res, 400, { error: 'Invalid repository identifier.' });
          return;
        }
        const runs = await store.getRepoRuns(repoId);
        sendJson(res, 200, { repoId, runs });
        return;
      }

      // 4. Ingest run payload: POST /api/runs
      if (pathname === '/api/runs') {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        if (apiToken && !verifyBearerToken(req.headers.authorization, apiToken)) {
          sendJson(res, 401, { error: 'Unauthorized: valid Bearer token required.' });
          return;
        }
        const bodyResult = await readJsonBody(req);
        if (!bodyResult.ok) {
          sendJson(res, bodyResult.statusCode, { error: bodyResult.error });
          return;
        }
        const parsedPayload = parseDashboardRunPayload(bodyResult.value);
        if (!parsedPayload.ok) {
          sendJson(res, 400, { error: parsedPayload.error });
          return;
        }
        const run = await store.recordRun(parsedPayload.value);
        sendJson(res, 201, { run });
        return;
      }

      // 5. Dynamic README SVG badge: GET /api/badge/:repoId.svg
      const badgeMatch = /^\/api\/badge\/(.+)\.svg$/.exec(pathname);
      if (badgeMatch?.[1]) {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        const repoId = decodeRouteParam(badgeMatch[1]);
        if (!repoId) {
          sendJson(res, 400, { error: 'Invalid repository identifier.' });
          return;
        }
        const runs = await store.getRepoRuns(repoId);
        const latestRun = runs.length > 0 ? runs[runs.length - 1] : undefined;
        if (!latestRun) {
          sendJson(res, 404, { error: `No evaluation runs found for repository "${repoId}".` });
          return;
        }
        const score = latestRun.complianceScore ?? latestRun.healthScore;
        const label = parsedUrl.searchParams.get('label') ?? undefined;
        const svg = renderBadgeSvg(score, label);
        const body = Buffer.from(svg, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Content-Length': body.byteLength,
          'Cache-Control': 'no-cache',
        });
        if (method === 'HEAD') {
          res.end();
          return;
        }
        res.end(body);
        return;
      }

      // 6. Billing plans: GET /api/billing/plans
      if (pathname === '/api/billing/plans') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        sendJson(res, 200, { plans: PRICING_PLANS });
        return;
      }

      // 7. Billing checkout: POST /api/billing/checkout
      if (pathname === '/api/billing/checkout') {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed' });
          return;
        }
        const bodyResult = await readJsonBody(req);
        if (!bodyResult.ok) {
          sendJson(res, bodyResult.statusCode, { error: bodyResult.error });
          return;
        }
        if (!isRecord(bodyResult.value)) {
          sendJson(res, 400, { error: 'Checkout request body must be a JSON object.' });
          return;
        }

        const repoId =
          typeof bodyResult.value.repoId === 'string' ? bodyResult.value.repoId.trim() : '';
        const plan = bodyResult.value.plan;
        if (!repoId) {
          sendJson(res, 400, { error: 'Field "repoId" is required.' });
          return;
        }
        if (plan !== 'team' && plan !== 'enterprise') {
          sendJson(res, 400, {
            error: 'Field "plan" must be either "team" or "enterprise".',
          });
          return;
        }

        const origin = `http://${host}`;
        const successUrl =
          typeof bodyResult.value.successUrl === 'string' &&
          bodyResult.value.successUrl.trim().length > 0
            ? bodyResult.value.successUrl.trim()
            : `${origin}/?billing=success`;
        const cancelUrl =
          typeof bodyResult.value.cancelUrl === 'string' &&
          bodyResult.value.cancelUrl.trim().length > 0
            ? bodyResult.value.cancelUrl.trim()
            : `${origin}/?billing=cancelled`;
        const applyMockUpgrade = bodyResult.value.applyMockUpgrade !== false;

        const priceId =
          plan === 'enterprise' ? options.stripeEnterprisePriceId : options.stripeTeamPriceId;

        const session = await createCheckoutSession({
          repoId,
          plan,
          successUrl,
          cancelUrl,
          stripeSecretKey: options.stripeSecretKey,
          priceId,
          fetchImpl: options.fetchImpl,
        });

        let updatedRepo = undefined;
        let planUpdated = false;
        if (session.mode === 'mock' && applyMockUpgrade) {
          updatedRepo = await store.updateRepoPlan(repoId, plan);
          planUpdated = true;
        }

        sendJson(res, 200, {
          ...session,
          planUpdated,
          ...(updatedRepo ? { repo: updatedRepo } : {}),
        });
        return;
      }

      // Unknown API routes
      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: `API route not found: ${pathname}` });
        return;
      }

      // 8. Static dashboard UI serving with path-traversal protection
      if (method !== 'GET' && method !== 'HEAD') {
        sendText(res, 405, '405 Method Not Allowed');
        return;
      }

      const resolved = resolveSafeStaticPath(publicDir, rawUrl);
      if (!resolved.ok) {
        sendText(
          res,
          resolved.statusCode,
          resolved.statusCode === 403 ? '403 Forbidden' : '400 Bad Request',
        );
        return;
      }

      try {
        const info = await stat(resolved.filePath);
        if (!info.isFile()) {
          sendText(res, 404, '404 Not Found');
          return;
        }

        const ext = extname(resolved.filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
        const fileBuffer = await readFile(resolved.filePath);

        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': fileBuffer.byteLength,
          'Cache-Control': 'no-cache',
        });
        if (method === 'HEAD') {
          res.end();
          return;
        }
        res.end(fileBuffer);
      } catch {
        sendText(res, 404, '404 Not Found');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Internal server error';
      if (!res.headersSent) {
        sendJson(res, 500, { error: message });
      } else {
        res.end();
      }
    }
  };
}

/**
 * Creates the lightweight Node `http.Server` serving the Agent-Readiness REST API,
 * SVG badge generator, Stripe Checkout integration, and static dashboard UI.
 */
export function createDashboardServer(options: DashboardServerOptions = {}): Server {
  const listener = createDashboardRequestListener(options);
  return createServer((req, res) => {
    void listener(req, res);
  });
}
