import { createHash } from 'node:crypto';
import type { DashboardPlan } from './store.js';

export interface PricingPlan {
  id: DashboardPlan;
  name: string;
  priceMonthlyUsd: number | null;
  priceDisplay: string;
  billingUnit: string;
  description: string;
  features: string[];
  highlighted?: boolean;
}

export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    id: 'free',
    name: 'Open Source / Free',
    priceMonthlyUsd: 0,
    priceDisplay: '$0/mo',
    billingUnit: 'unlimited public repos',
    description:
      'Adopt ds-lint locally in 60 seconds with deterministic static drift linting and a live README badge.',
    features: [
      'Local CLI (init, check, compile) with --format json',
      'Unlimited public open-source repositories',
      'Static code-to-context drift & token budget checks',
      'Public Agent-Readiness README SVG badge',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    priceMonthlyUsd: 99,
    priceDisplay: '$99/mo per repo',
    billingUnit: 'per repository / month',
    description:
      'Automated PR behavioral evals across Claude, Gemini, and GPT with historical trendlines and auto-remediation.',
    features: [
      'GitHub Action PR gate + sticky PR comment reports',
      'Scoped behavioral evals across 3 frontier models (BYOK or managed)',
      'Historical Agent-Readiness trendline & hallucination feed',
      'One-click suggested AGENTS.md patch diffs & companion PRs',
    ],
    highlighted: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    priceMonthlyUsd: 499,
    priceDisplay: '$499+/mo',
    billingUnit: 'organization / month',
    description:
      'Built for multi-brand design system organizations requiring VPC isolation and custom LLM endpoints.',
    features: [
      'Private NPM registry & multi-framework monorepo ingestion',
      'Self-hosted eval runners (source code never leaves your VPC)',
      'Custom / internal LLM endpoints (Bedrock, Vertex, Azure OpenAI)',
      'SSO, audit logs, custom SLA, and dedicated onboarding',
    ],
  },
] as const;

export interface CreateCheckoutSessionInput {
  repoId: string;
  plan: 'team' | 'enterprise';
  successUrl: string;
  cancelUrl: string;
  stripeSecretKey?: string;
  priceId?: string;
  fetchImpl?: typeof fetch;
}

export interface CheckoutSessionResult {
  mode: 'stripe-live' | 'mock';
  sessionId: string;
  checkoutUrl: string;
}

const STRIPE_CHECKOUT_SESSIONS_URL = 'https://api.stripe.com/v1/checkout/sessions';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildMockCheckoutUrl(
  successUrl: string,
  sessionId: string,
  repoId: string,
  plan: 'team' | 'enterprise',
): string {
  try {
    const parsed = new URL(successUrl);
    parsed.searchParams.set('checkout', 'mock');
    parsed.searchParams.set('session_id', sessionId);
    parsed.searchParams.set('repo', repoId);
    parsed.searchParams.set('plan', plan);
    return parsed.toString();
  } catch {
    const separator = successUrl.includes('?') ? '&' : '?';
    return `${successUrl}${separator}checkout=mock&session_id=${encodeURIComponent(sessionId)}&repo=${encodeURIComponent(repoId)}&plan=${encodeURIComponent(plan)}`;
  }
}

/**
 * Creates a Stripe Checkout session for a per-repository subscription using Stripe's
 * native REST API (`application/x-www-form-urlencoded` over `fetch`) with zero SDK bloat.
 *
 * When `stripeSecretKey` or `priceId` is omitted (local/dev mode), returns a deterministic
 * mock checkout session so UI and tests work seamlessly without live Stripe credentials.
 */
export async function createCheckoutSession(
  input: CreateCheckoutSessionInput,
): Promise<CheckoutSessionResult> {
  const repoId = input.repoId.trim();
  if (repoId.length === 0) {
    throw new Error('repoId is required to create a checkout session.');
  }
  if (input.plan !== 'team' && input.plan !== 'enterprise') {
    throw new Error(
      `Unsupported paid plan "${String(input.plan)}". Expected "team" or "enterprise".`,
    );
  }
  if (!input.successUrl.trim() || !input.cancelUrl.trim()) {
    throw new Error('Both successUrl and cancelUrl are required.');
  }

  const secretKey = input.stripeSecretKey?.trim();
  const priceId = input.priceId?.trim();

  if (!secretKey || !priceId) {
    const digest = createHash('sha256')
      .update(`${repoId}:${input.plan}`)
      .digest('hex')
      .slice(0, 24);
    const sessionId = `cs_test_${digest}`;
    return {
      mode: 'mock',
      sessionId,
      checkoutUrl: buildMockCheckoutUrl(input.successUrl, sessionId, repoId, input.plan),
    };
  }

  const fetchFn = input.fetchImpl ?? globalThis.fetch;
  const formBody = new URLSearchParams({
    mode: 'subscription',
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    client_reference_id: repoId,
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    'metadata[repoId]': repoId,
    'metadata[plan]': input.plan,
  });

  const response = await fetchFn(STRIPE_CHECKOUT_SESSIONS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formBody.toString(),
  });

  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText.length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    let stripeMessage = `Stripe Checkout API returned HTTP ${response.status}`;
    if (isRecord(parsed) && isRecord(parsed.error) && typeof parsed.error.message === 'string') {
      stripeMessage = `Stripe Checkout error (${response.status}): ${parsed.error.message}`;
    }
    throw new Error(stripeMessage);
  }

  if (
    !isRecord(parsed) ||
    typeof parsed.id !== 'string' ||
    typeof parsed.url !== 'string' ||
    parsed.id.length === 0 ||
    parsed.url.length === 0
  ) {
    throw new Error('Stripe Checkout API response is missing expected "id" or "url" fields.');
  }

  return {
    mode: 'stripe-live',
    sessionId: parsed.id,
    checkoutUrl: parsed.url,
  };
}
