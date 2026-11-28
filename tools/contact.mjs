// Contact check: characters must physically touch the props they use. Runs the same geometry the
// render uses (src/draw/contact.ts) through a full crank revolution and fails if any hand or foot
// cannot reach its contact point.
//
// Usage: inkframe contact [video]   (also run by inkframe qa; run with tsx, it imports a TypeScript file)
// Exit code 1 on a contact failure. Rigged props checked: the exercise bike, and nothing else: props held
// or worn through LiveMascot `over` are not measured. With a video, its shots are scanned for those `over`
// props and each is listed (a WARN when it is placed from x, y, s only, so it stays still while the body
// bobs and breathes); check them by eye, and place them with the `over` state's hands and head.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const home = process.env.INKFRAME_HOME ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(home, 'src', 'draw', 'contact.ts');
if (!fs.existsSync(file)) {
  console.error(`contact: ${file} is missing (the rig geometry)`);
  process.exit(2);
}

/** From `src[i]` (an opening brace or paren), the text up to its matching close, strings and templates skipped. */
const balanced = (src, i) => {
  const open = src[i];
  const close = open === '{' ? '}' : ')';
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === '"' || c === "'" || c === '`') {
      for (j++; j < src.length && src[j] !== c; j++) if (src[j] === '\\') j++;
    } else if (c === open) depth++;
    else if (c === close && --depth === 0) return src.slice(i, j + 1);
  }
  return src.slice(i);
};

/** The source of a callback named `name` in `src` (const name = ... or function name ...), or ''. */
const definition = (src, name) => {
  const m = new RegExp(`(?:const|let|function)\\s+${name}\\b[^=({]*(?:=\\s*)?`).exec(src);
  if (!m) return '';
  const from = m.index + m[0].length;
  const at = src.slice(from).search(/[({]/);
  if (at < 0) return '';
  // an arrow function: its parameters, then the body after =>
  const params = balanced(src, from + at);
  const rest = src.slice(from + at + params.length);
  const arrow = /^\s*(?::[^=]*)?=>\s*/.exec(rest);
  if (!arrow) return params;
  const bodyAt = from + at + params.length + arrow[0].length;
  return params + (src[bodyAt] === '{' || src[bodyAt] === '(' ? balanced(src, bodyAt) : src.slice(bodyAt, src.indexOf('\n', bodyAt)));
};

/** Every <LiveMascot ... over={...}> in a video's shots: [{file, line, over, rig}] (rig: reads hands or head). */
export const overUsages = (videoDir) => {
  const dir = path.join(videoDir, 'shots');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((n) => /\.tsx?$/.test(n)).sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/<LiveMascot\b/g)) {
      // the tag runs to the first > outside braces
      let j = m.index;
      for (; j < src.length && src[j] !== '>'; j++) if (src[j] === '{') j += balanced(src, j).length - 1;
      const tag = src.slice(m.index, j);
      const o = /\bover=\{/.exec(tag);
      if (!o) continue;
      const expr = balanced(tag, o.index + o[0].length - 1).slice(1, -1).trim();
      const code = (/^\w+$/.test(expr) ? definition(src, expr) || expr : expr).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      // reads st.hands / st.head, or destructures them
      const rig = /\.(hands|head)\b|[{,]\s*(hands|head)\b/.test(code);
      out.push({file: `shots/${f}`, line: src.slice(0, m.index).split('\n').length, over: expr.length > 40 ? expr.slice(0, 37) + '...' : expr, rig});
    }
  }
  return out;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const video = arg ? path.resolve(process.env.INKFRAME_CWD ?? process.cwd(), arg) : process.env.VIDEO_DIR || null;
  const {checkBike, BIKE, RIG} = await import(pathToFileURL(file).href);
  const issues = checkBike(72);
  console.log(`contact: exercise bike, 72 crank angles, legs ${RIG.thigh}+${RIG.shin}, arms ${RIG.upperArm}+${RIG.forearm}, crank r ${BIKE.crankR}`);
  for (const i of issues) console.log(`FAIL: ${i.what} at crank ${Math.round((i.angle * 180) / Math.PI)} deg (gap ${i.gap.toFixed(1)})`);
  const overs = video ? overUsages(video) : [];
  for (const u of overs) {
    if (u.rig) console.log(`contact: ${u.file}:${u.line}: LiveMascot over={${u.over}} follows the body (uses the over state's hands or head); check its contact by eye`);
    else {
      console.log(`WARN: ${u.file}:${u.line}: LiveMascot over={${u.over}} is placed from x, y, s only: it stays still while the body bobs and breathes. `
        + 'Draw a held prop at the over state\'s hands and a worn one at its head (or pass it as char bodyOverlay / headOverlay)');
    }
  }
  const held = overs.length ? `${overs.length} held or worn prop(s) via LiveMascot over listed above, not measured` : 'held props not checked';
  console.log(`contact: bike rig ${issues.length ? 'FAIL' : 'PASS'} (${held})`);
  process.exit(issues.length ? 1 : 0);
}
