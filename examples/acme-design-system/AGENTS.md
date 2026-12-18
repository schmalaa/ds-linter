# AGENTS.md — `@acme/design-system`

> Authoritative coding-agent guidelines for the Acme mixed React + Web Components design system.

## Human Guidelines

- Use `@acme/design-system` components instead of raw styled HTML buttons or badges.
- Reference semantic CSS custom properties (`var(--acme-color-primary)`, `var(--acme-color-danger)`, `var(--acme-space-md)`, `var(--acme-space-lg)`) rather than hardcoded hex colors or arbitrary pixel spacing.
- Always pass the required `label` prop to React `<Button>` and use valid `variant` (`'primary' | 'secondary' | 'danger'`) and `scale` (`'sm' | 'md' | 'lg'`) values.
- For Web Components, prefer `acme-click` listeners on `<acme-button>` and the `prefix` slot for leading icons.

### Verified Usage Examples

```tsx
import { Button } from '@acme/design-system';

export function DeleteAction() {
  return <Button label="Delete item" variant="danger" scale="md" />;
}
```

```html
<acme-button variant="primary" scale="md">Save changes</acme-button>
<acme-badge tone="primary" pill>New</acme-badge>
```

<!-- ds-lint:start -->
## Design System: @acme/design-system (v1.0.0, mixed)
Package: `@acme/design-system`

## Components

### `<acme-badge>`
Compact status indicator pill for counts, labels, and state tags.

| Prop | Type | Required | Default |
| :--- | :--- | :--- | :--- |
| `tone` | `'neutral' \| 'primary' \| 'danger'` | No | `'neutral'` |
| `pill` | `boolean` | No | `false` |

| Slot | Description |
| :--- | :--- |
| `(default)` | Badge label text. |

| CSS Part | Description |
| :--- | :--- |
| `base` | The badge wrapper element. |

### `<acme-button>`
Accessible Web Component button supporting semantic variants, scales, and icon slots.

| Prop | Type | Required | Default |
| :--- | :--- | :--- | :--- |
| `variant` | `'primary' \| 'secondary' \| 'danger'` | No | `'primary'` |
| `scale` | `'sm' \| 'md' \| 'lg'` | No | `'md'` |
| `disabled` | `boolean` | No | `false` |

| Slot | Description |
| :--- | :--- |
| `(default)` | Primary button label content. |
| `prefix` | Optional leading icon placed before the label. |

| Event | Detail | Description |
| :--- | :--- | :--- |
| `acme-click` | `CustomEvent<{ variant: string }>` | Dispatched when an enabled button is activated. |

| CSS Property | Default | Description |
| :--- | :--- | :--- |
| `--acme-color-primary` | `#2563eb` | Primary action background color. |
| `--acme-color-danger` | `#dc2626` | Destructive action background color. |

| CSS Part | Description |
| :--- | :--- |
| `base` | The inner native button element. |

### Button
React button primitive aligned with Acme design tokens and semantic variants.

| Prop | Type | Required | Default |
| :--- | :--- | :--- | :--- |
| `label` | `string` | Yes | — |
| `variant` | `'primary' \| 'secondary' \| 'danger'` | No | `'primary'` |
| `scale` | `'sm' \| 'md' \| 'lg'` | No | `'md'` |
| `disabled` | `boolean` | No | `false` |
| `onClick` | `() => void` | No | — |

| Event | Detail | Description |
| :--- | :--- | :--- |
| `onClick` | `() => void` | Click callback invoked when the button is pressed. |

## Design Tokens

### Color

| Token | CSS Variable | Value |
| :--- | :--- | :--- |
| `acme-color-danger` | `--acme-color-danger` | `#dc2626` |
| `acme-color-primary` | `--acme-color-primary` | `#2563eb` |

### Spacing

| Token | CSS Variable | Value |
| :--- | :--- | :--- |
| `acme-space-lg` | `--acme-space-lg` | `24px` |
| `acme-space-md` | `--acme-space-md` | `16px` |
<!-- ds-lint:end -->
