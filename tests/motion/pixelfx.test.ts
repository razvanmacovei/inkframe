import {describe, expect, it} from 'vitest';
import {createHash} from 'node:crypto';
import {PIXELFX_NAMES, fxFrames, fxPixels, isScreenFx, stepFx, type PixelFxName} from '../../src/motion/pixelfx';
import {PIXELFX} from '../../src/fx/pixelfx/registry.js';

const FPS = 30;
const hash = (a: Uint8ClampedArray) => createHash('sha256').update(a).digest('hex');
const at = (name: PixelFxName, step: number, seed = 1) => hash(fxPixels(stepFx(name, seed, undefined, FPS, step)));
const inked = (a: Uint8ClampedArray) => {
  let n = 0;
  for (let i = 3; i < a.length; i += 4) if (a[i] > 0) n++;
  return n;
};

describe('PixelFX', () => {
  it('vendors the selected effects, each with a size, an origin and a duration', () => {
    expect(PIXELFX_NAMES.sort()).toEqual(['campfire', 'cartoon-pow', 'confetti', 'diamond-wipe', 'fireflies', 'hit-spark', 'iris', 'poof', 'rain', 'snow']);
    for (const n of PIXELFX_NAMES) {
      const m = PIXELFX[n].meta;
      expect(m.size.length, n).toBe(2);
      expect(m.origin.length, n).toBe(2);
      expect(m.duration, n).toBeGreaterThan(0);
    }
  });

  it('draws something in the middle of every effect', () => {
    for (const n of PIXELFX_NAMES) {
      const mid = Math.floor(fxFrames(n, FPS) * (isScreenFx(n) && !PIXELFX[n].meta.loop ? 0.45 : 0.5));
      expect(inked(fxPixels(stepFx(n, 1, undefined, FPS, mid))), n).toBeGreaterThan(0);
    }
  });

  it('is deterministic: a frame reached step by step equals the same frame drawn fresh', () => {
    for (const n of PIXELFX_NAMES) {
      const target = Math.min(40, fxFrames(n, FPS));
      let s = stepFx(n, 1, undefined, FPS, 0);
      for (let i = 1; i <= target; i++) s = stepFx(n, 1, undefined, FPS, i, s);
      expect(hash(fxPixels(s)), n).toBe(at(n, target));
    }
  });

  it('starts over when asked for an earlier frame (a render tab that seeks back)', () => {
    const late = stepFx('campfire', 1, undefined, FPS, 50);
    const back = stepFx('campfire', 1, undefined, FPS, 10, late);
    expect(back.step).toBe(10);
    expect(hash(fxPixels(back))).toBe(at('campfire', 10));
  });

  it('uses the seed: the same seed draws the same pixels, another seed others', () => {
    expect(at('confetti', 20, 1)).toBe(at('confetti', 20, 1));
    expect(at('confetti', 20, 1)).not.toBe(at('confetti', 20, 7));
  });

  it('knows the screen effects', () => {
    expect(isScreenFx('diamond-wipe')).toBe(true);
    expect(isScreenFx('rain')).toBe(true);
    expect(isScreenFx('campfire')).toBe(false);
  });
});
