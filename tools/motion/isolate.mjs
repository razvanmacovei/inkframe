// Isolate renders for the principal-motion check: bundle once, then render each declared layer alone
// (input prop `isolate`, src/motion/isolate.tsx) on a list of frames, as transparent PNGs.
//
//   node tools/motion/isolate.mjs <job.json>
//   job: {video, out, scale, layers: [{id, frames: [n, ...]}]}
//
// Writes <out>/<id>/<frame>.png. The bundle goes to a temporary folder that is deleted at the end (no
// persistent webpack cache).
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {bundle} from '@remotion/bundler';
import {renderFrames, selectComposition} from '@remotion/renderer';
import {engineHome, webpackOverride} from '../../src/webpack-aliases.mjs';

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const home = engineHome();
const videoDir = path.resolve(job.video);
process.env.VIDEO_DIR = videoDir;
const publicDir = path.join(videoDir, 'audio');
fs.mkdirSync(publicDir, {recursive: true});
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-iso-'));
const serveUrl = await bundle({
  entryPoint: path.join(home, 'src/index.ts'),
  publicDir,
  outDir,
  enableCaching: false,
  webpackOverride: webpackOverride({home, videoDir, themeDir: process.env.INKFRAME_THEME || null}),
});
try {
  for (const layer of job.layers) {
    const inputProps = {isolate: layer.id};
    const composition = await selectComposition({serveUrl, id: 'Main', inputProps});
    // a layer id names a folder that is emptied: only plain ids, and only inside the job's out folder
    if (!/^[A-Za-z0-9_-]+$/.test(layer.id)) throw new Error(`isolate: layer id "${layer.id}" must match [A-Za-z0-9_-]+`);
    const root = path.resolve(job.out);
    const dir = path.resolve(root, layer.id);
    if (path.dirname(dir) !== root) throw new Error(`isolate: ${dir} is outside ${root}`);
    fs.rmSync(dir, {recursive: true, force: true});
    fs.mkdirSync(dir, {recursive: true});
    const frames = [...new Set(layer.frames)].filter((f) => f >= 0 && f < composition.durationInFrames).sort((a, b) => a - b);
    if (!frames.length) continue;
    const want = new Set(frames);
    // one single-frame range per frame; with a frame range Remotion names the files 0, 1, 2... in
    // render order, so file k is frames[k]
    await renderFrames({
      composition, serveUrl, inputProps, imageFormat: 'png', scale: job.scale ?? 0.5,
      frameRange: frames.map((f) => [f, f]), everyNthFrame: 1, outputDir: dir, concurrency: job.concurrency ?? null,
      onStart: () => undefined, onFrameUpdate: () => undefined,
    });
    for (const f of fs.readdirSync(dir)) {
      const m = f.match(/(\d+)\.png$/);
      if (!m) continue;
      const n = frames[parseInt(m[1], 10)];
      if (n === undefined || !want.has(n)) fs.rmSync(path.join(dir, f));
      else fs.renameSync(path.join(dir, f), path.join(dir, `${n}.png`));
    }
    console.log(`isolate ${layer.id}: ${frames.length} frames`);
  }
} finally {
  fs.rmSync(outDir, {recursive: true, force: true});
}
