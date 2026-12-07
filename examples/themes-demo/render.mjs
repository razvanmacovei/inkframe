// Renders the themes demo: the same beat under every theme, 16:9 and 9:16, one theme at a time.
//
//   node examples/themes-demo/render.mjs [--themes notebook,chalkboard] [--formats 16x9,9x16] [--stills-only] [--out <dir>]
//
// Writes <id>-16x9.mp4, <id>-9x16.mp4, a GIF of each (ffmpeg palettegen, 12 fps, 480 px wide for 16:9 and
// 360 px wide for 9:16, which keeps every GIF near 3 MB or less; --gifs-only remakes them from the mp4s) and a
// still of each (<id>-16x9.png, <id>-9x16.png) to ~/.cache/inkframe/themes-demo/ (outside git).
// "notebook" is themes/default. Each bundle is built without the persistent webpack cache, into a
// temp folder that is deleted afterwards; the render is muted (the demo has no audio).
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const home = path.resolve(here, '../..');
const require = createRequire(path.join(home, 'package.json'));
const {bundle} = require('@remotion/bundler');
const {renderMedia, renderStill, selectComposition} = require('@remotion/renderer');
const {webpackOverride} = await import(path.join(home, 'src/webpack-aliases.mjs'));

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > -1 ? process.argv[i + 1] : d;
};
export const THEMES = [
  'notebook', 'ink-minimal', 'warm-watercolor', 'chalkboard', 'blueprint', 'retro-broadcast', 'pixel-quest', 'midnight-noir', 'paper-cut', 'pop-burst', 'survival-diorama',
  // v2.2, adapted from explainer-video (MIT, see NOTICE.md)
  'bento-keynote', 'flat-cosmos', 'declassified', 'neon-timeline', 'liquid-glass', 'zine', 'microfiche', 'isometric', 'terminal', 'exploded-view', 'fluid-field', 'quant-terminal',
];
const themes = arg('themes', THEMES.join(',')).split(',');
const formats = arg('formats', '16x9,9x16').split(',');
const stillsOnly = process.argv.includes('--stills-only');
const gifsOnly = process.argv.includes('--gifs-only');
const out = path.resolve(arg('out', path.join(os.homedir(), '.cache/inkframe/themes-demo')));
const stillFrame = parseInt(arg('still', '118'), 10);
fs.mkdirSync(out, {recursive: true});

const themeDir = (id) => path.join(home, 'themes', id === 'notebook' ? 'default' : id);
const videoDir = (fmt) => path.join(here, 'videos', fmt === '9x16' ? 'beat-short' : 'beat');

const live = new Set();
const sweep = () => live.forEach((d) => fs.rmSync(d, {recursive: true, force: true}));
process.on('exit', sweep);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

const gif = (base, fmt) => {
  const w = fmt === '9x16' ? 360 : 480;
  const vf = `fps=12,scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', base + '.mp4', '-vf', vf, '-loop', '0', base + '.gif']);
};

for (const id of themes) {
  if (!fs.existsSync(themeDir(id))) throw new Error(`no theme ${id} at ${themeDir(id)}`);
  for (const fmt of formats) {
    if (gifsOnly) {
      gif(path.join(out, `${id}-${fmt}`), fmt);
      console.log(`${id} ${fmt}: gif ${(fs.statSync(path.join(out, `${id}-${fmt}.gif`)).size / 1e6).toFixed(1)} MB`);
      continue;
    }
    const t0 = Date.now();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-themes-demo-'));
    live.add(tmp);
    fs.mkdirSync(path.join(tmp, 'public'));
    process.env.VIDEO_DIR = videoDir(fmt);
    try {
      const serveUrl = await bundle({
        entryPoint: path.join(home, 'src', 'index.ts'),
        outDir: path.join(tmp, 'bundle'),
        publicDir: path.join(tmp, 'public'),
        enableCaching: false,
        webpackOverride: webpackOverride({home, videoDir: videoDir(fmt), themeDir: themeDir(id)}),
      });
      const composition = await selectComposition({serveUrl, id: 'Main', inputProps: {}, logLevel: 'error'});
      const base = path.join(out, `${id}-${fmt}`);
      await renderStill({serveUrl, composition, frame: Math.min(stillFrame, composition.durationInFrames - 1), output: base + '.png', imageFormat: 'png', logLevel: 'error'});
      if (!stillsOnly) {
        await renderMedia({serveUrl, composition, codec: 'h264', crf: 20, muted: true, outputLocation: base + '.mp4', overwrite: true, logLevel: 'error'});
        gif(base, fmt);
      }
      console.log(`${id} ${fmt}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    } finally {
      fs.rmSync(tmp, {recursive: true, force: true});
      live.delete(tmp);
    }
  }
}
