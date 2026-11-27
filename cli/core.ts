// The core commands written in TypeScript: typecheck, frame, stills, studio, clean, setup (render and
// draft live in cli/render.ts).
// Declared in kit/core/module.json as ["tsx", "cli/core.ts", "<name>"]; the CLI passes the video
// folder first and sets INKFRAME_HOME, INKFRAME_PROJECT, INKFRAME_CONFIG, INKFRAME_THEME, VIDEO_DIR.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {baseThemeDir, baseThemeId} from '../src/webpack-aliases.mjs';

const home = process.env.INKFRAME_HOME ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (name: string) => path.join(home, 'node_modules', '.bin', name);
const python = path.join(home, '.venv', 'bin', 'python');

/** The persistent webpack cache costs about 250 MB per video and theme pair: every bundle here is built without it. */
const NO_CACHE = '--bundle-cache=false';

class Stop extends Error {}
const stop = (msg: string): never => {
  throw new Stop(msg);
};

function run(cmd: string, args: string[], cwd = home): number {
  const r = spawnSync(cmd, args, {cwd, stdio: 'inherit', env: process.env});
  if (r.error) stop(`could not run ${cmd}: ${r.error.message}`);
  return r.status ?? 1;
}
const must = (cmd: string, args: string[], cwd = home): void => {
  const code = run(cmd, args, cwd);
  if (code !== 0) process.exit(code);
};

function videoDir(arg: string | undefined): string {
  const dir = arg && !arg.startsWith('-') ? path.resolve(arg) : process.env.VIDEO_DIR;
  if (!dir || !fs.existsSync(path.join(dir, 'script.json'))) stop(`a video folder with script.json is required (got ${arg ?? 'nothing'})`);
  process.env.VIDEO_DIR = dir;
  return dir!;
}
const needModules = (): void => {
  if (!fs.existsSync(path.join(home, 'node_modules', 'remotion'))) stop('node_modules missing. Run: inkframe setup');
};
function timeline(video: string): {fps?: number; total: number} {
  const f = path.join(video, 'timeline.json');
  if (!fs.existsSync(f)) stop(`timeline.json missing. Run: inkframe voice ${path.basename(video)}`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}
/** The folder Remotion serves as static files: the video's audio (made if missing, so stills work before the mix). */
function publicDir(video: string): string {
  const dir = path.join(video, 'audio');
  fs.mkdirSync(dir, {recursive: true});
  return dir;
}
const themeDir = (): string => process.env.INKFRAME_THEME ?? path.join(home, 'themes', 'default');
/** The video's base theme folder (script.json "theme", else its profile's), or null. An unknown id stops. */
function videoBaseDir(video: string): string | null {
  const id = baseThemeId({videoDir: video});
  if (!id) return null;
  try {
    return baseThemeDir(id, home);
  } catch (e) {
    return stop((e as Error).message);
  }
}

// ------------------------------------------------------------------ typecheck
/**
 * The tsconfig of one video: the engine, the theme layers (project, the video's base theme, default) and
 * the video's shots, with the bundle's aliases. `base` is the base theme folder, or null.
 */
export function videoTsconfig(engine: string, video: string, theme: string, base: string | null = null): Record<string, unknown> {
  const src = path.join(engine, 'src');
  const dflt = path.join(engine, 'themes', 'default');
  // first match wins: the project theme (not when it is the default), the base theme, the default last
  const themes = [path.resolve(theme), ...(base ? [path.resolve(base)] : [])].filter((t, i, a) => t !== dflt && a.indexOf(t) === i).concat(dflt);
  const bases = [...(base ? [path.resolve(base)] : []), dflt].filter((t, i, a) => a.indexOf(t) === i);
  const nm = path.join(engine, 'node_modules');
  return {
    extends: path.join(engine, 'tsconfig.json'),
    compilerOptions: {
      paths: {
        '@engine/*': [`${src}/*`],
        'inkframe/*': [`${src}/*`],
        // a video without shots/thumbnails.tsx (a Short) falls back to the engine's empty stand-in
        '@video/shots/thumbnails': [`${video}/shots/thumbnails`, `${src}/noThumbnails`],
        '@video/*': [`${video}/*`],
        '@theme': themes.map((t) => `${t}/index`),
        '@theme/*': themes.map((t) => `${t}/*`),
        '@project-theme': themes.map((t) => `${t}/index`),
        '@base-theme': bases.map((t) => `${t}/index`),
        '@base-theme/*': bases.map((t) => `${t}/*`),
        // shots and themes live outside the engine: point their bare imports at the engine's node_modules
        react: [`${nm}/@types/react`],
        'react/*': [`${nm}/@types/react/*`],
        '*': [`${nm}/*`],
      },
      typeRoots: [path.join(nm, '@types')],
    },
    include: [src, `${video}/shots`, ...themes],
    exclude: [nm],
  };
}

function typecheck(args: string[]): void {
  const video = videoDir(args[0]);
  needModules();
  const outDir = path.join(process.env.INKFRAME_PROJECT ?? video, '.inkframe');
  fs.mkdirSync(outDir, {recursive: true});
  const file = path.join(outDir, 'tsconfig.video.json');
  fs.writeFileSync(file, JSON.stringify(videoTsconfig(home, video, themeDir(), videoBaseDir(video)), null, 1));
  must(bin('tsc'), ['-p', file]);
  console.log('typecheck ok');
}

// ------------------------------------------------------------------ frame, stills, studio
function frame(args: string[]): void {
  const video = videoDir(args[0]);
  needModules();
  const sec = Number(args[1]);
  if (args[1] === undefined || Number.isNaN(sec)) stop('Usage: inkframe frame <video> <seconds> [out.jpg]');
  const tl = timeline(video);
  const out = args[2] ? path.resolve(process.env.INKFRAME_CWD ?? process.cwd(), args[2]) : path.join(video, 'build', 'frames', `f_${args[1]}.jpg`);
  fs.mkdirSync(path.dirname(out), {recursive: true});
  must(bin('remotion'), ['still', 'src/index.ts', 'Main', out, `--frame=${Math.round(sec * (tl.fps ?? 30))}`, '--image-format=jpeg', `--public-dir=${publicDir(video)}`, '--log=error', NO_CACHE]);
  console.log(out);
}

function stills(args: string[]): void {
  const video = videoDir(args[0]);
  if (!['tsx', 'ts'].some((x) => fs.existsSync(path.join(video, 'shots', `thumbnails.${x}`)))) {
    console.log('stills: no shots/thumbnails.tsx in this video, nothing to render');
    return;
  }
  needModules();
  timeline(video);
  const empty = path.join(video, 'build', 'empty-public');
  fs.mkdirSync(empty, {recursive: true});
  for (const [id, file] of [['Thumb1', 'thumbnail.png'], ['Thumb2', 'thumbnail-alt1.png'], ['Thumb3', 'thumbnail-alt2.png']]) {
    must(bin('remotion'), ['still', 'src/index.ts', id, path.join(video, file), `--public-dir=${empty}`, '--log=error', NO_CACHE]);
  }
}

function studio(args: string[]): void {
  const video = videoDir(args[0]);
  needModules();
  timeline(video);
  process.exit(run(bin('remotion'), ['studio', 'src/index.ts', `--public-dir=${publicDir(video)}`, NO_CACHE, ...args.slice(1)]));
}

// ------------------------------------------------------------------ clean, setup
function clean(args: string[]): void {
  const video = videoDir(args[0]);
  fs.rmSync(path.join(video, 'build'), {recursive: true, force: true});
  for (const f of ['narration.wav', 'music.wav', 'sfx.wav', 'mix.wav']) fs.rmSync(path.join(video, 'audio', f), {force: true});
  // the mix is gone, so the composition must not ask for it (timeline.json "mix", set by the mixer)
  const tlFile = path.join(video, 'timeline.json');
  if (fs.existsSync(tlFile)) {
    const tl = JSON.parse(fs.readFileSync(tlFile, 'utf8'));
    if ('mix' in tl) {
      delete tl.mix;
      fs.writeFileSync(tlFile, JSON.stringify(tl, null, 1));
    }
  }
  console.log(`cleaned ${video} (the voice cache is kept: inkframe voice rebuilds the narration offline)`);
}

/** Optional Python extras of `setup --with <name>`: each a pinned requirements file at the engine root. */
export const SETUP_EXTRAS: Record<string, string> = {kokoro: 'requirements-kokoro.txt'};

/** `setup [--with name[,name]]` -> the extras asked for, in order. An unknown name stops with the list. */
export function setupExtras(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const [flag, eq] = args[i].split(/=(.*)/s, 2);
    if (flag !== '--with') stop(`unknown option ${args[i]} (setup [--with ${Object.keys(SETUP_EXTRAS).join('|')}])`);
    const v = eq ?? args[++i];
    if (!v) stop(`--with needs a name (${Object.keys(SETUP_EXTRAS).join(', ')})`);
    for (const name of v.split(',').filter(Boolean)) {
      if (!SETUP_EXTRAS[name]) stop(`--with ${name}: no such extra (known: ${Object.keys(SETUP_EXTRAS).join(', ')})`);
      if (!out.includes(name)) out.push(name);
    }
  }
  return out;
}

/** The Python steps of `setup` (after npm ci), as [program, args]: the venv, pip, requirements.txt, then each extra. */
export function setupSteps(engine: string, extras: string[], hasVenv: boolean): [string, string[]][] {
  const py = path.join(engine, '.venv', 'bin', 'python');
  const steps: [string, string[]][] = [];
  if (!hasVenv) steps.push(['python3', ['-m', 'venv', path.join(engine, '.venv')]]);
  steps.push([py, ['-m', 'pip', 'install', '-q', '--upgrade', 'pip']]);
  const req = path.join(engine, 'requirements.txt');
  if (fs.existsSync(req)) steps.push([py, ['-m', 'pip', 'install', '-q', '-r', req]]);
  for (const x of extras) steps.push([py, ['-m', 'pip', 'install', '-q', '-r', path.join(engine, SETUP_EXTRAS[x])]]);
  return steps;
}

function setup(args: string[]): void {
  const extras = setupExtras(args);
  if (!fs.existsSync(path.join(home, 'requirements.txt'))) console.log(`WARNING: ${path.join(home, 'requirements.txt')} is missing, no Python packages installed`);
  // exactly the versions of package-lock.json (npm ci), never a fresh resolve
  must('npm', ['ci', '--no-audit', '--no-fund']);
  for (const [cmd, a] of setupSteps(home, extras, fs.existsSync(python))) {
    const extra = extras.find((x) => a.includes(path.join(home, SETUP_EXTRAS[x])));
    const code = run(cmd, a);
    if (code === 0) continue;
    if (extra) {
      const ver = spawnSync(python, ['--version'], {encoding: 'utf8'}).stdout.trim();
      console.error(`inkframe setup: the "${extra}" extra did not install (pip exit ${code}) into the engine venv (${ver}). ${SETUP_EXTRAS[extra]} names the pins and the Python versions they have wheels for; the rest of the setup is done.`);
    }
    process.exit(code);
  }
  for (const tool of ['ffmpeg', 'ffprobe']) {
    if (spawnSync(tool, ['-version'], {stdio: 'ignore'}).status !== 0) console.log(`WARNING: ${tool} not found (for example: brew install ffmpeg)`);
  }
  console.log(`setup done${extras.length ? ` (with ${extras.join(', ')})` : ''} (inkframe doctor checks the result)`);
}

const COMMANDS: Record<string, (args: string[]) => void> = {typecheck, frame, stills, studio, clean, setup};

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const [name, ...args] = process.argv.slice(2);
  const fn = COMMANDS[name];
  try {
    if (!fn) stop(`unknown core command "${name}" (${Object.keys(COMMANDS).join(', ')})`);
    fn(args);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(`inkframe ${name ?? ''}: ${e.message}`);
    process.exit(1);
  }
}
