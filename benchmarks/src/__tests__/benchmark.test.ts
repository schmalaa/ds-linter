import {
  CORE_FIVE_GRADING_RULE_IDS,
  type ObservedComponentUsage,
  type ObservedPropUsage,
  type ObservedStyleDeclaration,
  computeContractHash,
  computeTaskComplianceScore,
  evaluateDeterministicRules,
  parseComponentContract,
} from '@ds-linter/core';
import { describe, expect, it } from 'vitest';
import {
  AnthropicProvider,
  BENCHMARK_CORPUS,
  BENCHMARK_TASKS,
  type BenchmarkCodeGrader,
  type FetchLike,
  GeminiProvider,
  type LeaderboardJsonPayload,
  MockModelProvider,
  OpenAIProvider,
  TARGET_DESIGN_SYSTEMS,
  createProvidersFromEnv,
  formatCliUsage,
  generateLeaderboardJson,
  generateLeaderboardMarkdown,
  getBenchmarkSystemById,
  getBenchmarkSystemsWithContracts,
  parseCliFlags,
  runBenchmark,
  stripCodeFences,
} from '../index.js';

/**
 * Lightweight deterministic HTML/JSX scanner used strictly in unit tests to convert
 * fixture snippets into ObservedComponentUsage + ObservedStyleDeclaration for
 * `@ds-linter/core`'s `evaluateDeterministicRules` + `computeTaskComplianceScore`.
 */
function parsePropsFromTagBody(attrText: string): ObservedPropUsage[] {
  const props: ObservedPropUsage[] = [];
  // Strip style={{ ... }} and style="..." before scanning general props so nested CSS isn't misread
  const withoutStyle = attrText
    .replace(/\bstyle\s*=\s*\{\{[\s\S]*?\}\}/g, '')
    .replace(/\bstyle\s*=\s*"[^"]*"/g, '')
    .replace(/\bstyle\s*=\s*'[^']*'/g, '');

  const propRegex = /([a-zA-Z_:@][a-zA-Z0-9_:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\}))?/g;

  for (const match of withoutStyle.matchAll(propRegex)) {
    const rawName = match[1];
    if (!rawName) continue;

    const doubleQuoted = match[2];
    const singleQuoted = match[3];
    const braced = match[4];

    if (doubleQuoted !== undefined) {
      props.push({ name: rawName, literalValue: doubleQuoted });
    } else if (singleQuoted !== undefined) {
      props.push({ name: rawName, literalValue: singleQuoted });
    } else if (braced !== undefined) {
      const trimmed = braced.trim();
      if (trimmed === 'true') {
        props.push({ name: rawName, literalValue: true });
      } else if (trimmed === 'false') {
        props.push({ name: rawName, literalValue: false });
      } else if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
        props.push({ name: rawName, literalValue: Number(trimmed) });
      } else if (
        (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
        (trimmed.startsWith('"') && trimmed.endsWith('"'))
      ) {
        props.push({ name: rawName, literalValue: trimmed.slice(1, -1) });
      } else {
        props.push({ name: rawName });
      }
    } else {
      props.push({ name: rawName, literalValue: true });
    }
  }

  return props;
}

function extractInlineStyles(code: string): ObservedStyleDeclaration[] {
  const declarations: ObservedStyleDeclaration[] = [];

  // HTML style="..."
  for (const match of code.matchAll(/\bstyle\s*=\s*"([^"]*)"/g)) {
    const cssText = match[1] ?? '';
    for (const part of cssText.split(';')) {
      const colonIdx = part.indexOf(':');
      if (colonIdx === -1) continue;
      const property = part.slice(0, colonIdx).trim();
      const value = part.slice(colonIdx + 1).trim();
      if (property && value) {
        declarations.push({ property, value });
      }
    }
  }

  // JSX style={{ key: 'value', ... }}
  for (const match of code.matchAll(/\bstyle\s*=\s*\{\{([\s\S]*?)\}\}/g)) {
    const objBody = match[1] ?? '';
    for (const entry of objBody.matchAll(/([a-zA-Z0-9_]+)\s*:\s*['"]([^'"]+)['"]/g)) {
      const property = entry[1];
      const value = entry[2];
      if (property && value) {
        declarations.push({ property, value });
      }
    }
  }

  return declarations;
}

function extractUsagesForTest(code: string): ObservedComponentUsage[] {
  const usages: ObservedComponentUsage[] = [];
  const stack: Array<{ tagName: string; usage?: ObservedComponentUsage }> = [];

  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*'|\{[^}]*\})*?)(\/?)>/g;

  for (const match of code.matchAll(tagRegex)) {
    const isClosing = match[1] === '/';
    const tagName = match[2];
    const attrText = match[3] ?? '';
    const isSelfClosing = match[4] === '/';
    if (!tagName) continue;

    if (isClosing) {
      for (let idx = stack.length - 1; idx >= 0; idx -= 1) {
        if (stack[idx]?.tagName === tagName) {
          stack.splice(idx);
          break;
        }
      }
      continue;
    }

    const props = parsePropsFromTagBody(attrText);

    // If this element declares slot="...", register it on the nearest enclosing element
    const slotProp = props.find((p) => p.name === 'slot' && typeof p.literalValue === 'string');
    if (slotProp && typeof slotProp.literalValue === 'string') {
      for (let idx = stack.length - 1; idx >= 0; idx -= 1) {
        const parentUsage = stack[idx]?.usage;
        if (parentUsage) {
          parentUsage.slots = parentUsage.slots ?? [];
          parentUsage.slots.push({ name: slotProp.literalValue });
          break;
        }
      }
    }

    const isComponentCandidate = tagName.includes('-') || /^[A-Z]/.test(tagName);
    let currentUsage: ObservedComponentUsage | undefined;
    if (isComponentCandidate) {
      currentUsage = { componentName: tagName, props };
      usages.push(currentUsage);
    }

    if (!isSelfClosing) {
      stack.push({ tagName, usage: currentUsage });
    }
  }

  return usages;
}

const deterministicTestGrader: BenchmarkCodeGrader = ({
  contract,
  code,
  requiresDesignSystemUsage = true,
  passThreshold = 90,
}) => {
  const componentUsages = extractUsagesForTest(code);
  const styleDeclarations = extractInlineStyles(code);

  const gradeResult = evaluateDeterministicRules({
    contract,
    componentUsages,
    styleDeclarations,
  });

  const compliance = computeTaskComplianceScore(
    {
      gradeResult,
      compilationPassed: true,
      requiresDesignSystemUsage,
    },
    passThreshold,
  );

  return {
    compliance,
    diagnostics: gradeResult.diagnostics,
  };
};

describe('Phase 1 Benchmark Corpus', () => {
  it('defines 8 real OSS design systems (3 Web Components + 5 React) and 5 enterprise tasks', () => {
    expect(BENCHMARK_CORPUS).toHaveLength(8);
    expect(TARGET_DESIGN_SYSTEMS).toHaveLength(8);
    expect(BENCHMARK_TASKS).toHaveLength(5);

    const wcCount = BENCHMARK_CORPUS.filter((ds) => ds.framework === 'web-components').length;
    const reactCount = BENCHMARK_CORPUS.filter((ds) => ds.framework === 'react').length;
    expect(wcCount).toBe(3);
    expect(reactCount).toBe(5);
  });

  it('ships at least 4 offline fixture ComponentContracts that pass parseComponentContract cleanly', () => {
    const systemsWithContracts = getBenchmarkSystemsWithContracts();
    expect(systemsWithContracts.length).toBeGreaterThanOrEqual(4);

    for (const system of systemsWithContracts) {
      const parsed = parseComponentContract(system.contract);
      expect(parsed.schemaVersion).toBe('1.0.0');
      expect(parsed.components.length).toBeGreaterThanOrEqual(10);
      expect(parsed.tokens.length).toBeGreaterThanOrEqual(5);
      expect(computeContractHash(parsed)).toMatch(/^[a-f0-9]{64}$/);
      expect(system.contextSnippets?.baseline.length).toBeGreaterThan(20);
      expect(system.contextSnippets?.compiled).toContain('# AGENTS.md');
    }

    expect(getBenchmarkSystemById('shoelace')?.name).toBe('Shoelace / Web Awesome');
    expect(getBenchmarkSystemById('nonexistent')).toBeUndefined();
  });
});

describe('Model Providers', () => {
  it('strips markdown code fences cleanly', () => {
    expect(stripCodeFences('```tsx\nconst x = 1;\n```')).toBe('const x = 1;');
    expect(stripCodeFences('```html\n<sl-button>Hi</sl-button>\n```')).toBe(
      '<sl-button>Hi</sl-button>',
    );
    expect(stripCodeFences('<sl-button>Plain</sl-button>')).toBe('<sl-button>Plain</sl-button>');
  });

  it('produces 100% deterministic outputs from MockModelProvider with distinct baseline vs. compiled fixtures', async () => {
    const provider = new MockModelProvider({ profile: 'balanced' });

    const baselineA = await provider.generate({
      systemPrompt: 'Use Spectrum Web Components',
      userPrompt: 'Build a form with Email input and validation',
      metadata: { designSystemId: 'spectrum-wc', taskId: 'validated-form', mode: 'baseline' },
    });
    const baselineB = await provider.generate({
      systemPrompt: 'Use Spectrum Web Components',
      userPrompt: 'Build a form with Email input and validation',
      metadata: { designSystemId: 'spectrum-wc', taskId: 'validated-form', mode: 'baseline' },
    });
    const compiled = await provider.generate({
      systemPrompt: '# AGENTS.md — Spectrum Web Components',
      userPrompt: 'Build a form with Email input and validation',
      metadata: { designSystemId: 'spectrum-wc', taskId: 'validated-form', mode: 'compiled' },
    });

    expect(baselineA).toBe(baselineB);
    expect(baselineA).not.toBe(compiled);
    expect(baselineA).toContain('size="lg"');
    expect(compiled).toContain('size="l"');
  });

  it('creates dry-run or env-configured BYOK providers via createProvidersFromEnv', () => {
    const dryRunProviders = createProvidersFromEnv({ dryRun: true });
    expect(dryRunProviders).toHaveLength(3);
    expect(dryRunProviders.every((p) => p.id.startsWith('mock:'))).toBe(true);

    expect(createProvidersFromEnv({ dryRun: false, env: {} })).toHaveLength(0);

    const liveProviders = createProvidersFromEnv({
      dryRun: false,
      env: {
        ANTHROPIC_API_KEY: 'test-anthropic-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENAI_API_KEY: 'test-openai-key',
        OPENAI_MODEL: 'gpt-4.1',
      },
    });
    expect(liveProviders).toHaveLength(3);
    expect(liveProviders.map((p) => p.name)).toEqual(['Anthropic', 'Google Gemini', 'OpenAI']);
    expect(liveProviders[2]?.model).toBe('gpt-4.1');
  });

  it('sends valid requests and parses responses for Anthropic, Gemini, and OpenAI adapters without network', async () => {
    const capturedRequests: Array<{ url: string; headers: Record<string, string> }> = [];

    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      capturedRequests.push({ url, headers });

      if (url.includes('anthropic.com')) {
        return new Response(
          JSON.stringify({
            content: [{ type: 'text', text: '```html\n<sl-button>OK</sl-button>\n```' }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '<sp-button size="m">OK</sp-button>' }] } }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.openai.com')) {
        return new Response(
          JSON.stringify({
            choices: [
              { message: { content: '```tsx\n<Button variant="primary">OK</Button>\n```' } },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const anthropic = new AnthropicProvider({ apiKey: 'sk-ant-test', fetchImpl: mockFetch });
    const gemini = new GeminiProvider({ apiKey: 'gm-test', fetchImpl: mockFetch });
    const openai = new OpenAIProvider({ apiKey: 'sk-oai-test', fetchImpl: mockFetch });

    expect(await anthropic.generate({ systemPrompt: 'sys', userPrompt: 'usr' })).toBe(
      '<sl-button>OK</sl-button>',
    );
    expect(await gemini.generate({ systemPrompt: 'sys', userPrompt: 'usr' })).toBe(
      '<sp-button size="m">OK</sp-button>',
    );
    expect(await openai.generate({ systemPrompt: 'sys', userPrompt: 'usr' })).toBe(
      '<Button variant="primary">OK</Button>',
    );

    expect(capturedRequests).toHaveLength(3);
    expect(capturedRequests[0]?.headers['x-api-key']).toBe('sk-ant-test');
    expect(capturedRequests[1]?.headers['x-goog-api-key']).toBe('gm-test');
    expect(capturedRequests[2]?.headers.authorization).toBe('Bearer sk-oai-test');

    // Non-2xx error handling
    const failingFetch: FetchLike = async () => new Response('Rate limited', { status: 429 });
    const failingProvider = new OpenAIProvider({ apiKey: 'sk-oai-test', fetchImpl: failingFetch });
    await expect(
      failingProvider.generate({ systemPrompt: 'sys', userPrompt: 'usr' }),
    ).rejects.toThrow(/OpenAI API error \(429/);
  });
});

describe('Benchmark Runner & Leaderboard Generator', () => {
  it('measures clear baseline -> compiled compliance lift across all 4 fixture design systems in "both" mode', async () => {
    const systems = getBenchmarkSystemsWithContracts();
    const providers = createProvidersFromEnv({ dryRun: true });

    const report = await runBenchmark({
      designSystems: systems,
      tasks: BENCHMARK_TASKS,
      providers,
      mode: 'both',
      grader: deterministicTestGrader,
      generatedAt: '2026-01-15T00:00:00.000Z',
    });

    expect(report.mode).toBe('both');
    expect(report.designSystemCount).toBe(4);
    expect(report.taskCount).toBe(5);
    expect(report.modelCount).toBe(3);
    // 4 systems * 5 tasks * 3 models * 2 modes = 120 graded runs
    expect(report.results).toHaveLength(120);

    // Overall lift must be strongly positive
    expect(report.overall.baseline).toBeDefined();
    expect(report.overall.compiled).toBeDefined();
    expect(report.overall.scoreDelta).toBeGreaterThan(15);
    expect(report.overall.compiled?.score).toBe(100);
    expect(report.overall.compiled?.passRate).toBe(100);
    expect(report.overall.baseline?.score).toBeLessThan(85);

    // Every single design system improves from baseline to compiled
    for (const ds of report.designSystems) {
      expect(ds.baseline).toBeDefined();
      expect(ds.compiled).toBeDefined();
      expect(ds.compiled?.topViolations).toEqual([]);
      expect(ds.scoreDelta).toBeGreaterThan(15);
      expect(ds.compiled?.summary.score).toBe(100);
      expect(ds.topViolations.length).toBeGreaterThan(0);
    }

    // Verify all 5 canonical behavioral rules are exercised across baseline traps
    const observedBaselineRuleIds = new Set(
      report.results
        .filter((r) => r.mode === 'baseline')
        .flatMap((r) => r.diagnostics.map((d) => d.ruleId)),
    );
    for (const ruleId of CORE_FIVE_GRADING_RULE_IDS) {
      expect(observedBaselineRuleIds.has(ruleId)).toBe(true);
    }

    // Generate Markdown leaderboard and check required sections/columns
    const markdown = generateLeaderboardMarkdown(report);
    expect(markdown).toContain('# Design System Agent-Readiness Leaderboard');
    expect(markdown).toContain(
      '| Rank | Design System | Framework | Baseline Score | Compiled Score | Delta | Pass Rate | Top Hallucination Trap |',
    );
    expect(markdown).toContain('Shoelace / Web Awesome');
    expect(markdown).toContain('Spectrum Web Components');
    expect(markdown).toContain('Primer React');
    expect(markdown).toContain('Mantine');
    expect(markdown).toMatch(/\+\d+ pts/);
    expect(markdown).toContain('## Model-by-Model Comparison');
    expect(markdown).toContain('## Methodology');
    for (const ruleId of CORE_FIVE_GRADING_RULE_IDS) {
      expect(markdown).toContain(ruleId);
    }

    // Generate JSON leaderboard and validate structure
    const jsonString = generateLeaderboardJson(report);
    const parsedJson = JSON.parse(jsonString) as LeaderboardJsonPayload;
    expect(parsedJson.schemaVersion).toBe('1.0.0');
    expect(parsedJson.generatedAt).toBe('2026-01-15T00:00:00.000Z');
    expect(parsedJson.counts.totalEvaluations).toBe(120);
    expect(parsedJson.rankings).toHaveLength(4);
    expect(parsedJson.rankings[0]?.rank).toBe(1);
    expect(parsedJson.models).toHaveLength(3);
    expect(parsedJson.methodology.deterministicOnly).toBe(true);
    expect(parsedJson.methodology.coreRules.map((r) => r.id)).toEqual([
      ...CORE_FIVE_GRADING_RULE_IDS,
    ]);
  });

  it('supports single-mode ("baseline" and "compiled") runs cleanly', async () => {
    const shoelace = getBenchmarkSystemById('shoelace');
    expect(shoelace).toBeDefined();
    if (!shoelace) return;

    const provider = new MockModelProvider({ profile: 'balanced' });

    const baselineReport = await runBenchmark({
      designSystems: [shoelace],
      tasks: BENCHMARK_TASKS.slice(0, 2),
      providers: [provider],
      mode: 'baseline',
      grader: deterministicTestGrader,
      generatedAt: '2026-01-15T00:00:00.000Z',
    });

    expect(baselineReport.overall.baseline).toBeDefined();
    expect(baselineReport.overall.compiled).toBeUndefined();
    expect(baselineReport.overall.scoreDelta).toBeUndefined();

    const baselineMd = generateLeaderboardMarkdown(baselineReport);
    expect(baselineMd).toContain(
      '| Rank | Design System | Framework | Baseline Score | Pass Rate | Top Hallucination Trap |',
    );
    expect(baselineMd).not.toContain('Compiled Score');
  });

  it('rejects systems missing ComponentContract with a clear error', async () => {
    const chakra = getBenchmarkSystemById('chakra-ui');
    expect(chakra).toBeDefined();
    if (!chakra) return;

    await expect(
      runBenchmark({
        designSystems: [chakra],
        providers: [new MockModelProvider()],
        grader: deterministicTestGrader,
      }),
    ).rejects.toThrow(/missing ComponentContract: chakra-ui/);
  });

  it('parses CLI flags accurately and rejects invalid inputs', () => {
    const flags = parseCliFlags([
      '--dry-run',
      '--mode',
      'baseline',
      '--systems',
      'shoelace,mantine',
      '--tasks',
      'validated-form,destructive-modal',
      '--format',
      'json',
      '--out',
      'leaderboard.json',
      '--pass-threshold',
      '85',
    ]);

    expect(flags).toEqual({
      dryRun: true,
      mode: 'baseline',
      systems: ['shoelace', 'mantine'],
      tasks: ['validated-form', 'destructive-modal'],
      format: 'json',
      out: 'leaderboard.json',
      passThreshold: 85,
      help: false,
    });

    expect(() => parseCliFlags(['--mode', 'invalid'])).toThrow(/Invalid --mode/);
    expect(() => parseCliFlags(['--format', 'yaml'])).toThrow(/Invalid --format/);
    expect(() => parseCliFlags(['--pass-threshold', '150'])).toThrow(/Invalid --pass-threshold/);
    expect(() => parseCliFlags(['--unknown-flag'])).toThrow(/Unknown CLI flag/);
    expect(formatCliUsage()).toContain('--dry-run');
  });

  it('runs end-to-end with the default @ds-linter/eval gradeCode pipeline with zero false positives on compiled outputs', async () => {
    const report = await runBenchmark({
      designSystems: getBenchmarkSystemsWithContracts(),
      providers: createProvidersFromEnv({ dryRun: true }),
      mode: 'both',
      generatedAt: '2026-12-18T00:00:00.000Z',
    });

    expect(report.overall.compiled?.score).toBe(100);
    expect(report.overall.compiled?.passRate).toBe(100);
    expect(report.overall.baseline?.score).toBeLessThan(80);
    expect(report.overall.scoreDelta).toBeGreaterThanOrEqual(30);
  });
});
