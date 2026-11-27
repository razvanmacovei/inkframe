import path from 'node:path';
import {defineConfig} from 'vitest/config';

// The end to end suite: real renders through bin/inkframe on a temp copy of examples/minimal. Slow
// (about a minute), so its files end in .slow.ts and stay out of `npm test`. Run it with
//   npm run test:e2e
export default defineConfig({
  test: {
    root: path.resolve(import.meta.dirname, '../..'),
    include: ['tests/e2e/**/*.slow.ts'],
    testTimeout: 900_000,
    hookTimeout: 900_000,
    fileParallelism: false,
  },
});
