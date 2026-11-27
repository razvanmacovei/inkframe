// Render a few stills of a video with one bundle, for the draw module's checks (tools/portraitcheck.py)
// and phone-size review sheets.
//
//   node kit/draw/stills.mjs --video <dir> --out <dir> --frames 0,60,120 [--scale 0.5]
//        [--theme <dir>] [--variants '{"full": {}, "bg": {"portraitProbe": "bg"}}']
//
// Writes <out>/<variant>-<frame>.png for every variant (input props) and frame. The webpack cache is
// off and the bundle is deleted afterwards (disk is tight). Prints one JSON line: {"files": [...]}.
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {getCompositions, renderStill} from '@remotion/renderer';
import {webpackOverride} from '../../src/webpack-aliases.mjs';

const HOME = path.resolve(import.meta.dirname, '../..');
const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : def;
};
const videoDir = arg('video') && path.resolve(arg('video'));
const out = arg('out') && path.resolve(arg('out'));
if (!videoDir || !out || !arg('frames')) {
  console.error('stills: --video, --out and --frames are required');
  process.exit(2);
}
const frames = arg('frames').split(',').filter(Boolean).map(Number);
const scale = parseFloat(arg('scale', '0.5'));
const themeDir = arg('theme') ? path.resolve(arg('theme')) : process.env.INKFRAME_THEME || undefined;
const variants = JSON.parse(arg('variants', '{"full": {}}'));
fs.mkdirSync(out, {recursive: true});

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, () => {
      const {port} = srv.address();
      srv.close(() => resolve(port));
    });
  });

// the bundle goes into a temp folder of its own, deleted on exit and on an interrupt (disk is tight)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-stills-'));
const sweep = () => fs.rmSync(tmp, {recursive: true, force: true});
process.on('exit', sweep);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    sweep();
    process.exit(130);
  });
}
const serveUrl = await bundle({entryPoint: path.join(HOME, 'src/index.ts'), outDir: path.join(tmp, 'bundle'), webpackOverride: webpackOverride({home: HOME, videoDir, themeDir}), enableCaching: false});
const files = [];
try {
  const port = await freePort();
  for (const [name, inputProps] of Object.entries(variants)) {
    const comp = (await getCompositions(serveUrl, {inputProps, port})).find((c) => c.id === 'Main');
    for (const frame of frames) {
      const f = Math.max(0, Math.min(comp.durationInFrames - 1, frame));
      const file = path.join(out, `${name}-${frame}.png`);
      await renderStill({composition: comp, serveUrl, output: file, frame: f, imageFormat: 'png', scale, inputProps, port});
      files.push(file);
    }
  }
} finally {
  sweep();
}
console.log(JSON.stringify({files}));
