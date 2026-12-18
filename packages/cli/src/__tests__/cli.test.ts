import { describe, expect, it } from 'vitest';
import { runCli } from '../index.js';

describe('@ds-linter/cli', () => {
  it('prints help text cleanly', () => {
    const res = runCli(['help']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('ds-lint');
    expect(res.stdout).toContain('schema');
  });

  it('outputs valid JSON Schema for ComponentContract', () => {
    const res = runCli(['schema']);
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(res.stdout) as Record<string, unknown>;
    expect(parsed.type).toBe('object');
  });

  it('outputs registered rules in JSON mode', () => {
    const res = runCli(['rules', '--format', 'json']);
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(res.stdout) as { coreGradingRules: string[] };
    expect(parsed.coreGradingRules).toHaveLength(5);
  });

  it('exits non-zero on unknown commands', () => {
    const res = runCli(['unknown-cmd']);
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain('Unknown command');
  });
});
