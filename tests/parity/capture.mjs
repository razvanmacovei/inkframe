// Parity capture: render the same stills from any engine checkout, so two engines can be compared
// pixel by pixel (tests/parity/compare.mjs).
//
//   node tests/parity/capture.mjs --engine <engine-dir> --video <video-dir> --out <dir>
//        [--frames <frames.json>] [--scale 0.5] [--theme <theme-dir>]
//        [--alias name=path ...] [--aliases <aliases.json>]
//
// --engine   a directory with src/index.ts and node_modules (Remotion is loaded from there)
// --frames   reuse a frame list written by an earlier capture (so both runs render the same frames);
//            without it the list is two stills per beat (30% and 80% of the beat) plus the thumbnails
// --theme    the project theme folder (the "@theme" alias; files it lacks fall back to themes/default)
// --alias    extra webpack aliases, applied before the standard ones (used for compat shims)
// --aliases  a JSON file {"alias": "path relative to that file"} of extra aliases
//
// An engine that ships src/webpack-aliases.mjs resolves its own aliases (the same function its
// remotion.config.ts uses); an older engine gets the two aliases it always had.
import path from 'node:path';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : def;
};
const args = (name) => process.argv.flatMap((a, i) => (a === '--' + name ? [process.argv[i + 1]] : []));

// Every option takes one value. Anything else is a mistake worth stopping for: a misspelled or
// unsplit option would otherwise render with the default theme and prove nothing.
const KNOWN = ['engine', 'video', 'out', 'frames', 'scale', 'theme', 'alias', 'aliases'];
for (let i = 2; i < process.argv.length; i += 2) {
  const name = process.argv[i];
  if (!name.startsWith('--') || !KNOWN.includes(name.slice(2)) || process.argv[i + 1] === undefined) {
    console.error(`capture: unknown or incomplete argument "${name}". Options: ${KNOWN.map((k) => '--' + k).join(' ')}, each with one value.`);
    process.exit(2);
  }
}
for (const required of ['engine', 'video', 'out']) {
  if (!arg(required)) {
    console.error(`capture: --${required} is required.`);
    process.exit(2);
  }
}

const engineDir = path.resolve(arg('engine'));
const videoDir = path.resolve(arg('video'));
const outDir = path.resolve(arg('out'));
const scale = parseFloat(arg('scale', '0.5'));
const framesFile = arg('frames');
const themeDir = arg('theme') ? path.resolve(arg('theme')) : null;
for (const [what, p] of [['--engine', engineDir], ['--video', videoDir], ['--theme', themeDir], ['--frames', framesFile], ...args('aliases').map((f) => ['--aliases', f])]) {
  if (p && !fs.existsSync(p)) {
    console.error(`capture: ${what} ${p} does not exist.`);
    process.exit(2);
  }
}
const extraAlias = Object.fromEntries(args('alias').map((a) => {
  const [k, ...v] = a.split('=');
  return [k, path.resolve(v.join('='))];
}));
for (const file of args('aliases')) {
  const base = path.dirname(path.resolve(file));
  for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) extraAlias[k] = path.resolve(base, v);
}

const require = createRequire(path.join(engineDir, 'package.json'));
const {bundle} = require('@remotion/bundler');
const {renderStill, selectComposition, getCompositions} = require('@remotion/renderer');

process.chdir(engineDir);
process.env.VIDEO_DIR = videoDir;
fs.mkdirSync(outDir, {recursive: true});

const hasThumbs = ['tsx', 'ts'].some((x) => fs.existsSync(path.join(videoDir, 'shots', `thumbnails.${x}`)));
const aliasModule = path.join(engineDir, 'src', 'webpack-aliases.mjs');
const webpackOverride = fs.existsSync(aliasModule)
  ? (await import(pathToFileURL(aliasModule).href)).webpackOverride({home: engineDir, videoDir, themeDir, extra: extraAlias})
  : (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve?.alias ?? {}),
        ...extraAlias,
        '@engine': path.join(engineDir, 'src'),
        ...(hasThumbs ? {} : {'@video/shots/thumbnails': path.join(engineDir, 'src/noThumbnails.tsx')}),
        '@video': videoDir,
      },
      modules: [path.join(engineDir, 'node_modules'), 'node_modules'],
    },
  });
const serveUrl = await bundle({
  entryPoint: path.join(engineDir, 'src/index.ts'),
  // No publicDir: stills need no sound, and the video's audio folder (hundreds of MB) would be
  // copied into the temp bundle for nothing.
  webpackOverride,
  // No persistent webpack cache: it is shared by every bundle on this machine (node_modules/.cache),
  // costs about 250 MB per video and theme pair, and a build that reads it while another process
  // clears it can come out broken. A parity proof must not depend on it.
  enableCaching: false,
});

// Serve the bundle on a port of our own: another render on this machine may hold Remotion's default one.
const port = await new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.once('error', reject);
  srv.listen(0, () => {
    const {port: p} = srv.address();
    srv.close(() => resolve(p));
  });
});

// the bundle is a temp folder with a copy of the video's audio: never leave it behind, also on a crash
process.on('exit', () => {
  if (path.basename(serveUrl).startsWith('remotion-webpack-bundle-')) fs.rmSync(serveUrl, {recursive: true, force: true});
});

try {
  const main = await selectComposition({serveUrl, id: 'Main', inputProps: {}, port});
  let list;
  if (framesFile) {
    list = JSON.parse(fs.readFileSync(framesFile, 'utf8'));
  } else {
    const tl = JSON.parse(fs.readFileSync(path.join(videoDir, 'timeline.json'), 'utf8'));
    list = [];
    for (const sc of tl.scenes) {
      sc.beats.forEach((b, i) => {
        for (const at of [0.3, 0.8]) {
          const frame = Math.min(main.durationInFrames - 1, Math.round((b.start + b.dur * at) * main.fps));
          list.push({id: `${sc.id}-${String(i).padStart(2, '0')}-${at * 100}`, comp: 'Main', frame});
        }
      });
    }
    if (hasThumbs) for (const id of ['Thumb1', 'Thumb2', 'Thumb3']) list.push({id, comp: id, frame: 0});
  }

  const comps = Object.fromEntries((await getCompositions(serveUrl, {inputProps: {}, port})).map((c) => [c.id, c]));
  let n = 0;
  for (const f of list) {
    await renderStill({
      composition: comps[f.comp],
      serveUrl,
      output: path.join(outDir, f.id + '.png'),
      frame: f.frame,
      imageFormat: 'png',
      scale: f.comp === 'Main' ? scale : 1,
      inputProps: {},
      port,
    });
    if (++n % 20 === 0) console.log(`${n}/${list.length}`);
  }
  fs.writeFileSync(path.join(outDir, 'frames.json'), JSON.stringify(list, null, 1) + '\n');
  console.log(`${list.length} stills -> ${outDir}`);
} catch (e) {
  console.error(e);
  process.exit(1);
}
