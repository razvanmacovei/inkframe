// Rendering: the scene-segment cache, the draft and the sample, through the Remotion Node API.
// Declared in kit/core/module.json as ["tsx", "cli/render.ts", "render" | "draft"]; the CLI passes
// the video folder first and sets INKFRAME_HOME, INKFRAME_CONFIG, INKFRAME_THEME and VIDEO_DIR.
//
// One bundle per command, built with the persistent webpack cache off (it costs about 250 MB per
// video and theme pair) into a temp folder that is always deleted. The picture is always silent
// (muted); tools/finalize.py muxes it with audio/mix.wav.
//
// The segment cache: every scene renders to build/segments/<scene>-<hash>.mp4, a frame range of the
// full composition (the scene's Sequence: from its start frame to the next scene's start). The hash
// covers what can change that range's pixels (segmentKey). The segments are joined by stream copy
// and the frame count is checked against the timeline. Only stale scenes render again.
import {execFileSync, spawnSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {deepMerge} from './config';
import {baseThemeDir, baseThemeId} from '../src/webpack-aliases.mjs';
import {ffmpegProblem} from './preflight';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const home = process.env.INKFRAME_HOME ?? path.resolve(HERE, '..');

class Stop extends Error {}
const stop = (msg: string): never => {
  throw new Stop(msg);
};

type Json = Record<string, any>;
export type Range = {scene: string; index: number; from: number; to: number};
export type RenderSettings = {scale: number; crf: number; codec: 'h264'; imageFormat: 'jpeg'; jpegQuality: number};

const readJson = (f: string): Json => JSON.parse(fs.readFileSync(f, 'utf8'));
const fr = (s: number, fps: number) => Math.round(s * fps);
/** The frame count of the Main composition (src/Root.tsx). */
export const totalFrames = (tl: Json): number => Math.ceil(tl.total * (tl.fps ?? 30));

/** The frame range of every scene, as src/Video.tsx sequences them (inclusive ends). */
export function segmentRanges(tl: Json): Range[] {
  const fps = tl.fps ?? 30;
  const n = totalFrames(tl);
  return tl.scenes.map((sc: Json, i: number) => {
    const from = i === 0 ? 0 : fr(sc.start, fps);
    const next = tl.scenes[i + 1];
    return {scene: sc.id, index: i, from, to: (next ? fr(next.start, fps) : n) - 1};
  });
}

// ------------------------------------------------------------------ hashing
function listFiles(dir: string, rel = ''): string[] {
  if (!fs.existsSync(path.join(dir, rel))) return [];
  return fs
    .readdirSync(path.join(dir, rel), {withFileTypes: true})
    .filter((e) => !e.name.startsWith('.'))
    .flatMap((e) => (e.isDirectory() ? listFiles(dir, path.join(rel, e.name)) : [path.join(rel, e.name)]))
    .sort();
}
const sha = (h: crypto.Hash, label: string, data: string | Buffer) => h.update(`${label}\0${data.length}\0`).update(data);

/** A digest of every file under `dir` (relative names and contents), minus `skip`. */
export function treeDigest(dir: string, skip: (rel: string) => boolean = () => false): string {
  const h = crypto.createHash('sha256');
  for (const rel of listFiles(dir)) if (!skip(rel)) sha(h, rel, fs.readFileSync(path.join(dir, rel)));
  return h.digest('hex');
}

/** The engine's share of every key: src/ (tests excluded) and the Remotion version. */
export function engineDigest(engine: string): string {
  const pkg = readJson(path.join(engine, 'package.json'));
  const src = treeDigest(path.join(engine, 'src'), (rel) => /\.test\.tsx?$/.test(rel));
  return crypto.createHash('sha256').update(`${src}|remotion ${pkg.dependencies?.remotion ?? ''}`).digest('hex');
}

/** A video's base theme: its id and folder (themes/<id>), or null. */
export type BaseTheme = {id: string; dir: string} | null;

/**
 * The theme folder, the video's base theme folder (and its id) and the default theme behind them
 * (each file of a project theme falls back to the base, then to the default). Without a base theme the
 * digest is the one of the project theme and the default, as before.
 */
export function themeDigest(engine: string, theme: string, base: BaseTheme = null): string {
  const dflt = path.resolve(engine, 'themes', 'default');
  const dirs = [path.resolve(theme), ...(base ? [path.resolve(base.dir)] : [])].filter((d, i, a) => d !== dflt && a.indexOf(d) === i).concat(dflt);
  const text = dirs.map((d) => treeDigest(d)).join('|') + (base ? `|base ${base.id}` : '');
  return crypto.createHash('sha256').update(text).digest('hex');
}

/** The base theme a video asks for (script.json "theme", else its profile's); an unknown id stops. */
export function videoBase(script: Json, cfg: Json, engine = home): BaseTheme {
  const id = baseThemeId({script, config: cfg});
  if (!id) return null;
  try {
    return {id, dir: baseThemeDir(id, engine)};
  } catch (e) {
    return stop((e as Error).message);
  }
}

const CODE = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs'];
const RESOLVE = [...CODE, '.json'];
// import x from '...', import '...', export {x} from '...', import('...'), require('...')
const IMPORT_RX = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g;

const isFile = (f: string): boolean => {
  try {
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
};

/** A relative or @video/ import of `from` -> the file it loads (extensions and index files as webpack does), or null. */
export function resolveImport(video: string, from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('./') || spec.startsWith('../')) base = path.resolve(path.dirname(from), spec);
  else if (spec.startsWith('@video/')) base = path.join(video, spec.slice('@video/'.length));
  else return null; // a package, @engine, inkframe or @theme: covered by the engine and theme digests
  for (const f of [base, ...RESOLVE.map((x) => base + x), ...RESOLVE.map((x) => path.join(base, `index${x}`))]) if (isFile(f)) return f;
  return null;
}

/**
 * `start` plus every file they import through relative and @video/ imports, at any depth (cycles are
 * fine). A file `skip` returns true for is neither included nor followed.
 */
export function importClosure(video: string, start: string[], skip: (file: string) => boolean = () => false): string[] {
  const seen = new Set<string>();
  // real paths, as the bundler resolves them: a symlinked shots/ (the preview cut) imports from its target
  const real = (f: string) => fs.realpathSync(path.resolve(f));
  const todo = start.map(real);
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (!CODE.includes(path.extname(f))) continue;
    for (const m of fs.readFileSync(f, 'utf8').matchAll(IMPORT_RX)) {
      const dep = resolveImport(video, f, m[2]);
      if (dep && !seen.has(real(dep)) && !skip(real(dep))) todo.push(real(dep));
    }
  }
  return [...seen].sort();
}

/**
 * The shot files of one scene. A file or folder of shots/ named after a scene id
 * (shots/<scene>.tsx, shots/<scene>/...) belongs to that scene only; every other file (index.tsx,
 * shared helpers) belongs to every scene. shots/thumbnails.* never reaches the Main composition.
 * On top of those, every file they import (relative and @video/ imports, at any depth, also outside
 * shots/ and outside the video folder) is part of the digest, named by its path from the video folder.
 * The import of another scene's file (index.tsx importing shots/<other>.tsx) stays that scene's: the
 * ownership rule wins, so editing one scene's file never re-renders the others.
 */
export function shotsDigest(video: string, scene: string, sceneIds: string[]): string {
  const dir = path.join(video, 'shots');
  const owner = (rel: string): string | null => {
    const head = rel.split(path.sep)[0].replace(/\.[^.]+$/, '');
    return sceneIds.includes(head) ? head : null;
  };
  const notMine = (rel: string) => /^thumbnails\.[^/]+$/.test(rel) || (owner(rel) !== null && owner(rel) !== scene);
  const own = listFiles(dir).filter((rel) => !notMine(rel));
  const realDir = fs.existsSync(dir) ? fs.realpathSync(dir) : dir;
  const skip = (f: string) => {
    const rel = path.relative(realDir, f);
    return !rel.startsWith('..') && !path.isAbsolute(rel) && notMine(rel);
  };
  const h = crypto.createHash('sha256');
  for (const f of importClosure(video, own.map((rel) => path.join(dir, rel)), skip)) sha(h, path.relative(video, f), fs.readFileSync(f));
  return h.digest('hex');
}

// script.json and timeline.json keys that only change the audio: never part of a segment key
const SCRIPT_AUDIO = ['scenes', 'voice', 'sound', 'pronunciations', 'music', 'provider', 'model', 'voice_settings', 'rate', 'speed'];
const BEAT_AUDIO = ['sound', 'voice', 'sfx', 'tts'];
const TIMELINE_AUDIO = ['scenes', 'sfx', 'mix', 'tts', 'audioDur', 'chapterCards'];
const omit = (o: Json, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

export type KeyInput = {engine: string; theme: string; base?: BaseTheme; video: string; script: Json; tl: Json; range: Range; settings: RenderSettings};

/**
 * The cache key of one segment: the engine (src/ and Remotion), the theme, the scene's shot files,
 * the global picture fields of script.json and timeline.json (format, fps, total, ...), the slices
 * of this scene and of the next one (its chapter card plays at the end of this range), their chapter
 * card timings, the frame range and the render settings. Audio-only fields are left out, so a new
 * mix never re-renders a frame.
 */
export function segmentKey(k: KeyInput, digests?: {engine: string; theme: string}): string {
  return crypto.createHash('sha256').update(stable(segmentParts(k, digests))).digest('hex').slice(0, 12);
}

const short = (v: unknown) => crypto.createHash('sha256').update(typeof v === 'string' ? v : stable(v)).digest('hex').slice(0, 12);

/** The parts of a segment key, each as a short digest: what `render` names when a segment is stale. */
export function segmentParts(k: KeyInput, digests?: {engine: string; theme: string}): Record<string, string> {
  const ids: string[] = k.tl.scenes.map((s: Json) => s.id);
  const i = k.range.index;
  const near = [i, i + 1].filter((j) => j < ids.length);
  const scriptScene = (id: string) => (k.script.scenes ?? []).find((s: Json) => s.id === id) ?? null;
  // a scene's and a beat's sound, voice, sfx and tts only change the audio
  const beat = (b: unknown) => (b && typeof b === 'object' && !Array.isArray(b) ? omit(b as Json, BEAT_AUDIO) : b);
  const strip = (s: Json | null) => (s ? {...omit(s, ['sound']), ...(Array.isArray(s.beats) ? {beats: s.beats.map(beat)} : {})} : null);
  return {
    engine: short(digests?.engine ?? engineDigest(k.engine)),
    theme: short(digests?.theme ?? themeDigest(k.engine, k.theme, k.base ?? null)),
    shots: short(shotsDigest(k.video, k.range.scene, ids)),
    script: short(omit(k.script, SCRIPT_AUDIO)),
    timeline: short(omit(k.tl, TIMELINE_AUDIO)),
    scenes: short(near.map((j) => ({tl: k.tl.scenes[j], script: strip(scriptScene(ids[j]))}))),
    cards: short((k.tl.chapterCards ?? []).filter((c: Json) => near.some((j) => c.sceneId === ids[j]))),
    range: short(k.range),
    settings: short(k.settings),
  };
}

/** The names of the parts that differ from the last render of this scene (build/segments/keys.json). */
export function staleReasons(now: Record<string, string>, last: Record<string, string> | undefined): string[] {
  if (!last) return ['first render'];
  const diff = Object.keys(now).filter((p) => now[p] !== last[p]);
  return diff.length ? diff : ['segment file missing'];
}

// ------------------------------------------------------------------ ffmpeg helpers
export function frameCount(file: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file]).toString().trim();
  return Number.parseInt(out, 10);
}

/** Join segments by stream copy. */
export function concat(files: string[], out: string): void {
  const list = `${out}.txt`;
  fs.writeFileSync(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'\n`).join(''));
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out]);
  } finally {
    fs.rmSync(list, {force: true});
  }
}

// ------------------------------------------------------------------ the renderer
type Bundle = {serveUrl: string; dispose: () => void};

// temp bundles still on disk: removed on exit and on an interrupt, so a killed render leaves nothing
const live = new Set<string>();
const sweep = () => {
  for (const d of live) fs.rmSync(d, {recursive: true, force: true});
  live.clear();
};
process.on('exit', sweep);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGPIPE'] as const) {
  process.on(sig, () => {
    sweep();
    process.exit(130);
  });
}

async function makeBundle(video: string, theme: string, base: BaseTheme): Promise<Bundle> {
  const {bundle} = await import('@remotion/bundler');
  const {webpackOverride} = await import('../src/webpack-aliases.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-bundle-'));
  // a muted render needs no audio: an empty public folder keeps the wav files out of the bundle
  const pub = path.join(tmp, 'public');
  fs.mkdirSync(pub);
  live.add(tmp);
  const dispose = () => {
    fs.rmSync(tmp, {recursive: true, force: true});
    live.delete(tmp);
  };
  try {
    const serveUrl = await bundle({
      entryPoint: path.join(home, 'src', 'index.ts'),
      outDir: path.join(tmp, 'bundle'),
      publicDir: pub,
      enableCaching: false,
      webpackOverride: webpackOverride({home, videoDir: video, themeDir: theme, baseTheme: base?.id ?? null}),
    });
    return {serveUrl, dispose};
  } catch (e) {
    dispose();
    throw e;
  }
}

type Job = {range: [number, number] | null; out: string; scale: number; label: string};

async function renderJobs(video: string, theme: string, base: BaseTheme, settings: RenderSettings, jobs: Job[], log: (l: string) => void): Promise<void> {
  if (!jobs.length) return;
  const {renderMedia, selectComposition} = await import('@remotion/renderer');
  const b = await makeBundle(video, theme, base);
  try {
    const composition = await selectComposition({serveUrl: b.serveUrl, id: 'Main', inputProps: {}, logLevel: 'error'});
    for (const j of jobs) {
      const tmp = `${j.out}.part.mp4`;
      let shown = -1;
      await renderMedia({
        serveUrl: b.serveUrl,
        composition,
        codec: settings.codec,
        crf: settings.crf,
        imageFormat: settings.imageFormat,
        jpegQuality: settings.jpegQuality,
        scale: j.scale,
        muted: true,
        frameRange: j.range,
        outputLocation: tmp,
        overwrite: true,
        logLevel: 'error',
        onProgress: ({progress}) => {
          const step = Math.floor(progress * 4);
          if (step > shown) {
            shown = step;
            if (step < 4) log(`  ${j.label}: ${Math.round(progress * 100)}%`);
          }
        },
      });
      fs.renameSync(tmp, j.out);
    }
  } finally {
    b.dispose();
  }
}

/**
 * The core module's settings as tools/_ctx.py module("core") resolves them: manifest defaults, then
 * config.modules.core, then the video's profile (script.json "profile", else the project default).
 */
export function coreSettings(cfg: Json, script: Json, manifest: Json = readJson(path.join(home, 'kit', 'core', 'module.json'))): Json {
  const own = cfg.modules?.core;
  const profile = script.profile || cfg.profile || 'default';
  const prof = cfg.profiles?.[profile]?.core;
  if (cfg.profiles && script.profile && !cfg.profiles[script.profile]) console.error(`render: WARNING: script.json names the profile "${script.profile}", which the config does not define (using the defaults)`);
  return deepMerge(deepMerge(manifest.defaults ?? {}, own && typeof own === 'object' ? own : {}), prof && typeof prof === 'object' ? prof : {});
}
const resolvedConfig = (): Json => {
  const f = process.env.INKFRAME_CONFIG;
  return f && fs.existsSync(f) ? readJson(f) : {};
};

export function renderSettings(core: Json, scale = 1): RenderSettings {
  return {scale, crf: Number(core.render?.crf ?? 18), codec: 'h264', imageFormat: 'jpeg', jpegQuality: Number(core.render?.jpegQuality ?? 92)};
}

type Ctx = {video: string; theme: string; base: BaseTheme; tl: Json; script: Json; build: string; log: (l: string) => void};

function context(arg: string | undefined): Ctx {
  const video = arg && !arg.startsWith('-') ? path.resolve(arg) : process.env.VIDEO_DIR;
  if (!video || !fs.existsSync(path.join(video, 'script.json'))) stop(`a video folder with script.json is required (got ${arg ?? 'nothing'})`);
  if (!fs.existsSync(path.join(home, 'node_modules', 'remotion'))) stop('node_modules missing. Run: inkframe setup');
  // before any segment renders: the join, the frame count and the mux all need ffmpeg and ffprobe
  const noFfmpeg = ffmpegProblem('render');
  if (noFfmpeg) stop(noFfmpeg);
  const tlFile = path.join(video!, 'timeline.json');
  if (!fs.existsSync(tlFile)) stop(`timeline.json missing. Run: inkframe voice ${path.basename(video!)}`);
  process.env.VIDEO_DIR = video;
  const build = path.join(video!, 'build');
  fs.mkdirSync(build, {recursive: true});
  const script = readJson(path.join(video!, 'script.json'));
  const base = videoBase(script, resolvedConfig());
  if (base) console.log(`theme: base ${base.id} under ${process.env.INKFRAME_THEME ?? 'the default theme'}`);
  return {video: video!, theme: process.env.INKFRAME_THEME ?? path.join(home, 'themes', 'default'), base, tl: readJson(tlFile), script, build, log: (l) => console.log(l)};
}

const python = path.join(home, '.venv', 'bin', 'python');
/** Run tools/finalize.py. A failure throws (exit code kept), so callers' cleanup still runs. */
export class MuxFailed extends Error {
  constructor(readonly code: number) {
    super(`mux failed (exit ${code})`);
  }
}
function mux(video: string, extra: string[]): void {
  if (!fs.existsSync(python)) stop(`Python venv missing (${python}). Run: inkframe setup`);
  const r = spawnSync(python, [path.join(home, 'tools', 'finalize.py'), video, ...extra], {cwd: home, stdio: 'inherit', env: process.env});
  if (r.status !== 0) throw new MuxFailed(r.status ?? 1);
}

/** Seconds per frame of the last full render and the last draft, per project (for the estimate). */
const statsFile = () => path.join(process.env.INKFRAME_PROJECT ?? home, '.inkframe', 'render-stats.json');
function readStats(): Json {
  try {
    return readJson(statsFile());
  } catch {
    return {};
  }
}
function writeStats(patch: Json): void {
  const f = statsFile();
  fs.mkdirSync(path.dirname(f), {recursive: true});
  fs.writeFileSync(f, JSON.stringify({...readStats(), ...patch}, null, 1) + '\n');
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

type Flags = {noCache: boolean; frames: [number, number] | null; scale: number | null};
export function parseFlags(args: string[]): Flags {
  const f: Flags = {noCache: false, frames: null, scale: null};
  for (let i = 0; i < args.length; i++) {
    const [name, eq] = args[i].split(/=(.*)/s, 2);
    const value = () => (eq !== undefined ? eq : args[++i]);
    if (name === '--no-cache') f.noCache = true;
    else if (name === '--frames') {
      const v = value() ?? '';
      const m = /^(\d+)(?:-(\d+))?$/.exec(v);
      if (!m) stop(`--frames ${v}: want a-b (frame numbers, inclusive) or a single frame`);
      f.frames = [Number(m![1]), Number(m![2] ?? m![1])];
    } else if (name === '--scale') {
      f.scale = Number(value());
      if (!(f.scale > 0 && f.scale <= 4)) stop('--scale wants a number above 0 (0.5 is half size)');
    } else stop(`unknown option ${args[i]} (render: --no-cache, --frames=a-b, --scale=n; draft: --scale=n)`);
  }
  return f;
}

async function render(args: string[]): Promise<void> {
  const c = context(args[0]);
  const flags = parseFlags(args.slice(1));
  const core = coreSettings(resolvedConfig(), c.script);
  const n = totalFrames(c.tl);
  // a partial or scaled render is a sample: it never replaces the picture or video.mp4
  if (flags.frames || flags.scale !== null) {
    const range = flags.frames ?? [0, n - 1];
    if (range[1] >= n || range[0] > range[1]) stop(`--frames ${range.join('-')}: the video has frames 0 to ${n - 1}`);
    const picture = path.join(c.build, 'sample-picture.mp4');
    await renderJobs(c.video, c.theme, c.base, renderSettings(core, flags.scale ?? 1), [{range, out: picture, scale: flags.scale ?? 1, label: 'sample'}], c.log);
    mux(c.video, ['--picture', picture, '--out', path.join(c.build, 'sample.mp4'), '--start', String(range[0] / (c.tl.fps ?? 30))]);
    console.log('Sample render kept at build/sample.mp4 (build/picture.mp4 and video.mp4 untouched).');
    return;
  }
  const t0 = Date.now();
  const settings = renderSettings(core, 1);
  const segDir = path.join(c.build, 'segments');
  fs.mkdirSync(segDir, {recursive: true});
  const digests = {engine: engineDigest(home), theme: themeDigest(home, c.theme, c.base)};
  const ranges = segmentRanges(c.tl);
  const keysFile = path.join(segDir, 'keys.json');
  let last: Record<string, Record<string, string>> = {};
  try {
    last = readJson(keysFile);
  } catch {
    last = {};
  }
  const plan = ranges.map((range) => {
    const input = {engine: home, theme: c.theme, base: c.base, video: c.video, script: c.script, tl: c.tl, range, settings};
    const parts = segmentParts(input, digests);
    const key = segmentKey(input, digests);
    const file = path.join(segDir, `${range.scene}-${key}.mp4`);
    const cached = !flags.noCache && fs.existsSync(file);
    return {range, key, parts, file, cached, why: cached ? '' : flags.noCache ? '--no-cache' : staleReasons(parts, last[range.scene]).join(', ')};
  });
  const stale = plan.filter((p) => !p.cached);
  console.log(`render: ${plan.length} scene segment(s), ${plan.length - stale.length} cached, ${stale.length} to render${flags.noCache ? ' (--no-cache)' : ''}`);
  for (const p of plan) console.log(`  ${p.cached ? 'cached ' : 'render '} ${p.range.scene.padEnd(14)} frames ${p.range.from}-${p.range.to}  ${path.basename(p.file)}${p.why ? `  (changed: ${p.why})` : ''}`);
  await renderJobs(c.video, c.theme, c.base, settings, stale.map((p) => ({range: [p.range.from, p.range.to], out: p.file, scale: 1, label: p.range.scene})), c.log);
  fs.writeFileSync(keysFile, JSON.stringify(Object.fromEntries(plan.map((p) => [p.range.scene, p.parts])), null, 1) + '\n');
  // keep one segment per scene: an older take of a scene is never reused once its inputs changed
  const keep = new Set(plan.map((p) => path.basename(p.file)));
  for (const f of fs.readdirSync(segDir)) if (f.endsWith('.mp4') && !keep.has(f)) fs.rmSync(path.join(segDir, f), {force: true});
  const picture = path.join(c.build, 'picture.mp4');
  concat(plan.map((p) => p.file), picture);
  const got = frameCount(picture);
  if (got !== n) stop(`the joined picture has ${got} frames, the timeline wants ${n} (try: inkframe render ${path.basename(c.video)} --no-cache)`);
  const seconds = (Date.now() - t0) / 1000;
  const renderedFrames = stale.reduce((s, p) => s + p.range.to - p.range.from + 1, 0);
  if (renderedFrames > n / 2) writeStats({fullSecondsPerFrame: seconds / renderedFrames, fullAt: new Date().toISOString()});
  console.log(`picture: ${n} frames, ${renderedFrames} rendered in ${seconds.toFixed(1)}s -> build/picture.mp4`);
  mux(c.video, []);
}

async function draft(args: string[]): Promise<void> {
  const c = context(args[0]);
  const flags = parseFlags(args.slice(1));
  if (flags.frames || flags.noCache) stop('draft renders the whole video: only --scale=n is accepted');
  const core = coreSettings(resolvedConfig(), c.script);
  const scale = flags.scale ?? Number(core.render?.draftScale ?? 0.5);
  const n = totalFrames(c.tl);
  const picture = path.join(c.build, 'draft-picture.mp4');
  const t0 = Date.now();
  let seconds = 0;
  try {
    await renderJobs(c.video, c.theme, c.base, renderSettings(core, scale), [{range: null, out: picture, scale, label: 'draft'}], c.log);
    seconds = (Date.now() - t0) / 1000;
    mux(c.video, ['--picture', picture, '--out', path.join(c.build, 'draft.mp4')]);
  } finally {
    // the silent draft picture is scratch: gone whether the mux worked or not
    fs.rmSync(picture, {force: true});
    fs.rmSync(`${picture}.part.mp4`, {force: true});
  }
  const stats = readStats();
  writeStats({draftSecondsPerFrame: seconds / n, draftScale: scale, draftAt: new Date().toISOString()});
  const est = stats.fullSecondsPerFrame
    ? `${mmss(stats.fullSecondsPerFrame * n)} (from the last full render of this project, ${(1 / stats.fullSecondsPerFrame).toFixed(1)} frames/s)`
    : 'none yet (no full render measured in this project; the first inkframe render records it)';
  console.log(`draft: ${n} frames at scale ${scale} in ${mmss(seconds)} (${seconds.toFixed(1)}s) -> build/draft.mp4`);
  console.log(`estimated full render: ${est}`);
}

const COMMANDS: Record<string, (args: string[]) => Promise<void>> = {render, draft};

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const [name, ...args] = process.argv.slice(2);
  const fn = COMMANDS[name];
  (async () => {
    if (!fn) stop(`unknown render command "${name}" (${Object.keys(COMMANDS).join(', ')})`);
    await fn(args);
  })().catch((e) => {
    if (e instanceof MuxFailed) process.exit(e.code);
    if (!(e instanceof Stop)) {
      console.error(e);
      process.exit(1);
    }
    console.error(`inkframe ${name ?? ''}: ${e.message}`);
    process.exit(1);
  });
}
