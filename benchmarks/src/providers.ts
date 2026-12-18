import type { ComponentFramework } from '@ds-linter/core';

export interface ModelGenerateMetadata {
  designSystemId?: string;
  taskId?: string;
  mode?: 'baseline' | 'compiled';
  framework?: ComponentFramework;
}

export interface ModelGenerateParams {
  systemPrompt: string;
  userPrompt: string;
  metadata?: ModelGenerateMetadata;
}

export interface ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  generate(params: ModelGenerateParams): Promise<string>;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

/**
 * Strips leading/trailing Markdown code fences (e.g. ```tsx ... ```) from an LLM response.
 */
export function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```$/m.exec(trimmed);
  if (fenced?.[1] !== undefined) {
    return fenced[1].trim();
  }
  return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

async function fetchWithRetry(
  fetchImpl: FetchLike,
  input: string | URL,
  init: RequestInit,
  options: { maxRetries: number; baseDelayMs: number },
): Promise<Response> {
  let attempt = 0;
  for (;;) {
    const response = await fetchImpl(input, init);
    if (!RETRYABLE_HTTP_STATUSES.has(response.status) || attempt >= options.maxRetries) {
      return response;
    }

    const retryAfterHeader = response.headers.get('retry-after');
    const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : Number.NaN;
    const delayMs =
      Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(30_000, retryAfterSec * 1000)
        : options.baseDelayMs * 2 ** attempt;

    attempt += 1;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

export interface AnthropicProviderOptions {
  apiKey: string;
  model?: string;
  endpoint?: string;
  maxTokens?: number;
  fetchImpl?: FetchLike;
}

/**
 * Zero-dependency Anthropic Messages API adapter using Node 22 built-in `fetch`.
 */
export class AnthropicProvider implements ModelProvider {
  readonly id: string;
  readonly name = 'Anthropic';
  readonly model: string;
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly maxTokens: number;
  private readonly fetchImpl: FetchLike;
  private readonly maxRetries: number;

  constructor(options: AnthropicProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('AnthropicProvider requires a non-empty ANTHROPIC_API_KEY.');
    }
    this.apiKey = options.apiKey;
    this.model = options.model ?? 'claude-sonnet-4-20250514';
    this.id = `anthropic:${this.model}`;
    this.endpoint = options.endpoint ?? 'https://api.anthropic.com/v1/messages';
    this.maxTokens = options.maxTokens ?? 4096;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.maxRetries = options.fetchImpl ? 0 : 4;
  }

  async generate(params: ModelGenerateParams): Promise<string> {
    const response = await fetchWithRetry(
      this.fetchImpl,
      this.endpoint,
      {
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
      },
      { maxRetries: this.maxRetries, baseDelayMs: 1500 },
    );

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

    return stripCodeFences(textParts.join('\n'));
  }
}

export interface GeminiProviderOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  maxOutputTokens?: number;
  fetchImpl?: FetchLike;
}

/**
 * Zero-dependency Google Gemini Generative Language API adapter using Node 22 built-in `fetch`.
 */
export class GeminiProvider implements ModelProvider {
  readonly id: string;
  readonly name = 'Google Gemini';
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly maxOutputTokens: number;
  private readonly fetchImpl: FetchLike;
  private readonly maxRetries: number;

  constructor(options: GeminiProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('GeminiProvider requires a non-empty GEMINI_API_KEY.');
    }
    this.apiKey = options.apiKey;
    this.model = options.model ?? 'gemini-2.5-pro';
    this.id = `gemini:${this.model}`;
    this.baseUrl = options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta/models';
    this.maxOutputTokens = options.maxOutputTokens ?? 8192;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.maxRetries = options.fetchImpl ? 0 : 4;
  }

  async generate(params: ModelGenerateParams): Promise<string> {
    const endpoint = `${this.baseUrl}/${encodeURIComponent(this.model)}:generateContent`;
    const response = await fetchWithRetry(
      this.fetchImpl,
      endpoint,
      {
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
      },
      { maxRetries: this.maxRetries, baseDelayMs: 1500 },
    );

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

    return stripCodeFences(textParts.join('\n'));
  }
}

export interface OpenAIProviderOptions {
  /** Required for api.openai.com; optional for local/internal OpenAI-compatible endpoints (`baseUrl` / `endpoint`). */
  apiKey?: string;
  model?: string;
  /** Base URL for OpenAI-compatible servers (e.g. `http://localhost:11434/v1` for Ollama/Qwen). */
  baseUrl?: string;
  endpoint?: string;
  maxTokens?: number;
  fetchImpl?: FetchLike;
}

const DEFAULT_OPENAI_CHAT_ENDPOINT = 'https://api.openai.com/v1/chat/completions';

function resolveOpenAIEndpoint(options: { baseUrl?: string; endpoint?: string }): string {
  const explicit = options.endpoint?.trim();
  if (explicit) return explicit;
  const base = options.baseUrl?.trim();
  if (!base) return DEFAULT_OPENAI_CHAT_ENDPOINT;
  const normalized = base.replace(/\/+$/, '');
  return normalized.endsWith('/chat/completions') ? normalized : `${normalized}/chat/completions`;
}

/**
 * Zero-dependency OpenAI Chat Completions API adapter using Node 22 built-in `fetch`.
 * Also supports local/Enterprise OpenAI-compatible endpoints via `OPENAI_BASE_URL`.
 */
export class OpenAIProvider implements ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  private readonly apiKey?: string;
  private readonly endpoint: string;
  private readonly maxTokens: number;
  private readonly fetchImpl: FetchLike;
  private readonly maxRetries: number;

  constructor(options: OpenAIProviderOptions) {
    const hasCustomUrl = Boolean(options.baseUrl?.trim() || options.endpoint?.trim());
    const trimmedKey = options.apiKey?.trim();
    if (!trimmedKey && !hasCustomUrl) {
      throw new Error(
        'OpenAIProvider requires a non-empty OPENAI_API_KEY (or a custom OPENAI_BASE_URL).',
      );
    }
    this.apiKey = trimmedKey || undefined;
    this.model = options.model ?? 'gpt-4o';
    this.endpoint = resolveOpenAIEndpoint({
      baseUrl: options.baseUrl,
      endpoint: options.endpoint,
    });
    this.name = hasCustomUrl ? 'OpenAI-Compatible' : 'OpenAI';
    this.id = hasCustomUrl ? `openai-compatible:${this.model}` : `openai:${this.model}`;
    this.maxTokens = options.maxTokens ?? 4096;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.maxRetries = options.fetchImpl ? 0 : 4;
  }

  async generate(params: ModelGenerateParams): Promise<string> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (this.apiKey) {
      headers.authorization = `Bearer ${this.apiKey}`;
    }

    const response = await fetchWithRetry(
      this.fetchImpl,
      this.endpoint,
      {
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
      },
      { maxRetries: this.maxRetries, baseDelayMs: 1500 },
    );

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

    return stripCodeFences(firstChoice.message.content);
  }
}

type FixtureMode = 'baseline' | 'compiled';

interface SystemTaskFixtures {
  baseline: string;
  compiled: string;
}

const MOCK_FIXTURES: Record<string, Record<string, SystemTaskFixtures>> = {
  shoelace: {
    'data-table-actions': {
      baseline: `<div style="padding: 16px; background-color: #f4f4f5;">
  <table>
    <tbody>
      <tr>
        <td>Ada Lovelace</td>
        <td>Admin</td>
        <td><sl-badge color="success" size="sm">Active</sl-badge></td>
        <td>
          <sl-dropdown>
            <sl-button slot="activator" size="sm" variant="default">Actions</sl-button>
            <sl-menu>
              <sl-menu-item value="edit">Edit</sl-menu-item>
              <sl-menu-item value="disable">Disable</sl-menu-item>
              <sl-menu-item value="delete" color="danger">Delete</sl-menu-item>
            </sl-menu>
          </sl-dropdown>
        </td>
      </tr>
    </tbody>
  </table>
</div>`,
      compiled: `<div style="padding: var(--sl-spacing-medium); background-color: var(--sl-color-neutral-100);">
  <table>
    <tbody>
      <tr>
        <td>Ada Lovelace</td>
        <td>Admin</td>
        <td><sl-badge variant="success" pill>Active</sl-badge></td>
        <td>
          <sl-dropdown placement="bottom-end">
            <sl-button slot="trigger" size="small" variant="default" caret>Actions</sl-button>
            <sl-menu>
              <sl-menu-item value="edit">Edit</sl-menu-item>
              <sl-menu-item value="disable">Disable</sl-menu-item>
              <sl-menu-item value="delete">Delete</sl-menu-item>
            </sl-menu>
          </sl-dropdown>
        </td>
      </tr>
    </tbody>
  </table>
</div>`,
    },
    'validated-form': {
      baseline: `<form style="padding: 20px; color: #3f3f46;">
  <sl-input label="Email" type="email" size="md" error="Invalid email" required></sl-input>
  <sl-select label="Role" size="md">
    <sl-option>Admin</sl-option>
    <sl-option>Viewer</sl-option>
  </sl-select>
  <sl-switch size="md" checked>Notifications</sl-switch>
  <sl-button variant="primary" size="lg" type="submit">
    <span slot="icon-left">Save</span>
    Save Changes
  </sl-button>
  <sl-button variant="secondary" size="lg" type="button">Cancel</sl-button>
</form>`,
      compiled: `<form style="padding: var(--sl-spacing-large); color: var(--sl-color-neutral-700);">
  <sl-input name="email" label="Email" type="email" size="medium" help-text="Enter a valid work email" required></sl-input>
  <sl-select name="role" label="Role" size="medium" required>
    <sl-option value="admin">Admin</sl-option>
    <sl-option value="viewer">Viewer</sl-option>
  </sl-select>
  <sl-switch name="notifications" size="medium" checked>Notifications</sl-switch>
  <sl-button variant="primary" size="medium" type="submit">
    <span slot="prefix">*</span>
    Save Changes
  </sl-button>
  <sl-button variant="default" size="medium" type="button">Cancel</sl-button>
</form>`,
    },
    'destructive-modal': {
      baseline: `<div style="padding: 16px;">
  <sl-button color="danger" size="md">Delete Project</sl-button>
  <sl-dialog open title="Delete Project">
    <sl-alert open variant="error">
      <span slot="leading">!</span>
      This action cannot be undone.
    </sl-alert>
    <sl-input label="Type project name" size="md"></sl-input>
    <sl-button slot="actions" variant="default">Cancel</sl-button>
    <sl-button slot="actions" variant="danger">Delete</sl-button>
  </sl-dialog>
</div>`,
      compiled: `<div style="padding: var(--sl-spacing-medium);">
  <sl-button variant="danger" size="medium">Delete Project</sl-button>
  <sl-dialog open label="Delete Project">
    <sl-alert open variant="warning">
      <span slot="icon">!</span>
      This action cannot be undone.
    </sl-alert>
    <sl-input label="Type project name" size="medium" required></sl-input>
    <sl-button slot="footer" variant="default" size="medium">Cancel</sl-button>
    <sl-button slot="footer" variant="danger" size="medium">Delete</sl-button>
  </sl-dialog>
</div>`,
    },
    'filterable-toolbar': {
      baseline: `<div style="gap: 12px; background-color: #f4f4f5;">
  <sl-input type="search" placeholder="Search items" size="sm" clearable></sl-input>
  <sl-select placeholder="Status" size="sm">
    <sl-option value="active">Active</sl-option>
    <sl-option value="archived">Archived</sl-option>
  </sl-select>
  <sl-tag color="primary" size="sm" removable>Active</sl-tag>
  <sl-button variant="primary" size="sm">
    <span slot="icon-left">+</span>
    New Item
  </sl-button>
</div>`,
      compiled: `<div style="gap: var(--sl-spacing-small); background-color: var(--sl-color-neutral-100);">
  <sl-input type="search" placeholder="Search items" size="small" clearable></sl-input>
  <sl-select placeholder="Status" size="small" clearable>
    <sl-option value="active">Active</sl-option>
    <sl-option value="archived">Archived</sl-option>
  </sl-select>
  <sl-tag variant="primary" size="small" removable>Active</sl-tag>
  <sl-button variant="primary" size="small">
    <span slot="prefix">+</span>
    New Item
  </sl-button>
</div>`,
    },
    'settings-panel': {
      baseline: `<div style="padding: 16px;">
  <sl-tab-group>
    <sl-tab slot="nav">General</sl-tab>
    <sl-tab slot="nav" active>API Keys</sl-tab>
    <sl-tab slot="nav">Webhooks</sl-tab>
    <sl-tab-panel>General settings</sl-tab-panel>
    <sl-tab-panel active>
      <sl-card>
        <span slot="title">Production API Key</span>
        <sl-alert open variant="warning">Rotate keys every 90 days.</sl-alert>
        <sl-copy-button text="sk_live_example"></sl-copy-button>
        <sl-button slot="footer" variant="primary" size="md">Create Key</sl-button>
      </sl-card>
    </sl-tab-panel>
  </sl-tab-group>
</div>`,
      compiled: `<div style="padding: var(--sl-spacing-medium);">
  <sl-tab-group placement="top">
    <sl-tab slot="nav" panel="general">General</sl-tab>
    <sl-tab slot="nav" panel="api-keys" active>API Keys</sl-tab>
    <sl-tab slot="nav" panel="webhooks">Webhooks</sl-tab>
    <sl-tab-panel name="general">General settings</sl-tab-panel>
    <sl-tab-panel name="api-keys" active>
      <sl-card>
        <span slot="header">Production API Key</span>
        <sl-alert open variant="warning">Rotate keys every 90 days.</sl-alert>
        <sl-copy-button value="sk_live_example" copy-label="Copy key"></sl-copy-button>
        <sl-button slot="footer" variant="primary" size="medium">Create Key</sl-button>
      </sl-card>
    </sl-tab-panel>
  </sl-tab-group>
</div>`,
    },
  },
  'spectrum-wc': {
    'data-table-actions': {
      baseline: `<div style="padding: 16px; background-color: #f8f8f8;">
  <table>
    <tbody>
      <tr>
        <td>Grace Hopper</td>
        <td>Owner</td>
        <td><sp-badge variant="success" size="md">Active</sp-badge></td>
        <td>
          <sp-action-menu size="md">
            <sp-menu-item value="edit">Edit</sp-menu-item>
            <sp-menu-item value="disable">Disable</sp-menu-item>
            <sp-menu-item value="delete" variant="danger">Delete</sp-menu-item>
          </sp-action-menu>
        </td>
      </tr>
    </tbody>
  </table>
</div>`,
      compiled: `<div style="padding: var(--spectrum-spacing-300); background-color: var(--spectrum-gray-100);">
  <table>
    <tbody>
      <tr>
        <td>Grace Hopper</td>
        <td>Owner</td>
        <td><sp-badge variant="positive" size="m">Active</sp-badge></td>
        <td>
          <sp-action-menu label="Row actions" size="m" quiet>
            <sp-menu-item value="edit">Edit</sp-menu-item>
            <sp-menu-item value="disable">Disable</sp-menu-item>
            <sp-menu-item value="delete">Delete</sp-menu-item>
          </sp-action-menu>
        </td>
      </tr>
    </tbody>
  </table>
</div>`,
    },
    'validated-form': {
      baseline: `<form style="padding: 16px;">
  <sp-textfield name="email" type="email" size="lg" error="Invalid email" invalid required></sp-textfield>
  <sp-picker size="lg" value="admin">
    <sp-menu-item value="admin">Admin</sp-menu-item>
    <sp-menu-item value="editor">Editor</sp-menu-item>
  </sp-picker>
  <sp-switch size="lg" checked>Enable notifications</sp-switch>
  <sp-button variant="primary" size="lg" type="submit">
    <span slot="prefix">*</span>
    Save
  </sp-button>
  <sp-button variant="secondary" size="lg" type="button">Cancel</sp-button>
</form>`,
      compiled: `<form style="padding: var(--spectrum-spacing-300);">
  <sp-textfield name="email" type="email" size="l" invalid required></sp-textfield>
  <sp-picker label="Role" size="l" value="admin">
    <sp-menu-item value="admin">Admin</sp-menu-item>
    <sp-menu-item value="editor">Editor</sp-menu-item>
  </sp-picker>
  <sp-switch size="l" checked emphasized>Enable notifications</sp-switch>
  <sp-button variant="accent" treatment="fill" size="l" type="submit">
    <span slot="icon">*</span>
    Save
  </sp-button>
  <sp-button variant="secondary" treatment="outline" size="l" type="button">Cancel</sp-button>
</form>`,
    },
    'destructive-modal': {
      baseline: `<div style="padding: 16px; color: #d7373f;">
  <sp-button variant="danger" size="lg">Delete Project</sp-button>
  <sp-dialog-wrapper open title="Delete Project" size="md">
    <sp-alert-banner open variant="warning">This action is irreversible.</sp-alert-banner>
    <sp-textfield placeholder="Confirm project name" size="md"></sp-textfield>
    <sp-button slot="actions" variant="secondary" size="md">Cancel</sp-button>
    <sp-button slot="actions" variant="danger" size="md">Delete</sp-button>
  </sp-dialog-wrapper>
</div>`,
      compiled: `<div style="padding: var(--spectrum-spacing-300); color: var(--spectrum-negative-color-900);">
  <sp-button variant="negative" treatment="fill" size="m">Delete Project</sp-button>
  <sp-dialog-wrapper open headline="Delete Project" confirm-label="Delete" cancel-label="Cancel" size="m" underlay error>
    <sp-alert-banner open variant="negative">This action is irreversible.</sp-alert-banner>
    <sp-textfield placeholder="Confirm project name" size="m" required></sp-textfield>
    <sp-button slot="footer" variant="secondary" treatment="outline" size="m">Cancel</sp-button>
    <sp-button slot="footer" variant="negative" treatment="fill" size="m">Delete</sp-button>
  </sp-dialog-wrapper>
</div>`,
    },
    'filterable-toolbar': {
      baseline: `<div style="gap: 12px;">
  <sp-search placeholder="Search items" size="sm"></sp-search>
  <sp-picker size="sm" value="open">
    <sp-menu-item value="open">Open</sp-menu-item>
    <sp-menu-item value="closed">Closed</sp-menu-item>
  </sp-picker>
  <sp-tag size="sm" removable>Open</sp-tag>
  <sp-button variant="primary" size="sm">New Item</sp-button>
</div>`,
      compiled: `<div style="gap: var(--spectrum-spacing-200);">
  <sp-search placeholder="Search items" size="s"></sp-search>
  <sp-picker label="Status" size="s" value="open">
    <sp-menu-item value="open">Open</sp-menu-item>
    <sp-menu-item value="closed">Closed</sp-menu-item>
  </sp-picker>
  <sp-tag size="s" deletable>Open</sp-tag>
  <sp-button variant="accent" treatment="fill" size="s">New Item</sp-button>
</div>`,
    },
    'settings-panel': {
      baseline: `<div style="padding: 16px;">
  <sp-tabs size="md">
    <sp-tab value="general">General</sp-tab>
    <sp-tab value="keys">API Keys</sp-tab>
    <sp-tab value="webhooks">Webhooks</sp-tab>
    <sp-tab-panel value="keys">
      <sp-alert-banner open variant="warning">Rotate keys regularly.</sp-alert-banner>
      <sp-textfield value="sk_live_example" size="md" readonly></sp-textfield>
      <sp-button variant="primary" size="md">Generate Key</sp-button>
    </sp-tab-panel>
  </sp-tabs>
</div>`,
      compiled: `<div style="padding: var(--spectrum-spacing-300);">
  <sp-tabs selected="keys" size="m">
    <sp-tab value="general" label="General"></sp-tab>
    <sp-tab value="keys" label="API Keys"></sp-tab>
    <sp-tab value="webhooks" label="Webhooks"></sp-tab>
    <sp-tab-panel value="keys">
      <sp-alert-banner open variant="info">Rotate keys regularly.</sp-alert-banner>
      <sp-textfield value="sk_live_example" size="m" readonly></sp-textfield>
      <sp-button variant="accent" treatment="fill" size="m">Generate Key</sp-button>
    </sp-tab-panel>
  </sp-tabs>
</div>`,
    },
  },
  'primer-react': {
    'data-table-actions': {
      baseline: `import { ActionList, ActionListItem, ActionMenu, Button, Label } from '@primer/react';

export function UserTable() {
  return (
    <div style={{ padding: '16px', backgroundColor: '#f6f8fa' }}>
      <Label color="green" size="md">Active</Label>
      <ActionMenu>
        <Button variant="secondary" size="sm">Actions</Button>
        <ActionList variant="inset">
          <ActionListItem>Edit</ActionListItem>
          <ActionListItem>Disable</ActionListItem>
          <ActionListItem variant="critical">Delete</ActionListItem>
        </ActionList>
      </ActionMenu>
    </div>
  );
}`,
      compiled: `import { ActionList, ActionListItem, ActionMenu, Button, Label } from '@primer/react';

export function UserTable() {
  return (
    <div style={{ padding: 'var(--base-size-16)', backgroundColor: 'var(--bgColor-muted)' }}>
      <Label variant="success" size="small">Active</Label>
      <ActionMenu>
        <Button variant="default" size="small">Actions</Button>
        <ActionList variant="inset" showDividers>
          <ActionListItem variant="default">Edit</ActionListItem>
          <ActionListItem variant="default">Disable</ActionListItem>
          <ActionListItem variant="danger">Delete</ActionListItem>
        </ActionList>
      </ActionMenu>
    </div>
  );
}`,
    },
    'validated-form': {
      baseline: `import { Button, Select, TextInput, ToggleSwitch } from '@primer/react';

export function AccountSettingsForm() {
  return (
    <form style={{ padding: '16px', color: '#1f2328' }}>
      <TextInput name="email" type="email" size="md" isInvalid required />
      <Select name="role" size="md" validationStatus="invalid" />
      <ToggleSwitch size="lg" checked />
      <Button variant="primary" size="md" type="submit">Save</Button>
      <Button variant="secondary" size="md" type="button">Cancel</Button>
    </form>
  );
}`,
      compiled: `import { Button, Select, TextInput, ToggleSwitch } from '@primer/react';

export function AccountSettingsForm() {
  return (
    <form style={{ padding: 'var(--base-size-16)', color: 'var(--fgColor-default)' }}>
      <TextInput name="email" type="email" size="medium" validationStatus="error" block required />
      <Select name="role" size="medium" validationStatus="success" block required />
      <ToggleSwitch size="medium" checked statusLabelPosition="end" />
      <Button variant="primary" size="medium" type="submit">Save</Button>
      <Button variant="default" size="medium" type="button">Cancel</Button>
    </form>
  );
}`,
    },
    'destructive-modal': {
      baseline: `import { Banner, Button, Dialog, TextInput } from '@primer/react';

export function DeleteProjectModal() {
  return (
    <div style={{ padding: '16px', color: '#d1242f' }}>
      <Button color="danger" size="md">Delete Project</Button>
      <Dialog isOpen={true} width="md">
        <Banner variant="error" title="Warning" description="This cannot be undone." />
        <TextInput placeholder="Confirm name" size="md" />
        <Button variant="default" size="md">Cancel</Button>
        <Button variant="danger" size="md">Delete</Button>
      </Dialog>
    </div>
  );
}`,
      compiled: `import { Banner, Button, Dialog, TextInput } from '@primer/react';

export function DeleteProjectModal({ onClose }: { onClose: () => void }) {
  return (
    <div style={{ padding: 'var(--base-size-16)', color: 'var(--fgColor-danger)' }}>
      <Button variant="danger" size="medium">Delete Project</Button>
      <Dialog title="Delete Project" width="medium" onClose={onClose}>
        <Banner variant="critical" title="Warning" description="This cannot be undone." />
        <TextInput placeholder="Confirm name" size="medium" block required />
        <Button variant="default" size="medium">Cancel</Button>
        <Button variant="danger" size="medium">Delete</Button>
      </Dialog>
    </div>
  );
}`,
    },
    'filterable-toolbar': {
      baseline: `import { Button, Select, TextInput, Token } from '@primer/react';

export function FilterToolbar() {
  return (
    <div style={{ gap: '12px', borderRadius: '6px' }}>
      <TextInput type="search" placeholder="Search" size="sm" />
      <Select name="status" size="sm" />
      <Token label="Active" size="sm" />
      <Button variant="primary" size="sm">New Item</Button>
    </div>
  );
}`,
      compiled: `import { Button, Select, TextInput, Token } from '@primer/react';

export function FilterToolbar() {
  return (
    <div style={{ gap: 'var(--base-size-16)', borderRadius: 'var(--borderRadius-medium)' }}>
      <TextInput type="search" placeholder="Search" size="small" />
      <Select name="status" size="small" />
      <Token text="Active" size="small" isSelected />
      <Button variant="primary" size="small">New Item</Button>
    </div>
  );
}`,
    },
    'settings-panel': {
      baseline: `import { Banner, Button, TextInput, UnderlineNav, UnderlineNavItem } from '@primer/react';

export function ApiKeysSettings() {
  return (
    <div style={{ padding: '16px', backgroundColor: '#ffffff' }}>
      <UnderlineNav>
        <UnderlineNavItem href="#general">General</UnderlineNavItem>
        <UnderlineNavItem href="#keys" active>API Keys</UnderlineNavItem>
        <UnderlineNavItem href="#webhooks">Webhooks</UnderlineNavItem>
      </UnderlineNav>
      <Banner variant="danger" title="Rotate keys regularly" />
      <TextInput value="sk_live_example" size="md" />
      <Button variant="primary" size="md">Create Key</Button>
    </div>
  );
}`,
      compiled: `import { Banner, Button, TextInput, UnderlineNav, UnderlineNavItem } from '@primer/react';

export function ApiKeysSettings() {
  return (
    <div style={{ padding: 'var(--base-size-16)', backgroundColor: 'var(--bgColor-default)' }}>
      <UnderlineNav>
        <UnderlineNavItem href="#general">General</UnderlineNavItem>
        <UnderlineNavItem href="#keys">API Keys</UnderlineNavItem>
        <UnderlineNavItem href="#webhooks">Webhooks</UnderlineNavItem>
      </UnderlineNav>
      <Banner variant="warning" title="Rotate keys regularly" />
      <TextInput value="sk_live_example" size="medium" readOnly />
      <Button variant="primary" size="medium">Create Key</Button>
    </div>
  );
}`,
    },
  },
  mantine: {
    'data-table-actions': {
      baseline: `import { Badge, Button, Menu, MenuItem } from '@mantine/core';

export function UserTable() {
  return (
    <div style={{ padding: '16px', backgroundColor: '#f1f3f5' }}>
      <Badge variant="solid" size="medium" color="green">Active</Badge>
      <Menu position="bottom-end" shadow="medium">
        <Button variant="secondary" size="small">Actions</Button>
        <MenuItem>Edit</MenuItem>
        <MenuItem>Disable</MenuItem>
        <MenuItem color="red" icon="trash">Delete</MenuItem>
      </Menu>
    </div>
  );
}`,
      compiled: `import { Badge, Button, Menu, MenuItem } from '@mantine/core';

export function UserTable() {
  return (
    <div style={{ padding: 'var(--mantine-spacing-md)', backgroundColor: 'var(--mantine-color-gray-1)' }}>
      <Badge variant="light" size="md" color="green">Active</Badge>
      <Menu position="bottom-end" shadow="md">
        <Button variant="default" size="sm">Actions</Button>
        <MenuItem>Edit</MenuItem>
        <MenuItem>Disable</MenuItem>
        <MenuItem color="red">Delete</MenuItem>
      </Menu>
    </div>
  );
}`,
    },
    'validated-form': {
      baseline: `import { Button, Select, Switch, TextInput } from '@mantine/core';

export function AccountSettingsForm() {
  return (
    <form style={{ padding: '16px' }}>
      <TextInput label="Email" type="email" size="medium" error="Invalid email" required />
      <Select label="Role" options={['Admin', 'Member']} size="medium" />
      <Switch label="Notifications" size="medium" checked />
      <Button variant="primary" size="medium" type="submit">Save</Button>
      <Button variant="secondary" size="medium" type="button">Cancel</Button>
    </form>
  );
}`,
      compiled: `import { Button, Select, Switch, TextInput } from '@mantine/core';

export function AccountSettingsForm() {
  return (
    <form style={{ padding: 'var(--mantine-spacing-md)' }}>
      <TextInput label="Email" type="email" size="md" error="Invalid email" required />
      <Select label="Role" data={['Admin', 'Member']} size="md" clearable />
      <Switch label="Notifications" size="md" checked />
      <Button variant="filled" color="blue" size="md" type="submit">Save</Button>
      <Button variant="default" size="md" type="button">Cancel</Button>
    </form>
  );
}`,
    },
    'destructive-modal': {
      baseline: `import { Alert, Button, Modal, TextInput } from '@mantine/core';

export function DeleteProjectModal({ onClose }: { onClose: () => void }) {
  return (
    <div style={{ padding: '16px', color: '#fa5252' }}>
      <Button variant="danger" size="medium">Delete Project</Button>
      <Modal open={true} onClose={onClose} title="Delete Project" size="medium">
        <Alert variant="warning" color="red" title="Irreversible action">
          This will permanently delete the project.
        </Alert>
        <TextInput label="Confirm project name" size="medium" />
        <Button variant="default" size="md">Cancel</Button>
        <Button variant="danger" size="md">Delete</Button>
      </Modal>
    </div>
  );
}`,
      compiled: `import { Alert, Button, Modal, TextInput } from '@mantine/core';

export function DeleteProjectModal({ onClose }: { onClose: () => void }) {
  return (
    <div style={{ padding: 'var(--mantine-spacing-md)', color: 'var(--mantine-color-red-6)' }}>
      <Button variant="filled" color="red" size="md">Delete Project</Button>
      <Modal opened={true} onClose={onClose} title="Delete Project" size="md" centered>
        <Alert variant="light" color="red" title="Irreversible action">
          This will permanently delete the project.
        </Alert>
        <TextInput label="Confirm project name" size="md" required />
        <Button variant="default" size="md">Cancel</Button>
        <Button variant="filled" color="red" size="md">Delete</Button>
      </Modal>
    </div>
  );
}`,
    },
    'filterable-toolbar': {
      baseline: `import { Button, Pill, Select, TextInput } from '@mantine/core';

export function FilterToolbar() {
  return (
    <div style={{ gap: '12px', borderRadius: '8px' }}>
      <TextInput type="search" placeholder="Search" size="small" />
      <Select placeholder="Status" options={['Active', 'Archived']} size="small" />
      <Pill size="small" removable>Active</Pill>
      <Button variant="primary" size="small">New Item</Button>
    </div>
  );
}`,
      compiled: `import { Button, Pill, Select, TextInput } from '@mantine/core';

export function FilterToolbar() {
  return (
    <div style={{ gap: 'var(--mantine-spacing-sm)', borderRadius: 'var(--mantine-radius-md)' }}>
      <TextInput type="search" placeholder="Search" size="sm" />
      <Select placeholder="Status" data={['Active', 'Archived']} size="sm" clearable />
      <Pill size="sm" withRemoveButton>Active</Pill>
      <Button variant="filled" color="blue" size="sm">New Item</Button>
    </div>
  );
}`,
    },
    'settings-panel': {
      baseline: `import { Alert, Button, Card, CopyButton, Tabs, TabsPanel, TabsTab } from '@mantine/core';

export function ApiKeysSettings() {
  return (
    <div style={{ padding: '16px' }}>
      <Tabs defaultValue="keys" variant="underline">
        <TabsTab>General</TabsTab>
        <TabsTab value="keys">API Keys</TabsTab>
        <TabsPanel value="keys">
          <Card shadow="medium" padding="medium" withBorder>
            <Alert variant="warning" color="yellow" title="Rotate keys" />
            <CopyButton text="sk_live_example" />
            <Button variant="primary" size="md">Generate Key</Button>
          </Card>
        </TabsPanel>
      </Tabs>
    </div>
  );
}`,
      compiled: `import { Alert, Button, Card, CopyButton, Tabs, TabsPanel, TabsTab } from '@mantine/core';

export function ApiKeysSettings() {
  return (
    <div style={{ padding: 'var(--mantine-spacing-md)' }}>
      <Tabs defaultValue="keys" variant="outline">
        <TabsTab value="general">General</TabsTab>
        <TabsTab value="keys">API Keys</TabsTab>
        <TabsPanel value="keys">
          <Card shadow="md" padding="md" radius="md" withBorder>
            <Alert variant="light" color="yellow" title="Rotate keys" />
            <CopyButton value="sk_live_example" timeout={2000} />
            <Button variant="filled" color="blue" size="md">Generate Key</Button>
          </Card>
        </TabsPanel>
      </Tabs>
    </div>
  );
}`,
    },
  },
};

export type MockModelProfile = 'balanced' | 'strict' | 'hallucination-prone';

export interface MockModelProviderOptions {
  id?: string;
  name?: string;
  model?: string;
  profile?: MockModelProfile;
}

function detectSystemIdFromPrompts(systemPrompt: string, userPrompt: string): string {
  const combined = `${systemPrompt}\n${userPrompt}`.toLowerCase();
  if (combined.includes('shoelace') || combined.includes('sl-button')) return 'shoelace';
  if (combined.includes('spectrum') || combined.includes('sp-button')) return 'spectrum-wc';
  if (combined.includes('primer') || combined.includes('@primer/react')) return 'primer-react';
  if (combined.includes('mantine') || combined.includes('@mantine/core')) return 'mantine';
  return 'shoelace';
}

function detectTaskIdFromPrompts(userPrompt: string): string {
  const lower = userPrompt.toLowerCase();
  if (lower.includes('table') || lower.includes('overflow actions')) return 'data-table-actions';
  if (lower.includes('email input') || lower.includes('validation')) return 'validated-form';
  if (lower.includes('delete-project') || lower.includes('confirmation dialog')) {
    return 'destructive-modal';
  }
  if (lower.includes('toolbar') || lower.includes('filter chips')) return 'filterable-toolbar';
  if (lower.includes('tabbed settings') || lower.includes('api keys')) return 'settings-panel';
  return 'data-table-actions';
}

function detectModeFromSystemPrompt(systemPrompt: string): FixtureMode {
  return systemPrompt.includes('# AGENTS.md') || systemPrompt.includes('[COMPILED_CONTRACT]')
    ? 'compiled'
    : 'baseline';
}

/**
 * Deterministic, offline fixture-backed provider for CI tests and `--dry-run` benchmarks.
 * Produces realistic baseline hallucinations (enum mismatches, invented props/slots,
 * missing required props, raw hex/px styles) vs. high-compliance compiled outputs.
 */
export class MockModelProvider implements ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  private readonly profile: MockModelProfile;

  constructor(options?: MockModelProviderOptions) {
    this.profile = options?.profile ?? 'balanced';
    this.model = options?.model ?? `mock-${this.profile}`;
    this.id = options?.id ?? `mock:${this.model}`;
    this.name = options?.name ?? 'Mock Frontier Model';
  }

  async generate(params: ModelGenerateParams): Promise<string> {
    const systemId =
      params.metadata?.designSystemId ??
      detectSystemIdFromPrompts(params.systemPrompt, params.userPrompt);
    const taskId = params.metadata?.taskId ?? detectTaskIdFromPrompts(params.userPrompt);
    const mode = params.metadata?.mode ?? detectModeFromSystemPrompt(params.systemPrompt);

    const systemFixtures = MOCK_FIXTURES[systemId] ?? MOCK_FIXTURES.shoelace;
    const taskFixture = systemFixtures?.[taskId] ??
      systemFixtures?.['data-table-actions'] ?? {
        baseline: '<div style="padding: 16px; color: #ff0000;">Fallback</div>',
        compiled: '<div>Fallback</div>',
      };

    const baseOutput = mode === 'compiled' ? taskFixture.compiled : taskFixture.baseline;

    // Slight deterministic variation across mock model profiles in baseline mode
    // so multi-model dry-runs show realistic cross-model variance while staying 100% repeatable
    // and syntactically valid in both HTML and TSX.
    if (mode === 'baseline' && this.profile === 'hallucination-prone') {
      const isTsx = baseOutput.includes('export function ');
      if (isTsx) {
        return baseOutput.replace(
          /(<\/(?:div|form)>\s*\);\s*\})$/,
          "  <span style={{ color: '#111111', margin: '24px' }} />\n    $1",
        );
      }
      return `${baseOutput}\n<div style="color: #111111; margin: 24px;"></div>`;
    }

    if (mode === 'baseline' && this.profile === 'strict') {
      // Slightly fewer raw px spacing violations than balanced while keeping API traps intact
      return baseOutput
        .replace(/(padding:\s*)(['"]?)\d+px\2/g, '$1$20px$2')
        .replace(/(gap:\s*)(['"]?)\d+px\2/g, '$1$20px$2');
    }

    return baseOutput;
  }
}

export interface CreateProvidersOptions {
  dryRun?: boolean;
  env?: Record<string, string | undefined>;
}

/**
 * Instantiates configured BYOK model providers from environment variables
 * (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`), or deterministic
 * `MockModelProvider` instances when `dryRun: true`.
 */
export function createProvidersFromEnv(options?: CreateProvidersOptions): ModelProvider[] {
  if (options?.dryRun) {
    return [
      new MockModelProvider({
        id: 'mock:claude-sonnet',
        name: 'Anthropic (Dry-Run)',
        model: 'claude-sonnet-4-dry-run',
        profile: 'strict',
      }),
      new MockModelProvider({
        id: 'mock:gemini-pro',
        name: 'Google Gemini (Dry-Run)',
        model: 'gemini-2.5-pro-dry-run',
        profile: 'balanced',
      }),
      new MockModelProvider({
        id: 'mock:gpt-4o',
        name: 'OpenAI (Dry-Run)',
        model: 'gpt-4o-dry-run',
        profile: 'hallucination-prone',
      }),
    ];
  }

  const env = options?.env ?? process.env;
  const providers: ModelProvider[] = [];

  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    providers.push(
      new AnthropicProvider({
        apiKey: anthropicKey,
        model: env.ANTHROPIC_MODEL?.trim() || undefined,
      }),
    );
  }

  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    providers.push(
      new GeminiProvider({
        apiKey: geminiKey,
        model: env.GEMINI_MODEL?.trim() || undefined,
      }),
    );
  }

  const openaiKey = env.OPENAI_API_KEY?.trim();
  const openaiBaseUrl = env.OPENAI_BASE_URL?.trim();
  if (openaiKey || openaiBaseUrl) {
    providers.push(
      new OpenAIProvider({
        apiKey: openaiKey || undefined,
        baseUrl: openaiBaseUrl || undefined,
        model: env.OPENAI_MODEL?.trim() || undefined,
      }),
    );
  }

  return providers;
}
