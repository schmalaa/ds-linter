import { parseComponentContract } from '@ds-linter/core';
import { describe, expect, it } from 'vitest';
import { gradeEvalSuite } from '../index.js';

describe('@ds-linter/eval', () => {
  it('grades a multi-task eval suite against a ComponentContract', () => {
    const contract = parseComponentContract({
      designSystem: { name: 'Primer Sample', framework: 'react' },
      components: [
        {
          name: 'Button',
          framework: 'react',
          props: [
            {
              name: 'variant',
              type: { kind: 'enum', raw: "'primary' | 'danger'", values: ['primary', 'danger'] },
              required: false,
            },
          ],
        },
      ],
    });

    const report = gradeEvalSuite(contract, 'claude-sonnet', [
      {
        taskId: 't1',
        model: 'claude-sonnet',
        code: '<Button variant="primary">Save</Button>',
        componentUsages: [
          { componentName: 'Button', props: [{ name: 'variant', literalValue: 'primary' }] },
        ],
        compilationPassed: true,
      },
      {
        taskId: 't2',
        model: 'claude-sonnet',
        code: '<Button size="xl">Delete</Button>',
        componentUsages: [
          { componentName: 'Button', props: [{ name: 'size', literalValue: 'xl' }] },
        ],
        compilationPassed: false,
      },
    ]);

    expect(report.summary.taskCount).toBe(2);
    expect(report.summary.passCount).toBe(1);
    expect(report.tasks[0]?.compliance.score).toBe(100);
    expect(report.tasks[1]?.grade.metrics.countsByRule.hallucinatedProp).toBe(1);
  });
});
