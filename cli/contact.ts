// The contact gate: `inkframe contactcheck <video> [--every N] [--from S] [--to S] [--dump]`, and the gate
// `qa.contact` on the qa stage. Renders sampled frames with the input prop `contactProbe`
// (src/contactProbe.tsx), which measures every declared contact, anchor and wire as drawn on screen, and
// judges each sample with src/contactJudge.ts:
//   a lying head on its pillow, hips on a seat, a body on a mattress, an object on its support (gravity):
//     its bottom on the support's top (no air, no deeper than a soft or hard sink), over it (not beside it),
//     drawn in front of it (occlusion); a head's scale against its pillow (warning)
//   a blanket lies across its mattress; a held prop touches the hand
//   every wire, cable or cord (data-wire) has exactly two ends (data-contact="end"), each touching its anchor
// Plus a static lint of the shot sources: a wire, cable or cord drawn without data-wire or the engine's Wire
// cannot be measured (warning). Samples: every N frames (qa setting contactEvery, default 10), the first and
// the middle frame of every beat, the last frame. Writes build/qa/contact.txt and contact.json. Exit 1 on FAIL.
// A video that declares no contact at all passes with a warning (older videos stay valid).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {contactRuns, judgeContacts, lintWires, type ContactRun, type ContactSample} from '../src/contactJudge';

type Tl = {fps?: number; total: number; scenes: {id: string; start: number; beats: {start: number; dur?: number}[]}[]};

/** Sampled frames: every `every`, each beat's first and middle frame, the last frame, inside [from, to] seconds. */
export function contactFrames(tl: Tl, total: number, every: number, from = 0, to = Infinity): number[] {
  const fps = tl.fps ?? 30;
  const set = new Set<number>();
  for (let f = 0; f < total; f += Math.max(1, every)) set.add(f);
  for (const sc of tl.scenes)
    sc.beats.forEach((b, i) => {
      set.add(Math.round(b.start * fps) + 2);
      const next = sc.beats[i + 1]?.start ?? (b.dur ? b.start + b.dur : b.start + 1);
      set.add(Math.round(((b.start + next) / 2) * fps));
    });
  set.add(total - 1);
  return [...set].filter((f) => f >= 0 && f < total && f >= from * fps && f <= to * fps).sort((a, b) => a - b);
}

export function beatLabel(tl: Tl, frame: number): string {
  const t = frame / (tl.fps ?? 30);
  let label = tl.scenes[0] ? `${tl.scenes[0].id}[0]` : '?';
  for (const sc of tl.scenes) sc.beats.forEach((b, i) => {
    if (b.start <= t + 1e-6) label = `${sc.id}[${i}]`;
  });
  return label;
}

export function contactReport(rs: ContactRun[], tl: Tl, samples: ContactSample[], lint: string[]): {lines: string[]; failed: boolean} {
  const fps = tl.fps ?? 30;
  const span = (x: ContactRun) => (x.from === x.to ? `${(x.from / fps).toFixed(2)}s` : `${(x.from / fps).toFixed(2)}-${(x.to / fps).toFixed(2)}s`);
  const lines = rs.map((x) => `${x.severity === 'fail' ? 'FAIL' : 'WARN'} contact: ${beatLabel(tl, x.from)} ${span(x)} ${x.kind}: ${x.detail}`);
  for (const l of lint) lines.push(`WARN contact: ${l}`);
  const declared = samples.reduce((n, s) => n + s.contacts.length + s.wires.length, 0);
  const failed = rs.some((x) => x.severity === 'fail');
  if (!declared) lines.push('WARN contact: no contact declared in any sampled frame (data-contact, data-anchor, data-wire): nothing measured; declare the beds, pillows, seats, held props and wires (docs/contact.md)');
  else if (!failed) {
    const n = new Set(samples.flatMap((s) => s.contacts.map((c) => c.id))).size;
    const w = new Set(samples.flatMap((s) => s.wires.map((c) => c.id))).size;
    lines.push(`PASS contact: ${samples.length} sampled frames, ${n} declared contacts and ${w} wires: heads on pillows, bodies and objects on their supports, covers across, held props in hand, every wire attached at both ends`);
  }
  return {lines, failed};
}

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
      console.error(`contact: unknown option ${a} (--every N, --from S, --to S, --dump)`);
      return 2;
    }
  }
  if (!fs.existsSync(path.join(videoDir, 'timeline.json'))) {
    console.log(`${gate ? 'WARN' : 'FAIL'} contact: ${videoDir} has no timeline.json. Run: inkframe voice <video>`);
    return gate ? 0 : 1;
  }
  if (!every) {
    try {
      const cfg = JSON.parse(fs.readFileSync(process.env.INKFRAME_CONFIG ?? '', 'utf8'));
      every = Number(cfg?.modules?.qa?.contactEvery) || 10;
    } catch {
      every = 10;
    }
  }
  // the static lint: wires drawn without a declaration
  const lint: string[] = [];
  const shotsDir = path.join(videoDir, 'shots');
  if (fs.existsSync(shotsDir))
    for (const f of fs.readdirSync(shotsDir).filter((x) => /\.tsx?$/.test(x)))
      for (const l of lintWires(fs.readFileSync(path.join(shotsDir, f), 'utf8'))) lint.push(`shots/${f}:${l.line} draws a wire, cable or cord without data-wire or Wire (cannot be measured): ${l.text}`);

  process.env.VIDEO_DIR = videoDir;
  const tl = JSON.parse(fs.readFileSync(path.join(videoDir, 'timeline.json'), 'utf8')) as Tl;
  const {bundle} = await import('@remotion/bundler');
  const {renderFrames, selectComposition} = await import('@remotion/renderer');
  const {engineHome, webpackOverride} = await import('../src/webpack-aliases.mjs');
  const home = engineHome();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-contact-'));
  process.on('exit', () => fs.rmSync(tmp, {recursive: true, force: true}));
  const publicDir = path.join(videoDir, 'audio');
  fs.mkdirSync(publicDir, {recursive: true});
  const serveUrl = await bundle({
    entryPoint: path.join(home, 'src/index.ts'),
    outDir: path.join(tmp, 'bundle'),
    publicDir,
    enableCaching: false,
    webpackOverride: webpackOverride({home, videoDir, themeDir: process.env.INKFRAME_THEME || null}),
  });
  const inputProps = {contactProbe: true};
  const composition = await selectComposition({serveUrl, id: 'Main', inputProps});
  const frames = contactFrames(tl, composition.durationInFrames, every, from, to);
  const samples = new Map<number, ContactSample>();
  await renderFrames({
    composition, serveUrl, inputProps, frames, imageFormat: 'jpeg', jpegQuality: 30, scale: 0.25,
    outputDir: path.join(tmp, 'frames'), muted: true,
    onStart: () => undefined, onFrameUpdate: () => undefined,
    onBrowserLog: (log) => {
      const i = log.text.indexOf('INKFRAME_CONTACT ');
      if (i < 0) return;
      try {
        const s = JSON.parse(log.text.slice(i + 'INKFRAME_CONTACT '.length)) as ContactSample;
        samples.set(s.frame, s);
      } catch {
        /* a cut line: counted as missing */
      }
    },
  });
  // the probe already maps boxes to composition pixels (its reference box is the full composition)
  const all = [...samples.values()];
  const rs = contactRuns(all.flatMap(judgeContacts), frames);
  const {lines, failed} = contactReport(rs, tl, all, lint);
  const missing = frames.filter((f) => !samples.has(f));
  if (missing.length) lines.push(`WARN contact: no probe data for ${missing.length} of ${frames.length} sampled frames (first: ${missing[0]})`);
  const out = path.join(videoDir, 'build', 'qa');
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, 'contact.txt'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(out, 'contact.json'), JSON.stringify({every, frames: frames.length, runs: rs}, null, 1));
  if (args.includes('--dump')) fs.writeFileSync(path.join(out, 'contact-samples.json'), JSON.stringify(all.sort((a, b) => a.frame - b.frame)));
  for (const l of lines) console.log(l);
  console.log(`contact: ${frames.length} frames sampled; report in ${path.relative(process.cwd(), path.join(out, 'contact.txt'))}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(`contact: ${e instanceof Error ? e.stack ?? e.message : e}`);
      process.exit(1);
    },
  );
}
