import path from 'node:path';
import {defineConfig} from 'vitest/config';

const root = import.meta.dirname;

// One config for every TypeScript test in the repo (cli, motion, parity helpers).
export default defineConfig({
  resolve: {
    alias: [
      {find: /^@engine\//, replacement: path.join(root, 'src') + '/'},
      {find: /^inkframe\//, replacement: path.join(root, 'src') + '/'},
      {find: /^@theme$/, replacement: path.join(root, 'themes/default/index.tsx')},
      {find: /^@theme\//, replacement: path.join(root, 'themes/default') + '/'},
      {find: /^@project-theme$/, replacement: path.join(root, 'themes/default/index.tsx')},
      {find: /^@base-theme$/, replacement: path.join(root, 'themes/default/index.tsx')},
      {find: /^@base-theme\//, replacement: path.join(root, 'themes/default') + '/'},
    ],
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}', 'cli/**/*.test.ts', 'sound/**/*.test.ts'],
    exclude: ['node_modules/**', 'examples/**', '**/build/**'],
    testTimeout: 30000,
  },
});
