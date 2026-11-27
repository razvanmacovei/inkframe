import React from 'react';
import {useCurrentFrame} from 'remotion';
import {C} from '../theme';
import {RCircle, RCurve} from './rough';

/**
 * A face for objects: two eyes with lids, optional brows and mouth, an automatic blink and a look
 * direction. Put it on any prop (a clock, a gas tank, a book, a yawn icon) to give it a dry reaction:
 * an unimpressed glance, a sideways look at the narrator, a slow blink. The tone is dry, never
 * cute: no sparkles, no rosy cheeks, no big smiles.
 *
 * Draw it inside the prop's own transform, centered where the face goes. Units: at s=1 the eyes are
 * 2 x `eye` (default 18) wide and `gap` (default 34) from the center, like a character's eyes.
 *
 *   <g transform="translate(540,600)">
 *     <Clock />
 *     <Face y={-20} s={0.9} mood="unimpressed" look={[0.6, 0]} lid={C.paper} seed="clock" />
 *   </g>
 */
export type FaceMood = 'neutral' | 'unimpressed' | 'sleepy' | 'alarmed' | 'skeptical' | 'content';
export type FaceMouth = 'none' | 'flat' | 'smile' | 'frown' | 'o' | 'yawn';

export type FaceProps = {
  x?: number;
  y?: number;
  s?: number;
  mood?: FaceMood;
  /** Pupil direction, each -1..1: a number is x only, [x, y] for both. */
  look?: number | [number, number];
  /** Override the lid: 0 open, 1 closed. Default comes from the mood. */
  lids?: number;
  /** Color of the lid, the same as the surface the face sits on (default paper). */
  lid?: string;
  /** Eye white color. */
  white?: string;
  brows?: boolean;
  mouth?: FaceMouth;
  /** For mouth="yawn": 0 closed to 1 full gape (use useYawn from anim.tsx). */
  yawn?: number;
  /** Blink every `blinkEvery` frames for 4 frames (offset by the seed). 0 = never. */
  blinkEvery?: number;
  eye?: number;
  gap?: number;
  seed?: string;
};

const MOOD_LID: Record<FaceMood, number> = {neutral: 0.1, unimpressed: 0.5, sleepy: 0.68, alarmed: 0, skeptical: 0.3, content: 0.4};
// brow tilt per mood: [inner dy, outer dy] for the left brow, the right brow mirrors it (skeptical raises one)
const MOOD_BROW: Record<FaceMood, [number, number] | null> = {
  neutral: null, unimpressed: [2, 2], sleepy: [4, 6], alarmed: [-14, -10], skeptical: [4, 2], content: [-2, 0],
};

/** One eye: white, pupil, a lid that closes from the top. Exported for props that need a single eye. */
export const FaceEye: React.FC<{cx: number; r: number; lids: number; look: [number, number]; lid: string; white: string; seed: string; closed?: boolean}> = ({
  cx, r, lids, look, lid, white, seed, closed,
}) => {
  const ry = r * 1.2;
  if (closed || lids >= 0.97) {
    return <RCurve pts={[[cx - r, 0], [cx, r * 0.45], [cx + r, 0]]} seed={seed + 'cl'} sw={6} />;
  }
  const lidY = -ry + 2 * ry * lids;
  const id = `face-${seed}-${Math.round(cx)}-${Math.round(r)}`;
  return (
    <g>
      <clipPath id={id}>
        <ellipse cx={cx} cy={0} rx={r} ry={ry} />
      </clipPath>
      <ellipse cx={cx} cy={0} rx={r} ry={ry} fill={white} />
      <g clipPath={`url(#${id})`}>
        <circle cx={cx + look[0] * r * 0.42} cy={look[1] * ry * 0.4 + lids * ry * 0.35} r={r * 0.52} fill={C.ink} />
        <circle cx={cx + look[0] * r * 0.42 + r * 0.18} cy={look[1] * ry * 0.4 + lids * ry * 0.35 - r * 0.16} r={r * 0.16} fill={C.white} />
        {lids > 0.02 && <rect x={cx - r - 2} y={-ry - 2} width={2 * r + 4} height={lidY + ry + 2} fill={lid} />}
      </g>
      {lids > 0.02 && <line x1={cx - r * 0.98} y1={lidY} x2={cx + r * 0.98} y2={lidY} stroke={C.ink} strokeWidth={5} strokeLinecap="round" />}
      <RCircle cx={cx} cy={0} r={r} ry={ry} sw={5} fill="none" seed={seed + 'o'} />
    </g>
  );
};

export const Face: React.FC<FaceProps> = ({
  x = 0, y = 0, s = 1, mood = 'neutral', look = 0, lids, lid = C.paper, white = C.white, brows = true,
  mouth = 'none', yawn = 1, blinkEvery = 111, eye = 18, gap = 34, seed = 'face',
}) => {
  const frame = useCurrentFrame();
  const off = (seed.length * 37 + seed.charCodeAt(0)) % 97;
  const blink = blinkEvery > 0 && (frame + off) % blinkEvery < 4;
  const lk: [number, number] = typeof look === 'number' ? [look, 0] : look;
  const l = lids ?? MOOD_LID[mood];
  const yawning = mouth === 'yawn' && yawn > 0.35;
  const b = MOOD_BROW[mood];
  const by = -eye * 1.2 - 16;
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      {yawning ? (
        <>
          <RCurve pts={[[-gap - eye, -4], [-gap, 4], [-gap + eye, 2]]} seed={seed + 'sl'} sw={6} />
          <RCurve pts={[[gap - eye, 2], [gap, 4], [gap + eye, -4]]} seed={seed + 'sr'} sw={6} />
        </>
      ) : (
        <>
          <FaceEye cx={-gap} r={eye} lids={l} look={lk} lid={lid} white={white} seed={seed + 'L'} closed={blink} />
          <FaceEye cx={gap} r={eye} lids={l} look={lk} lid={lid} white={white} seed={seed + 'R'} closed={blink} />
        </>
      )}
      {brows && b && (
        <>
          <RCurve pts={[[-gap - eye, by + b[1]], [-gap + eye * 0.6, by + b[0]]]} seed={seed + 'bl'} sw={6} />
          <RCurve
            pts={[[gap - eye * 0.6, by + (mood === 'skeptical' ? -16 : b[0])], [gap + eye, by + (mood === 'skeptical' ? -12 : b[1])]]}
            seed={seed + 'br'}
            sw={6}
          />
        </>
      )}
      {mouth === 'flat' && <RCurve pts={[[-14, eye * 1.2 + 20], [14, eye * 1.2 + 21]]} seed={seed + 'm'} sw={6} />}
      {mouth === 'smile' && <RCurve pts={[[-16, eye * 1.2 + 16], [0, eye * 1.2 + 24], [16, eye * 1.2 + 16]]} seed={seed + 'm'} sw={6} />}
      {mouth === 'frown' && <RCurve pts={[[-16, eye * 1.2 + 26], [0, eye * 1.2 + 18], [16, eye * 1.2 + 26]]} seed={seed + 'm'} sw={6} />}
      {mouth === 'o' && <RCircle cx={0} cy={eye * 1.2 + 24} r={9} ry={11} fill={C.ink} sw={4} seed={seed + 'm'} />}
      {mouth === 'yawn' && (() => {
        const o = Math.max(0, Math.min(1, yawn));
        const rx = 9 + 15 * o;
        const ry = 5 + 26 * o;
        const cy = eye * 1.2 + 18 + 8 * o;
        return (
          <g>
            <RCircle cx={0} cy={cy} r={rx} ry={ry} fill={C.ink} sw={4} seed={seed + 'ym'} amp={0.015} />
            {o > 0.3 && <ellipse cx={0} cy={cy + ry * 0.55} rx={rx * 0.6} ry={ry * 0.28} fill={C.red} />}
          </g>
        );
      })()}
    </g>
  );
};
