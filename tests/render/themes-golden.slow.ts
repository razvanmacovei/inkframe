// Golden stills of the v2.2 themes (tests/themes/new-themes.ts): the themes demo beat
// (examples/themes-demo, 16:9 and 9:16) rendered under each of them and compared with the committed
// PNG in tests/golden/themes/<id>/. The frame list is that folder's frames.json:
// [{id, video: "beat" | "beat-short", frame}]. Same mechanism and thresholds as golden.slow.ts; the
// stills of examples/minimal (tests/golden/minimal) are not touched here.
//
//   npx vitest run --config tests/render/vitest.config.ts tests/render/themes-golden.slow.ts
//   UPDATE_GOLDEN=1 GOLDEN_THEMES=zine,terminal npx vitest run --config tests/render/vitest.config.ts tests/render/themes-golden.slow.ts
//
// GOLDEN_THEMES (comma separated) limits the run to some themes; UPDATE_GOLDEN=1 rewrites their stills
// after an intended change of those themes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {PNG} from 'pngjs';
import {afterAll, describe, expect, it} from 'vitest';
import {webpackOverride} from '../../src/webpack-aliases.mjs';
import {diffFraction} from '../parity/compare.mjs';
import {NEW_THEME_IDS} from '../themes/new-themes';

const HOME = path.resolve(import.meta.dirname, '../..');
const GOLDEN = path.join(HOME, 'tests/golden/themes');
const DEMO = path.join(HOME, 'examples/themes-demo/videos');
const TOLERANCE = 8;
const MAX_DIFF = 0.001;
const SCALE = 0.25;
const UPDATE = process.env.UPDATE_GOLDEN === '1';
const ONLY = (process.env.GOLDEN_THEMES ?? '').split(',').map((s) => s.trim()).filter(Boolean);

type Still = {id: string; video: 'beat' | 'beat-short'; frame: number};

const themes = NEW_THEME_IDS.filter((id) => !ONLY.length || ONLY.includes(id));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-theme-golden-'));
afterAll(() => fs.rmSync(tmp, {recursive: true, force: true}));

describe.each(themes)('theme golden stills: %s', (id) => {
  const list = path.join(GOLDEN, id, 'frames.json');

  it('has a frames.json', () => {
    expect(fs.existsSync(list), `missing ${list}`).toBe(true);
  });

  const stills: Still[] = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : [];
  const videos = [...new Set(stills.map((s) => s.video))];

  it.each(videos)('%s', async (video) => {
    const work = fs.mkdtempSync(path.join(tmp, `${id}-${video}-`));
    fs.mkdirSync(path.join(work, 'public'));
    try {
      // enableCaching false: the persistent webpack cache is shared machine state; a test must not depend on it
      const serveUrl = await bundle({
        entryPoint: path.join(HOME, 'src/index.ts'),
        outDir: path.join(work, 'bundle'),
        publicDir: path.join(work, 'public'),
        enableCaching: false,
        webpackOverride: webpackOverride({home: HOME, videoDir: path.join(DEMO, video), themeDir: path.join(HOME, 'themes', id)}),
      });
      const composition = await selectComposition({serveUrl, id: 'Main', inputProps: {}, logLevel: 'error'});
      for (const s of stills.filter((x) => x.video === video)) {
        const fresh = path.join(work, s.id + '.png');
        await renderStill({serveUrl, composition, frame: s.frame, output: fresh, imageFormat: 'png', scale: SCALE, inputProps: {}, logLevel: 'error'});
        const golden = path.join(GOLDEN, id, s.id + '.png');
        if (UPDATE) {
          fs.copyFileSync(fresh, golden);
          continue;
        }
        expect(fs.existsSync(golden), `missing golden still ${golden}`).toBe(true);
        const d = diffFraction(PNG.sync.read(fs.readFileSync(golden)), PNG.sync.read(fs.readFileSync(fresh)), TOLERANCE);
        expect(d, `${(d * 100).toFixed(3)}% of the pixels of ${id}/${s.id} differ from the golden still`).toBeLessThanOrEqual(MAX_DIFF);
      }
    } finally {
      fs.rmSync(work, {recursive: true, force: true});
    }
  });
});
