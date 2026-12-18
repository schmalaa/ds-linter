# `@ds-linter/benchmarks` — Phase 1 Agent-Readiness Benchmark

Deterministic, reproducible benchmark suite measuring how accurately frontier LLMs generate UI code against real open-source design systems — both **before** (baseline prompt) and **after** compiling canonical `ComponentContract` guidance (`AGENTS.md`).

---

## Corpus: 8 Open-Source Design Systems

| ID | Design System | Package | Framework | Offline Fixture Contract |
| :--- | :--- | :--- | :--- | :---: |
| `shoelace` | Shoelace / Web Awesome | `@shoelace-style/shoelace` | Web Components | Yes |
| `spectrum-wc` | Spectrum Web Components | `@spectrum-web-components/bundle` | Web Components | Yes |
| `carbon-wc` | Carbon Web Components | `@carbon/web-components` | Web Components | Metadata |
| `primer-react` | Primer React | `@primer/react` | React | Yes |
| `mantine` | Mantine | `@mantine/core` | React | Yes |
| `chakra-ui` | Chakra UI | `@chakra-ui/react` | React | Metadata |
| `carbon-react` | Carbon React | `@carbon/react` | React | Metadata |
| `radix-themes` | Radix Themes | `@radix-ui/themes` | React | Metadata |

Four representative systems (`shoelace`, `spectrum-wc`, `primer-react`, `mantine`) include full offline `ComponentContract` fixtures and baseline vs. compiled `AGENTS.md` context snippets so `--dry-run` and CI tests execute offline with 100% determinism.

---

## 5 Standardized Enterprise UI Tasks (`BENCHMARK_TASKS`)

1. **`data-table-actions`** — User management table with status badge and overflow row actions menu
2. **`validated-form`** — Account settings form with Email input, Role select, Notification switch, validation errors, and Save/Cancel buttons
3. **`destructive-modal`** — Delete-project confirmation dialog with warning callout, confirmation input, and Cancel/Delete actions
4. **`filterable-toolbar`** — Search input, status filter dropdown, active filter chips/tags, and primary "New Item" button
5. **`settings-panel`** — Tabbed API Keys settings panel with card layout, copyable key display, alert banner, and primary action button

---

## BYOK Frontier Model Adapters

All model adapters are zero-dependency and use Node 22's built-in `fetch`:

| Provider | Class | Environment Variable | Default Model |
| :--- | :--- | :--- | :--- |
| Anthropic | `AnthropicProvider` | `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL`) | `claude-sonnet-4-20250514` |
| Google Gemini | `GeminiProvider` | `GEMINI_API_KEY` (`GEMINI_MODEL`) | `gemini-2.5-pro` |
| OpenAI | `OpenAIProvider` | `OPENAI_API_KEY` (`OPENAI_MODEL`) | `gpt-4o` |
| Offline Dry-Run | `MockModelProvider` | `--dry-run` | Deterministic fixtures |

---

## Programmatic Usage

```ts
import {
  BENCHMARK_TASKS,
  createProvidersFromEnv,
  generateLeaderboardJson,
  generateLeaderboardMarkdown,
  getBenchmarkSystemsWithContracts,
  runBenchmark,
} from '@ds-linter/benchmarks';

const report = await runBenchmark({
  designSystems: getBenchmarkSystemsWithContracts(),
  tasks: BENCHMARK_TASKS,
  providers: createProvidersFromEnv({ dryRun: true }),
  mode: 'both',
  grader: myDeterministicGrader, // e.g., gradeCode from @ds-linter/eval
});

console.log(generateLeaderboardMarkdown(report));
const jsonPayload = generateLeaderboardJson(report);
```

---

## Deterministic Grading Methodology (Zero LLM-as-a-Judge)

Every generated UI snippet is graded against its design system's `ComponentContract` using the 5 canonical deterministic behavioral rules:

- `behavioral/hallucinated-prop`
- `behavioral/invalid-enum-value`
- `behavioral/missing-required-prop`
- `behavioral/invalid-slot-or-event`
- `behavioral/raw-style-bypass`

Task compliance scores (0–100, default pass threshold `90`) combine **Compilation Gate (20%)**, **API Adherence (60%)**, and **Token Discipline (20%)**.
