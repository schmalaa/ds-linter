import { describe, expect, it } from 'vitest';
import {
  type LeaderboardSubmission,
  LeaderboardSubmissionSchema,
  LeaderboardSubmissionValidationError,
  mergeLeaderboardSubmissions,
  parseLeaderboardSubmission,
  renderSubmissionsLeaderboardMarkdown,
} from '../submissions.js';

function createValidSubmission(
  overrides: Partial<LeaderboardSubmission> = {},
): LeaderboardSubmission {
  return {
    id: 'primer-react',
    name: 'Primer React',
    packageName: '@primer/react',
    repository: 'https://github.com/primer/react',
    framework: 'react',
    baselineScore: 76,
    compiledScore: 95,
    contextHealthScore: 92,
    passRate: 90,
    topTrap: 'behavioral/hallucinated-prop: variant',
    contractHash: 'sha256:abcdef123456',
    submittedAt: '2026-03-15T10:30:00.000Z',
    verified: true,
    ...overrides,
  };
}

describe('OSS leaderboard submission pipeline', () => {
  describe('parseLeaderboardSubmission & LeaderboardSubmissionSchema', () => {
    it('parses a complete valid GitHub submission', () => {
      const input = createValidSubmission();
      const parsed = parseLeaderboardSubmission(input);

      expect(parsed).toEqual(input);
      const safe = LeaderboardSubmissionSchema.safeParse(input);
      expect(safe.success).toBe(true);
    });

    it('parses a minimal valid GitLab nested-group submission with ISO date', () => {
      const parsed = parseLeaderboardSubmission({
        id: 'gitlab-pajamas',
        name: 'GitLab Pajamas',
        packageName: '@gitlab/ui',
        repository: 'https://gitlab.com/gitlab-org/frontend/gitlab-ui',
        framework: 'mixed',
        baselineScore: 81,
        passRate: 80,
        submittedAt: '2026-03-15',
        verified: false,
      });

      expect(parsed).toEqual({
        id: 'gitlab-pajamas',
        name: 'GitLab Pajamas',
        packageName: '@gitlab/ui',
        repository: 'https://gitlab.com/gitlab-org/frontend/gitlab-ui',
        framework: 'mixed',
        baselineScore: 81,
        passRate: 80,
        submittedAt: '2026-03-15',
        verified: false,
      });
    });

    it('rejects non-object payloads', () => {
      expect(() => parseLeaderboardSubmission(null)).toThrow(LeaderboardSubmissionValidationError);
      expect(() => parseLeaderboardSubmission([])).toThrow(LeaderboardSubmissionValidationError);
      expect(() => parseLeaderboardSubmission('primer-react')).toThrow(
        LeaderboardSubmissionValidationError,
      );
    });

    it('rejects invalid slugs, URLs, frameworks, scores, dates, and booleans', () => {
      const result = LeaderboardSubmissionSchema.safeParse({
        id: 'Invalid_Slug!',
        name: '   ',
        packageName: '',
        repository: 'http://example.com/not-github',
        framework: 'vue',
        baselineScore: 105,
        compiledScore: -1,
        contextHealthScore: Number.NaN,
        passRate: 200,
        topTrap: '   ',
        contractHash: '',
        submittedAt: '2026-02-30',
        verified: 'yes',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeInstanceOf(LeaderboardSubmissionValidationError);
        expect(result.error.issues.length).toBeGreaterThanOrEqual(10);
      }
    });

    it('rejects GitHub URLs missing owner/repo or containing embedded credentials', () => {
      expect(() =>
        parseLeaderboardSubmission(
          createValidSubmission({ repository: 'https://github.com/only-owner' }),
        ),
      ).toThrow(LeaderboardSubmissionValidationError);

      expect(() =>
        parseLeaderboardSubmission(
          createValidSubmission({ repository: 'https://user:pass@github.com/org/repo' }),
        ),
      ).toThrow(LeaderboardSubmissionValidationError);
    });
  });

  describe('mergeLeaderboardSubmissions', () => {
    it('upserts by id without mutating the existing array and ranks deterministically', () => {
      const existing: LeaderboardSubmission[] = [
        createValidSubmission({
          id: 'shoelace',
          name: 'Shoelace',
          packageName: '@shoelace-style/shoelace',
          repository: 'https://github.com/shoelace-style/shoelace',
          framework: 'web-components',
          baselineScore: 88,
          compiledScore: undefined,
          passRate: 85,
        }),
        createValidSubmission({
          id: 'chakra-ui',
          name: 'Chakra UI',
          packageName: '@chakra-ui/react',
          repository: 'https://github.com/chakra-ui/chakra-ui',
          framework: 'react',
          baselineScore: 70,
          compiledScore: 92,
          passRate: 90,
        }),
        createValidSubmission({
          id: 'ant-design',
          name: 'Ant Design',
          packageName: 'antd',
          repository: 'https://github.com/ant-design/ant-design',
          framework: 'react',
          baselineScore: 92,
          compiledScore: undefined,
          passRate: 88,
        }),
      ];

      // Add a new top-scoring system
      const withPrimer = mergeLeaderboardSubmissions(
        existing,
        createValidSubmission({
          id: 'primer-react',
          name: 'Primer React',
          baselineScore: 74,
          compiledScore: 96,
        }),
      );

      // Existing array stays untouched
      expect(existing).toHaveLength(3);
      expect(withPrimer.map((e) => e.id)).toEqual([
        'primer-react', // 96
        'ant-design', // 92, "Ant Design" < "Chakra UI"
        'chakra-ui', // 92
        'shoelace', // 88
      ]);

      // Upsert existing entry with a higher score
      const updated = mergeLeaderboardSubmissions(
        withPrimer,
        createValidSubmission({
          id: 'shoelace',
          name: 'Shoelace',
          packageName: '@shoelace-style/shoelace',
          repository: 'https://github.com/shoelace-style/shoelace',
          framework: 'web-components',
          baselineScore: 88,
          compiledScore: 99,
          passRate: 98,
        }),
      );

      expect(updated).toHaveLength(4);
      expect(updated.map((e) => e.id)).toEqual([
        'shoelace', // 99 (upserted)
        'primer-react', // 96
        'ant-design', // 92
        'chakra-ui', // 92
      ]);
      expect(updated[0]?.compiledScore).toBe(99);
    });
  });

  describe('renderSubmissionsLeaderboardMarkdown', () => {
    it('renders a ranked Markdown table with badge snippets and verification status', () => {
      const entries: LeaderboardSubmission[] = [
        createValidSubmission({
          id: 'shoelace',
          name: 'Shoelace | Web',
          packageName: '@shoelace-style/shoelace',
          repository: 'https://github.com/shoelace-style/shoelace',
          framework: 'web-components',
          baselineScore: 84,
          compiledScore: undefined,
          passRate: 80,
          verified: false,
        }),
        createValidSubmission({
          id: 'primer-react',
          name: 'Primer React',
          packageName: '@primer/react',
          repository: 'https://github.com/primer/react',
          framework: 'react',
          baselineScore: 76,
          compiledScore: 95,
          passRate: 94,
          verified: true,
        }),
      ];

      const md = renderSubmissionsLeaderboardMarkdown(entries);

      expect(md).toContain(
        '| Rank | Design System | Framework | Score | Pass Rate | Badge Markdown | Verified |',
      );
      // Ranked #1: Primer React (95) before Shoelace (84)
      const primerIdx = md.indexOf('| 1 | [Primer React](https://github.com/primer/react)');
      const shoelaceIdx = md.indexOf(
        '| 2 | [Shoelace \\| Web](https://github.com/shoelace-style/shoelace)',
      );
      expect(primerIdx).toBeGreaterThan(-1);
      expect(shoelaceIdx).toBeGreaterThan(primerIdx);

      expect(md).toContain('**95/100 (A)** (76 -> 95)');
      expect(md).toContain('**84/100 (B)**');
      expect(md).toContain(
        '`[![Agent-Ready: 95/100 (A)](https://ds-linter.dev/badges/primer-react.svg)](https://github.com/primer/react)`',
      );
      expect(md).toContain('| Verified |');
      expect(md).toContain('| Unverified |');
    });

    it('renders a clean empty state when no submissions exist', () => {
      const md = renderSubmissionsLeaderboardMarkdown([]);

      expect(md).toContain(
        '| Rank | Design System | Framework | Score | Pass Rate | Badge Markdown | Verified |',
      );
      expect(md).toContain('_No submissions yet_');
    });
  });
});
