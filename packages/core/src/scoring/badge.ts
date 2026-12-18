import { scoreToGrade } from './health-score.js';

export type BadgeStyle = 'flat' | 'flat-square';

export interface AgentReadinessBadgeOptions {
  score: number;
  label?: string;
  includeGrade?: boolean;
  style?: BadgeStyle;
}

export interface BadgeMarkdownSnippetOptions {
  badgeUrl: string;
  targetUrl?: string;
  altText?: string;
}

export const BADGE_COLORS = {
  emerald: '#10b981',
  cyan: '#38bdf8',
  amber: '#f59e0b',
  rose: '#f43f5e',
  labelBackground: '#1e293b',
} as const;

const DEFAULT_BADGE_LABEL = 'Agent-Ready';
const BADGE_HEIGHT = 20;
const HORIZONTAL_PADDING = 12;

function normalizeScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.round(Math.min(100, Math.max(0, score)));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeMarkdownAltText(value: string): string {
  return value
    .replace(/\r?\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

/**
 * Deterministic character-width estimator tuned for Verdana 11px (shields.io metrics).
 */
function estimateTextWidthPx(text: string): number {
  let width = 0;
  for (const char of text) {
    if ("iljtfrI1.,:;!|'()[]/ ".includes(char)) {
      width += 4.6;
    } else if ('mwMWGOQ@%&'.includes(char)) {
      width += 9.4;
    } else if (char >= 'A' && char <= 'Z') {
      width += 7.4;
    } else {
      width += 6.5;
    }
  }
  return Math.max(12, Math.ceil(width));
}

/**
 * Returns the canonical semantic hex color for a 0-100 Agent-Readiness score:
 * - >= 90 -> #10b981 (emerald)
 * - >= 80 -> #38bdf8 (cyan)
 * - >= 70 -> #f59e0b (amber)
 * - <  70 -> #f43f5e (rose)
 */
export function getBadgeColorForScore(score: number): string {
  const normalized = normalizeScore(score);
  if (normalized >= 90) return BADGE_COLORS.emerald;
  if (normalized >= 80) return BADGE_COLORS.cyan;
  if (normalized >= 70) return BADGE_COLORS.amber;
  return BADGE_COLORS.rose;
}

/**
 * Renders a crisp, self-contained shields.io-style accessible SVG badge
 * displaying a design system's 0-100 Agent-Readiness score.
 */
export function renderAgentReadinessBadgeSvg(options: AgentReadinessBadgeOptions): string {
  const score = normalizeScore(options.score);
  const label =
    options.label !== undefined && options.label.trim().length > 0
      ? options.label.trim()
      : DEFAULT_BADGE_LABEL;
  const includeGrade = options.includeGrade ?? true;
  const style: BadgeStyle = options.style ?? 'flat';

  const grade = scoreToGrade(score);
  const valueText = includeGrade ? `${score}/100 (${grade})` : `${score}/100`;
  const valueColor = getBadgeColorForScore(score);
  const ariaLabel = `${label}: ${valueText}`;

  const labelTextWidth = estimateTextWidthPx(label);
  const valueTextWidth = estimateTextWidthPx(valueText);
  const labelWidth = labelTextWidth + HORIZONTAL_PADDING;
  const valueWidth = valueTextWidth + HORIZONTAL_PADDING;
  const totalWidth = labelWidth + valueWidth;

  const labelCenterX = Math.round((labelWidth / 2) * 10);
  const valueCenterX = Math.round((labelWidth + valueWidth / 2) * 10);
  const labelTextLength = labelTextWidth * 10;
  const valueTextLength = valueTextWidth * 10;

  const radius = style === 'flat-square' ? 0 : 3;
  const escapedLabel = escapeXml(label);
  const escapedValue = escapeXml(valueText);
  const escapedAriaLabel = escapeXml(ariaLabel);

  const gradientDef =
    style === 'flat'
      ? [
          '  <linearGradient id="ds-badge-grad" x2="0" y2="100%">',
          '    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>',
          '    <stop offset="1" stop-opacity=".1"/>',
          '  </linearGradient>',
        ].join('\n')
      : '';

  const gradientRect =
    style === 'flat'
      ? `    <rect width="${totalWidth}" height="${BADGE_HEIGHT}" fill="url(#ds-badge-grad)"/>`
      : '';

  const textGroup =
    style === 'flat'
      ? [
          `    <text aria-hidden="true" x="${labelCenterX}" y="150" fill="#010101" fill-opacity=".3" transform="scale(.1)" textLength="${labelTextLength}">${escapedLabel}</text>`,
          `    <text x="${labelCenterX}" y="140" transform="scale(.1)" fill="#fff" textLength="${labelTextLength}">${escapedLabel}</text>`,
          `    <text aria-hidden="true" x="${valueCenterX}" y="150" fill="#010101" fill-opacity=".3" transform="scale(.1)" textLength="${valueTextLength}">${escapedValue}</text>`,
          `    <text x="${valueCenterX}" y="140" transform="scale(.1)" fill="#fff" textLength="${valueTextLength}">${escapedValue}</text>`,
        ]
      : [
          `    <text x="${labelCenterX}" y="140" transform="scale(.1)" fill="#fff" textLength="${labelTextLength}">${escapedLabel}</text>`,
          `    <text x="${valueCenterX}" y="140" transform="scale(.1)" fill="#fff" textLength="${valueTextLength}">${escapedValue}</text>`,
        ];

  const lines = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${BADGE_HEIGHT}" role="img" aria-label="${escapedAriaLabel}">`,
    `  <title>${escapedAriaLabel}</title>`,
    ...(gradientDef ? [gradientDef] : []),
    '  <clipPath id="ds-badge-clip">',
    `    <rect width="${totalWidth}" height="${BADGE_HEIGHT}" rx="${radius}" fill="#fff"/>`,
    '  </clipPath>',
    '  <g clip-path="url(#ds-badge-clip)">',
    `    <rect width="${labelWidth}" height="${BADGE_HEIGHT}" fill="${BADGE_COLORS.labelBackground}"/>`,
    `    <rect x="${labelWidth}" width="${valueWidth}" height="${BADGE_HEIGHT}" fill="${valueColor}"/>`,
    ...(gradientRect ? [gradientRect] : []),
    '  </g>',
    '  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="110">',
    ...textGroup,
    '  </g>',
    '</svg>',
  ];

  return lines.join('\n');
}

/**
 * Renders a Markdown image (or linked badge) snippet for embedding an
 * Agent-Readiness SVG badge in README files and leaderboards.
 */
export function renderBadgeMarkdownSnippet(options: BadgeMarkdownSnippetOptions): string {
  const badgeUrl = options.badgeUrl.trim();
  const targetUrl = options.targetUrl?.trim();
  const altText =
    options.altText !== undefined && options.altText.trim().length > 0
      ? escapeMarkdownAltText(options.altText.trim())
      : DEFAULT_BADGE_LABEL;

  const imageMarkdown = `![${altText}](${badgeUrl})`;
  if (targetUrl && targetUrl.length > 0) {
    return `[${imageMarkdown}](${targetUrl})`;
  }
  return imageMarkdown;
}
