import {Config} from '@remotion/cli/config';
import {engineHome, webpackOverride} from './src/webpack-aliases.mjs';

// The engine is video-agnostic and theme-agnostic. Three environment variables select what is built
// (the CLI sets them; see docs/CONTRACT.md):
//   INKFRAME_HOME   the engine root (default: the current directory)
//   VIDEO_DIR       the video folder, reached in code through the "@video" alias
//   INKFRAME_THEME  the project theme folder (absolute path), reached through "@theme";
//                   every file it lacks falls back to the video's base theme (script.json "theme",
//                   else its profile's in INKFRAME_CONFIG), then to themes/default
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setConcurrency(null);

Config.overrideWebpackConfig(
  webpackOverride({home: engineHome(), videoDir: process.env.VIDEO_DIR || null, themeDir: process.env.INKFRAME_THEME || null}),
);
