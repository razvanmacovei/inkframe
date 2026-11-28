// Rig check of a project's Mascot: `inkframe rigcheck [video]` (gate qa.rig on check, warn only).
// Everything the theme's Mascot draws beside its Character must move with the body (bodyOverlay,
// headOverlay, a HairFC) or be marked Static (inkframe/draw/rig). Renders the Mascot to markup at two
// idle frames whose bob and breathing differ, with the video's mascot props when a video is given
// (tools/rig/check.tsx, run through vitest so the theme resolves as in a render).
//
// Usage: inkframe rigcheck [video]      prints WARN lines; exit 0 (2 when the check cannot run)
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const home = process.env.INKFRAME_HOME ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const video = arg ? path.resolve(process.env.INKFRAME_CWD ?? process.cwd(), arg) : process.env.VIDEO_DIR || null;
let style = {};
if (video) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(video, 'script.json'), 'utf8')).mascot;
    if (s && typeof s === 'object' && !Array.isArray(s)) style = s;
  } catch {
    // no script.json: the Mascot without mascot props
  }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-rig-'));
const out = path.join(tmp, 'rig.json');
try {
  const r = spawnSync(process.execPath, [path.join(home, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', path.join(home, 'tools', 'rig', 'vitest.config.mjs'), '--reporter=dot'], {
    cwd: home,
    env: {...process.env, INKFRAME_HOME: home, ...(video ? {VIDEO_DIR: video} : {}), INKFRAME_RIG_STYLE: JSON.stringify(style), INKFRAME_RIG_OUT: out},
    encoding: 'utf8',
  });
  if (r.status !== 0 || !fs.existsSync(out)) {
    console.log(`rig: the check could not run (exit ${r.status})`);
    console.log(((r.stdout ?? '') + (r.stderr ?? '')).slice(-1500));
    process.exit(2);
  }
  const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
  const theme = process.env.INKFRAME_THEME || path.join(home, 'themes', 'default');
  console.log(`rig: the Mascot of ${theme}${Object.keys(style).length ? ` with mascot props ${JSON.stringify(style)}` : ''}, ${rep.renders} renders (two idle frames per pose)`);
  if (rep.statics.length) console.log(`rig: static on purpose (Static): ${rep.statics.join(', ')}`);
  const seen = new Set();
  for (const i of rep.issues) {
    if (seen.has(i.what)) continue;
    seen.add(i.what);
    console.log(`WARN: rig: ${i.what} (props ${i.props})`);
  }
  console.log(seen.size ? `rig: WARN, ${seen.size} drawing(s) beside the Character drift against the body` : 'rig: PASS');
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
