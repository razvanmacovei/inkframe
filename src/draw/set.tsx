// Sets: a scene can happen in a full drawn place. A set is drawn on a wide canvas (x -320 to 2240,
// ground line about y 900) and SetCam moves through it beat by beat: a new framing every few seconds,
// eased in and out, never a hard cut. Wash puts the set at lower contrast behind the focus of the beat.
// Draw a set's background layers inside BoilFreeze, so a busy set does not flicker every time the
// line boil changes.
import React from 'react';
import {Easing, useCurrentFrame} from 'remotion';
import {C} from '../theme';

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
/** The wide canvas a set is drawn on. */
export const SET_X0 = -320;
export const SET_X1 = 2240;
/** A framing: x, y the point of the set at the center of the screen, z the zoom (1 = the full 1920 wide view). */
export type Cam = {x?: number; y?: number; z?: number};
type Pose = {x: number; y: number; z: number};
const W0 = SET_X0;
const W1 = SET_X1;
const clampPose = (p: Pose): Pose => {
  const z = Math.max(1, p.z);
  const hw = 960 / z;
  const hh = 540 / z;
  return {z, x: Math.max(W0 + hw, Math.min(W1 - hw, p.x)), y: Math.max(hh, Math.min(1080 - hh, p.y))};
};
/** Camera pose at frame f from keys [frame, framing]: each key eases from wherever the camera is over `dur` frames. */
export const camAt = (f: number, keys: [number, Cam][], dur = 16): Pose => {
  let from: Pose = {x: 960, y: 540, z: 1};
  let to: Pose = {...from};
  let at = -1e9;
  const pose = (t: number) => {
    const k = Easing.inOut(Easing.cubic)(clamp01((t - at) / dur));
    return {x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k};
  };
  for (const [kf, k] of keys) {
    if (kf > f) break;
    const now = kf <= at + dur ? pose(kf) : to;
    from = now;
    to = clampPose({x: k.x ?? to.x, y: k.y ?? to.y, z: k.z ?? to.z});
    at = kf;
  }
  return clampPose(pose(f));
};
/**
 * The camera moving through a set: `keys` are [frame (scene stage frames, use b(i, off)), framing]; framing x,y
 * is the point of the set at the center of the screen and z the zoom (1 = the full 1920 wide view). Each move
 * eases in and out over `dur` frames, so a new composition arrives by a camera move, never a cut.
 */
export const SetCam: React.FC<{keys: [number, Cam][]; dur?: number; children: React.ReactNode}> = ({keys, dur = 16, children}) => {
  const f = useCurrentFrame();
  const p = camAt(f, keys, dur);
  return <g transform={`translate(960,540) scale(${p.z}) translate(${-p.x},${-p.y})`}>{children}</g>;
};
/** Paper wash over a set's background layers: the set sits at lower contrast behind the focus. */
export const Wash: React.FC<{k?: number}> = ({k = 0.22}) => <rect x={W0 - 40} y={-40} width={W1 - W0 + 80} height={1160} fill={C.paper} opacity={k} />;


/** A framing of the set: x is the point at the center, z the zoom; y keeps the ground line (gy) near y 860 on screen. */
export const fr = (x: number, z = 1, gy = 900, lift = 0): Cam => ({x, z, y: gy - 320 / z - lift});
/** A framing that puts a character standing at world x `px` on the left third of the screen (about x 520). */
export const pl = (px: number, z = 1, gy = 900): Cam => fr(px + 440 / z, z, gy);
/** Camera keys from [beat, offset, framing] rows (beat frames from the stage's b()). */
export const camKeys = (b: (i: number, off?: number) => number, rows: [number, number, Cam][]): [number, Cam][] =>
  rows.map(([i, off, c]) => [i === 0 && off === 0 ? 0 : b(i, off), c]);
