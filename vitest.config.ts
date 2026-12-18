import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@ds-linter/core': resolve(import.meta.dirname, 'packages/core/src/index.ts'),
      '@ds-linter/eval': resolve(import.meta.dirname, 'packages/eval/src/index.ts'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: [
      'packages/*/src/**/*.test.ts',
      'benchmarks/src/**/*.test.ts',
      'apps/dashboard/src/**/*.test.ts',
    ],
  },
});
