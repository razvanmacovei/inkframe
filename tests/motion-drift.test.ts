import {describe, expect, it} from 'vitest';
import {DRIFT, driftAt} from '../src/drift';

describe('driftAt', () => {
  it('still mode holds the middle zoom with no pan at every frame', () => {
    for (const f of [0, 37, 500, 9000]) expect(driftAt('still', f, 3)).toEqual({z: DRIFT.zoom, px: 0, py: 0});
  });
  it('long mode keeps the original drift formula (renders unchanged)', () => {
    const f = 411;
    const i = 2;
    const d = driftAt('long', f, i);
    expect(d.z).toBeCloseTo(DRIFT.zoom + DRIFT.swing * Math.sin(f / 170 + i), 12);
    expect(d.px).toBeCloseTo(Math.sin(f / 230 + i * 2) * DRIFT.panX, 12);
    expect(d.py).toBeCloseTo(Math.cos(f / 260 + i) * DRIFT.panY, 12);
    expect(d.z).toBeGreaterThanOrEqual(DRIFT.zoom - DRIFT.swing - 1e-9);
  });
  it('short mode runs whole cycles: the first and the last frame match', () => {
    const n = 720;
    const a = driftAt('short', 0, 0, 0, n);
    const b = driftAt('short', n, 0, 0, n);
    expect(b.z).toBeCloseTo(a.z, 9);
    expect(b.px).toBeCloseTo(a.px, 9);
    expect(b.py).toBeCloseTo(a.py, 9);
  });
});
