import {describe, expect, it} from 'vitest';
import {CURVES, backOut, cubicIn, cubicInOut, cubicOut, curveOf} from '../../src/motion/curves';
import {track, trackErrors, trackSpan} from '../../src/motion/track';
import {relayLongLeads, relayPlan} from '../../src/motion/relay';
import {staggerFrames} from '../../src/motion/stagger';
import {gestureRows, gestureTimes} from '../../src/motion/gesture';
import {atWord, atWordInScene, beatStartFrame} from '../../src/motion/words';
import {connectorGeometry, connectorLands} from '../../src/motion/connector';
import {squashAmount, squashScale, flattenScale} from '../../src/motion/squash';
import {actionErrors, actionTrack} from '../../src/motion/action';
import {blinkStarts, headDip, mouthOpen, eyesLead, levelAt, levelsFrom, wordLevels} from '../../src/motion/face';
import {DIRECTING} from '../../src/motion/defaults';
import type {Timeline} from '../../src/types';

const close = (a: number, b: number, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('curves', () => {
  it('start at 0, end at 1', () => {
    for (const [name, c] of Object.entries(CURVES)) {
      if (name === 'hold') continue;
      close(c(0), 0);
      close(c(1), 1);
    }
  });
  it('match the formulas', () => {
    close(cubicIn(0.5), 0.125);
    close(cubicOut(0.5), 1 - 0.125);
    close(cubicInOut(0.25), 4 * 0.25 ** 3);
    close(cubicInOut(0.5), 0.5);
    const u = 0.6 - 1;
    close(backOut(1.7)(0.6), 1 + 2.7 * u ** 3 + 1.7 * u * u);
    close(backOut(2.2)(0.6), 1 + 3.2 * u ** 3 + 2.2 * u * u);
  });
  it('back overshoots past 1 and lands', () => {
    const peak = Math.max(...Array.from({length: 101}, (_, i) => backOut(1.7)(i / 100)));
    expect(peak).toBeGreaterThan(1.05);
    close(backOut(1.7)(1), 1);
  });
  it('clamp outside 0..1 and resolve names', () => {
    expect(cubicOut(-1)).toBe(0);
    expect(cubicOut(2)).toBe(1);
    expect(curveOf('in')).toBe(cubicIn);
    expect(curveOf(undefined)(0.3)).toBeCloseTo(0.3);
  });
});

describe('track', () => {
  const rows = [[0, 400], [0.2, 300, 'out'], [1.4, 300], [1.75, 520, 'in']] as const;
  it('holds both ends', () => {
    const y = track(rows);
    expect(y(-5)).toBe(400);
    expect(y(0)).toBe(400);
    expect(y(1.75)).toBe(520);
    expect(y(99)).toBe(520);
  });
  it('uses the incoming curve of each segment', () => {
    const y = track(rows);
    close(y(0.1), 400 - 100 * cubicOut(0.5));
    expect(y(0.8)).toBe(300);
    close(y(1.4 + 0.35 / 2), 300 + 220 * cubicIn(0.5));
  });
  it('interpolates points', () => {
    const p = track([[0, [0, 0]], [1, [10, 20]]]);
    expect(p(0.5)).toEqual([5, 10]);
  });
  it('rejects bad rows', () => {
    expect(trackErrors([])).toHaveLength(1);
    expect(() => track([[0, 1], [0, 2]])).toThrow(/does not increase/);
    expect(() => track([[0, 1], [-1, 2]])).toThrow(/does not increase/);
    expect(() => track([[0, 1], [1, NaN]])).toThrow(/not finite/);
    expect(trackErrors([[0, [1, 2]], [1, [1]]]).join()).toMatch(/shape/);
    expect(trackErrors([[0, 1], [1, 2, 'wobble' as never]]).join()).toMatch(/unknown curve/);
    expect(trackSpan(rows)).toBeCloseTo(1.75);
  });
});

describe('relay', () => {
  it('exits each lead under the next entrance', () => {
    const p = relayPlan([{id: 'a', at: 0}, {id: 'b', at: 60}, {id: 'c', at: 120}], 10, 200);
    expect(p.map((s) => [s.id, s.in, s.out, s.exitFrames])).toEqual([['a', 0, 60, 10], ['b', 60, 120, 10], ['c', 120, 200, 10]]);
  });
  it('keeps a demoted lead on', () => {
    const p = relayPlan([{id: 'a', at: 0}, {id: 'b', at: 60, demote: true}], 10);
    expect(p[0].demoted).toBe(true);
    expect(p[0].out).toBeUndefined();
  });
  it('rejects repeated ids and unordered leads', () => {
    expect(() => relayPlan([{id: 'a', at: 0}, {id: 'a', at: 10}], 8)).toThrow(/twice/);
    expect(() => relayPlan([{id: 'a', at: 10}, {id: 'b', at: 10}], 8)).toThrow(/after/);
  });
  it('finds leads that stay too long without a hold', () => {
    const p = relayPlan([{id: 'a', at: 0}, {id: 'b', at: 200}], 10, 260);
    expect(relayLongLeads(p, {}, 162, 260)).toEqual(['a']);
    expect(relayLongLeads(p, {a: 'the reveal needs it'}, 162, 260)).toEqual([]);
  });
});

describe('stagger', () => {
  it('offsets starts by 0.25 s', () => {
    expect(staggerFrames(4, 10, 0.25, 30)).toEqual([10, 18, 25, 33]);
  });
  it('never gives two items the same frame', () => {
    expect(staggerFrames(3, 0, 0.01, 30)).toEqual([0, 1, 2]);
  });
});

const TL: Timeline = {
  fps: 30, total: 12, audioDur: 10, scenes: [
    {id: 'a', chapter: 'A', start: 0.4, end: 4, beats: [
      {text: 'one two', start: 0.4, dur: 1.6, words: [{w: 'One', s: 0.4, e: 0.7}, {w: 'two,', s: 0.9, e: 1.2}]},
      {text: 'three', start: 2.2, dur: 1.5, words: [{w: 'three', s: 2.5, e: 2.9}]},
    ]},
    {id: 'b', chapter: 'B', start: 6, end: 9, beats: [
      {text: 'four five', start: 6, dur: 1.4, words: [{w: 'four', s: 6, e: 6.3}, {w: 'five', s: 6.6, e: 7}]},
      {text: 'six', start: 7.6, dur: 1.2, words: [{w: 'six', s: 7.8, e: 8.1}]},
    ]},
  ],
};

describe('gesture and word times', () => {
  it('places the four marks around the word', () => {
    const g = gestureTimes(2);
    close(g.start, 2 - 0.13);
    close(g.peak, 2 + 0.13);
    close(g.holdEnd, 2.13 + 0.28);
    close(g.end, 2.41 + 0.3);
    const {anticipationS, attackS, holdS, releaseS} = DIRECTING.gesture;
    expect(anticipationS).toBeGreaterThanOrEqual(0.12);
    expect(anticipationS).toBeLessThanOrEqual(0.14);
    expect(attackS).toBeGreaterThanOrEqual(0.12);
    expect(attackS).toBeLessThanOrEqual(0.15);
    expect(holdS).toBeGreaterThanOrEqual(0.2);
    expect(holdS).toBeLessThanOrEqual(0.36);
    expect(releaseS).toBeGreaterThanOrEqual(0.25);
    expect(releaseS).toBeLessThanOrEqual(0.36);
  });
  it('rests outside the gesture and peaks after the word', () => {
    const k = track(gestureRows());
    expect(k(-0.5)).toBe(0);
    expect(k(0.13)).toBe(1);
    expect(k(0.3)).toBe(1);
    expect(k(2)).toBe(0);
    expect(k(0)).toBeGreaterThan(0);
  });
  it('converts words to shot and scene frames like Video.tsx', () => {
    expect(beatStartFrame(TL, 'a', 0)).toBe(0);
    expect(beatStartFrame(TL, 'b', 0)).toBe(180);
    expect(atWord(TL, 'a', 0, 1)).toBe(27);
    expect(atWord(TL, 'a', 0, 'TWO')).toBe(27);
    expect(atWord(TL, 'a', 1, 'three')).toBe(75 - 66);
    expect(atWord(TL, 'b', 0, 'five')).toBe(198 - 180);
    expect(atWordInScene(TL, 'b', 1, 'six')).toBe(234 - 180);
    expect(() => atWord(TL, 'a', 0, 'nope')).toThrow();
  });
});

describe('connector', () => {
  it('keeps the tail on the source and lands the tip within the tolerance', () => {
    for (const [from, to] of [[[100, 100], [900, 500]], [[1500, 200], [300, 900]], [[0, 0], [40, 0]]] as [number, number][][]) {
      const g = connectorGeometry(from as [number, number], to as [number, number]);
      expect(Math.hypot(g.tail[0] - from[0], g.tail[1] - from[1])).toBeLessThanOrEqual(DIRECTING.connectorGap + 1e-9);
      expect(g.error).toBeLessThanOrEqual(DIRECTING.connectorTolerance);
      expect(connectorLands(from as [number, number], to as [number, number])).toBe(true);
    }
  });
  it('follows moving ends frame by frame', () => {
    const to = (f: number): [number, number] => [400 + f * 9, 300 + f * 3];
    for (let f = 0; f < 30; f++) expect(connectorGeometry([100, 700], to(f)).error).toBeLessThanOrEqual(24);
  });
  it('fails the tolerance when the gap is too large', () => {
    expect(connectorLands([0, 0], [800, 0], 16, 40)).toBe(false);
  });
  it('grows from the tail', () => {
    const g = connectorGeometry([0, 0], [100, 0], {k: 0});
    expect(g.tip).toEqual(g.tail);
  });
});

describe('squash', () => {
  it('caps the amount at 0.18', () => {
    expect(squashAmount(0.5)).toBe(0.18);
    expect(squashAmount(0.1)).toBe(0.1);
    const s = squashScale(0.6, 0.5);
    close(s.sx, 1.18);
    close(s.sy, 0.82);
  });
  it('follows sin(pi u) and returns to rest', () => {
    const s = squashScale(0.12, 0.25);
    close(s.sx, 1 + 0.12 * Math.sin(Math.PI / 4));
    close(squashScale(0.12, 0).sx, 1);
    close(squashScale(0.12, 1).sy, 1);
  });
  it('flattens as a gag with entry, extreme and recovery', () => {
    const p = {entry: 4, extreme: 10, recovery: 9};
    expect(flattenScale(0, p).sy).toBe(1);
    close(flattenScale(6, p).sy, 0.3);
    expect(flattenScale(23, p).sy).toBe(1);
  });
});

describe('action card', () => {
  const ok = {kind: 'physical', meaning: 'the habit breaks', before: 'a chain', change: 'a link snaps', hold_exit: 'two halves, then out',
    phases: {anticipation: 0.2, contact: 0.5, consequence: 0.7, delayed_response: 1.0, recovery: 1.4}};
  it('accepts a valid card', () => {
    expect(actionErrors(ok)).toEqual([]);
    expect(actionErrors({kind: 'visual', meaning: 'a', before: 'b', change: 'c', hold_exit: 'd'})).toEqual([]);
  });
  it('rejects missing fields and bad kinds', () => {
    expect(actionErrors({kind: 'dance'}).length).toBeGreaterThan(3);
    expect(actionErrors({...ok, phases: undefined}).join()).toMatch(/needs phases/);
    expect(actionErrors({kind: 'visual', meaning: 'a', before: 'b', change: 'c', hold_exit: 'd', phases: ok.phases}).join()).toMatch(/only a physical/);
  });
  it('needs increasing phases on distinct frames', () => {
    expect(actionErrors({...ok, phases: {...ok.phases, consequence: 0.4}}).join()).toMatch(/consequence/);
    // 0.5 s and 0.51 s are the same frame at 30 fps
    expect(actionErrors({...ok, phases: {...ok.phases, consequence: 0.51}}).join()).toMatch(/consequence/);
  });
  it('turns phases into a track', () => {
    const rows = actionTrack(ok.phases);
    const k = track(rows);
    expect(k(0)).toBe(0);
    close(k(0.5), 1);
    close(k(0.7), 1.08);
    close(k(5), 1);
    expect(k(0.35)).toBeLessThan(0);
    expect(() => actionTrack({...ok.phases, recovery: 0.1})).toThrow();
  });
});

describe('face', () => {
  it('keeps the mouth closed below 0.09', () => {
    expect(mouthOpen(0.05)).toBe(0);
    expect(mouthOpen(0.09)).toBe(0);
    expect(mouthOpen(1)).toBe(1);
    expect(mouthOpen(0.5)).toBeGreaterThan(0.4);
    expect(levelAt([0.1, 0.2], 1)).toBe(0.2);
    expect(levelAt([0.1], 5)).toBe(0);
    expect(levelsFrom([1, 2, 3, 4], 2)).toEqual([3, 4]);
  });
  it('makes stand-in levels from word timings', () => {
    const lv = wordLevels([{s: 1, e: 1.5}], 30, 15, 45);
    expect(lv[0]).toBe(0);
    expect(lv[22]).toBeGreaterThan(0.09);
    expect(lv[40]).toBe(0);
  });
  it('blinks every 2.4 to 4.2 s', () => {
    const s = blinkStarts('x', 30 * 120);
    const gaps = s.slice(1).map((v, i) => (v - s[i]) / 30);
    expect(gaps.length).toBeGreaterThan(20);
    for (const g of gaps) {
      expect(g).toBeGreaterThanOrEqual(2.4 - 1 / 30);
      expect(g).toBeLessThanOrEqual(4.2 + 1 / 30);
    }
  });
  it('dips 3 deg on a word and 5 on a reaction, eyes first', () => {
    expect(headDip(14, [10])).toBe(3);
    expect(headDip(14, [], [10])).toBe(5);
    expect(headDip(30, [10])).toBe(0);
    expect(eyesLead(7, [[10, 0.6]])).toBe(0.6);
    expect(eyesLead(6, [[10, 0.6]])).toBe(0);
  });
});
