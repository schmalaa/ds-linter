import { BENCHMARK_CORPUS } from './corpus.js';

export * from './corpus.js';
export * from './providers.js';
export * from './runner.js';
export * from './leaderboard.js';
export * from './submissions.js';

/**
 * Legacy concise view of the 8 target open-source design systems in the Phase 1 corpus.
 */
export const TARGET_DESIGN_SYSTEMS = BENCHMARK_CORPUS.map((system) => ({
  id: system.id,
  name: system.name,
  framework: system.framework,
}));
