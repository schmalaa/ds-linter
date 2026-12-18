import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ComponentContract, parseComponentContract } from '@ds-linter/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EvalTask } from '../index.js';
import {
  AnthropicEvalProvider,
  DeterministicMockEvalProvider,
  type EvalCacheEntry,
  type EvalModelProvider,
  type EvalProviderGenerateParams,
  type FetchLike,
  FileEvalCache,
  GeminiEvalProvider,
  MemoryEvalCache,
  OpenAIEvalProvider,
  buildEvalSystemPrompt,
  computeContextHash,
  computeEvalCacheKey,
  createEvalProvidersFromEnv,
  runScopedBehavioralEval,
} from '../runner/index.js';

function createReactContract(): ComponentContract {
  return parseComponentContract({
    designSystem: {
      name: 'Acme UI',
      packageName: '@acme/ui',
      framework: 'react',
    },
    components: [
      {
        name: 'Button',
        framework: 'react',
        props: [
          {
            name: 'variant',
            required: true,
            type: {
              kind: 'enum',
              raw: "'primary' | 'secondary' | 'danger'",
              values: ['primary', 'secondary', 'danger'],
            },
          },
          {
            name: 'size',
            required: false,
            type: {
              kind: 'enum',
              raw: "'sm' | 'md' | 'lg'",
              values: ['sm', 'md', 'lg'],
            },
          },
          {
            name: 'disabled',
            required: false,
            type: { kind: 'boolean', raw: 'boolean' },
          },
        ],
      },
      {
        name: 'TextInput',
        framework: 'react',
        props: [
          {
            name: 'label',
            required: true,
            type: { kind: 'string', raw: 'string' },
          },
          {
            name: 'size',
            required: false,
            type: {
              kind: 'enum',
              raw: "'sm' | 'md' | 'lg'",
              values: ['sm', 'md', 'lg'],
            },
          },
        ],
      },
    ],
    tokens: [
      {
        name: 'color.primary',
        cssVariable: '--acme-color-primary',
        category: 'color',
        value: '#2563eb',
      },
      {
        name: 'spacing.md',
        cssVariable: '--acme-spacing-md',
        category: 'spacing',
        value: '16px',
      },
    ],
  });
}

function createWebComponentsContract(): ComponentContract {
  return parseComponentContract({
    designSystem: {
      name: 'Orbit Elements',
      framework: 'web-components',
    },
    components: [
      {
        name: 'OrbitButton',
        tagName: 'orb-button',
        framework: 'web-components',
        props: [
          {
            name: 'variant',
            attribute: 'variant',
            required: true,
            type: {
              kind: 'enum',
              raw: "'primary' | 'neutral'",
              values: ['primary', 'neutral'],
            },
          },
          {
            name: 'size',
            attribute: 'size',
            required: false,
            type: {
              kind: 'enum',
              raw: "'small' | 'medium' | 'large'",
              values: ['small', 'medium', 'large'],
            },
          },
        ],
        slots: [
          { name: '', description: 'Default button label' },
          { name: 'prefix', description: 'Leading icon slot' },
        ],
        events: [{ name: 'orb-press' }],
      },
    ],
    tokens: [
      {
        name: 'color.accent',
        cssVariable: '--orb-color-accent',
        category: 'color',
        value: '#0ea5e9',
      },
      {
        name: 'spacing.medium',
        cssVariable: '--orb-spacing-medium',
        category: 'spacing',
        value: '16px',
      },
    ],
  });
}

const SAMPLE_TASKS: EvalTask[] = [
  {
    id: 'primary-cta',
    title: 'Primary CTA Button',
    prompt: 'Render a primary action button using Acme UI.',
    targetComponents: ['Button'],
  },
  {
    id: 'email-form',
    title: 'Email Input Form',
    prompt: 'Render an email input field and submit button using Acme UI.',
    targetComponents: ['TextInput', 'Button'],
  },
];

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ds-linter-eval-runner-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('BYOK frontier model providers', () => {
  it('AnthropicEvalProvider sends expected headers, temperature: 0, strips fences, and handles errors', async () => {
    const captured: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      captured.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          content: [
            {
              type: 'text',
              text: '```tsx\nimport { Button } from \'@acme/ui\';\nexport const Demo = () => <Button variant="primary">Go</Button>;\n```',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const provider = new AnthropicEvalProvider({
      apiKey: 'sk-ant-test-key',
      fetchImpl: mockFetch,
    });
    expect(provider.id).toBe('anthropic:claude-sonnet-4-20250514');
    expect(provider.provider).toBe('anthropic');
    expect(provider.model).toBe('claude-sonnet-4-20250514');

    const contract = createReactContract();
    const task = SAMPLE_TASKS[0];
    if (!task) {
      throw new Error('Expected sample task');
    }

    const code = await provider.generate({
      systemPrompt: 'System instructions',
      userPrompt: 'Build a button',
      task,
      contract,
    });

    expect(code).toContain("import { Button } from '@acme/ui';");
    expect(code).not.toContain('```');
    expect(captured).toHaveLength(1);

    const request = captured[0];
    expect(request?.url).toBe('https://api.anthropic.com/v1/messages');
    expect(request?.init?.method).toBe('POST');
    expect(request?.init?.headers).toEqual({
      'content-type': 'application/json',
      'x-api-key': 'sk-ant-test-key',
      'anthropic-version': '2023-06-01',
    });

    const parsedBody = JSON.parse(String(request?.init?.body)) as Record<string, unknown>;
    expect(parsedBody.model).toBe('claude-sonnet-4-20250514');
    expect(parsedBody.temperature).toBe(0);
    expect(parsedBody.system).toBe('System instructions');

    expect(() => new AnthropicEvalProvider({ apiKey: '   ' })).toThrow(/ANTHROPIC_API_KEY/);

    const failingProvider = new AnthropicEvalProvider({
      apiKey: 'sk-ant-test-key',
      fetchImpl: async () =>
        new Response('rate limited', { status: 429, statusText: 'Too Many Requests' }),
    });
    await expect(
      failingProvider.generate({
        systemPrompt: 's',
        userPrompt: 'u',
        task,
        contract,
      }),
    ).rejects.toThrow(/Anthropic API error \(429 Too Many Requests\)/);
  });

  it('GeminiEvalProvider sends expected endpoint, headers, temperature: 0, and handles errors', async () => {
    const captured: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      captured.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '<orb-button variant="primary">Click</orb-button>' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const provider = new GeminiEvalProvider({
      apiKey: 'gm-test-key',
      fetchImpl: mockFetch,
    });
    expect(provider.id).toBe('google:gemini-2.5-pro');
    expect(provider.provider).toBe('google');
    expect(provider.model).toBe('gemini-2.5-pro');

    const contract = createWebComponentsContract();
    const task: EvalTask = {
      id: 'wc-btn',
      title: 'WC Button',
      prompt: 'Render a button',
      targetComponents: ['OrbitButton'],
    };

    const code = await provider.generate({
      systemPrompt: 'Use Orbit Elements',
      userPrompt: 'Render a primary button',
      task,
      contract,
    });

    expect(code).toBe('<orb-button variant="primary">Click</orb-button>');
    expect(captured).toHaveLength(1);

    const request = captured[0];
    expect(request?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent',
    );
    expect(request?.init?.headers).toEqual({
      'content-type': 'application/json',
      'x-goog-api-key': 'gm-test-key',
    });

    const parsedBody = JSON.parse(String(request?.init?.body)) as {
      generationConfig: { temperature: number };
      systemInstruction: { parts: Array<{ text: string }> };
    };
    expect(parsedBody.generationConfig.temperature).toBe(0);
    expect(parsedBody.systemInstruction.parts[0]?.text).toBe('Use Orbit Elements');

    expect(() => new GeminiEvalProvider({ apiKey: '' })).toThrow(/GEMINI_API_KEY/);

    const malformedProvider = new GeminiEvalProvider({
      apiKey: 'gm-test-key',
      fetchImpl: async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }),
    });
    await expect(
      malformedProvider.generate({
        systemPrompt: 's',
        userPrompt: 'u',
        task,
        contract,
      }),
    ).rejects.toThrow(/Unexpected Gemini API response shape/);
  });

  it('OpenAIEvalProvider sends expected Bearer header, temperature: 0, and handles errors', async () => {
    const captured: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      captured.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```tsx\nimport { Button } from \'@acme/ui\';\nexport const Btn = () => <Button variant="secondary">Save</Button>;\n```',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const provider = new OpenAIEvalProvider({
      apiKey: 'sk-openai-test-key',
      fetchImpl: mockFetch,
    });
    expect(provider.id).toBe('openai:gpt-4o');
    expect(provider.provider).toBe('openai');
    expect(provider.model).toBe('gpt-4o');

    const contract = createReactContract();
    const task = SAMPLE_TASKS[0];
    if (!task) {
      throw new Error('Expected sample task');
    }

    const code = await provider.generate({
      systemPrompt: 'Acme system prompt',
      userPrompt: 'Render save button',
      task,
      contract,
    });

    expect(code).toContain('<Button variant="secondary">Save</Button>');
    expect(captured).toHaveLength(1);

    const request = captured[0];
    expect(request?.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(request?.init?.headers).toEqual({
      'content-type': 'application/json',
      authorization: 'Bearer sk-openai-test-key',
    });

    const parsedBody = JSON.parse(String(request?.init?.body)) as {
      model: string;
      temperature: number;
      messages: Array<{ role: string; content: string }>;
    };
    expect(parsedBody.model).toBe('gpt-4o');
    expect(parsedBody.temperature).toBe(0);
    expect(parsedBody.messages).toEqual([
      { role: 'system', content: 'Acme system prompt' },
      { role: 'user', content: 'Render save button' },
    ]);

    expect(() => new OpenAIEvalProvider({ apiKey: '' })).toThrow(/OPENAI_API_KEY/);

    const errorProvider = new OpenAIEvalProvider({
      apiKey: 'sk-openai-test-key',
      fetchImpl: async () =>
        new Response('unauthorized', { status: 401, statusText: 'Unauthorized' }),
    });
    await expect(
      errorProvider.generate({
        systemPrompt: 's',
        userPrompt: 'u',
        task,
        contract,
      }),
    ).rejects.toThrow(/OpenAI API error \(401 Unauthorized\)/);
  });

  it('OpenAIEvalProvider supports local/custom OPENAI_BASE_URL (e.g. Ollama/Qwen) without an API key', async () => {
    const captured: Array<{ url: string; headers: Record<string, string>; model: string }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
      captured.push({
        url: String(input),
        headers: (init?.headers ?? {}) as Record<string, string>,
        model: body.model,
      });
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '<Button variant="primary">Run</Button>' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const providers = createEvalProvidersFromEnv({
      env: {
        OPENAI_BASE_URL: 'http://localhost:11434/v1/',
        OPENAI_MODEL: 'qwen2.5-coder:14b',
      },
      fetchImpl: mockFetch,
    });

    expect(providers).toHaveLength(1);
    const localProvider = providers[0];
    expect(localProvider?.id).toBe('openai-compatible:qwen2.5-coder:14b');

    const contract = createReactContract();
    const task = SAMPLE_TASKS[0];
    if (!localProvider || !task) throw new Error('Expected provider and task');

    const output = await localProvider.generate({
      systemPrompt: 'Use Acme UI',
      userPrompt: 'Render CTA',
      task,
      contract,
    });

    expect(output).toContain('<Button variant="primary">Run</Button>');
    expect(captured).toHaveLength(1);
    expect(captured[0]?.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(captured[0]?.headers.authorization).toBeUndefined();
    expect(captured[0]?.model).toBe('qwen2.5-coder:14b');
  });

  it('createEvalProvidersFromEnv handles dryRun and BYOK env keys cleanly', () => {
    const dryRunProviders = createEvalProvidersFromEnv({
      dryRun: true,
      mockMode: 'hallucinating',
    });
    expect(dryRunProviders).toHaveLength(1);
    expect(dryRunProviders[0]?.provider).toBe('mock');
    expect(dryRunProviders[0]?.model).toBe('mock-hallucinating');

    const liveProviders = createEvalProvidersFromEnv({
      env: {
        ANTHROPIC_API_KEY: 'ant-key',
        GEMINI_API_KEY: 'gem-key',
        OPENAI_API_KEY: 'oai-key',
        OPENAI_MODEL: 'gpt-4.1',
      },
    });
    expect(liveProviders.map((p) => p.id)).toEqual([
      'anthropic:claude-sonnet-4-20250514',
      'google:gemini-2.5-pro',
      'openai:gpt-4.1',
    ]);

    expect(createEvalProvidersFromEnv({ env: {} })).toEqual([]);
  });
});

describe('Hash-based eval cache', () => {
  it('computeContextHash is order-independent and sensitive to edits', () => {
    const fileA = { path: 'AGENTS.md', content: '# Acme UI\nUse variant="primary".' };
    const fileB = { path: 'DESIGN.md', content: 'Always use --acme-color-primary.' };

    const hashAB = computeContextHash([fileA, fileB]);
    const hashBA = computeContextHash([fileB, fileA]);

    expect(hashAB).toMatch(/^[a-f0-9]{64}$/);
    expect(hashAB).toBe(hashBA);

    const mutated = computeContextHash([
      { path: 'AGENTS.md', content: '# Acme UI\nUse variant="secondary".' },
      fileB,
    ]);
    expect(mutated).not.toBe(hashAB);
  });

  it('computeEvalCacheKey produces deterministic 64-char SHA-256 keys', () => {
    const base = {
      contractHash: 'a'.repeat(64),
      contextHash: 'b'.repeat(64),
      modelId: 'anthropic:claude-sonnet-4-20250514',
      taskId: 'primary-cta',
      promptVersion: '1.0.0',
    };

    const key1 = computeEvalCacheKey(base);
    const key2 = computeEvalCacheKey({ ...base });
    const keyDifferentPrompt = computeEvalCacheKey({ ...base, promptVersion: '1.1.0' });

    expect(key1).toMatch(/^[a-f0-9]{64}$/);
    expect(key1).toBe(key2);
    expect(keyDifferentPrompt).not.toBe(key1);
  });

  it('FileEvalCache persists entries to disk and safely returns null on corrupt JSON', async () => {
    const baseDir = await makeTempDir();
    const nestedCacheDir = join(baseDir, 'nested', 'eval-cache');
    const cache = new FileEvalCache(nestedCacheDir);

    const key = computeEvalCacheKey({
      contractHash: 'c'.repeat(64),
      contextHash: 'd'.repeat(64),
      modelId: 'mock:mock-compliant',
      taskId: 'primary-cta',
      promptVersion: '1.0.0',
    });

    expect(await cache.get(key)).toBeNull();

    const entry: EvalCacheEntry = {
      cacheKey: key,
      cachedAt: '2026-12-18T00:00:00.000Z',
      modelId: 'mock:mock-compliant',
      taskId: 'primary-cta',
      code: '<Button variant="primary">Click</Button>',
      compliance: {
        score: 100,
        grade: 'A',
        passed: true,
        subscores: {
          compilation: 100,
          apiAdherence: 100,
          tokenDiscipline: 100,
        },
        apiErrorCount: 0,
        rawStyleBypassCount: 0,
      },
      diagnostics: [],
    };

    await cache.set(entry);

    // Read back with a fresh FileEvalCache instance
    const freshCache = new FileEvalCache(nestedCacheDir);
    const loaded = await freshCache.get(key);
    expect(loaded).toEqual(entry);

    // Corrupt JSON file must return null rather than throwing
    const corruptKey = 'e'.repeat(64);
    await writeFile(join(nestedCacheDir, `${corruptKey}.json`), '{ not valid json', 'utf8');
    expect(await freshCache.get(corruptKey)).toBeNull();

    // Valid JSON with wrong shape / mismatched cacheKey must also return null
    const invalidShapeKey = 'f'.repeat(64);
    await writeFile(
      join(nestedCacheDir, `${invalidShapeKey}.json`),
      JSON.stringify({ cacheKey: 'wrong-key', code: 'x' }),
      'utf8',
    );
    expect(await freshCache.get(invalidShapeKey)).toBeNull();
  });
});

describe('runScopedBehavioralEval', () => {
  it('populates cache on first run, hits 100% on second run, and invalidates on context mutation', async () => {
    const contract = createReactContract();
    const baseMock = new DeterministicMockEvalProvider({ mode: 'compliant' });
    const generateSpy = vi.fn((params: EvalProviderGenerateParams) => baseMock.generate(params));

    const spyProvider: EvalModelProvider = {
      id: baseMock.id,
      provider: baseMock.provider,
      model: baseMock.model,
      generate: generateSpy,
    };

    const cache = new MemoryEvalCache();
    const contextFiles = [
      { path: 'AGENTS.md', content: '# Acme UI\nButton props: variant, size.' },
    ];

    // First run: all misses
    const firstReport = await runScopedBehavioralEval({
      contract,
      tasks: SAMPLE_TASKS,
      providers: [spyProvider],
      contextFiles,
      cache,
    });

    expect(firstReport.schemaVersion).toBe('1.0.0');
    expect(firstReport.designSystem).toBe('Acme UI');
    expect(firstReport.scopedComponents).toEqual(['Button', 'TextInput']);
    expect(firstReport.cache).toEqual({ hits: 0, misses: 2 });
    expect(firstReport.summary.score).toBe(100);
    expect(firstReport.summary.passRate).toBe(100);
    expect(firstReport.regressed).toBe(false);
    expect(firstReport.topHallucinations).toEqual([]);
    expect(generateSpy).toHaveBeenCalledTimes(2);

    // Second identical run: 100% cache hits and zero extra generate calls
    const secondReport = await runScopedBehavioralEval({
      contract,
      tasks: SAMPLE_TASKS,
      providers: [spyProvider],
      contextFiles,
      cache,
    });

    expect(secondReport.cache).toEqual({ hits: 2, misses: 0 });
    expect(secondReport.runs.every((run) => run.cached)).toBe(true);
    expect(secondReport.models[0]?.cacheHits).toBe(2);
    expect(secondReport.models[0]?.cacheMisses).toBe(0);
    expect(secondReport.contractHash).toBe(firstReport.contractHash);
    expect(secondReport.contextHash).toBe(firstReport.contextHash);
    expect(generateSpy).toHaveBeenCalledTimes(2);

    // Mutating contextFiles invalidates the cache automatically
    const mutatedReport = await runScopedBehavioralEval({
      contract,
      tasks: SAMPLE_TASKS,
      providers: [spyProvider],
      contextFiles: [
        { path: 'AGENTS.md', content: '# Acme UI\nButton props: variant, size, disabled.' },
      ],
      cache,
    });

    expect(mutatedReport.contextHash).not.toBe(firstReport.contextHash);
    expect(mutatedReport.cache).toEqual({ hits: 0, misses: 2 });
    expect(mutatedReport.runs.every((run) => !run.cached)).toBe(true);
    expect(generateSpy).toHaveBeenCalledTimes(4);
  });

  it('detects regressions against baselineScore and aggregates topHallucinations sorted by occurrences', async () => {
    const contract = createReactContract();
    const hallucinatingProvider = new DeterministicMockEvalProvider({
      id: 'mock:hallucinating-a',
      model: 'hallucinating-a',
      mode: 'hallucinating',
    });

    const report = await runScopedBehavioralEval({
      contract,
      tasks: SAMPLE_TASKS,
      providers: [hallucinatingProvider],
      contextFiles: [{ path: 'AGENTS.md', content: '# Acme UI' }],
      baselineScore: 96,
      modelBaselineScores: {
        'mock:hallucinating-a': 96,
      },
    });

    expect(report.summary.score).toBeLessThan(90);
    expect(report.baselineScore).toBe(96);
    expect(report.scoreDelta).toBeDefined();
    expect(report.scoreDelta ?? 0).toBeLessThan(0);
    expect(report.regressed).toBe(true);

    expect(report.models).toHaveLength(1);
    expect(report.models[0]?.baselineScore).toBe(96);
    expect(report.models[0]?.scoreDelta ?? 0).toBeLessThan(0);
    expect(report.models[0]?.diagnostics.length).toBeGreaterThan(0);

    expect(report.topHallucinations.length).toBeGreaterThan(0);
    // Verify descending occurrence order
    for (let i = 1; i < report.topHallucinations.length; i++) {
      const prev = report.topHallucinations[i - 1];
      const curr = report.topHallucinations[i];
      expect((prev?.occurrences ?? 0) >= (curr?.occurrences ?? 0)).toBe(true);
    }

    // Button appears in both tasks, so its repeated hallucinations should have occurrences === 2
    const repeatedButtonPattern = report.topHallucinations.find(
      (pattern) => pattern.component === 'Button' && pattern.occurrences === 2,
    );
    expect(repeatedButtonPattern).toBeDefined();
    expect(repeatedButtonPattern?.totalTaskRuns).toBe(2);

    // Raw style bypass (#ff0000 / 24px) should be caught across tasks
    const rawStylePattern = report.topHallucinations.find(
      (pattern) => pattern.ruleId === 'behavioral/raw-style-bypass',
    );
    expect(rawStylePattern).toBeDefined();
  });

  it('respects regressionTolerance and supports Web Components contracts end-to-end with FileEvalCache', async () => {
    const contract = createWebComponentsContract();
    const cacheDir = await makeTempDir();
    const cache = new FileEvalCache(cacheDir);
    const compliantProvider = new DeterministicMockEvalProvider({ mode: 'compliant' });
    const hallucinatingProvider = new DeterministicMockEvalProvider({ mode: 'hallucinating' });

    const wcTasks: EvalTask[] = [
      {
        id: 'orb-cta',
        title: 'Orbit Primary CTA',
        prompt: 'Render a primary Orbit button with prefix slot.',
        targetComponents: ['OrbitButton'],
      },
    ];

    const compliantReport = await runScopedBehavioralEval({
      contract,
      tasks: wcTasks,
      providers: [compliantProvider],
      cache,
      baselineScore: 100,
      regressionTolerance: 2,
    });

    expect(compliantReport.summary.score).toBe(100);
    expect(compliantReport.regressed).toBe(false);
    expect(compliantReport.topHallucinations).toEqual([]);

    const hallucinatingReport = await runScopedBehavioralEval({
      contract,
      tasks: wcTasks,
      providers: [hallucinatingProvider],
      cache,
      baselineScore: 95,
    });

    expect(hallucinatingReport.regressed).toBe(true);
    const ruleIds = new Set(hallucinatingReport.topHallucinations.map((h) => h.ruleId));
    expect(ruleIds.has('behavioral/invalid-slot-or-event')).toBe(true);
    expect(ruleIds.has('behavioral/raw-style-bypass')).toBe(true);
  });

  it('enforces bounded concurrency while preserving deterministic run order', async () => {
    const contract = createReactContract();
    const tasks: EvalTask[] = Array.from({ length: 6 }, (_, index) => ({
      id: `task-${index + 1}`,
      title: `Task ${index + 1}`,
      prompt: `Build variant ${index + 1}`,
      targetComponents: ['Button'],
    }));

    let inFlight = 0;
    let maxInFlight = 0;
    const baseMock = new DeterministicMockEvalProvider({ mode: 'compliant' });

    const throttledProvider: EvalModelProvider = {
      id: 'mock:throttled',
      provider: 'mock',
      model: 'throttled',
      async generate(params) {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 10));
        inFlight -= 1;
        return baseMock.generate(params);
      },
    };

    const report = await runScopedBehavioralEval({
      contract,
      tasks,
      providers: [throttledProvider],
      concurrency: 2,
    });

    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(maxInFlight).toBeGreaterThanOrEqual(1);
    expect(report.runs.map((run) => run.taskId)).toEqual(tasks.map((task) => task.id));
  });

  it('buildEvalSystemPrompt includes framework guidance and sorted context files', () => {
    const contract = createReactContract();
    const prompt = buildEvalSystemPrompt(contract, [
      { path: 'z-tokens.md', content: 'Token guide' },
      { path: 'AGENTS.md', content: 'Component guide' },
    ]);

    expect(prompt).toContain('Acme UI');
    expect(prompt).toContain("'@acme/ui'");
    expect(prompt.indexOf('### File: AGENTS.md')).toBeLessThan(
      prompt.indexOf('### File: z-tokens.md'),
    );
  });
});
