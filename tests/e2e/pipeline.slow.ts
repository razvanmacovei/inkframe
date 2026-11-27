// End to end through bin/inkframe on a temp copy of examples/minimal (no network, no key):
//   1. the segment cache: a second render renders nothing, editing one scene's shot file re-renders
//      exactly that scene, and the joined picture equals a single-pass render within x264 tolerance;
//   2. the pipeline: the placeholder voice, then `inkframe all --from sound` down to qa, ending in a
//      real video.mp4 with audio, credits.md and sound-manifest.json.
// One render at a time (fileParallelism off, tests in sequence). Temp folders are always removed.
import {execFile, execFileSync, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll, describe, expect, it} from 'vitest';

const HOME = path.resolve(import.meta.dirname, '../..');
const CLI = path.join(HOME, 'bin', 'inkframe');
const MIN_PSNR = 40; // dB, per frame: each segment restarts the encoder, so bit identity is not expected
const temps: string[] = [];
afterAll(() => {
  for (const t of temps) fs.rmSync(t, {recursive: true, force: true});
});

function project(config: (c: any) => void = () => {}): {proj: string; video: string} {
  const proj = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-e2e-')));
  temps.push(proj);
  fs.cpSync(path.join(HOME, 'examples', 'minimal', 'videos', 'hello'), path.join(proj, 'videos', 'hello'), {
    recursive: true,
    filter: (src) => !/\/(audio|build|voice)$|video\.mp4$/.test(src),
  });
  const cfg = JSON.parse(fs.readFileSync(path.join(HOME, 'examples', 'minimal', 'inkframe.config.json'), 'utf8'));
  config(cfg);
  fs.writeFileSync(path.join(proj, 'inkframe.config.json'), JSON.stringify(cfg, null, 1));
  return {proj, video: path.join(proj, 'videos', 'hello')};
}

/** bin/inkframe, asynchronously: a long render must not block the test worker. */
function cli(proj: string, ...args: string[]): Promise<string> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('INKFRAME_') && k !== 'VIDEO_DIR'));
  return new Promise((resolve, reject) => {
    const child = spawn(CLI, ['--project', proj, ...args], {cwd: proj, env});
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`inkframe ${args.join(' ')} exited ${code}\n${out.slice(-3000)}`))));
  });
}
const run = promisify(execFile);

/** The per-scene lines of a render: cached or not, and the parts of the key that changed. */
function lines(out: string): {scene: string; cached: boolean; why: string[]}[] {
  return [...out.matchAll(/^\s+(cached|render)\s+(\S+)\s+frames \S+\s+\S+(?:\s+\(changed: ([^)]*)\))?$/gm)].map((m) => ({
    scene: m[2],
    cached: m[1] === 'cached',
    why: m[3] ? m[3].split(', ') : [],
  }));
}

const probe = (file: string, entries: string): string =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', entries, '-of', 'csv=p=0', file]).toString().trim();
const frames = (file: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file]).toString().trim());

/** Minimum per-frame PSNR (average over planes) between two videos of the same size. */
function minPsnr(a: string, b: string): number {
  const stats = path.join(path.dirname(a), 'psnr.txt');
  execFileSync('ffmpeg', ['-v', 'error', '-i', a, '-i', b, '-lavfi', `psnr=stats_file=${stats}`, '-f', 'null', '-']);
  const values = fs.readFileSync(stats, 'utf8').trim().split('\n').map((l) => /psnr_avg:(\S+)/.exec(l)![1]).map((v) => (v === 'inf' ? Infinity : Number(v)));
  return Math.min(...values);
}

/** Silent narration as long as the committed timeline: the picture does not need the voice. */
function silentNarration(video: string): void {
  const tl = JSON.parse(fs.readFileSync(path.join(video, 'timeline.json'), 'utf8'));
  fs.mkdirSync(path.join(video, 'audio'), {recursive: true});
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(tl.total), '-c:a', 'pcm_s16le', path.join(video, 'audio', 'narration.wav')]);
}

describe('the segment cache', () => {
  it('renders only the edited scene, and the joined picture matches a single pass', async () => {
    const {proj, video} = project();
    silentNarration(video);
    // split the shots: the title of scene "how" lives in shots/how.ts, which belongs to that scene only
    const index = path.join(video, 'shots', 'index.tsx');
    const src = fs.readFileSync(index, 'utf8');
    expect(src).toContain('<Title text="ONE BEAT"');
    fs.writeFileSync(index, src.replace('<Title text="ONE BEAT"', '<Title text={HOW_TITLE}').replace("import React from 'react';", "import React from 'react';\nimport {HOW_TITLE} from './how';"));
    const how = path.join(video, 'shots', 'how.ts');
    fs.writeFileSync(how, "export const HOW_TITLE = 'ONE BEAT';\n");

    const first = await cli(proj, 'render', 'hello');
    expect(first).toMatch(/2 scene segment\(s\), 0 cached, 2 to render/);
    const segs = () => fs.readdirSync(path.join(video, 'build', 'segments')).filter((f) => f.endsWith('.mp4')).sort();
    const before = segs();
    expect(before).toHaveLength(2);

    // Other people may edit the engine while this runs (a shared working tree): a segment that
    // renders again only because "engine" or "theme" changed is such an outside edit, not a cache miss.
    const outside = (why: string[]) => why.every((w) => w === 'engine' || w === 'theme');
    const second = lines(await cli(proj, 'render', 'hello'));
    expect(second.every((l) => l.cached || outside(l.why)), JSON.stringify(second)).toBe(true);
    const settled = segs();

    fs.writeFileSync(how, "export const HOW_TITLE = 'TWO BEATS';\n");
    const third = lines(await cli(proj, 'render', 'hello'));
    const intro = third.find((l) => l.scene === 'intro')!;
    const howLine = third.find((l) => l.scene === 'how')!;
    expect(intro.cached || outside(intro.why), JSON.stringify(intro)).toBe(true);
    expect(howLine.cached).toBe(false);
    expect(howLine.why).toContain('shots');
    expect(howLine.why.filter((w) => !['shots', 'engine', 'theme'].includes(w))).toEqual([]);
    const after = segs();
    if (intro.cached) expect(after.find((f) => f.startsWith('intro-'))).toBe(settled.find((f) => f.startsWith('intro-')));
    else console.log(`segment cache: intro rendered again because ${intro.why.join(', ')} changed meanwhile (an outside edit)`);
    expect(after.find((f) => f.startsWith('how-'))).not.toBe(settled.find((f) => f.startsWith('how-')));

    // the same video in one pass (a sample covering every frame), compared frame by frame
    const tl = JSON.parse(fs.readFileSync(path.join(video, 'timeline.json'), 'utf8'));
    const n = Math.ceil(tl.total * tl.fps);
    await cli(proj, 'render', 'hello', `--frames=0-${n - 1}`);
    const joined = path.join(video, 'build', 'picture.mp4');
    const single = path.join(video, 'build', 'sample-picture.mp4');
    expect(frames(joined)).toBe(n);
    expect(frames(single)).toBe(n);
    const psnr = minPsnr(joined, single);
    console.log(`segment cache: joined vs single pass, ${n} frames, minimum PSNR ${psnr.toFixed(1)} dB`);
    expect(psnr).toBeGreaterThanOrEqual(MIN_PSNR);

    // --no-cache renders every scene again
    expect(await cli(proj, 'render', 'hello', '--no-cache')).toMatch(/0 cached, 2 to render \(--no-cache\)/);
  });
});

describe('the pipeline', () => {
  it('placeholder voice, then all --from sound to qa, ends in a real video.mp4', async () => {
    const {proj, video} = project((c) => {
      c.voice = {default: 'placeholder', fallback: false};
      // a 23 s example: the profile moves the runtime bounds, the gates themselves stay as they are
      c.profiles = {default: {qa: {longMinS: 10, longTargetMaxS: 60, longWarnS: 60}}};
    });
    await cli(proj, 'voice', 'hello');
    const out = await cli(proj, 'all', 'hello', '--from', 'sound', '--to', 'qa');
    expect(out).toMatch(/RESULT: PASS/);
    const tl = JSON.parse(fs.readFileSync(path.join(video, 'timeline.json'), 'utf8'));
    expect(tl.mix).toBe(true);
    const mp4 = path.join(video, 'video.mp4');
    expect(Math.abs(Number(probe(mp4, 'format=duration')) - tl.total)).toBeLessThan(0.1);
    expect(probe(mp4, 'stream=codec_type,width,height').split('\n')).toEqual(['video,1920,1080', 'audio']);
    expect(fs.existsSync(path.join(video, 'credits.md'))).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(path.join(video, 'sound-manifest.json'), 'utf8'));
    expect(manifest.loudness.lufs).toBeCloseTo(-14, 0);
    // the audio after the AAC mux: loudness and true peak, measured on the final file
    const {stderr: err} = await run('ffmpeg', ['-nostats', '-hide_banner', '-i', mp4, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
    const tail = err.slice(err.lastIndexOf('Summary'));
    const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)![1]);
    const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(tail)![1]);
    console.log(`pipeline: video.mp4 ${lufs} LUFS, true peak ${peak} dBTP after the AAC mux`);
    expect(Math.abs(lufs + 14)).toBeLessThan(1);
    expect(peak).toBeLessThan(-1);
    expect(fs.existsSync(path.join(video, 'build', 'segments'))).toBe(true);
  });
});
