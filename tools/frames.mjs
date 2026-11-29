// Fast shot check: bundle once, render one still per beat (at a fraction of the beat) for the
// given scenes, and tile them into contact sheets. index.txt lists each tile, with the beat's
// storyboard summary when it has one.
// Usage: inkframe frames <video> [scene ...] [--at 0.8] [--phone]
//   --phone  tiles at phone size (360 px wide, 4 per row) into build/frames/phone_NN.jpg, for Shorts review
// The bundle is built without the persistent webpack cache, in a temp folder that is deleted.
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {engineHome, webpackOverride} from '../src/webpack-aliases.mjs';

const home = engineHome();
const args = process.argv.slice(2);
// the CLI passes the video folder first; VIDEO_DIR is the same folder
const first = args[0] && !args[0].startsWith('--') && fs.existsSync(path.join(args[0], 'script.json')) ? args.shift() : null;
const videoDir = path.resolve(first ?? process.env.VIDEO_DIR ?? '');
if (!fs.existsSync(path.join(videoDir, 'timeline.json'))) {
  console.error(`frames: ${videoDir} has no timeline.json. Run: inkframe voice <video>`);
  process.exit(1);
}
process.env.VIDEO_DIR = videoDir;
let at = 0.8;
let phone = false;
const scenes = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--at') at = parseFloat(args[++i]);
  else if (args[i].startsWith('--at=')) at = parseFloat(args[i].slice(5));
  else if (args[i] === '--phone') phone = true;
  else if (args[i].startsWith('-')) {
    console.error(`frames: unknown option ${args[i]} (--at f, --phone)`);
    process.exit(2);
  } else scenes.push(args[i]);
}
const tl = JSON.parse(fs.readFileSync(path.join(videoDir, 'timeline.json'), 'utf8'));
// the beat's storyboard in a few words (shot, camera, expression, transition), the same summary as
// src/storyboard.ts storyboardSummary; a beat without one is listed as before
const script = JSON.parse(fs.readFileSync(path.join(videoDir, 'script.json'), 'utf8'));
const storyLine = (sceneId, i) => {
  const b = script.scenes?.find((s) => s.id === sceneId)?.beats?.[i];
  const sb = b && typeof b === 'object' ? b.storyboard : null;
  if (!sb || typeof sb !== 'object' || Array.isArray(sb)) return '';
  const shot = sb.shot === 'close-up' ? 'closeup' : sb.shot ?? b.shot?.size;
  const cam = typeof sb.camera === 'string' ? sb.camera : sb.camera?.move ? sb.camera.move + (sb.camera.on ? ` on ${sb.camera.on}` : '') : '';
  const chars = Array.isArray(sb.characters) ? sb.characters.filter((c) => c && typeof c === 'object') : [];
  const who = chars.find((c) => (c.id ?? 'mascot') === 'mascot') ?? chars[0];
  const parts = [shot, cam, who?.expression, sb.transition && sb.transition !== 'cut' ? sb.transition : ''].filter((x) => typeof x === 'string' && x);
  return parts.length ? `  [${parts.join(', ')}]` : '';
};
const fps = tl.fps ?? 30;
const unknown = scenes.filter((s) => !tl.scenes.some((sc) => sc.id === s));
if (unknown.length) {
  console.error(`frames: no scene ${unknown.join(', ')} (scenes: ${tl.scenes.map((s) => s.id).join(', ')})`);
  process.exit(1);
}
const out = path.join(videoDir, 'build', 'frames');
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(path.join(out, 'f'), {recursive: true});
const publicDir = path.join(videoDir, 'audio');
fs.mkdirSync(publicDir, {recursive: true});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-bundle-'));
const sweep = () => fs.rmSync(tmp, {recursive: true, force: true});
process.on('exit', sweep);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGPIPE']) process.on(sig, () => process.exit(130));
const serveUrl = await bundle({
  entryPoint: path.join(home, 'src/index.ts'),
  outDir: path.join(tmp, 'bundle'),
  publicDir,
  enableCaching: false,
  webpackOverride: webpackOverride({home, videoDir, themeDir: process.env.INKFRAME_THEME || null}),
});
const composition = await selectComposition({serveUrl, id: 'Main', inputProps: {}});
const portrait = composition.height > composition.width;
// --phone: 360 px wide tiles, the width of a phone screen held upright
const tileW = phone ? 360 : portrait ? 360 : 640;
const cols = phone ? 4 : portrait ? 4 : 3;
const rows = phone ? (portrait ? 2 : 4) : portrait ? 2 : 4;
const perSheet = cols * rows;
const sheetName = phone ? 'phone' : 'sheet';
const pad = (n, w = 3) => String(n).padStart(w, '0');
const lines = [];
let n = 0;
for (const sc of tl.scenes) {
  if (scenes.length && !scenes.includes(sc.id)) continue;
  for (let i = 0; i < sc.beats.length; i++) {
    const b = sc.beats[i];
    const t = b.start + b.dur * at;
    const frame = Math.min(composition.durationInFrames - 1, Math.round(t * fps));
    await renderStill({composition, serveUrl, output: path.join(out, 'f', pad(n) + '.jpeg'), frame, imageFormat: 'jpeg', scale: 0.5, inputProps: {}});
    lines.push(`${pad(n)}  ${sheetName} ${pad(Math.floor(n / perSheet) + 1, 2)} tile ${(n % perSheet) + 1}  ${t.toFixed(2)}s  ${sc.id}[${i}]  ${b.text}${storyLine(sc.id, i)}`);
    n++;
  }
}
if (n) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(out, 'f', '%03d.jpeg'), '-vf', `scale=${tileW}:-1,tile=${cols}x${rows}:padding=6:color=white`, path.join(out, `${sheetName}_%02d.jpg`)]);
}
fs.writeFileSync(path.join(out, 'index.txt'), lines.join('\n') + '\n');
console.log(`${n} frames -> ${out}/${sheetName}_NN.jpg (index.txt)${phone ? `, ${tileW} px wide tiles` : ''}`);
