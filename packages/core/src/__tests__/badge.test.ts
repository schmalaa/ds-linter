import { describe, expect, it } from 'vitest';
import {
  BADGE_COLORS,
  getBadgeColorForScore,
  renderAgentReadinessBadgeSvg,
  renderBadgeMarkdownSnippet,
} from '../scoring/index.js';

describe('Agent-Readiness SVG badge generator', () => {
  describe('getBadgeColorForScore', () => {
    it('maps score thresholds to canonical semantic colors', () => {
      expect(getBadgeColorForScore(95)).toBe('#10b981');
      expect(getBadgeColorForScore(90)).toBe('#10b981');
      expect(getBadgeColorForScore(85)).toBe('#38bdf8');
      expect(getBadgeColorForScore(80)).toBe('#38bdf8');
      expect(getBadgeColorForScore(75)).toBe('#f59e0b');
      expect(getBadgeColorForScore(70)).toBe('#f59e0b');
      expect(getBadgeColorForScore(69)).toBe('#f43f5e');
      expect(getBadgeColorForScore(50)).toBe('#f43f5e');
      expect(getBadgeColorForScore(0)).toBe('#f43f5e');
    });

    it('clamps out-of-range and non-finite scores safely', () => {
      expect(getBadgeColorForScore(120)).toBe(BADGE_COLORS.emerald);
      expect(getBadgeColorForScore(-5)).toBe(BADGE_COLORS.rose);
      expect(getBadgeColorForScore(Number.NaN)).toBe(BADGE_COLORS.rose);
    });
  });

  describe('renderAgentReadinessBadgeSvg', () => {
    it('renders a valid accessible shields.io-style SVG badge by default', () => {
      const svg = renderAgentReadinessBadgeSvg({ score: 94 });

      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).toContain('role="img"');
      expect(svg).toContain('aria-label="Agent-Ready: 94/100 (A)"');
      expect(svg).toContain('<title>Agent-Ready: 94/100 (A)</title>');
      expect(svg).toContain('fill="#10b981"');
      expect(svg).toContain('rx="3"');
      expect(svg).toContain('<linearGradient');
      expect(svg).toContain('>Agent-Ready</text>');
      expect(svg).toContain('>94/100 (A)</text>');
    });

    it('supports omitting the letter grade via includeGrade: false', () => {
      const svg = renderAgentReadinessBadgeSvg({ score: 85, includeGrade: false });

      expect(svg).toContain('aria-label="Agent-Ready: 85/100"');
      expect(svg).toContain('<title>Agent-Ready: 85/100</title>');
      expect(svg).toContain('>85/100</text>');
      expect(svg).not.toContain('(B)');
      expect(svg).toContain('fill="#38bdf8"');
    });

    it('differentiates flat and flat-square styles cleanly', () => {
      const flatSvg = renderAgentReadinessBadgeSvg({ score: 75, style: 'flat' });
      const squareSvg = renderAgentReadinessBadgeSvg({ score: 75, style: 'flat-square' });

      expect(flatSvg).toContain('rx="3"');
      expect(flatSvg).toContain('<linearGradient');
      expect(flatSvg).toContain('fill="#f59e0b"');

      expect(squareSvg).toContain('rx="0"');
      expect(squareSvg).not.toContain('<linearGradient');
      expect(squareSvg).toContain('fill="#f59e0b"');
    });

    it('XML-escapes untrusted characters such as <script> in label', () => {
      const maliciousLabel = '<script>alert("xss" & \'1\')</script>';
      const svg = renderAgentReadinessBadgeSvg({
        score: 92,
        label: maliciousLabel,
      });

      expect(svg).not.toContain('<script>');
      expect(svg).not.toContain('</script>');
      expect(svg).toContain(
        '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;',
      );
      expect(svg).toContain(
        '<title>&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;: 92/100 (A)</title>',
      );
    });

    it('clamps and rounds extreme or fractional scores consistently', () => {
      const lowSvg = renderAgentReadinessBadgeSvg({ score: -5 });
      expect(lowSvg).toContain('aria-label="Agent-Ready: 0/100 (F)"');
      expect(lowSvg).toContain('fill="#f43f5e"');

      const highSvg = renderAgentReadinessBadgeSvg({ score: 120 });
      expect(highSvg).toContain('aria-label="Agent-Ready: 100/100 (A)"');
      expect(highSvg).toContain('fill="#10b981"');

      const roundedSvg = renderAgentReadinessBadgeSvg({ score: 89.6 });
      expect(roundedSvg).toContain('aria-label="Agent-Ready: 90/100 (A)"');
      expect(roundedSvg).toContain('fill="#10b981"');

      const nanSvg = renderAgentReadinessBadgeSvg({ score: Number.NaN });
      expect(nanSvg).toContain('aria-label="Agent-Ready: 0/100 (F)"');
      expect(nanSvg).toContain('fill="#f43f5e"');
    });

    it('dynamically adjusts total SVG width based on label and score text length', () => {
      const shortSvg = renderAgentReadinessBadgeSvg({ score: 90, label: 'DS' });
      const longSvg = renderAgentReadinessBadgeSvg({
        score: 90,
        label: 'Enterprise Design System Agent Readiness',
      });

      const extractWidth = (svg: string): number => {
        const match = /<svg[^>]*\swidth="(\d+)"/.exec(svg);
        return match ? Number(match[1]) : 0;
      };

      const shortWidth = extractWidth(shortSvg);
      const longWidth = extractWidth(longSvg);
      expect(shortWidth).toBeGreaterThan(0);
      expect(longWidth).toBeGreaterThan(shortWidth);
    });
  });

  describe('renderBadgeMarkdownSnippet', () => {
    it('renders a linked badge snippet when targetUrl is provided', () => {
      const snippet = renderBadgeMarkdownSnippet({
        badgeUrl: 'https://ds-linter.dev/badges/primer-react.svg',
        targetUrl: 'https://github.com/primer/react',
        altText: 'Agent-Ready: 94/100',
      });

      expect(snippet).toBe(
        '[![Agent-Ready: 94/100](https://ds-linter.dev/badges/primer-react.svg)](https://github.com/primer/react)',
      );
    });

    it('renders an image-only Markdown snippet when targetUrl is omitted', () => {
      const snippet = renderBadgeMarkdownSnippet({
        badgeUrl: 'https://ds-linter.dev/badges/acme.svg',
      });

      expect(snippet).toBe('![Agent-Ready](https://ds-linter.dev/badges/acme.svg)');
    });

    it('escapes Markdown bracket characters in altText', () => {
      const snippet = renderBadgeMarkdownSnippet({
        badgeUrl: 'https://ds-linter.dev/badges/acme.svg',
        targetUrl: 'https://github.com/acme/ui',
        altText: 'Agent-Ready [v2]',
      });

      expect(snippet).toBe(
        '[![Agent-Ready \\[v2\\]](https://ds-linter.dev/badges/acme.svg)](https://github.com/acme/ui)',
      );
    });
  });
});
