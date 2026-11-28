// The vitest config of `inkframe rigcheck` (tools/rigcheck.mjs): resolves the engine and the theme layers
// exactly as a render bundle does (src/webpack-aliases.mjs), from INKFRAME_THEME, VIDEO_DIR and
// INKFRAME_CONFIG, so tools/rig/project.rig.tsx checks the Mascot the project's videos draw.
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig} from 'vitest/config';
import {aliases, engineHome} from '../../src/webpack-aliases.mjs';

const home = engineHome();
const map = aliases({home, videoDir: process.env.VIDEO_DIR || null, themeDir: process.env.INKFRAME_THEME || null});

/** webpack's alias semantics: `key$` matches exactly, `key` matches itself and `key/...`; a list is tried in order. */
const layered = {
  name: 'inkframe-theme-layers',
  enforce: 'pre',
  async resolveId(source, importer) {
    for (const [key, target] of Object.entries(map)) {
      const exact = key.endsWith('$');
      const k = exact ? key.slice(0, -1) : key;
      if (source !== k && (exact || !source.startsWith(k + '/'))) continue;
      const rest = source.slice(k.length);
      for (const dir of Array.isArray(target) ? target : [target]) {
        const want = dir + rest;
        // a folder alias on its own (@project-theme) is the first layer that has an index
        if (!rest && fs.existsSync(want) && fs.statSync(want).isDirectory() && !['index.tsx', 'index.ts'].some((f) => fs.existsSync(path.join(want, f)))) continue;
        const r = await this.resolve(want, importer, {skipSelf: true});
        if (r) return r;
      }
      return null;
    }
    // a project theme has no node_modules of its own: its packages come from the engine's (resolve.modules)
    if (importer && !importer.startsWith(home + path.sep) && /^[@a-z]/.test(source)) {
      return this.resolve(source, path.join(home, 'package.json'), {skipSelf: true});
    }
    return null;
  },
};

export default defineConfig({
  plugins: [layered],
  test: {
    root: home,
    include: ['tools/rig/project.rig.tsx'],
    testTimeout: 60_000,
  },
});
