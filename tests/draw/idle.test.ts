// Calm idle defaults: bob follows theme tokens; wave and up do not wiggle while held.
import {describe, expect, it} from 'vitest';
import {armPose, rigPose} from '../../src/draw/Character';
import {T} from '../../src/tokens';
import {isBodyKey, type MascotKey} from '../../src/draw/stage';

describe('idle motion tokens', () => {
  it('bobs by timing.bobAmp over timing.bobPeriodFrames', () => {
    const amp = Number((T.timing as {bobAmp?: number}).bobAmp);
    const period = Number((T.timing as {bobPeriodFrames?: number}).bobPeriodFrames);
    expect(amp).toBe(1);
    expect(period).toBe(56);
    let max = 0;
    for (let f = 0; f < period * 2; f++) {
      max = Math.max(max, Math.abs(rigPose({seed: 'x'}, f).bob));
    }
    expect(max).toBeCloseTo(amp, 1);
  });

  it('wave and up hold still while the pose is held', () => {
    const wave0 = armPose('wave', 1, 0);
    const wave1 = armPose('wave', 1, 12);
    expect(wave0).toEqual(wave1);
    const up0 = armPose('up', 1, 0);
    const up1 = armPose('up', -1, 17);
    // same pose at a later frame, same side
    expect(armPose('up', 1, 0)).toEqual(armPose('up', 1, 17));
    expect(up0).not.toEqual(up1); // opposite sides still differ
  });
});

describe('isBodyKey', () => {
  const body: MascotKey[] = [{walk: true}, {jump: true}, {x: 10}, {y: 20}, {arms: 'point'}, {legs: 'walk'}];
  const face: MascotKey[] = [{expr: 'curious'}, {look: 0.5}, {tilt: 4}, {s: 1.2}, {flip: true}, {}];
  it('treats pose and position changes as body keys', () => {
    for (const k of body) expect(isBodyKey(k), JSON.stringify(k)).toBe(true);
  });
  it('does not treat expression, look, tilt, scale or flip as body keys', () => {
    for (const k of face) expect(isBodyKey(k), JSON.stringify(k)).toBe(false);
  });
});
