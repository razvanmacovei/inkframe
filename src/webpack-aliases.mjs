// The one place that knows how a bundle resolves the engine, the theme and the video.
// Used by remotion.config.ts, tests/parity/capture.mjs, the golden render test and the CLI.
// Plain Node ESM with no dependencies, so every caller can import it.
//
//   @engine/*, inkframe/*   the engine's src/
//   @video/*                the video folder (VIDEO_DIR)
//   @theme/*                the theme layers, file by file: the project theme (INKFRAME_THEME), then the
//                           video's base theme (script.json "theme", else the profile's), then themes/default
//   @theme                  src/theme-entry.tsx: the project theme's exports, with the theme slots
//                           (Mascot, ChapterCard, EndCard, Wordmark, Overlay) resolved layer by layer
//   @project-theme          the raw index of the first layer that has one (what slots.tsx reads)
//   @base-theme, /*         the base theme, each file falling back to themes/default
import path from 'node:path';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

/**
 * The engine root (the folder that holds src/, themes/ and node_modules/): INKFRAME_HOME when set,
 * else the folder above this file, else the current directory (a config loader that bundles this
 * file to CommonJS has no import.meta.url).
 */
export const engineHome = () => {
  if (process.env.INKFRAME_HOME) return path.resolve(process.env.INKFRAME_HOME);
  const url = import.meta.url;
  return url ? path.resolve(path.dirname(fileURLToPath(url)), '..') : process.cwd();
};

export const hasThumbnails = (videoDir) => ['tsx', 'ts'].some((x) => fs.existsSync(path.join(videoDir, 'shots', `thumbnails.${x}`)));

// ------------------------------------------------------------------ the base theme of a video
/** A base theme id is a folder name under themes/: no separators, no dots in front. */
const ID_RX = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** The engine themes a video may pick as its base: every folder of themes/ with an index.tsx or a tokens.json. */
export const engineThemeIds = (home = engineHome()) => {
  const dir = path.join(home, 'themes');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, {withFileTypes: true})
    .filter((e) => e.isDirectory() && ID_RX.test(e.name) && ['index.tsx', 'index.ts', 'tokens.json'].some((f) => fs.existsSync(path.join(dir, e.name, f))))
    .map((e) => e.name)
    .sort();
};

const readJsonIfAny = (file) => {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
};

/** The resolved config of the running command (INKFRAME_CONFIG), or null. */
const resolvedConfig = () => (process.env.INKFRAME_CONFIG ? readJsonIfAny(process.env.INKFRAME_CONFIG) : null);

/**
 * The base theme id a video asks for: script.json "theme", else "theme" of the video's profile
 * (script.json "profile", else the project's) in the resolved config, else null (no base: the
 * default theme sits under the project theme, as always).
 * @param {{videoDir?: string | null, script?: Record<string, unknown> | null, config?: Record<string, any> | null}} o
 */
export const baseThemeId = ({videoDir = null, script, config} = {}) => {
  const s = script !== undefined ? script : videoDir ? readJsonIfAny(path.join(videoDir, 'script.json')) : null;
  if (s && typeof s.theme === 'string' && s.theme) return s.theme;
  const cfg = config !== undefined ? config : resolvedConfig();
  if (!cfg || typeof cfg !== 'object') return null;
  const profile = (s && typeof s.profile === 'string' && s.profile) || cfg.profile || 'default';
  const t = cfg.profiles?.[profile]?.theme;
  return typeof t === 'string' && t ? t : null;
};

/** themes/<id> of the engine. An id that is not an engine theme throws, naming the valid ids. */
export const baseThemeDir = (id, home = engineHome()) => {
  const ids = engineThemeIds(home);
  if (typeof id !== 'string' || !ID_RX.test(id) || !ids.includes(id)) {
    throw new Error(`theme "${id}" is not an engine theme (themes/<id>; valid ids: ${ids.join(', ') || 'none'})`);
  }
  return path.join(home, 'themes', id);
};

/**
 * The theme folders of a bundle, first match wins: the project theme (unless it is the default or the
 * base itself), the base theme (unless it is the default), themes/default.
 */
export const themeLayers = ({home = engineHome(), themeDir = null, baseDir = null} = {}) => {
  const dflt = path.resolve(home, 'themes', 'default');
  const out = [];
  // the default theme is always the last layer, also when it is passed as the project theme
  for (const d of [themeDir, baseDir]) if (d && path.resolve(d) !== dflt && !out.includes(path.resolve(d))) out.push(path.resolve(d));
  return [...out, dflt];
};

/**
 * The alias map of a bundle.
 * @param {{home?: string, videoDir?: string | null, themeDir?: string | null, baseTheme?: string | null, extra?: Record<string, string>}} opts
 *   `baseTheme`: the base theme id; omitted, it is read from the video (baseThemeId); null: none.
 *   `extra` aliases are listed first, so they win over the standard ones (webpack uses the first match).
 */
export const aliases = ({home = engineHome(), videoDir = null, themeDir = null, baseTheme, extra = {}} = {}) => {
  const src = path.join(home, 'src');
  const defaultTheme = path.join(home, 'themes', 'default');
  const theme = themeDir ? path.resolve(themeDir) : null;
  const video = videoDir ? path.resolve(videoDir) : null;
  const baseId = baseTheme === undefined ? baseThemeId({videoDir: video}) : baseTheme;
  const base = baseId ? baseThemeDir(baseId, home) : null;
  const layers = themeLayers({home, themeDir: theme, baseDir: base});
  const one = (dirs) => (dirs.length === 1 ? dirs[0] : dirs);
  return {
    ...extra,
    // A video without shots/thumbnails.tsx (a vertical Short) gets the empty stand-in.
    ...(video && !hasThumbnails(video) ? {'@video/shots/thumbnails': path.join(src, 'noThumbnails.tsx')} : {}),
    ...(video ? {'@video': video} : {}),
    // import {Mascot} from '@theme': the slots, so a shot's mascot gets the video's mascot props too
    '@theme$': path.join(src, 'theme-entry.tsx'),
    // A list is tried in order, file by file: a project theme overrides only what it contains.
    '@theme': one(layers),
    '@project-theme': one(layers),
    '@base-theme': one(base && base !== defaultTheme ? [base, defaultTheme] : [defaultTheme]),
    '@engine': src,
    inkframe: src,
  };
};

/** webpack's DefinePlugin from the engine's own node_modules. Throws when webpack cannot be loaded. */
const definePlugin = (home, defs) => {
  for (const from of [home, engineHome()]) {
    try {
      const {DefinePlugin} = createRequire(path.join(from, 'package.json'))('webpack');
      return new DefinePlugin(defs);
    } catch {
      // try the next root
    }
  }
  throw new Error(`webpack not found under ${home} or ${engineHome()}: the base theme ${defs.__INKFRAME_BASE_THEME__} cannot reach the tokens (run: inkframe setup)`);
};

/** A webpack override (for Remotion's bundle() or Config.overrideWebpackConfig) with those aliases. */
export const webpackOverride = (opts = {}) => (config) => {
  const home = opts.home ?? engineHome();
  const baseId = opts.baseTheme === undefined ? baseThemeId({videoDir: opts.videoDir ? path.resolve(opts.videoDir) : null}) : opts.baseTheme;
  // the base theme id reaches src/tokens.ts (the "bases.<id>" section of the project tokens)
  const define = baseId ? definePlugin(home, {__INKFRAME_BASE_THEME__: JSON.stringify(baseId)}) : null;
  return {
    ...config,
    ...(define ? {plugins: [...(config.plugins ?? []), define]} : {}),
    resolve: {
      ...config.resolve,
      alias: {...(config.resolve?.alias ?? {}), ...aliases({...opts, baseTheme: baseId})},
      // Shots and project themes live outside the engine and have no node_modules of their own.
      modules: [path.join(home, 'node_modules'), 'node_modules'],
    },
  };
};
