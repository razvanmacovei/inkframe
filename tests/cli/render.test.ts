// cli/render.ts without rendering: segment ranges, what the segment key covers, the flags.
import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {tempDir} from './helpers';
import {coreSettings, importClosure, parseFlags, renderSettings, segmentKey, segmentRanges, shotsDigest, totalFrames} from '../../cli/render';

const TL = {
  fps: 30,
  total: 22.9,
  audioDur: 18.4,
  leadIn: 0.4,
  scenes: [
    {id: 'intro', chapter: 'A', start: 0.4, end: 8.3, beats: [{text: 'a', start: 0.4, dur: 2, words: []}]},
    {id: 'how', chapter: 'B', start: 10.5, end: 18.4, beats: [{text: 'b', start: 10.5, dur: 2, words: []}]},
    {id: 'end', chapter: 'C', start: 19, end: 20, beats: [{text: 'c', start: 19, dur: 1, words: []}]},
  ],
  chapterCards: [{sceneId: 'how', start: 8.6, duration: 1.5}],
};
const SCRIPT = {title: 't', format: 'long', scenes: TL.scenes.map((s) => ({id: s.id, chapter: s.chapter, beats: ['x']}))};

function video(): string {
  const v = tempDir('inkframe-seg-');
  fs.mkdirSync(path.join(v, 'shots'));
  fs.writeFileSync(path.join(v, 'shots', 'index.tsx'), 'shared');
  fs.writeFileSync(path.join(v, 'shots', 'intro.tsx'), 'intro v1');
  fs.writeFileSync(path.join(v, 'shots', 'how.tsx'), 'how v1');
  fs.writeFileSync(path.join(v, 'shots', 'thumbnails.tsx'), 'thumbs v1');
  return v;
}
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const digests = {engine: 'e', theme: 't'};
const keys = (v: string, tl = TL, script: Record<string, unknown> = SCRIPT, settings = renderSettings({}, 1), d = digests) =>
  segmentRanges(tl).map((range) => segmentKey({engine: '/x', theme: '/x', video: v, script, tl, range, settings}, d));

describe('segment ranges', () => {
  it('follow the scene sequences of the composition, inclusive, covering every frame once', () => {
    const r = segmentRanges(TL);
    expect(totalFrames(TL)).toBe(687);
    expect(r.map((x) => [x.scene, x.from, x.to])).toEqual([['intro', 0, 314], ['how', 315, 569], ['end', 570, 686]]);
  });
});

describe('segment keys', () => {
  it('a shot file named after a scene changes only that scene; a shared file changes all; thumbnails none', () => {
    const v = video();
    const k0 = keys(v);
    expect(new Set(k0).size).toBe(3);
    fs.writeFileSync(path.join(v, 'shots', 'how.tsx'), 'how v2');
    const k1 = keys(v);
    expect([k1[0] === k0[0], k1[1] === k0[1], k1[2] === k0[2]]).toEqual([true, false, true]);
    fs.writeFileSync(path.join(v, 'shots', 'thumbnails.tsx'), 'thumbs v2');
    expect(keys(v)).toEqual(k1);
    fs.writeFileSync(path.join(v, 'shots', 'index.tsx'), 'shared v2');
    expect(keys(v).every((k, i) => k !== k1[i])).toBe(true);
    expect(shotsDigest(v, 'intro', ['intro', 'how'])).not.toBe(shotsDigest(v, 'how', ['intro', 'how']));
  });

  it('audio-only fields never change a key: the mix flag, cues, tts, the voice and sound of the script', () => {
    const v = video();
    const k0 = keys(v);
    const tl = {...clone(TL), mix: true, sfx: [{kind: 'pop', t: 1, db: -6}], tts: {provider: 'x'}, audioDur: 99};
    const script = {...clone(SCRIPT), voice: {speed: 1.1}, music: false, pronunciations: {a: 'b'}};
    (script.scenes[1] as Record<string, unknown>).sound = {bed: 'room'};
    expect(keys(v, tl, script)).toEqual(k0);
  });

  it('beat-level sound, voice, sfx and tts never change a key', () => {
    const v = video();
    const script = clone(SCRIPT) as Record<string, any>;
    script.scenes[0].beats = [{text: 'x', sound: [{cue: 'pop', at: 0.2}], voice: {speed: 0.9}, sfx: 'tick', tts: {x: 1}}];
    script.scenes[1].beats = [{text: 'x', sound: 'cut'}];
    const k1 = keys(v, TL, script);
    // a string beat and {text} with audio fields differ only in shape: compare against the same shape
    const plain = clone(SCRIPT) as Record<string, any>;
    plain.scenes[0].beats = [{text: 'x'}];
    plain.scenes[1].beats = [{text: 'x'}];
    expect(k1).toEqual(keys(v, TL, plain));
    plain.scenes[0].beats = [{text: 'x', visual: 'a new drawing'}];
    expect(keys(v, TL, plain)[0]).not.toBe(k1[0]);
  });

  it('files imported from outside shots/ (../ at any depth, @video/) are part of the scenes that import them', () => {
    const root = tempDir('inkframe-imp-');
    const v = path.join(root, 'videos', 'vid');
    fs.mkdirSync(path.join(v, 'shots', 'how'), {recursive: true});
    fs.mkdirSync(path.join(root, 'lib', 'deep'), {recursive: true});
    fs.mkdirSync(path.join(v, 'parts'), {recursive: true});
    fs.writeFileSync(path.join(v, 'shots', 'index.tsx'), "import {A} from './intro';\nexport * from './how';\n");
    fs.writeFileSync(path.join(v, 'shots', 'intro.tsx'), "import {x} from '../../../lib/util';\nimport type {T} from \"@video/parts/types\";\n");
    fs.writeFileSync(path.join(v, 'shots', 'how', 'index.tsx'), "import React from 'react';\nimport '@engine/draw';\n");
    fs.writeFileSync(path.join(root, 'lib', 'util.ts'), "export {y} from './deep';\nimport('./util');\n");
    fs.writeFileSync(path.join(root, 'lib', 'deep', 'index.tsx'), 'export const y = 1;');
    fs.writeFileSync(path.join(v, 'parts', 'types.ts'), 'export type T = 1;');
    const ids = ['intro', 'how'];
    const files = importClosure(v, [path.join(v, 'shots', 'intro.tsx')]).map((f) => path.relative(v, f));
    expect(files).toEqual(['../../lib/deep/index.tsx', '../../lib/util.ts', 'parts/types.ts', 'shots/intro.tsx']);
    const intro0 = shotsDigest(v, 'intro', ids);
    const how0 = shotsDigest(v, 'how', ids);
    fs.writeFileSync(path.join(root, 'lib', 'deep', 'index.tsx'), 'export const y = 2;');
    // index.tsx (shared) imports intro.tsx, but intro.tsx is scene intro's own: "how" never sees it
    expect(shotsDigest(v, 'intro', ids)).not.toBe(intro0);
    expect(shotsDigest(v, 'how', ids)).toBe(how0);
    const intro1 = shotsDigest(v, 'intro', ids);
    fs.writeFileSync(path.join(v, 'parts', 'types.ts'), 'export type T = 2;');
    expect(shotsDigest(v, 'intro', ids)).not.toBe(intro1);
  });

  it('a shared file importing another scene\'s file does not tie the scenes together (the e2e split)', () => {
    const v = video();
    fs.writeFileSync(path.join(v, 'shots', 'index.tsx'), "import {HOW_TITLE} from './how';");
    fs.writeFileSync(path.join(v, 'shots', 'how.tsx'), "export const HOW_TITLE = 'ONE BEAT';");
    const k0 = keys(v);
    fs.writeFileSync(path.join(v, 'shots', 'how.tsx'), "export const HOW_TITLE = 'TWO BEATS';");
    const k1 = keys(v);
    expect([k1[0] === k0[0], k1[1] === k0[1], k1[2] === k0[2]]).toEqual([true, false, true]);
  });

  it('a symlinked shots/ (the preview cut) follows the imports of the real folder', () => {
    const root = tempDir('inkframe-link-');
    const v = path.join(root, 'vid');
    fs.mkdirSync(path.join(v, 'shots'), {recursive: true});
    fs.writeFileSync(path.join(v, 'shots', 'intro.tsx'), "import {h} from '../../helper';");
    fs.writeFileSync(path.join(root, 'helper.tsx'), 'v1');
    const cut = path.join(v, 'build', 'preview');
    fs.mkdirSync(cut, {recursive: true});
    fs.symlinkSync('../../shots', path.join(cut, 'shots'));
    const d0 = shotsDigest(cut, 'intro', ['intro']);
    fs.writeFileSync(path.join(root, 'helper.tsx'), 'v2');
    expect(shotsDigest(cut, 'intro', ['intro'])).not.toBe(d0);
  });

  it('a file outside shots/ imported by one scene only changes that scene', () => {
    const root = tempDir('inkframe-imp1-');
    const v = path.join(root, 'vid');
    fs.mkdirSync(path.join(v, 'shots'), {recursive: true});
    fs.writeFileSync(path.join(v, 'shots', 'index.tsx'), 'shared');
    fs.writeFileSync(path.join(v, 'shots', 'intro.tsx'), "import {h} from '../../helper';");
    fs.writeFileSync(path.join(v, 'shots', 'how.tsx'), 'how');
    fs.writeFileSync(path.join(root, 'helper.tsx'), 'v1');
    const k0 = keys(v);
    fs.writeFileSync(path.join(root, 'helper.tsx'), 'v2');
    const k1 = keys(v);
    expect([k1[0] === k0[0], k1[1] === k0[1], k1[2] === k0[2]]).toEqual([false, true, true]);
  });

  it('a scene edit changes that scene and the one before it (the chapter card), and the render settings change all', () => {
    const v = video();
    const k0 = keys(v);
    const tl = clone(TL);
    tl.scenes[1].chapter = 'B2';
    const k1 = keys(v, tl);
    expect([k1[0] === k0[0], k1[1] === k0[1], k1[2] === k0[2]]).toEqual([false, false, true]);
    expect(keys(v, TL, SCRIPT, renderSettings({render: {crf: 20}}, 1)).every((k, i) => k !== k0[i])).toBe(true);
    expect(keys(v, TL, SCRIPT, renderSettings({}, 1), {engine: 'e2', theme: 't'}).every((k, i) => k !== k0[i])).toBe(true);
    expect(keys(v, TL, SCRIPT, renderSettings({}, 1), {engine: 'e', theme: 't2'}).every((k, i) => k !== k0[i])).toBe(true);
  });

  it('a length change upstream moves the later ranges, so they render again', () => {
    const v = video();
    const k0 = keys(v);
    const tl = clone(TL);
    tl.scenes[2].start = 19.5;
    tl.scenes[2].beats[0].start = 19.5;
    const k1 = keys(v, tl);
    expect([k1[0] === k0[0], k1[1] === k0[1], k1[2] === k0[2]]).toEqual([true, false, false]);
  });
});

describe('render flags', () => {
  it('parses the cache, frame and scale flags and refuses anything else', () => {
    expect(parseFlags(['--no-cache'])).toEqual({noCache: true, frames: null, scale: null});
    expect(parseFlags(['--frames=10-20', '--scale', '0.5'])).toEqual({noCache: false, frames: [10, 20], scale: 0.5});
    expect(parseFlags(['--frames', '7']).frames).toEqual([7, 7]);
    expect(() => parseFlags(['--codec=vp8'])).toThrow(/unknown option/);
    expect(() => parseFlags(['--frames=a-b'])).toThrow(/want a-b/);
  });
});

describe('stale reasons', () => {
  it('name the parts of the key that changed since the last render', async () => {
    const {segmentParts, staleReasons} = await import('../../cli/render');
    const v = video();
    const range = segmentRanges(TL)[1];
    const input = {engine: '/x', theme: '/x', video: v, script: SCRIPT, tl: TL, range, settings: renderSettings({}, 1)};
    const a = segmentParts(input, digests);
    fs.writeFileSync(path.join(v, 'shots', 'how.tsx'), 'how v2');
    const b = segmentParts(input, {engine: 'e2', theme: 't'});
    expect(staleReasons(b, a)).toEqual(['engine', 'shots']);
    expect(staleReasons(a, undefined)).toEqual(['first render']);
    expect(staleReasons(a, a)).toEqual(['segment file missing']);
  });
});

describe('core render settings', () => {
  const manifest = {defaults: {render: {crf: 18, draftScale: 0.5}, mix: {lufs: -14}}};
  it('apply config.modules.core, then the video profile, like _ctx.module()', () => {
    const cfg = {profile: 'default', modules: {core: {render: {crf: 20}}}, profiles: {default: {}, crisp: {core: {render: {crf: 14}}}}};
    expect(coreSettings(cfg, {}, manifest).render).toEqual({crf: 20, draftScale: 0.5});
    expect(coreSettings(cfg, {profile: 'crisp'}, manifest).render).toEqual({crf: 14, draftScale: 0.5});
    expect(renderSettings(coreSettings({...cfg, profile: 'crisp'}, {}, manifest)).crf).toBe(14);
    expect(coreSettings({}, {}, manifest).mix).toEqual({lufs: -14});
  });
});

describe('ffmpeg preflight', () => {
  it('names the missing tools and the install hint, or nothing when both run', async () => {
    const {ffmpegProblem, missingTools} = await import('../../cli/preflight');
    expect(missingTools(['ffmpeg', 'ffprobe'], (t) => t === 'ffmpeg')).toEqual(['ffprobe']);
    expect(ffmpegProblem('render', ['ffmpeg', 'ffprobe'])).toBe('render: ffmpeg and ffprobe not found on PATH, nothing was done. Install it: brew install ffmpeg (macOS; on Linux the ffmpeg package of the distribution)');
    expect(ffmpegProblem('render', [])).toBeNull();
  });
});
