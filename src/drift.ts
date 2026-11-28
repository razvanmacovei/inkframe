// The gentle camera drift the composition lays over every scene (src/Video.tsx), as a pure function so
// it can be tested and turned off per scene (SceneDef.drift false) for a still camera.
import {T} from './tokens';

/** Rounded so the default tokens give exactly the original numbers (1.045 +/- 0.025, pan 14, 8). */
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const driftTokens = T.timing as {driftZoom?: number[]; driftPan?: number[]};
const [ZMIN, ZMAX] = driftTokens.driftZoom ?? [1.02, 1.07];
const [PANX, PANY] = driftTokens.driftPan ?? [14, 8];
/** The camera drift of every scene, from tokens timing.driftZoom and timing.driftPan. Equal zooms and pan [0, 0]: a still camera. */
export const DRIFT = {
  zoom: r6((ZMIN + ZMAX) / 2),
  swing: r6((ZMAX - ZMIN) / 2),
  panX: PANX,
  panY: PANY,
  shortSwing: r6(((ZMAX - ZMIN) / 2) * 0.8),
  shortPanX: r6((PANX * 6) / 7),
  shortPanY: r6(PANY / 2),
};

/**
 * The drift at frame `f` of a scene. `still`: the middle zoom, no pan (isolate renders, still-camera probes
 * and scenes with `drift: false`). `short`: whole cycles over the Short (`durationInFrames`), so the loop seam
 * does not jump. `long`: the slow drift, never below driftZoom[0], so pans never expose the edges.
 */
export const driftAt = (
  mode: 'still' | 'short' | 'long',
  f: number,
  sceneIdx: number,
  seqFrom = 0,
  durationInFrames = 1,
): {z: number; px: number; py: number} => {
  if (mode === 'still') return {z: DRIFT.zoom, px: 0, py: 0};
  if (mode === 'short') {
    const ph = (2 * Math.PI * (f + seqFrom)) / durationInFrames;
    return {z: DRIFT.zoom + DRIFT.shortSwing * Math.sin(ph), px: Math.sin(ph) * DRIFT.shortPanX, py: (Math.cos(2 * ph) - 1) * DRIFT.shortPanY};
  }
  return {
    z: DRIFT.zoom + DRIFT.swing * Math.sin(f / 170 + sceneIdx),
    px: Math.sin(f / 230 + sceneIdx * 2) * DRIFT.panX,
    py: Math.cos(f / 260 + sceneIdx) * DRIFT.panY,
  };
};
