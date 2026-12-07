// The framing check: `inkframe framing <video> [--every N] [--from S] [--to S] [--dump]`, and the gate
// `qa.framing` on the qa stage. Renders sampled frames with the input prop `framingProbe` (src/framing.tsx),
// which measures every visible text, label, caption and key element as it lands on screen (after the
// scene camera, the drift, a pan or a push-in), and judges each sample:
//   label    (Title, Tag, Note, data-frame="label") fully inside title-safe
//   text/set (any other visible text, world text included) never cut by the picture edge or the letterbox
//   key      (the mascot, data-frame="key") never cut by the left, right or top edge of the picture
//            (the bottom edge may crop a medium shot at the waist)
//   prop     (a bounded drawn object: the library props, data-frame="prop") never cut by any edge of the
//            picture while any of it shows (wholly off the picture is fine); scenery that is meant to run
//            off the frame (a wall, a floor, a rug) carries data-frame="bleed" and is not judged
//   caption  fully inside the frame's action-safe area
// The picture, title-safe and action-safe come from the theme tokens `framing` (letterbox, titleSafe,
// actionSafe). Samples: every N frames (qa setting framingEvery, default 3) plus the first frame of every
// beat and the last frame. Writes build/qa/framing.txt, build/qa/framing.json and build/qa/onscreen.json (the
// text ids per beat and every measured text box, read by the rhythm check and the readcheck). Exit 1 on any FAIL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

type Box = [number, number, number, number];
export type Item = {role: 'label' | 'key' | 'prop' | 'set' | 'caption' | 'text'; id: string; box: Box; o: number};
export type Areas = {frame: Box; picture: Box; title: Box; action: Box; frameAction: Box};
export type Sample = {frame: number; view: [number, number]; tokens: {minOpacity: number; tolerance: number}; areas: Areas; items: Item[]};
export type Problem = {frame: number; role: Item['role']; id: string; kind: string; detail: string};

const inside = (b: Box, a: Box, tol: number) => b[0] >= a[0] - tol && b[1] >= a[1] - tol && b[2] <= a[2] + tol && b[3] <= a[3] + tol;
const intersects = (b: Box, a: Box) => b[0] < a[2] && b[2] > a[0] && b[1] < a[3] && b[3] > a[1];
const r = (v: number) => Math.round(v);
/** Which sides of `a` the box `b` crosses, with the overshoot in pixels. */
const sides = (b: Box, a: Box, tol: number): string[] => {
  const out: string[] = [];
  if (b[0] < a[0] - tol) out.push(`left by ${r(a[0] - b[0])} px`);
  if (b[2] > a[2] + tol) out.push(`right by ${r(b[2] - a[2])} px`);
  if (b[1] < a[1] - tol) out.push(`top by ${r(a[1] - b[1])} px`);
  if (b[3] > a[3] + tol) out.push(`bottom by ${r(b[3] - a[3])} px`);
  return out;
};

/** The problems of one sample. */
export function judge(s: Sample): Problem[] {
  const tol = s.tokens.tolerance ?? 2;
  const minO = s.tokens.minOpacity ?? 0.15;
  const {picture, title, frameAction} = s.areas;
  const out: Problem[] = [];
  const add = (it: Item, kind: string, detail: string) => out.push({frame: s.frame, role: it.role, id: it.id, kind, detail});
  for (const it of s.items) {
    if (it.o < minO) continue;
    if (it.role === 'label') {
      if (!inside(it.box, title, tol)) add(it, 'title-safe', `leaves title-safe: ${sides(it.box, title, tol).join(', ')}`);
    } else if (it.role === 'caption') {
      if (!inside(it.box, frameAction, tol)) add(it, 'caption-safe', `leaves the action-safe area: ${sides(it.box, frameAction, tol).join(', ')}`);
    } else if (it.role === 'key') {
      if (!intersects(it.box, picture)) continue;
      const cut = sides(it.box, picture, tol).filter((x) => !x.startsWith('bottom'));
      if (cut.length) add(it, 'cut', `cut by the picture edge: ${cut.join(', ')}`);
    } else if (it.role === 'prop') {
      if (!intersects(it.box, picture)) continue;
      if (!inside(it.box, picture, tol)) add(it, 'cut', `prop cut by the picture edge${picture[1] > 0 ? ' or the letterbox' : ''}: ${sides(it.box, picture, tol).join(', ')} (mark scenery meant to run off the frame data-frame="bleed")`);
    } else {
      if (!intersects(it.box, picture)) continue;
      if (!inside(it.box, picture, tol)) add(it, 'cut', `text cut by the picture edge${picture[1] > 0 ? ' or the letterbox' : ''}: ${sides(it.box, picture, tol).join(', ')}`);
    }
  }
  return out;
}

export type Run = {role: Item['role']; id: string; kind: string; from: number; to: number; detail: string; count: number};
/** Problems of consecutive samples merged into runs (one line per element and kind and stretch of time). */
export function runs(problems: Problem[], sampled: number[]): Run[] {
  const order = new Map(sampled.map((f, i) => [f, i]));
  const open = new Map<string, Run & {last: number}>();
  const done: Run[] = [];
  const seen = new Set<string>();
  for (const p of [...problems].sort((a, b) => a.frame - b.frame)) {
    const key = `${p.role}\0${p.id}\0${p.kind}`;
    // two elements with the same id and kind in one frame (two signs reading "3") make one line
    if (seen.has(key + '\0' + p.frame)) continue;
    seen.add(key + '\0' + p.frame);
    const idx = order.get(p.frame) ?? -1;
    const cur = open.get(key);
    if (cur && idx === cur.last + 1) {
      cur.to = p.frame;
      cur.last = idx;
      cur.count++;
    } else {
      if (cur) done.push(strip(cur));
      open.set(key, {role: p.role, id: p.id, kind: p.kind, from: p.frame, to: p.frame, detail: p.detail, count: 1, last: idx});
    }
  }
  for (const v of open.values()) done.push(strip(v));
  return done.sort((a, b) => a.from - b.from);
}
const strip = (x: Run & {last: number}): Run => ({role: x.role, id: x.id, kind: x.kind, from: x.from, to: x.to, detail: x.detail, count: x.count});

type Tl = {fps?: number; total: number; scenes: {id: string; start: number; beats: {start: number}[]}[]};
/** The frames to sample: every `every` frames, the first frame of every beat, the last frame; inside [from, to]. */
export function sampleFrames(tl: Tl, total: number, every: number, from = 0, to = Infinity): number[] {
  const fps = tl.fps ?? 30;
  const set = new Set<number>();
  for (let f = 0; f < total; f += Math.max(1, every)) set.add(f);
  for (const sc of tl.scenes) sc.beats.forEach((b, i) => set.add(i === 0 && sc === tl.scenes[0] ? 0 : Math.round(b.start * fps)));
  set.add(total - 1);
  return [...set].filter((f) => f >= 0 && f < total && f >= from * fps && f <= to * fps).sort((a, b) => a - b);
}

/** "scene[beat]" at a frame. */
export function beatAt(tl: Tl, frame: number): string {
  const t = frame / (tl.fps ?? 30);
  let label = tl.scenes[0] ? `${tl.scenes[0].id}[0]` : '?';
  for (const sc of tl.scenes) sc.beats.forEach((b, i) => {
    if (b.start <= t + 1e-6) label = `${sc.id}[${i}]`;
  });
  return label;
}

/** The text each beat shows: the distinct label and text ids visible (opacity at least minOpacity)
 * in any sampled frame of the beat, keyed "scene[beat]". Read by the rhythm check (labels per shot). */
export function onScreen(samples: Sample[], tl: Tl): Record<string, string[]> {
  const out: Record<string, Set<string>> = {};
  for (const s of samples) {
    const minO = s.tokens?.minOpacity ?? 0.15;
    const key = beatAt(tl, s.frame);
    out[key] ??= new Set();
    for (const it of s.items) if ((it.role === 'label' || it.role === 'text') && it.o >= minO) out[key].add(it.id);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}

const TEXT_ROLES = new Set<Item['role']>(['label', 'text', 'set', 'caption']);
export type TextSample = {beat: string; frame: number; view: [number, number]; tolerance: number; title: Box; captionSafe: Box; items: Item[]};
/** The measured text boxes of every sample (labels, texts, set texts, captions at opacity minOpacity or more),
 * with the beat they fall in and the safe areas of the frame, in frame order. Read by the readcheck
 * (tools/readcheck.py: text outside the safe zone of the aspect, text over text). */
export function textBoxes(samples: Sample[], tl: Tl): TextSample[] {
  return [...samples].sort((a, b) => a.frame - b.frame).map((s) => {
    const minO = s.tokens?.minOpacity ?? 0.15;
    return {
      beat: beatAt(tl, s.frame), frame: s.frame, view: s.view, tolerance: s.tokens?.tolerance ?? 2,
      title: s.areas.title, captionSafe: s.areas.frameAction,
      items: s.items.filter((it) => TEXT_ROLES.has(it.role) && it.o >= minO),
    };
  });
}

export function report(rs: Run[], tl: Tl, nSamples: number): {lines: string[]; failed: boolean} {
  const fps = tl.fps ?? 30;
  const lines = rs.map((x) => {
    const span = x.from === x.to ? `${(x.from / fps).toFixed(2)}s` : `${(x.from / fps).toFixed(2)}-${(x.to / fps).toFixed(2)}s`;
    return `FAIL framing: ${beatAt(tl, x.from)} ${span} ${x.role} "${x.id}" ${x.detail}`;
  });
  if (!rs.length) lines.push(`PASS framing: ${nSamples} sampled frames, every text inside title-safe or uncut, no key element or prop cut, captions inside action-safe`);
  return {lines, failed: rs.length > 0};
}

// ------------------------------------------------------------------ the command
async function main(argv: string[]): Promise<number> {
  const args = [...argv];
  const gate = args.includes('--gate');
  const first = args[0] && !args[0].startsWith('--') && fs.existsSync(path.join(args[0], 'script.json')) ? args.shift()! : null;
  const videoDir = path.resolve(first ?? process.env.VIDEO_DIR ?? '');
  let every = 0;
  let from = 0;
  let to = Infinity;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--gate' || a === '--dump') continue;
    else if (a === '--every') every = parseInt(args[++i], 10);
    else if (a === '--from') from = parseFloat(args[++i]);
    else if (a === '--to') to = parseFloat(args[++i]);
    else {
      console.error(`framing: unknown option ${a} (--every N, --from S, --to S, --dump)`);
      return 2;
    }
  }
  if (!fs.existsSync(path.join(videoDir, 'timeline.json'))) {
    console.log(`${gate ? 'WARN' : 'FAIL'} framing: ${videoDir} has no timeline.json. Run: inkframe voice <video>`);
    return gate ? 0 : 1;
  }
  if (!every) {
    try {
      const cfg = JSON.parse(fs.readFileSync(process.env.INKFRAME_CONFIG ?? '', 'utf8'));
      every = Number(cfg?.modules?.qa?.framingEvery) || 3;
    } catch {
      every = 3;
    }
  }
  process.env.VIDEO_DIR = videoDir;
  const tl = JSON.parse(fs.readFileSync(path.join(videoDir, 'timeline.json'), 'utf8')) as Tl;
  const {bundle} = await import('@remotion/bundler');
  const {renderFrames, selectComposition} = await import('@remotion/renderer');
  const {engineHome, webpackOverride} = await import('../src/webpack-aliases.mjs');
  const home = engineHome();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-framing-'));
  const sweep = () => fs.rmSync(tmp, {recursive: true, force: true});
  process.on('exit', sweep);
  const publicDir = path.join(videoDir, 'audio');
  fs.mkdirSync(publicDir, {recursive: true});
  const serveUrl = await bundle({
    entryPoint: path.join(home, 'src/index.ts'),
    outDir: path.join(tmp, 'bundle'),
    publicDir,
    enableCaching: false,
    webpackOverride: webpackOverride({home, videoDir, themeDir: process.env.INKFRAME_THEME || null}),
  });
  const inputProps = {framingProbe: true};
  const composition = await selectComposition({serveUrl, id: 'Main', inputProps});
  const frames = sampleFrames(tl, composition.durationInFrames, every, from, to);
  const samples = new Map<number, Sample>();
  await renderFrames({
    composition, serveUrl, inputProps, frames, imageFormat: 'jpeg', jpegQuality: 30, scale: 0.25,
    outputDir: path.join(tmp, 'frames'), muted: true,
    onStart: () => undefined, onFrameUpdate: () => undefined,
    onBrowserLog: (log) => {
      const i = log.text.indexOf('INKFRAME_FRAMING ');
      if (i < 0) return;
      try {
        const s = JSON.parse(log.text.slice(i + 'INKFRAME_FRAMING '.length)) as Sample;
        samples.set(s.frame, s);
      } catch {
        /* a cut log line: the frame counts as missing below */
      }
    },
  });
  const missing = frames.filter((f) => !samples.has(f));
  const problems = [...samples.values()].flatMap(judge);
  const rs = runs(problems, frames);
  const {lines, failed} = report(rs, tl, samples.size);
  if (missing.length) lines.push(`WARN framing: no probe data for ${missing.length} of ${frames.length} sampled frames (first: ${missing[0]})`);
  const out = path.join(videoDir, 'build', 'qa');
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, 'framing.txt'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'framing.json'), JSON.stringify({every, frames: frames.length, runs: rs}, null, 1));
  // the text each shot shows, for the rhythm check (inkframe rhythm: labels per shot), and the measured
  // text boxes, for the readcheck (inkframe readcheck, inkframe check)
  const all = [...samples.values()];
  fs.writeFileSync(path.join(out, 'onscreen.json'), JSON.stringify({every, beats: onScreen(all, tl), texts: textBoxes(all, tl)}, null, 1));
  // --dump: every sample as measured, for debugging a probe or a shot
  if (args.includes('--dump')) fs.writeFileSync(path.join(out, 'framing-samples.json'), JSON.stringify([...samples.values()].sort((a, b) => a.frame - b.frame)));
  for (const l of lines) console.log(l);
  console.log(`framing: ${frames.length} frames sampled every ${every}; report in ${path.relative(process.cwd(), path.join(out, 'framing.txt'))}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(`framing: ${e instanceof Error ? e.stack ?? e.message : e}`);
      process.exit(1);
    },
  );
}
