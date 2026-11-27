// The caption chunks of a timeline, for tools outside the bundle (tools/captioncheck.py, the .srt of
// tools/build_docs.py). Same code as the composition (src/captions.ts), so the file and the picture agree.
//
//   node_modules/.bin/tsx src/captions-cli.ts < request.json > chunks.json
//
// request: {"timeline": {...}, "tokens": {...merged theme tokens...}, "themeDir": "/abs/theme",
//           "short": false, "check": false}
//   tokens    optional; without it the default theme's tokens.json (merged with themeDir/tokens.json)
//   themeDir  optional; its fonts/metrics.json measures the band width (else the default theme's)
//   themeDirs optional; the video's theme layers, first match wins (project, base, default): wins over themeDir
//   check     also return the issues of tools/captioncheck.py
// reply:   {"grouping": "semantic", "bandWidth": 800, "maxLines": 2,
//           "chunks": [{"text", "start", "end", "show": [from, to], "words": [{w, s, e}]}],
//           "issues": [{"kind", "chunk", "text", "detail"}]}
import fs from 'node:fs';
import path from 'node:path';
import {buildChunks, captionConfig, checkChunks, chunkText, showWindow, type SceneWords} from './captions';
import {deepMerge} from './merge';

const HOME = path.resolve(import.meta.dirname, '..');
const readJson = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));

const req = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
const themeDir: string | undefined = req.themeDir;
const defTheme = path.join(HOME, 'themes/default');
let tokens = req.tokens;
if (!tokens) {
  tokens = readJson(path.join(defTheme, 'tokens.json'));
  const own = themeDir && path.join(themeDir, 'tokens.json');
  if (own && fs.existsSync(own) && path.resolve(own) !== path.resolve(defTheme, 'tokens.json')) tokens = deepMerge(tokens, readJson(own));
}
// the video's theme layers (project, base, default; ctx().theme_dirs()) when given, else the theme and the default
const layers: string[] = Array.isArray(req.themeDirs) && req.themeDirs.length ? req.themeDirs : [themeDir, defTheme].filter(Boolean);
const metricsFile = [...layers.map((d) => path.join(d, 'fonts/metrics.json')), path.join(defTheme, 'fonts/metrics.json')].find((f) => fs.existsSync(f)) as string;
const cfg = captionConfig(tokens, !!req.short, readJson(metricsFile));
const scenes = ((req.timeline?.scenes ?? []) as SceneWords[]);
const chunks = buildChunks(scenes, cfg);
const out = {
  grouping: cfg.grouping,
  bandWidth: cfg.bandWidth,
  maxLines: cfg.semantic.maxLines,
  chunks: chunks.map((c, i) => ({text: chunkText(c), start: c.start, end: c.end, show: showWindow(chunks, i, cfg), words: c.words})),
  issues: req.check ? checkChunks(chunks, cfg, scenes) : [],
};
process.stdout.write(JSON.stringify(out) + '\n');
