// `inkframe brand [--theme <id>] [--out DIR]`: the channel identity stills from the theme (core
// command, kit/core/module.json). Renders src/brand-index.tsx: avatar.png (800x800), banner.png
// (2560x1440) and watermark.png (150x150, transparent) into <project>/<data>/brand/ (or --out), plus
// check images in check/: the avatar round at 98 and 24 px, the banner with the 1546x423 safe area
// outlined, and the safe area as a phone shows it.
//
// The theme: the project theme over a base theme, chosen by --theme <id>, else the "theme" of the
// project's default profile (docs/CONTRACT.md section 6). A theme without Avatar, Banner or Watermark
// gets the default theme's (themes/default/brand.tsx). The bundle is built like every other: the
// persistent webpack cache off, into a temp folder that is deleted (also on an interrupt).
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ffmpegProblem} from './preflight';
import {baseThemeDir, baseThemeId} from '../src/webpack-aliases.mjs';

const home = process.env.INKFRAME_HOME ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export class Stop extends Error {}
/** A usage or config error (a bad option, no project, an unknown theme): exit 2. */
export class Usage extends Stop {}
const stop = (msg: string): never => {
  throw new Stop(msg);
};
const usage = (msg: string): never => {
  throw new Usage(msg);
};

type Json = Record<string, any>;

/** The stills: composition id, file name, size. Kept in step with src/brand-index.tsx BRAND_STILLS. */
export const STILLS = [
  {id: 'Avatar', file: 'avatar.png', w: 800, h: 800},
  {id: 'Banner', file: 'banner.png', w: 2560, h: 1440},
  {id: 'Watermark', file: 'watermark.png', w: 150, h: 150},
] as const;
/** The part of the banner every device shows (centered). */
export const BANNER_SAFE = {w: 1546, h: 423};
/** The phone check: the safe area at a phone's width in points. */
export const PHONE_WIDTH = 390;

export type BrandArgs = {theme: string | null; out: string | null};

export function parseBrandArgs(args: string[]): BrandArgs {
  const a: BrandArgs = {theme: null, out: null};
  for (let i = 0; i < args.length; i++) {
    const [flag, eq] = args[i].split(/=(.*)/s, 2);
    const value = () => {
      const v = eq ?? args[++i];
      if (!v || v.startsWith('--')) usage(`${flag} needs a value (brand [--theme <id>] [--out DIR])`);
      return v;
    };
    if (flag === '--theme') a.theme = value();
    else if (flag === '--out') a.out = value();
    else usage(`unknown option ${args[i]} (brand [--theme <id>] [--out DIR])`);
  }
  return a;
}

/** Where the stills go: --out (relative to where inkframe ran), else <data>/brand of the project. */
export function brandOutDir(a: BrandArgs, cfg: Json | null, cwd: string): string {
  if (a.out) return path.resolve(cwd, a.out);
  const data = cfg?.paths?.data;
  if (!cfg || typeof data !== 'string') usage('no project here: run it inside a project (the stills go to <data>/brand/), or give --out DIR');
  return path.join(data as string, 'brand');
}

/** The base theme id: --theme, else the project's default profile's "theme", else none. An unknown id stops. */
export function brandBase(a: BrandArgs, cfg: Json | null, engine = home): string | null {
  const id = a.theme ?? baseThemeId({script: null, config: cfg});
  if (!id) return null;
  try {
    baseThemeDir(id, engine);
  } catch (e) {
    usage((e as Error).message);
  }
  return id;
}

/** The ffmpeg filters of the check images. */
export const CHECKS = {
  /** The avatar scaled to `px`, outside the circle transparent (how a platform shows it). */
  round: (px: number) => `scale=${px}:${px}:flags=lanczos,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X+0.5-W/2,Y+0.5-H/2),W/2),alpha(X,Y),0)'`,
  /** The banner with the safe area outlined. */
  safe: (w = 2560, h = 1440) => `drawbox=x=${Math.floor((w - BANNER_SAFE.w) / 2)}:y=${Math.floor((h - BANNER_SAFE.h) / 2)}:w=${BANNER_SAFE.w}:h=${BANNER_SAFE.h}:color=0xff2d55@1:t=6`,
  /** The safe area alone at a phone's width. */
  phone: (w = 2560, h = 1440) => `crop=${BANNER_SAFE.w}:${BANNER_SAFE.h}:${Math.floor((w - BANNER_SAFE.w) / 2)}:${Math.floor((h - BANNER_SAFE.h) / 2)},scale=${PHONE_WIDTH}:-2:flags=lanczos`,
};

/** Width and height of a PNG, from its header. */
export function pngSize(file: string): {w: number; h: number} {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('latin1', 1, 4) !== 'PNG') stop(`${file} is not a PNG`);
  return {w: b.readUInt32BE(16), h: b.readUInt32BE(20)};
}

const resolvedConfig = (): Json | null => {
  const f = process.env.INKFRAME_CONFIG;
  return f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
};

// temp bundles still on disk: removed on exit and on an interrupt
const live = new Set<string>();
const sweep = () => {
  for (const d of live) fs.rmSync(d, {recursive: true, force: true});
  live.clear();
};

async function brand(args: string[]): Promise<void> {
  const a = parseBrandArgs(args);
  const cfg = resolvedConfig();
  const out = brandOutDir(a, cfg, process.env.INKFRAME_CWD ?? process.cwd());
  const base = brandBase(a, cfg);
  if (!fs.existsSync(path.join(home, 'node_modules', 'remotion'))) stop('node_modules missing. Run: inkframe setup');
  const noFfmpeg = ffmpegProblem('brand');
  if (noFfmpeg) stop(noFfmpeg);
  const themeDir = process.env.INKFRAME_THEME ?? path.join(home, 'themes', 'default');
  console.log(`brand: theme ${themeDir}${base ? ` over the base theme ${base}` : ''} -> ${out}`);

  process.on('exit', sweep);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => (sweep(), process.exit(130)));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-brand-'));
  live.add(tmp);
  try {
    const {bundle} = await import('@remotion/bundler');
    const {renderStill, selectComposition} = await import('@remotion/renderer');
    const {webpackOverride} = await import('../src/webpack-aliases.mjs');
    fs.mkdirSync(path.join(tmp, 'public'));
    const serveUrl = await bundle({
      entryPoint: path.join(home, 'src', 'brand-index.tsx'),
      outDir: path.join(tmp, 'bundle'),
      publicDir: path.join(tmp, 'public'),
      enableCaching: false,
      webpackOverride: webpackOverride({home, videoDir: null, themeDir, baseTheme: base}),
    });
    fs.mkdirSync(path.join(out, 'check'), {recursive: true});
    for (const s of STILLS) {
      const composition = await selectComposition({serveUrl, id: s.id, inputProps: {}, logLevel: 'error'});
      await renderStill({serveUrl, composition, frame: 0, output: path.join(out, s.file), imageFormat: 'png', logLevel: 'error'});
      const got = pngSize(path.join(out, s.file));
      if (got.w !== s.w || got.h !== s.h) stop(`${s.file} is ${got.w}x${got.h}, want ${s.w}x${s.h}`);
    }
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
    live.delete(tmp);
  }

  const ff = (input: string, vf: string, output: string) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(out, input), '-vf', vf, '-frames:v', '1', path.join(out, 'check', output)]);
  ff('avatar.png', CHECKS.round(98), 'avatar-98.png');
  ff('avatar.png', CHECKS.round(24), 'avatar-24.png');
  ff('banner.png', CHECKS.safe(), 'banner-safe-area.png');
  ff('banner.png', CHECKS.phone(), 'banner-phone.png');
  for (const s of STILLS) console.log(`  ${s.file.padEnd(14)} ${s.w}x${s.h}`);
  console.log('  check/avatar-98.png, check/avatar-24.png   the avatar round, at the sizes a viewer meets it');
  console.log(`  check/banner-safe-area.png                the banner with the ${BANNER_SAFE.w}x${BANNER_SAFE.h} safe area outlined`);
  console.log(`  check/banner-phone.png                    the safe area at ${PHONE_WIDTH} px, as a phone shows it`);
  console.log('Look at the check images before uploading.');
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  brand(process.argv.slice(2)).catch((e) => {
    if (!(e instanceof Stop)) {
      console.error(e);
      process.exit(1);
    }
    console.error(`inkframe brand: ${e.message}`);
    process.exit(e instanceof Usage ? 2 : 1);
  });
}
