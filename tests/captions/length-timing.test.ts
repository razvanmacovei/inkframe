// "length" grouping reproduces the original chunking exactly; every grouping keeps every word in
// order; the show window and the chunk at a time; the check.
import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {buildChunks, checkChunks, chunkAt, chunkText, showWindow, type Chunk, type SceneWords, type Word} from '../../src/captions';
import {beat, config, scenesOf} from './fixtures';

const HOME = path.resolve(import.meta.dirname, '../..');

/** The original buildChunks of src/Video.tsx, frozen here verbatim (only the inputs became arguments). */
const original = (scenes: SceneWords[], SHORT: boolean): Chunk[] => {
  const out: Chunk[] = [];
  const MAX_CHARS = SHORT ? 20 : 30;
  const MAX_WORDS = SHORT ? 4 : 6;
  for (const sc of scenes) {
    for (const b of sc.beats) {
      let cur: Word[] = [];
      let chars = 0;
      const flush = () => {
        if (cur.length) out.push({words: cur, start: cur[0].s, end: cur[cur.length - 1].e});
        cur = [];
        chars = 0;
      };
      const before = out.length;
      b.words.forEach((w, i) => {
        const prev = b.words[i - 1];
        const remaining = b.words.length - i;
        const pause = prev && w.s - prev.e > 0.18;
        if (cur.length && remaining > 1 && (chars + w.w.length > MAX_CHARS || cur.length >= MAX_WORDS || (pause && cur.length >= 2))) flush();
        cur.push(w);
        chars += w.w.length + 1;
      });
      flush();
      if (out.length - before >= 2 && out[before].words.length === 1) {
        const [a, b2] = [out[before], out[before + 1]];
        out.splice(before, 2, {words: [...a.words, ...b2.words], start: a.start, end: b2.end});
      }
    }
  }
  return out;
};

/** The original show rule of the Captions component. */
const originalAt = (chunks: Chunk[], t: number): number => {
  for (let i = 0; i < chunks.length; i++) {
    const nextStart = i + 1 < chunks.length ? chunks[i + 1].start : Infinity;
    if (t >= chunks[i].start - 0.05 && t < Math.min(nextStart - 0.05, chunks[i].end + 0.45)) return i;
  }
  return -1;
};

const minimal = ['hello', 'hello-short'].map((v) => {
  const dir = path.join(HOME, 'examples/minimal/videos', v);
  const tl = JSON.parse(fs.readFileSync(path.join(dir, 'timeline.json'), 'utf8'));
  const short = JSON.parse(fs.readFileSync(path.join(dir, 'script.json'), 'utf8')).format === 'short';
  return {v, scenes: tl.scenes as SceneWords[], short, total: tl.total as number};
});

const SENTENCES = [
  'A clock drops into the middle of the room.',
  'Your body makes about two liters of saliva every day, / and most of it you swallow without noticing.',
  'Wait. / Stop! / Listen to the tiny sound inside the shell.',
  'Extraordinarily complicated biochemical mechanisms regulate photosynthesis continuously.',
  'It is.',
  'Yes.',
];

describe('"length" grouping is the original chunking', () => {
  it.each(minimal)('examples/minimal $v', ({scenes, short, total}) => {
    const cfg = config(short, 'length');
    const got = buildChunks(scenes, cfg);
    expect(got).toEqual(original(scenes, short));
    for (let f = 0; f <= Math.ceil(total * 30); f++) expect(chunkAt(got, f / 30, cfg)).toBe(originalAt(got, f / 30));
  });

  it.each([false, true])('synthetic sentences (short %s)', (short) => {
    const scenes = scenesOf(...SENTENCES.map((s, i) => beat(s, {t0: i * 10})));
    expect(buildChunks(scenes, config(short, 'length'))).toEqual(original(scenes, short));
  });

  it('a theme without a captions block keeps the original numbers and the length grouping', async () => {
    const {captionConfig} = await import('../../src/captions');
    const cfg = captionConfig({}, true);
    expect([cfg.grouping, cfg.maxChars, cfg.maxWords, cfg.pauseS, cfg.lead, cfg.tail]).toEqual(['length', 20, 4, 0.18, 0.05, 0.45]);
  });
});

// a small deterministic generator (no dependencies)
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const VOCAB = ['the', 'a', 'of', 'to', 'and', 'is', 'was', 'their', 'cat', 'sleeps', 'every', 'night,', 'five', 'minutes', 'up', 'in', 'brain', 'Marie', 'Curie', 'really', 'NO!', 'extraordinarily', 'photosynthesis.', 'it', 'when', 'warm', 'milk', 'three', 'percent', 'because'];

describe('every word survives, in order', () => {
  for (const grouping of ['semantic', 'length'] as const) {
    for (const short of [false, true]) {
      it(`${grouping}, short ${short}: 300 random beats`, () => {
        const r = rng(grouping.length * 7 + (short ? 1 : 0));
        for (let n = 0; n < 300; n++) {
          const len = 1 + Math.floor(r() * 24);
          const toks = Array.from({length: len}, () => VOCAB[Math.floor(r() * VOCAB.length)]);
          const sentence = toks.map((t, i) => (i > 0 && r() < 0.12 ? '/ ' + t : t)).join(' ');
          const b = beat(sentence, {step: 0.15 + r() * 0.3, pause: 0.1 + r() * 0.6});
          const chunks = buildChunks(scenesOf(b), config(short, grouping));
          expect(chunks.flatMap((c) => c.words)).toEqual(b.words);
          for (const c of chunks) {
            expect(c.words.length).toBeGreaterThan(0);
            expect(c.start).toBe(c.words[0].s);
            expect(c.end).toBe(c.words[c.words.length - 1].e);
          }
        }
      });
    }
  }
});

describe('timing', () => {
  const cfg = config(true);
  const chunks = buildChunks(scenesOf(beat('A clock drops / into the middle of the room.')), cfg);

  it('a chunk starts at its first spoken word, minus the lead', () => {
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c, i) => expect(showWindow(chunks, i, cfg)[0]).toBeCloseTo(c.words[0].s - cfg.lead, 9));
  });

  it('holds until the next chunk, or its last word plus the tail', () => {
    chunks.forEach((c, i) => {
      const [, to] = showWindow(chunks, i, cfg);
      const next = chunks[i + 1];
      expect(to).toBeCloseTo(Math.min(next ? next.start - cfg.lead : Infinity, c.end + cfg.tail), 9);
    });
    const last = chunks.length - 1;
    expect(showWindow(chunks, last, cfg)[1]).toBeCloseTo(chunks[last].end + cfg.tail, 9);
  });

  it('windows never overlap and chunkAt agrees with them', () => {
    for (let i = 1; i < chunks.length; i++) expect(showWindow(chunks, i, cfg)[0]).toBeGreaterThanOrEqual(showWindow(chunks, i - 1, cfg)[1] - 1e-9);
    for (let t = -0.2; t < 5; t += 0.01) {
      const i = chunkAt(chunks, t, cfg);
      if (i >= 0) {
        const [a, b] = showWindow(chunks, i, cfg);
        expect(t >= a && t < b).toBe(true);
      } else {
        expect(chunks.every((_, k) => {
          const [a, b] = showWindow(chunks, k, cfg);
          return t < a || t >= b;
        })).toBe(true);
      }
    }
  });

  it('nothing is shown before the first word or long after the last', () => {
    expect(chunkAt(chunks, chunks[0].start - 0.2, cfg)).toBe(-1);
    expect(chunkAt(chunks, chunks[chunks.length - 1].end + cfg.tail + 0.01, cfg)).toBe(-1);
  });
});

describe('the check (tools/captioncheck.py)', () => {
  const kinds = (scenes: SceneWords[], short = true) => {
    const cfg = config(short, 'length');
    return checkChunks(buildChunks(scenes, cfg), cfg, scenes).map((i) => `${i.kind}:${i.text}`);
  };

  it('finds stranded function words and a split number and unit in the length grouping', () => {
    const scenes = scenesOf(beat('The heart pumps about five liters of blood every single minute of the day.'));
    const got = kinds(scenes, true);
    expect(got.some((k) => k.startsWith('stranded:'))).toBe(true);
    // the length grouping breaks at 20 characters: "We walked for | twenty-two kilometers."
    expect(kinds(scenesOf(beat('We walked for twenty-two kilometers.')), true)).toEqual(['stranded:We walked for']);
    const cfg = config(true, 'length');
    const split = [{words: [{w: 'about', s: 0, e: 0.2}, {w: 'five', s: 0.3, e: 0.5}], start: 0, end: 0.5}, {words: [{w: 'liters', s: 0.6, e: 0.8}, {w: 'today.', s: 0.9, e: 1.1}], start: 0.6, end: 1.1}];
    expect(checkChunks(split, cfg).map((i) => i.kind)).toContain('number-unit');
  });

  it('finds an orphan, a brief chunk and a chunk wider than the band', () => {
    const cfg = config(true, 'semantic');
    const chunks: Chunk[] = [
      {words: [{w: 'Hello', s: 0, e: 0.2}], start: 0, end: 0.2},
      {words: [{w: 'there', s: 0.25, e: 0.3}, {w: 'friend.', s: 0.32, e: 0.4}], start: 0.25, end: 0.4},
      {words: 'Extraordinarily complicated biochemical mechanisms regulate photosynthesis'.split(' ').map((w, i) => ({w, s: 2 + i * 0.4, e: 2.3 + i * 0.4})), start: 2, end: 4.3},
    ];
    const got = checkChunks(chunks, cfg).map((i) => i.kind);
    expect(got).toEqual(expect.arrayContaining(['orphan', 'brief', 'wide']));
  });

  it('the semantic grouping of the fixtures has no orphan, stranded or split issue', () => {
    const scenes = scenesOf(...SENTENCES.slice(0, 3).map((s, i) => beat(s, {t0: i * 10})));
    const cfg = config(true, 'semantic');
    const issues = checkChunks(buildChunks(scenes, cfg), cfg, scenes).filter((i) => ['orphan', 'stranded', 'number-unit'].includes(i.kind));
    expect(issues.map((i) => `${i.kind}:${i.text}`)).toEqual([]);
    expect(chunkText(buildChunks(scenes, cfg)[0])).toBe('A clock drops');
  });
});
