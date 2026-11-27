import {describe, expect, it} from 'vitest';
import {SHOT_SIZES, shotOpacities, boxOnScreen, clampToBounds, frameOn, moveErrors, shotCam, toScreenAt, type Box, type Move} from '../../src/motion/shot';

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('shotCam', () => {
  const start = {x: 500, y: 400, z: 1.2};
  it('holds the start pose before any move', () => {
    expect(shotCam(0, start, [])).toEqual({x: 500, y: 400, z: 1.2});
  });
  it('a cut lands on its frame, not before', () => {
    const moves: Move[] = [{kind: 'cut', at: 30, to: {x: 1400, z: 2}}];
    expect(shotCam(29, start, moves)).toEqual({x: 500, y: 400, z: 1.2});
    expect(shotCam(30, start, moves)).toEqual({x: 1400, y: 400, z: 2});
  });
  it('a pan travels over its duration and eases at both ends', () => {
    const moves: Move[] = [{kind: 'pan', at: 10, dur: 100, to: {x: 1500}}];
    close(shotCam(10, start, moves).x, 500);
    close(shotCam(60, start, moves).x, 1000);
    close(shotCam(110, start, moves).x, 1500);
    close(shotCam(500, start, moves).x, 1500);
    expect(shotCam(15, start, moves).x - 500).toBeLessThan(5); // eased start
  });
  it('a push-in raises the zoom; a move started mid move starts from where the camera is', () => {
    const moves: Move[] = [
      {kind: 'pan', at: 0, dur: 100, to: {x: 1500}},
      {kind: 'push', at: 50, dur: 20, to: {z: 2}},
    ];
    const mid = shotCam(50, start, moves);
    close(mid.x, 1000);
    const end = shotCam(70, start, moves);
    close(end.z, 2);
    close(end.x, 1500); // the push keeps the pan's target x
  });
  it('a hold freezes a move where it is', () => {
    const moves: Move[] = [{kind: 'pan', at: 0, dur: 100, to: {x: 1500}}, {kind: 'hold', at: 50}];
    close(shotCam(90, start, moves).x, 1000);
  });
  it('bounds keep the view inside the drawn world', () => {
    const p = shotCam(0, {x: 0, y: 0, z: 1}, [], [1920, 1080], [-200, -100, 2200, 1200]);
    close(p.x - 960, -200);
    close(p.y - 540, -100);
    // a world narrower than the view forces a zoom that fills it
    const q = clampToBounds({x: 500, y: 500, z: 0.5}, [1920, 1080], [0, 0, 1920, 1080]);
    close(q.z, 1);
  });
});

describe('moveErrors', () => {
  it('accepts a clean list', () => {
    expect(moveErrors({z: 1}, [{kind: 'pan', at: 0, dur: 90, to: {x: 1}}, {kind: 'push', at: 90, dur: 40, to: {z: 1.5}}, {kind: 'cut', at: 140, to: {z: 1}}])).toEqual([]);
  });
  it('flags a push that does not zoom in, a pull that does not zoom out, order and duration', () => {
    const errs = moveErrors({z: 1.5}, [
      {kind: 'push', at: 10, dur: 30, to: {z: 1.2}},
      {kind: 'pull', at: 5, dur: 0, to: {z: 2}},
    ]);
    expect(errs.join('\n')).toMatch(/push-in/);
    expect(errs.join('\n')).toMatch(/pull-out/);
    expect(errs.join('\n')).toMatch(/before the move/);
    expect(errs.join('\n')).toMatch(/duration/);
  });
});

describe('frameOn', () => {
  const pic: Box = [0, 92, 1920, 988];
  const subject: Box = [1000, 300, 1200, 900];
  it('fills the size share of the picture height and keeps the subject inside the picture', () => {
    for (const size of SHOT_SIZES) {
      const p = frameOn(subject, size, {picture: pic});
      const [x0, y0, x1, y1] = boxOnScreen(p, subject);
      expect(x0).toBeGreaterThanOrEqual(pic[0]);
      expect(x1).toBeLessThanOrEqual(pic[2]);
      expect(y0).toBeGreaterThan(pic[1]);
      expect(y1).toBeLessThanOrEqual(pic[3] + 1e-6);
    }
    const w = frameOn(subject, 'wide', {picture: pic});
    close((boxOnScreen(w, subject)[3] - boxOnScreen(w, subject)[1]) / 896, 0.55);
  });
  it('puts the subject center on a third line', () => {
    const l = frameOn(subject, 'medium', {picture: pic, third: 'left'});
    const r = frameOn(subject, 'medium', {picture: pic, third: 'right'});
    const cx = (p: ReturnType<typeof frameOn>) => (toScreenAt(p, 1000, 0)[0] + toScreenAt(p, 1200, 0)[0]) / 2;
    close(cx(l), 640);
    close(cx(r), 1280);
  });
  it('leaves the asked headroom above the subject', () => {
    const p = frameOn(subject, 'closeup', {picture: pic, headroom: 0.08});
    close(toScreenAt(p, 1000, 300)[1], 92 + 0.08 * 896);
  });
  it('never makes a wide subject wider than 90 % of the picture', () => {
    const p = frameOn([0, 500, 3000, 520], 'insert', {picture: pic});
    const b = boxOnScreen(p, [0, 500, 3000, 520]);
    close(b[2] - b[0], 0.9 * 1920);
  });
});

describe('shotOpacities', () => {
  it('dissolves the next shot in over the previous one, which stays drawn underneath', () => {
    expect(shotOpacities(0, [0, 100], 10)).toEqual([1, 0]);
    expect(shotOpacities(99, [0, 100], 10)).toEqual([1, 0]);
    expect(shotOpacities(105, [0, 100], 10)).toEqual([1, 0.5]);
    expect(shotOpacities(110, [0, 100], 10)).toEqual([0, 1]);
  });
  it('a zero dissolve is a hard cut; before the first shot nothing is drawn', () => {
    expect(shotOpacities(100, [0, 100], 0)).toEqual([0, 1]);
    expect(shotOpacities(5, [10, 100])).toEqual([0, 0]);
  });
});
