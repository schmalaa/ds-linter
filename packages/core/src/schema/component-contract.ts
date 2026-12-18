import { createHash } from 'node:crypto';
import { z } from 'zod';

export const COMPONENT_CONTRACT_SCHEMA_VERSION = '1.0.0' as const;

export const FrameworkSchema = z.enum(['react', 'web-components', 'mixed']);
export type Framework = z.infer<typeof FrameworkSchema>;

export const ComponentFrameworkSchema = z.enum(['react', 'web-components']);
export type ComponentFramework = z.infer<typeof ComponentFrameworkSchema>;

export const DeprecationSchema = z.union([z.boolean(), z.string()]);
export type Deprecation = z.infer<typeof DeprecationSchema>;

export const PropTypeKindSchema = z.enum([
  'string',
  'number',
  'boolean',
  'enum',
  'union',
  'object',
  'array',
  'function',
  'node',
  'unknown',
]);
export type PropTypeKind = z.infer<typeof PropTypeKindSchema>;

export const PropLiteralValueSchema = z.union([z.string(), z.number(), z.boolean()]);
export type PropLiteralValue = z.infer<typeof PropLiteralValueSchema>;

export const PropTypeSchema = z.object({
  kind: PropTypeKindSchema,
  raw: z.string().min(1),
  values: z.array(PropLiteralValueSchema).optional(),
});
export type PropType = z.infer<typeof PropTypeSchema>;

export const PropDefinitionSchema = z.object({
  name: z.string().min(1),
  attribute: z.string().min(1).optional(),
  type: PropTypeSchema,
  required: z.boolean().default(false),
  defaultValue: z.string().optional(),
  description: z.string().optional(),
  deprecated: DeprecationSchema.optional(),
});
export type PropDefinition = z.infer<typeof PropDefinitionSchema>;

export const SlotDefinitionSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  allowedElements: z.array(z.string().min(1)).optional(),
});
export type SlotDefinition = z.infer<typeof SlotDefinitionSchema>;

export const EventDefinitionSchema = z.object({
  name: z.string().min(1),
  detailType: z.string().optional(),
  description: z.string().optional(),
  deprecated: DeprecationSchema.optional(),
});
export type EventDefinition = z.infer<typeof EventDefinitionSchema>;

export const CssPartDefinitionSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
});
export type CssPartDefinition = z.infer<typeof CssPartDefinitionSchema>;

export const CssCustomPropertyDefinitionSchema = z.object({
  name: z.string().regex(/^--[a-zA-Z0-9_-]+$/, 'CSS custom properties must start with --'),
  defaultValue: z.string().optional(),
  description: z.string().optional(),
});
export type CssCustomPropertyDefinition = z.infer<typeof CssCustomPropertyDefinitionSchema>;

export const ComponentDefinitionSchema = z.object({
  name: z.string().min(1),
  tagName: z.string().min(1).optional(),
  importPath: z.string().min(1).optional(),
  framework: ComponentFrameworkSchema,
  description: z.string().optional(),
  deprecated: DeprecationSchema.optional(),
  props: z.array(PropDefinitionSchema).default([]),
  slots: z.array(SlotDefinitionSchema).default([]),
  events: z.array(EventDefinitionSchema).default([]),
  cssParts: z.array(CssPartDefinitionSchema).default([]),
  cssProperties: z.array(CssCustomPropertyDefinitionSchema).default([]),
  subcomponents: z.array(z.string().min(1)).optional(),
  sourcePath: z.string().optional(),
});
export type ComponentDefinition = z.infer<typeof ComponentDefinitionSchema>;

export const DesignTokenCategorySchema = z.enum([
  'color',
  'spacing',
  'typography',
  'radius',
  'shadow',
  'border',
  'zIndex',
  'duration',
  'opacity',
  'other',
]);
export type DesignTokenCategory = z.infer<typeof DesignTokenCategorySchema>;

export const DesignTokenSchema = z.object({
  name: z.string().min(1),
  cssVariable: z
    .string()
    .regex(/^--[a-zA-Z0-9_-]+$/, 'CSS variable must start with --')
    .optional(),
  category: DesignTokenCategorySchema,
  value: z.string().min(1),
  description: z.string().optional(),
  deprecated: DeprecationSchema.optional(),
});
export type DesignToken = z.infer<typeof DesignTokenSchema>;

export const SourceKindSchema = z.enum([
  'custom-elements-manifest',
  'react-typescript',
  'w3c-dtcg',
  'css-variables',
]);
export type SourceKind = z.infer<typeof SourceKindSchema>;

export const ContractSourceSchema = z.object({
  kind: SourceKindSchema,
  path: z.string().min(1),
  hash: z.string().optional(),
});
export type ContractSource = z.infer<typeof ContractSourceSchema>;

export const DesignSystemInfoSchema = z.object({
  name: z.string().min(1),
  version: z.string().optional(),
  packageName: z.string().optional(),
  framework: FrameworkSchema,
  repository: z.string().optional(),
  generatedAt: z.string().datetime().optional(),
});
export type DesignSystemInfo = z.infer<typeof DesignSystemInfoSchema>;

export const ComponentContractSchema = z.object({
  schemaVersion: z
    .literal(COMPONENT_CONTRACT_SCHEMA_VERSION)
    .default(COMPONENT_CONTRACT_SCHEMA_VERSION),
  designSystem: DesignSystemInfoSchema,
  components: z.array(ComponentDefinitionSchema).default([]),
  tokens: z.array(DesignTokenSchema).default([]),
  metadata: z
    .object({
      sources: z.array(ContractSourceSchema).default([]),
    })
    .optional(),
});

export type ComponentContract = z.infer<typeof ComponentContractSchema>;
export type ComponentContractInput = z.input<typeof ComponentContractSchema>;

/**
 * Validates and normalizes an unknown input into a canonical ComponentContract.
 */
export function parseComponentContract(input: unknown): ComponentContract {
  return ComponentContractSchema.parse(input);
}

/**
 * Safely validates an unknown input without throwing.
 */
export function safeParseComponentContract(input: unknown) {
  return ComponentContractSchema.safeParse(input);
}

/**
 * Exports a standard JSON Schema representation of ComponentContract
 * for external tooling, editor autocomplete, and documentation.
 */
export function exportComponentContractJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(ComponentContractSchema) as Record<string, unknown>;
}

/**
 * Recursively sorts object keys for stable JSON serialization.
 */
function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 hash of a ComponentContract's semantic surface
 * (ignoring volatile timestamps like `generatedAt`), suitable for CI/eval caching.
 */
export function computeContractHash(contract: ComponentContract): string {
  const semanticPayload = {
    schemaVersion: contract.schemaVersion,
    designSystem: {
      name: contract.designSystem.name,
      version: contract.designSystem.version,
      packageName: contract.designSystem.packageName,
      framework: contract.designSystem.framework,
    },
    components: [...contract.components]
      .map((component) => ({
        ...component,
        props: [...component.props].sort((a, b) => a.name.localeCompare(b.name)),
        slots: [...component.slots].sort((a, b) => a.name.localeCompare(b.name)),
        events: [...component.events].sort((a, b) => a.name.localeCompare(b.name)),
        cssParts: [...component.cssParts].sort((a, b) => a.name.localeCompare(b.name)),
        cssProperties: [...component.cssProperties].sort((a, b) => a.name.localeCompare(b.name)),
        ...(component.subcomponents
          ? { subcomponents: [...component.subcomponents].sort((a, b) => a.localeCompare(b)) }
          : {}),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    tokens: [...contract.tokens].sort((a, b) => a.name.localeCompare(b.name)),
  };

  return createHash('sha256')
    .update(JSON.stringify(canonicalizeValue(semanticPayload)))
    .digest('hex');
}
