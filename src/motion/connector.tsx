// Semantic binding: an arrow whose tail stays on its source and whose tip lands on its target, resolved
// every frame, so both ends can move.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C} from '../theme';
import {RCurve} from '../draw/rough';
import {cubicOut} from './curves';
import {DIRECTING} from './defaults';

export type Pt = [number, number];
/** A fixed point, or a function of the frame (the same frame the moving element uses). */
export type Anchor = Pt | ((f: number) => Pt);

const at = (a: Anchor, f: number): Pt => (typeof a === 'function' ? a(f) : a);

/**
 * Geometry of a connector from `from` to `to`: the tail sits `gap` from the source along the line, the
 * tip `gap` short of the target; `k` (0..1) is how far it has grown. `error` is the distance from the
 * full-grown tip to the target, which must stay within the tolerance.
 */
export const connectorGeometry = (from: Pt, to: Pt, opts: {gap?: number; k?: number; bend?: number} = {}) => {
  const gap = opts.gap ?? DIRECTING.connectorGap;
  const k = Math.max(0, Math.min(1, opts.k ?? 1));
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const g = Math.min(gap, len / 3);
  const tail: Pt = [from[0] + ux * g, from[1] + uy * g];
  const full: Pt = [to[0] - ux * g, to[1] - uy * g];
  const tip: Pt = [tail[0] + (full[0] - tail[0]) * k, tail[1] + (full[1] - tail[1]) * k];
  const b = opts.bend ?? 0;
  const mid: Pt = [(tail[0] + tip[0]) / 2 - (tip[1] - tail[1]) * b, (tail[1] + tip[1]) / 2 + (tip[0] - tail[0]) * b];
  return {tail, tip, mid, error: Math.hypot(full[0] - to[0], full[1] - to[1]), angle: Math.atan2(tip[1] - mid[1], tip[0] - mid[0])};
};

/** True when the tip of a full-grown connector is within `tol` of its target. */
export const connectorLands = (from: Pt, to: Pt, tol: number = DIRECTING.connectorTolerance, gap?: number) =>
  connectorGeometry(from, to, {gap}).error <= tol;

/**
 * `<Connector from={[400, 500]} to={(f) => [ballX(f), 600]} at={landFrame} />`: an arrow that starts
 * growing at `at` (start it as its target lands), over `growS` seconds, and then follows both ends.
 * A gap larger than the tolerance is clamped to it, so the tip always lands.
 */
export const Connector: React.FC<{
  from: Anchor; to: Anchor; at?: number; growS?: number; gap?: number; bend?: number; color?: string; sw?: number; head?: number; seed?: string;
}> = ({from, to, at: start = 0, growS = DIRECTING.connectorGrowS, gap, bend = 0, color = C.ink, sw = 9, head = 30, seed = 'conn'}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (f < start) return null;
  const k = cubicOut((f - start) / Math.max(1, growS * fps));
  const g = Math.min(gap ?? DIRECTING.connectorGap, DIRECTING.connectorTolerance);
  const G = connectorGeometry(at(from, f), at(to, f), {gap: g, k, bend});
  const a = G.angle;
  const h = head * Math.min(1, k * 2);
  return (
    <g>
      <RCurve pts={[G.tail, G.mid, G.tip]} stroke={color} sw={sw} seed={seed} />
      {h > 2 && (
        <RCurve
          pts={[[G.tip[0] - h * Math.cos(a - 0.5), G.tip[1] - h * Math.sin(a - 0.5)], G.tip, [G.tip[0] - h * Math.cos(a + 0.5), G.tip[1] - h * Math.sin(a + 0.5)]]}
          stroke={color} sw={sw} seed={seed + 'h'} amp={0.5}
        />
      )}
    </g>
  );
};
