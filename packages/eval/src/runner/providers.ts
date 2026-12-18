import type { ComponentContract, ComponentDefinition, PropDefinition } from '@ds-linter/core';
import type { EvalTask } from '../index.js';

export type FetchLike = typeof fetch;

export interface EvalProviderGenerateParams {
  systemPrompt: string;
  userPrompt: string;
  task: EvalTask;
  contract: ComponentContract;
}

export interface EvalModelProvider {
  readonly id: string;
  readonly provider: 'anthropic' | 'google' | 'openai' | 'mock';
  readonly model: string;
  generate(params: EvalProviderGenerateParams): Promise<string>;
}

/**
 * Strips leading/trailing Markdown code fences (e.g. ```tsx ... ```) when the
 * model wraps its entire response in a single fenced block.
 */
function stripOuterCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```$/.exec(trimmed);
  if (fenced?.[1] !== undefined) {
    return fenced[1].trim();
  }
  return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export interface AnthropicEvalProviderOptions {
  apiKey: string;
  model?: string;
  endpoint?: string;
  maxTokens?: number;
  fetchImpl?: FetchLike;
}

/**
 * Zero-dependency Anthropic Messages API adapter using Node 22 built-in `fetch`.
 */
export class AnthropicEvalProvider implements EvalModelProvider {
  readonly id: string;
  readonly provider = 'anthropic' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly maxTokens: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: AnthropicEvalProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('AnthropicEvalProvider requires a non-empty ANTHROPIC_API_KEY.');
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model ?? 'claude-sonnet-4-20250514';
    this.id = `anthropic:${this.model}`;
    this.endpoint = options.endpoint ?? 'https://api.anthropic.com/v1/messages';
    this.maxTokens = options.maxTokens ?? 4096;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async generate(params: EvalProviderGenerateParams): Promise<string> {
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: this.maxTokens,
        temperature: 0,
        system: params.systemPrompt,
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `Anthropic API error (${response.status} ${response.statusText}): ${errorText.slice(0, 300)}`,
      );
    }

    const payload: unknown = await response.json();
    if (!isRecord(payload) || !Array.isArray(payload.content)) {
      throw new Error('Unexpected Anthropic API response shape: missing content array.');
    }

    const textParts: string[] = [];
    for (const block of payload.content) {
      if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
        textParts.push(block.text);
      }
    }

    if (textParts.length === 0) {
      throw new Error('Anthropic API returned no text content blocks.');
    }

    return stripOuterCodeFences(textParts.join('\n'));
  }
}

export interface GeminiEvalProviderOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  maxOutputTokens?: number;
  fetchImpl?: FetchLike;
}

/**
 * Zero-dependency Google Gemini Generative Language API adapter using Node 22 built-in `fetch`.
 */
export class GeminiEvalProvider implements EvalModelProvider {
  readonly id: string;
  readonly provider = 'google' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly maxOutputTokens: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: GeminiEvalProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('GeminiEvalProvider requires a non-empty GEMINI_API_KEY.');
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model ?? 'gemini-2.5-pro';
    this.id = `google:${this.model}`;
    this.baseUrl = options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta/models';
    this.maxOutputTokens = options.maxOutputTokens ?? 8192;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async generate(params: EvalProviderGenerateParams): Promise<string> {
    const endpoint = `${this.baseUrl}/${encodeURIComponent(this.model)}:generateContent`;
    const response = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: params.systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: params.userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: this.maxOutputTokens,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `Gemini API error (${response.status} ${response.statusText}): ${errorText.slice(0, 300)}`,
      );
    }

    const payload: unknown = await response.json();
    if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
      throw new Error('Unexpected Gemini API response shape: missing candidates array.');
    }

    const firstCandidate = payload.candidates[0];
    if (!isRecord(firstCandidate) || !isRecord(firstCandidate.content)) {
      throw new Error('Unexpected Gemini API response shape: missing candidate content.');
    }

    const parts = firstCandidate.content.parts;
    if (!Array.isArray(parts)) {
      throw new Error('Unexpected Gemini API response shape: missing content parts.');
    }

    const textParts: string[] = [];
    for (const part of parts) {
      if (isRecord(part) && typeof part.text === 'string') {
        textParts.push(part.text);
      }
    }

    if (textParts.length === 0) {
      throw new Error('Gemini API returned no text parts.');
    }

    return stripOuterCodeFences(textParts.join('\n'));
  }
}

export interface OpenAIEvalProviderOptions {
  /** Required for api.openai.com; optional for local/internal OpenAI-compatible endpoints (`baseUrl` / `endpoint`). */
  apiKey?: string;
  model?: string;
  /** Base URL for OpenAI-compatible servers (e.g. `http://localhost:11434/v1` for Ollama/Qwen or an internal gateway). */
  baseUrl?: string;
  endpoint?: string;
  maxTokens?: number;
  fetchImpl?: FetchLike;
}

const DEFAULT_OPENAI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';

export function resolveOpenAIChatEndpoint(options: {
  baseUrl?: string;
  endpoint?: string;
}): string {
  const explicitEndpoint = options.endpoint?.trim();
  if (explicitEndpoint) {
    return explicitEndpoint;
  }
  const base = options.baseUrl?.trim();
  if (!base) {
    return DEFAULT_OPENAI_ENDPOINT;
  }
  const normalized = base.replace(/\/+$/, '');
  return normalized.endsWith('/chat/completions') ? normalized : `${normalized}/chat/completions`;
}

/**
 * Zero-dependency OpenAI Chat Completions API adapter using Node 22 built-in `fetch`.
 * Supports official OpenAI (`OPENAI_API_KEY`) as well as local/Enterprise OpenAI-compatible
 * endpoints (`OPENAI_BASE_URL`, e.g. Ollama, LM Studio, vLLM, Azure/internal gateways).
 */
export class OpenAIEvalProvider implements EvalModelProvider {
  readonly id: string;
  readonly provider = 'openai' as const;
  readonly model: string;
  private readonly apiKey?: string;
  private readonly endpoint: string;
  private readonly maxTokens: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: OpenAIEvalProviderOptions) {
    const hasCustomUrl = Boolean(options.baseUrl?.trim() || options.endpoint?.trim());
    const trimmedKey = options.apiKey?.trim();
    if (!trimmedKey && !hasCustomUrl) {
      throw new Error(
        'OpenAIEvalProvider requires a non-empty OPENAI_API_KEY (or a custom OPENAI_BASE_URL).',
      );
    }
    this.apiKey = trimmedKey || undefined;
    this.model = options.model ?? 'gpt-4o';
    this.endpoint = resolveOpenAIChatEndpoint({
      baseUrl: options.baseUrl,
      endpoint: options.endpoint,
    });
    this.id = hasCustomUrl ? `openai-compatible:${this.model}` : `openai:${this.model}`;
    this.maxTokens = options.maxTokens ?? 4096;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async generate(params: EvalProviderGenerateParams): Promise<string> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (this.apiKey) {
      headers.authorization = `Bearer ${this.apiKey}`;
    }

    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        max_tokens: this.maxTokens,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `OpenAI API error (${response.status} ${response.statusText}): ${errorText.slice(0, 300)}`,
      );
    }

    const payload: unknown = await response.json();
    if (!isRecord(payload) || !Array.isArray(payload.choices)) {
      throw new Error('Unexpected OpenAI API response shape: missing choices array.');
    }

    const firstChoice = payload.choices[0];
    if (
      !isRecord(firstChoice) ||
      !isRecord(firstChoice.message) ||
      typeof firstChoice.message.content !== 'string'
    ) {
      throw new Error('Unexpected OpenAI API response shape: missing message content.');
    }

    return stripOuterCodeFences(firstChoice.message.content);
  }
}

export type MockEvalMode = 'compliant' | 'hallucinating';

export interface DeterministicMockEvalProviderOptions {
  id?: string;
  model?: string;
  mode?: MockEvalMode;
}

const VALID_JSX_PROP_REGEX = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function toKebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .toLowerCase();
}

function resolveTargetComponents(
  contract: ComponentContract,
  targetNames?: readonly string[],
): ComponentDefinition[] {
  if (targetNames && targetNames.length > 0) {
    const matched: ComponentDefinition[] = [];
    const seen = new Set<string>();

    for (const target of targetNames) {
      const normalized = target.trim().toLowerCase();
      if (!normalized) {
        continue;
      }
      const found = contract.components.find(
        (component) =>
          component.name.toLowerCase() === normalized ||
          (component.tagName !== undefined && component.tagName.toLowerCase() === normalized),
      );
      if (found && !seen.has(found.name)) {
        seen.add(found.name);
        matched.push(found);
      }
    }

    if (matched.length > 0) {
      return matched;
    }
  }

  return contract.components.slice(0, 3);
}

function escapeDoubleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatTsxProp(prop: PropDefinition): string | null {
  if (!VALID_JSX_PROP_REGEX.test(prop.name)) {
    return null;
  }

  const firstAllowed = prop.type.values?.[0];
  if (firstAllowed !== undefined) {
    if (typeof firstAllowed === 'string') {
      return `${prop.name}="${escapeDoubleQuoted(firstAllowed)}"`;
    }
    if (typeof firstAllowed === 'boolean') {
      return firstAllowed ? prop.name : `${prop.name}={false}`;
    }
    return `${prop.name}={${firstAllowed}}`;
  }

  switch (prop.type.kind) {
    case 'boolean':
      return prop.name;
    case 'number':
      return `${prop.name}={1}`;
    case 'function':
      return `${prop.name}={() => {}}`;
    case 'array':
      return `${prop.name}={[]}`;
    case 'object':
      return `${prop.name}={{}}`;
    case 'node':
      return `${prop.name}="Content"`;
    case 'string':
    case 'enum':
    case 'union':
    case 'unknown':
      return `${prop.name}="Example"`;
  }
}

function formatHtmlAttribute(prop: PropDefinition): string | null {
  const attrName = prop.attribute ?? prop.name;
  if (!attrName) {
    return null;
  }

  const firstAllowed = prop.type.values?.[0];
  if (firstAllowed !== undefined) {
    if (typeof firstAllowed === 'boolean') {
      return firstAllowed ? attrName : null;
    }
    return `${attrName}="${escapeDoubleQuoted(String(firstAllowed))}"`;
  }

  switch (prop.type.kind) {
    case 'boolean':
      return attrName;
    case 'number':
      return `${attrName}="1"`;
    case 'function':
    case 'object':
    case 'array':
      return prop.required ? `${attrName}="example"` : null;
    case 'node':
    case 'string':
    case 'enum':
    case 'union':
    case 'unknown':
      return `${attrName}="Example"`;
  }
}

function pickInvalidEnumValue(values: readonly (string | number | boolean)[]): string {
  const allowedStrings = new Set(values.map((v) => String(v)));
  for (const candidate of ['xl', 'xxl', 'mega', 'invalid-option']) {
    if (!allowedStrings.has(candidate)) {
      return candidate;
    }
  }
  return 'invalid-enum-value';
}

function pickHallucinatedPropName(component: ComponentDefinition): string {
  const existing = new Set<string>();
  for (const prop of component.props) {
    existing.add(prop.name.toLowerCase());
    if (prop.attribute) {
      existing.add(prop.attribute.toLowerCase());
    }
  }

  for (const candidate of ['size', 'colorScheme', 'ghostMode', 'legacyTone']) {
    if (!existing.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return 'hallucinatedProp';
}

function pickInvalidSlotName(component: ComponentDefinition): string | null {
  const namedSlots = component.slots.filter((slot) => slot.name.length > 0);
  if (namedSlots.length === 0) {
    return null;
  }
  const declared = new Set(namedSlots.map((slot) => slot.name));
  for (const candidate of ['icon-left', 'actions', 'leading', 'invalid-slot']) {
    if (!declared.has(candidate)) {
      return candidate;
    }
  }
  return 'nonexistent-slot';
}

function selectCompliantProps(component: ComponentDefinition): PropDefinition[] {
  const selected: PropDefinition[] = [];
  const seen = new Set<string>();

  for (const prop of component.props) {
    if (prop.required) {
      selected.push(prop);
      seen.add(prop.name);
    }
  }

  // Include one optional enum prop (if available) to exercise contract enum compliance
  const optionalEnum = component.props.find(
    (prop) => !seen.has(prop.name) && prop.type.values !== undefined && prop.type.values.length > 0,
  );
  if (optionalEnum) {
    selected.push(optionalEnum);
  }

  return selected;
}

function buildCompliantTokensStyle(
  contract: ComponentContract,
  format: 'tsx' | 'html',
): string | null {
  const colorToken = contract.tokens.find(
    (token) => token.category === 'color' && token.cssVariable !== undefined,
  );
  const spacingToken = contract.tokens.find(
    (token) => token.category === 'spacing' && token.cssVariable !== undefined,
  );

  if (format === 'tsx') {
    const entries: string[] = [];
    if (colorToken?.cssVariable) {
      entries.push(`color: 'var(${colorToken.cssVariable})'`);
    }
    if (spacingToken?.cssVariable) {
      entries.push(`padding: 'var(${spacingToken.cssVariable})'`);
    }
    return entries.length > 0 ? ` style={{ ${entries.join(', ')} }}` : '';
  }

  const declarations: string[] = [];
  if (colorToken?.cssVariable) {
    declarations.push(`color: var(${colorToken.cssVariable})`);
  }
  if (spacingToken?.cssVariable) {
    declarations.push(`padding: var(${spacingToken.cssVariable})`);
  }
  return declarations.length > 0 ? ` style="${declarations.join('; ')};"` : '';
}

function renderCompliantTsx(
  contract: ComponentContract,
  components: readonly ComponentDefinition[],
): string {
  if (components.length === 0) {
    return 'export function EvalPreview() {\n  return <div />;\n}';
  }

  const importNames = new Set<string>();
  for (const component of components) {
    const rootName = component.name.split('.')[0];
    if (rootName && VALID_JSX_PROP_REGEX.test(rootName)) {
      importNames.add(rootName);
    }
  }

  const packageName =
    contract.designSystem.packageName ??
    components.find((c) => c.importPath)?.importPath ??
    '@design-system/components';
  const styleAttr = buildCompliantTokensStyle(contract, 'tsx') ?? '';

  const elements = components.map((component) => {
    const props = selectCompliantProps(component)
      .map(formatTsxProp)
      .filter((entry): entry is string => entry !== null);
    const propsText = props.length > 0 ? ` ${props.join(' ')}` : '';
    return `      <${component.name}${propsText}>${component.name}</${component.name}>`;
  });

  const importLine =
    importNames.size > 0
      ? `import { ${[...importNames].sort().join(', ')} } from '${packageName}';\n\n`
      : '';

  return `${importLine}export function EvalPreview() {\n  return (\n    <div${styleAttr}>\n${elements.join('\n')}\n    </div>\n  );\n}`;
}

function renderHallucinatingTsx(
  contract: ComponentContract,
  components: readonly ComponentDefinition[],
): string {
  if (components.length === 0) {
    return `export function EvalPreview() {\n  return <div style={{ color: '#ff0000', padding: '24px' }} />;\n}`;
  }

  const importNames = new Set<string>();
  for (const component of components) {
    const rootName = component.name.split('.')[0];
    if (rootName && VALID_JSX_PROP_REGEX.test(rootName)) {
      importNames.add(rootName);
    }
  }

  const packageName =
    contract.designSystem.packageName ??
    components.find((c) => c.importPath)?.importPath ??
    '@design-system/components';

  const elements = components.map((component) => {
    const attrs: string[] = [];
    const enumProp = component.props.find(
      (prop) =>
        VALID_JSX_PROP_REGEX.test(prop.name) &&
        prop.type.values !== undefined &&
        prop.type.values.length > 0,
    );
    if (enumProp?.type.values) {
      const invalidVal = pickInvalidEnumValue(enumProp.type.values);
      attrs.push(`${enumProp.name}="${invalidVal}"`);
    }

    const hallucinatedProp = pickHallucinatedPropName(component);
    if (hallucinatedProp === 'size') {
      attrs.push('size="xl"');
    } else {
      attrs.push(`${hallucinatedProp}="xl"`);
    }

    const propsText = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    return `      <${component.name}${propsText}>${component.name}</${component.name}>`;
  });

  const importLine =
    importNames.size > 0
      ? `import { ${[...importNames].sort().join(', ')} } from '${packageName}';\n\n`
      : '';

  return `${importLine}export function EvalPreview() {\n  return (\n    <div style={{ color: '#ff0000', padding: '24px' }}>\n${elements.join('\n')}\n    </div>\n  );\n}`;
}

function renderCompliantHtml(
  contract: ComponentContract,
  components: readonly ComponentDefinition[],
): string {
  const styleAttr = buildCompliantTokensStyle(contract, 'html') ?? '';
  if (components.length === 0) {
    return `<div${styleAttr}></div>`;
  }

  const elements = components.map((component) => {
    const tag = component.tagName ?? toKebabCase(component.name);
    const attrs = selectCompliantProps(component)
      .map(formatHtmlAttribute)
      .filter((entry): entry is string => entry !== null);
    const attrText = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    const firstNamedSlot = component.slots.find((slot) => slot.name.length > 0);
    if (firstNamedSlot) {
      return `  <${tag}${attrText}>\n    <span slot="${escapeDoubleQuoted(firstNamedSlot.name)}">${component.name}</span>\n    ${component.name}\n  </${tag}>`;
    }
    return `  <${tag}${attrText}>${component.name}</${tag}>`;
  });

  return `<div${styleAttr}>\n${elements.join('\n')}\n</div>`;
}

function renderHallucinatingHtml(components: readonly ComponentDefinition[]): string {
  if (components.length === 0) {
    return '<div style="color: #ff0000; padding: 24px;"></div>';
  }

  const elements = components.map((component) => {
    const tag = component.tagName ?? toKebabCase(component.name);
    const attrs: string[] = [];

    const enumProp = component.props.find(
      (prop) => prop.type.values !== undefined && prop.type.values.length > 0,
    );
    if (enumProp?.type.values) {
      const attrName = enumProp.attribute ?? enumProp.name;
      attrs.push(`${attrName}="${pickInvalidEnumValue(enumProp.type.values)}"`);
    }

    const hallucinatedAttr = toKebabCase(pickHallucinatedPropName(component));
    attrs.push(`${hallucinatedAttr}="xl"`);

    const invalidSlot = pickInvalidSlotName(component);
    if (invalidSlot) {
      return `  <${tag} ${attrs.join(' ')}>\n    <span slot="${invalidSlot}">${component.name}</span>\n    ${component.name}\n  </${tag}>`;
    }
    return `  <${tag} ${attrs.join(' ')}>${component.name}</${tag}>`;
  });

  return `<div style="color: #ff0000; padding: 24px;">\n${elements.join('\n')}\n</div>`;
}

/**
 * Deterministic mock model provider for offline tests and `--dry-run` CI workflows.
 *
 * - `'compliant'` mode inspects `params.contract` and `params.task.targetComponents`
 *   to emit valid TSX or HTML using actual required props, allowed enum values, valid slots,
 *   and CSS variable design tokens.
 * - `'hallucinating'` mode emits deliberate, realistic hallucinations (invalid enum values,
 *   hallucinated props such as `size="xl"`, missing required props, invalid slots, and raw
 *   `#ff0000` / `24px` inline style bypasses).
 */
export class DeterministicMockEvalProvider implements EvalModelProvider {
  readonly id: string;
  readonly provider = 'mock' as const;
  readonly model: string;
  readonly mode: MockEvalMode;

  constructor(options?: DeterministicMockEvalProviderOptions) {
    this.mode = options?.mode ?? 'compliant';
    this.model = options?.model ?? `mock-${this.mode}`;
    this.id = options?.id ?? `mock:${this.model}`;
  }

  async generate(params: EvalProviderGenerateParams): Promise<string> {
    const targetComponents = resolveTargetComponents(params.contract, params.task.targetComponents);
    const useHtml =
      targetComponents.length > 0
        ? targetComponents.every((component) => component.framework === 'web-components')
        : params.contract.designSystem.framework === 'web-components';

    if (this.mode === 'compliant') {
      return useHtml
        ? renderCompliantHtml(params.contract, targetComponents)
        : renderCompliantTsx(params.contract, targetComponents);
    }

    return useHtml
      ? renderHallucinatingHtml(targetComponents)
      : renderHallucinatingTsx(params.contract, targetComponents);
  }
}

export interface CreateEvalProvidersOptions {
  dryRun?: boolean;
  env?: Record<string, string | undefined>;
  mockMode?: MockEvalMode;
  fetchImpl?: FetchLike;
}

/**
 * Instantiates configured BYOK model providers from environment variables
 * (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`), or a deterministic
 * `DeterministicMockEvalProvider` when `dryRun: true`.
 */
export function createEvalProvidersFromEnv(
  options?: CreateEvalProvidersOptions,
): EvalModelProvider[] {
  if (options?.dryRun) {
    return [
      new DeterministicMockEvalProvider({
        mode: options.mockMode ?? 'compliant',
      }),
    ];
  }

  const env = options?.env ?? process.env;
  const providers: EvalModelProvider[] = [];

  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    providers.push(
      new AnthropicEvalProvider({
        apiKey: anthropicKey,
        model: env.ANTHROPIC_MODEL?.trim() || undefined,
        fetchImpl: options?.fetchImpl,
      }),
    );
  }

  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    providers.push(
      new GeminiEvalProvider({
        apiKey: geminiKey,
        model: env.GEMINI_MODEL?.trim() || undefined,
        fetchImpl: options?.fetchImpl,
      }),
    );
  }

  const openaiKey = env.OPENAI_API_KEY?.trim();
  const openaiBaseUrl = env.OPENAI_BASE_URL?.trim();
  if (openaiKey || openaiBaseUrl) {
    providers.push(
      new OpenAIEvalProvider({
        apiKey: openaiKey || undefined,
        baseUrl: openaiBaseUrl || undefined,
        model: env.OPENAI_MODEL?.trim() || undefined,
        fetchImpl: options?.fetchImpl,
      }),
    );
  }

  return providers;
}
