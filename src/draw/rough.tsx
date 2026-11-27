import React, {createContext, useContext} from 'react';
import {random, useCurrentFrame} from 'remotion';
import {C, STROKE} from '../theme';
import {T} from '../tokens';
import {idleFrame} from '../motion/isolate';

// ---------------------------------------------------------------------------
// Hand-drawn primitives. Every shape is built from jittered points smoothed
// with Catmull-Rom splines. The jitter seed changes every BOIL frames, which
// produces the classic "line boil" of hand-drawn animation. Both come from the
// theme tokens: line.boilFrames (0 freezes the line) and line.boilAmp, which
// scales every jitter amplitude (the default 2.5 is a factor of exactly 1).
// ---------------------------------------------------------------------------

const line = T.line as {boilFrames?: number; boilAmp?: number};
export const BOIL = line.boilFrames ?? 5;
const AMP = (line.boilAmp ?? 2.5) / 2.5;
const BoilCtx = createContext<number | null>(null);

/** Freeze boil (used for stills such as thumbnails). */
export const BoilFreeze: React.FC<{children: React.ReactNode}> = ({children}) => (
  <BoilCtx.Provider value={0}>{children}</BoilCtx.Provider>
);

export const useBoil = () => {
  const fixed = useContext(BoilCtx);
  const frame = useCurrentFrame();
  if (fixed !== null) return fixed;
  return BOIL > 0 ? Math.floor(idleFrame(frame) / BOIL) % 3 : 0;
};

type Pt = [number, number];

const rnd = (seed: string | number) => random(seed) * 2 - 1;

export const catmull = (pts: Pt[], closed: boolean): string => {
  if (pts.length < 2) return '';
  const p = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${p[1][0].toFixed(1)},${p[1][1].toFixed(1)}`;
  for (let i = 1; i < p.length - 2; i++) {
    const [p0, p1, p2, p3] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return closed ? d + 'Z' : d;
};

export const jitter = (pts: Pt[], amp: number, seed: string): Pt[] =>
  pts.map(([x, y], i) => [x + rnd(`${seed}x${i}`) * amp * AMP, y + rnd(`${seed}y${i}`) * amp * AMP]);

export const ellipsePath = (cx: number, cy: number, rx: number, ry: number, seed: string, amp = 0.025, n = 12) => {
  const pts: Pt[] = [];
  const off = rnd(seed + 'o') * 0.4;
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * Math.PI * 2;
    const k = 1 + rnd(`${seed}r${i}`) * amp * AMP;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return catmull(pts, true);
};

/** Subdivide a polyline so long edges get wobble along their length. */
const subdivide = (pts: Pt[], closed: boolean, step: number): Pt[] => {
  const out: Pt[] = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
};

/** Rounded-ish rectangle with hand-drawn wobble (corners kept as points). */
export const rectPts = (x: number, y: number, w: number, h: number, r = 0): Pt[] => {
  if (r <= 0) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const q = r * 0.3;
  return [
    [x + r, y], [x + w - r, y], [x + w - q, y + q], [x + w, y + r], [x + w, y + h - r], [x + w - q, y + h - q],
    [x + w - r, y + h], [x + r, y + h], [x + q, y + h - q], [x, y + h - r], [x, y + r], [x + q, y + q],
  ];
};

export const polyPath = (pts: Pt[], closed: boolean, seed: string, amp = 2.5, step = 70) => {
  const sub = subdivide(pts, closed, step);
  // keep original corners crisper: smaller jitter on them
  return catmull(jitter(sub, amp, seed), closed);
};

type ShapeStyle = {
  fill?: string;
  stroke?: string;
  sw?: number;
  opacity?: number;
  seed?: string;
  amp?: number;
};

const useSeed = (seed = 's') => {
  const b = useBoil();
  return `${seed}-${b}`;
};

export const RCircle: React.FC<{cx: number; cy: number; r: number; ry?: number} & ShapeStyle> = ({
  cx, cy, r, ry, fill = C.white, stroke = C.ink, sw = STROKE, opacity, seed = 'c', amp = 0.025,
}) => {
  const s = useSeed(seed);
  return <path d={ellipsePath(cx, cy, r, ry ?? r, s, amp)} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" opacity={opacity} />;
};

export const RRect: React.FC<{x: number; y: number; w: number; h: number; r?: number} & ShapeStyle> = ({
  x, y, w, h, r = 0, fill = C.white, stroke = C.ink, sw = STROKE, opacity, seed = 'r', amp = 2.5,
}) => {
  const s = useSeed(seed);
  return (
    <path d={polyPath(rectPts(x, y, w, h, r), true, s, amp)} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" opacity={opacity} />
  );
};

export const RPoly: React.FC<{pts: Pt[]; closed?: boolean; step?: number} & ShapeStyle & {cap?: 'round' | 'butt'}> = ({
  pts, closed = true, fill, stroke = C.ink, sw = STROKE, opacity, seed = 'p', amp = 2.5, cap = 'round', step = 70,
}) => {
  const s = useSeed(seed);
  return (
    <path
      d={polyPath(pts, closed, s, amp, step)}
      fill={fill ?? (closed ? C.white : 'none')}
      stroke={stroke}
      strokeWidth={sw}
      strokeLinejoin="round"
      strokeLinecap={cap}
      opacity={opacity}
    />
  );
};

/** Smooth curve through given points (no subdivision), slight jitter. */
export const RCurve: React.FC<{pts: Pt[]; closed?: boolean} & ShapeStyle> = ({
  pts, closed = false, fill = 'none', stroke = C.ink, sw = STROKE, opacity, seed = 'cv', amp = 1.5,
}) => {
  const s = useSeed(seed);
  return <path d={catmull(jitter(pts, amp, s), closed)} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" opacity={opacity} />;
};

export const RLine: React.FC<{x1: number; y1: number; x2: number; y2: number} & ShapeStyle> = ({x1, y1, x2, y2, ...rest}) => (
  <RPoly pts={[[x1, y1], [x2, y2]]} closed={false} {...rest} />
);

export type {Pt};
