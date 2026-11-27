// Every theme bundles and renders one still of the themes demo (examples/themes-demo, 16:9) without
// an error, and the still is a picture (not one flat color). Slow: one bundle per theme.
//
//   npx vitest run --config tests/render/vitest.config.ts tests/render/themes.slow.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {PNG} from 'pngjs';
import {describe, expect, it} from 'vitest';
import {webpackOverride} from '../../src/webpack-aliases.mjs';

const HOME = path.resolve(import.meta.dirname, '../..');
const VIDEO = path.join(HOME, 'examples/themes-demo/videos/beat');
const ids = fs.readdirSync(path.join(HOME, 'themes')).filter((d) => fs.existsSync(path.join(HOME, 'themes', d, 'index.tsx')));

describe.each(ids)('theme %s', (id) => {
  it('renders a still of the demo beat', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-theme-still-'));
    try {
      fs.mkdirSync(path.join(tmp, 'public'));
      const serveUrl = await bundle({
        entryPoint: path.join(HOME, 'src/index.ts'),
        outDir: path.join(tmp, 'bundle'),
        publicDir: path.join(tmp, 'public'),
        enableCaching: false,
        webpackOverride: webpackOverride({home: HOME, videoDir: VIDEO, themeDir: path.join(HOME, 'themes', id)}),
      });
      const composition = await selectComposition({serveUrl, id: 'Main', inputProps: {}, logLevel: 'error'});
      const out = path.join(tmp, 'still.png');
      await renderStill({serveUrl, composition, frame: 110, output: out, imageFormat: 'png', scale: 0.25, logLevel: 'error'});
      const png = PNG.sync.read(fs.readFileSync(out));
      const colors = new Set<number>();
      for (let i = 0; i < png.data.length; i += 4 * 37) colors.add(png.data.readUInt32BE(i));
      expect(colors.size, `${id}: the still is nearly one color`).toBeGreaterThan(20);
    } finally {
      fs.rmSync(tmp, {recursive: true, force: true});
    }
  });
});
