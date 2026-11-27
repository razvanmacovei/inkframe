// The one place that knows how a bundle resolves the engine, the theme and the video.
// Used by remotion.config.ts, tests/parity/capture.mjs, the golden render test and the CLI.
// Plain Node ESM with no dependencies, so every caller can import it.
//
//   @engine/*, inkframe/*   the engine's src/
//   @video/*                the video folder (VIDEO_DIR)
//   @theme, @theme/*        the project theme (INKFRAME_THEME), each file falling back to themes/default
import path from 'node:path';
import fs from 'node:fs';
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

/**
 * The alias map of a bundle.
 * @param {{home?: string, videoDir?: string | null, themeDir?: string | null, extra?: Record<string, string>}} opts
 *   `extra` aliases are listed first, so they win over the standard ones (webpack uses the first match).
 */
export const aliases = ({home = engineHome(), videoDir = null, themeDir = null, extra = {}} = {}) => {
  const src = path.join(home, 'src');
  const defaultTheme = path.join(home, 'themes', 'default');
  const theme = themeDir ? path.resolve(themeDir) : null;
  const video = videoDir ? path.resolve(videoDir) : null;
  return {
    ...extra,
    // A video without shots/thumbnails.tsx (a vertical Short) gets the empty stand-in.
    ...(video && !hasThumbnails(video) ? {'@video/shots/thumbnails': path.join(src, 'noThumbnails.tsx')} : {}),
    ...(video ? {'@video': video} : {}),
    // A list is tried in order, file by file: a project theme overrides only what it contains.
    '@theme': theme && theme !== defaultTheme ? [theme, defaultTheme] : defaultTheme,
    '@engine': src,
    inkframe: src,
  };
};

/** A webpack override (for Remotion's bundle() or Config.overrideWebpackConfig) with those aliases. */
export const webpackOverride = (opts = {}) => (config) => ({
  ...config,
  resolve: {
    ...config.resolve,
    alias: {...(config.resolve?.alias ?? {}), ...aliases(opts)},
    // Shots and project themes live outside the engine and have no node_modules of their own.
    modules: [path.join(opts.home ?? engineHome(), 'node_modules'), 'node_modules'],
  },
});
