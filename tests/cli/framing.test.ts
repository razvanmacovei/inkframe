import {describe, expect, it} from 'vitest';
import {beatAt, judge, onScreen, report, runs, sampleFrames, textBoxes, type Item, type Sample} from '../../cli/framing';
import {framingAreas} from '../../src/framing';

const tokens = {letterbox: 92, titleSafe: 0.05, actionSafe: 0.035, minOpacity: 0.15, tolerance: 2};
const areas = framingAreas(1920, 1080, tokens);
const sample = (items: Item[], frame = 0): Sample => ({frame, view: [1920, 1080], tokens, areas, items});

describe('framingAreas', () => {
  it('takes the letterbox off the picture and insets the safe areas inside it', () => {
    expect(areas.picture).toEqual([0, 92, 1920, 988]);
    expect(areas.title).toEqual([96, 146, 1824, 934]);
    expect(areas.frameAction[3]).toBeCloseTo(1080 - 37.8);
  });
});

describe('judge', () => {
  it('passes labels inside title-safe and fails one that crosses it (the cut 3:00 AM tag)', () => {
    expect(judge(sample([{role: 'label', id: 'ok', box: [200, 200, 600, 300], o: 1}]))).toEqual([]);
    const p = judge(sample([{role: 'label', id: '3:00 AM', box: [40, 120, 300, 200], o: 1}]));
    expect(p).toHaveLength(1);
    expect(p[0].detail).toMatch(/left by 56 px/);
    expect(p[0].detail).toMatch(/top by 26 px/);
  });
  it('ignores what is nearly transparent', () => {
    expect(judge(sample([{role: 'label', id: 'fading', box: [-50, 0, 10, 10], o: 0.1}]))).toEqual([]);
  });
  it('fails text cut by the letterbox, passes text wholly off the picture or wholly inside it', () => {
    expect(judge(sample([{role: 'text', id: '3', box: [1500, 60, 1560, 130], o: 1}]))[0].detail).toMatch(/letterbox: top by 32 px/);
    expect(judge(sample([{role: 'text', id: 'hidden', box: [1500, 10, 1560, 80], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'set', id: 'gone', box: [2000, 300, 2100, 400], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'set', id: 'edge', box: [30, 300, 120, 340], o: 1}]))).toEqual([]);
  });
  it('fails a key element cut at the side or the top, allows the bottom crop of a medium shot', () => {
    expect(judge(sample([{role: 'key', id: 'mascot', box: [-80, 300, 300, 900], o: 1}]))[0].detail).toMatch(/left by 80 px/);
    expect(judge(sample([{role: 'key', id: 'mascot', box: [600, 60, 900, 900], o: 1}]))[0].detail).toMatch(/top/);
    expect(judge(sample([{role: 'key', id: 'mascot', box: [600, 300, 900, 1200], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'key', id: 'off', box: [-900, 300, -100, 900], o: 1}]))).toEqual([]);
  });
  it('fails a prop cut by any edge of the picture, the bottom included (the wall clock cut at the top)', () => {
    const top = judge(sample([{role: 'prop', id: 'clock', box: [800, 40, 1000, 240], o: 1}]));
    expect(top).toHaveLength(1);
    expect(top[0].detail).toMatch(/prop cut by the picture edge or the letterbox: top by 52 px/);
    expect(top[0].detail).toMatch(/bleed/);
    expect(judge(sample([{role: 'prop', id: 'lamp', box: [1800, 400, 2000, 700], o: 1}]))[0].detail).toMatch(/right by 80 px/);
    expect(judge(sample([{role: 'prop', id: 'rug', box: [400, 800, 900, 1040], o: 1}]))[0].detail).toMatch(/bottom by 52 px/);
  });
  it('passes a prop wholly inside the picture, wholly off it, or within the tolerance', () => {
    expect(judge(sample([{role: 'prop', id: 'clock', box: [800, 200, 1000, 400], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'prop', id: 'gone', box: [-400, 200, -100, 400], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'prop', id: 'edge', box: [-1, 200, 300, 400], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'prop', id: 'faint', box: [-100, 200, 300, 400], o: 0.05}]))).toEqual([]);
  });
  it('keeps captions inside the frame action-safe area (they may sit on the letterbox)', () => {
    expect(judge(sample([{role: 'caption', id: 'caption', box: [600, 960, 1300, 1030], o: 1}]))).toEqual([]);
    expect(judge(sample([{role: 'caption', id: 'caption', box: [600, 990, 1300, 1070], o: 1}]))).toHaveLength(1);
  });
});

describe('runs and report', () => {
  const tl = {fps: 30, total: 4, scenes: [{id: 'a', start: 0, beats: [{start: 0}, {start: 2}]}]};
  it('merges consecutive failing samples into one line per element', () => {
    const bad: Item = {role: 'label', id: 'X', box: [0, 0, 10, 10], o: 1};
    const frames = [0, 3, 6, 9, 60];
    const ps = [0, 3, 6, 60].flatMap((f) => judge(sample([bad], f)));
    const rs = runs(ps, frames);
    expect(rs.map((r) => [r.from, r.to, r.count])).toEqual([[0, 6, 3], [60, 60, 1]]);
    const {lines, failed} = report(rs, tl, 5);
    expect(failed).toBe(true);
    expect(lines[0]).toMatch(/^FAIL framing: a\[0\] 0\.00-0\.20s label "X"/);
    expect(lines[1]).toMatch(/a\[1\] 2\.00s/);
  });
  it('passes with no runs', () => {
    expect(report([], tl, 10).lines[0]).toMatch(/^PASS framing: 10 sampled/);
    expect(report([], tl, 10).lines[0]).toMatch(/no key element or prop cut/);
  });
  it('samples every N frames, every beat start and the last frame, inside a window', () => {
    expect(sampleFrames(tl, 120, 50)).toEqual([0, 50, 60, 100, 119]);
    expect(sampleFrames(tl, 120, 50, 1, 3)).toEqual([50, 60]);
    expect(beatAt(tl, 59)).toBe('a[0]');
    expect(beatAt(tl, 60)).toBe('a[1]');
  });
});

describe('runs with twins', () => {
  it('two elements with one id in the same frames make one run', () => {
    const a: Item = {role: 'text', id: '3', box: [100, 950, 160, 1010], o: 1};
    const ps = [0, 3, 6].flatMap((f) => judge(sample([a, {...a, box: [900, 950, 960, 1010]}], f)));
    expect(runs(ps, [0, 3, 6]).map((r) => [r.from, r.to, r.count])).toEqual([[0, 6, 3]]);
  });
});

describe('onScreen', () => {
  it('lists the distinct visible labels and texts of each beat', () => {
    const tl = {fps: 30, total: 4, scenes: [{id: 'a', start: 0, beats: [{start: 0}, {start: 2}]}]};
    const lab = (id: string, o = 1): Item => ({role: 'label', id, box: [400, 300, 600, 360], o});
    const key: Item = {role: 'key', id: 'hero', box: [100, 100, 200, 200], o: 1};
    const got = onScreen([sample([lab('DAY 2'), key], 0), sample([lab('DAY 2'), lab('faint', 0.05)], 30),
      sample([lab('PROBLEM 1'), {role: 'text', id: '30', box: [10, 10, 40, 40], o: 1}], 60)], tl);
    expect(got).toEqual({'a[0]': ['DAY 2'], 'a[1]': ['30', 'PROBLEM 1']});
  });
});

describe('textBoxes', () => {
  it('keeps the visible text items of each sample with its beat and safe areas, in frame order', () => {
    const tl = {fps: 30, total: 4, scenes: [{id: 'a', start: 0, beats: [{start: 0}, {start: 2}]}]};
    const lab: Item = {role: 'label', id: 'DAY 2', box: [400, 300, 600, 360], o: 1};
    const sign: Item = {role: 'set', id: 'EXIT', box: [900, 300, 980, 340], o: 0.8};
    const cap: Item = {role: 'caption', id: 'caption', box: [600, 960, 1300, 1030], o: 1};
    const key: Item = {role: 'key', id: 'hero', box: [100, 100, 200, 200], o: 1};
    const faint: Item = {role: 'text', id: 'faint', box: [10, 10, 40, 40], o: 0.05};
    const got = textBoxes([sample([cap], 60), sample([lab, sign, key, faint], 0)], tl);
    expect(got.map((s) => [s.beat, s.frame, s.items.map((i) => i.id)])).toEqual([['a[0]', 0, ['DAY 2', 'EXIT']], ['a[1]', 60, ['caption']]]);
    expect(got[0].title).toEqual(areas.title);
    expect(got[0].captionSafe).toEqual(areas.frameAction);
    expect(got[0].view).toEqual([1920, 1080]);
    expect(got[0].tolerance).toBe(2);
  });
});
