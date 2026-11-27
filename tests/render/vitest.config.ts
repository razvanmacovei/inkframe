import path from 'node:path';
import {defineConfig} from 'vitest/config';

// The slow suite: it bundles the engine and renders stills with headless Chrome, so it is kept out
// of `npm test` (its files end in .slow.ts, which the root config does not include). Run it with
//   npx vitest run --config tests/render/vitest.config.ts
export default defineConfig({
  test: {
    root: path.resolve(import.meta.dirname, '../..'),
    include: ['tests/render/**/*.slow.ts'],
    testTimeout: 600_000,
    hookTimeout: 600_000,
    fileParallelism: false,
  },
});
