// Motion library: reusable, video-agnostic components that give a shot real action: walk cycles,
// reactions, squash and stretch, anticipation and follow-through, gravity drops, camera moves,
// parallax layers and diagrams that build step by step. It sits beside Pop, Slide, Move and the
// rest in anim.tsx.
//
// Frames are relative to the shot (useCurrentFrame() is 0 when the beat starts), like anim.tsx.
import React, {createContext, useContext} from 'react';
import {Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {Character, CharProps, Expr} from './Character';
import {Mascot} from '../slots';
import {Pop} from './anim';
import {T, EASE} from '../tokens';
import {ISOLATING} from '../motion/isolate';

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/**
 * Delayed tail: local time t of an action whose extreme is at frame `peak`, held there for `tail` frames
 * before the recovery plays. tail 0 = the plain clock.
 */
const tailed = (t: number, peak: number, tail: number) => (tail <= 0 || t <= peak ? t : t < peak + tail ? peak : t - tail);

// ------------------------------------------------------------------ expressions and reactions
/** The expression at `frame` from a timeline of [frame, expr] changes (sorted by frame). */
export const exprAt = (frame: number, changes: [number, Expr][], fallback: Expr = 'neutral'): Expr => {
  let e = fallback;
  for (const [f, x] of changes) {
    if (frame >= f) e = x;
    else break;
  }
  return e;
};

/** Hook form: `const expr = useExprAt([[0, 'curious'], [40, 'surprised'], [70, 'smug']])`. */
export const useExprAt = (changes: [number, Expr][], fallback: Expr = 'neutral'): Expr => exprAt(useCurrentFrame(), changes, fallback);

/**
 * A short jolt at frame `d`: a quick squash-and-stretch bump around (x, y), decaying over `dur` frames.
 * Wrap a character or prop at the moment it reacts (a surprise, a hit, a landing). `amp` 0.12 = 12 %.
 * `tailDelay` (frames, default 0) holds the extreme before the decay: a delayed tail.
 */
export const Jolt: React.FC<{x: number; y: number; d?: number; dur?: number; amp?: number; tailDelay?: number; children: React.ReactNode}> = ({
  x, y, d = 0, dur = 14, amp = T.timing.squashAmp, tailDelay = 0, children,
}) => {
  const f = useCurrentFrame();
  // tailDelay: hold the first extreme (a quarter of the jolt) that many frames before the decay
  const t = tailed(f - d, dur / 4, tailDelay);
  if (f - d < 0 || t >= dur) return <>{children}</>;
  const k = Math.sin((t / dur) * Math.PI * 2) * (1 - t / dur) * amp;
  return <g transform={`translate(${x},${y}) scale(${1 + k},${1 - k}) translate(${-x},${-y})`}>{children}</g>;
};

/**
 * Reaction: the character changes expression at `at` and jolts at the same frame.
 * `<Reaction at={40} from="curious" to="surprised" x={620} y={900} />` is the same as drawing the
 * mascot with `expr={useExprAt(...)}` inside a Jolt; this is the one-liner. `mascot={false}` draws a
 * plain Character with the `char` props instead. `tailDelay` is passed to the Jolt.
 */
export const Reaction: React.FC<{at: number; from: Expr; to: Expr; x: number; y: number; amp?: number; tailDelay?: number; mascot?: boolean; char?: Omit<CharProps, 'expr'>}> = ({
  at, from, to, x, y, amp, tailDelay, mascot = true, char = {},
}) => {
  const expr = useExprAt([[0, from], [at, to]], from);
  return (
    <Jolt x={x} y={y - 150} d={at} amp={amp} tailDelay={tailDelay}>
      {mascot ? <Mascot x={x} y={y} {...char} expr={expr} /> : <Character x={x} y={y} {...char} expr={expr} />}
    </Jolt>
  );
};

// ------------------------------------------------------------------ squash, anticipation, gravity
/**
 * Squash and stretch over a pose change or a landing, around the anchor (x, y) (usually the feet or
 * the base of a prop): squash first (wider, shorter), then stretch (taller), then settle.
 * `tailDelay` (frames, default 0) holds the squash before the stretch. For a bounded squash with the
 * pivot on the contact point and a named flattening gag, use `SquashHit` and `Flatten` (inkframe/motion).
 */
export const Squash: React.FC<{x: number; y: number; d?: number; dur?: number; amp?: number; tailDelay?: number; children: React.ReactNode}> = ({
  x, y, d = 0, dur = 16, amp = T.timing.squashAmp, tailDelay = 0, children,
}) => {
  const f = useCurrentFrame();
  // tailDelay: hold the full squash (30 % in) that many frames before the stretch and settle
  const t = clamp01(tailed(f - d, dur * 0.3, tailDelay) / dur);
  if (f < d || t >= 1) return <>{children}</>;
  // squash to -amp at t=0.3, stretch to +amp*0.6 at t=0.65, settle to 0
  const k = t < 0.3 ? -amp * Math.sin((t / 0.3) * Math.PI / 2) : t < 0.65 ? -amp + (amp * 1.6 * (t - 0.3)) / 0.35 : amp * 0.6 * (1 - (t - 0.65) / 0.35);
  return <g transform={`translate(${x},${y}) scale(${1 - k},${1 + k}) translate(${-x},${-y})`}>{children}</g>;
};

/**
 * Anticipation and follow-through: before moving from `from` to `to`, the child first pulls back a
 * little against the direction of travel, then travels, overshoots by a few percent and settles.
 * `phases={[4, 6, 8]}` gives each phase its own decisive length instead of stretching one `dur`.
 */
export const Anticipate: React.FC<{
  from: [number, number]; to: [number, number]; d?: number; dur?: number; children: React.ReactNode; back?: number; over?: number;
  /** Decisive phases in frames: pull back, travel, settle. When given they replace `dur` and its 22/50/28 split. */
  phases?: [number, number, number];
}> = ({
  from, to, d = 0, dur = 36, children, back = T.timing.anticipation, over = T.timing.overshoot, phases,
}) => {
  const f = useCurrentFrame();
  const total = phases ? Math.max(1, phases[0] + phases[1] + phases[2]) : dur;
  const a = phases ? phases[0] / total : 0.22;
  const b = phases ? (phases[0] + phases[1]) / total : 0.72;
  const t = clamp01((f - d) / total);
  let p: number;
  if (t < a) p = -back * Easing.out(Easing.quad)(t / a);
  else if (t < b) p = -back + (1 + over + back) * Easing.inOut(Easing.cubic)((t - a) / (phases ? b - a : 0.5));
  else p = 1 + over * (1 - EASE.settle((t - b) / (phases ? 1 - b : 0.28)));
  const x = from[0] + (to[0] - from[0]) * p;
  const y = from[1] + (to[1] - from[1]) * p;
  return <g transform={`translate(${x},${y})`}>{children}</g>;
};

/**
 * Gravity: the child falls from `from` to `to` (to is the resting contact point, e.g. the floor), with
 * `bounces` decaying bounces and a squash on each contact. Objects obey gravity, so a dropped prop
 * uses this instead of a linear Move. `dur` (frames) or `fallS` (seconds) is the fall itself: keep it
 * decisive (about 0.3 to 0.5 s), never the length of the sentence.
 */
export const Drop: React.FC<{
  from: [number, number]; to: [number, number]; d?: number; dur?: number; bounces?: number; squash?: boolean; children: React.ReactNode;
  /** The fall in seconds (a decisive duration): replaces `dur` when given. */
  fallS?: number;
}> = ({
  from, to, d = 0, dur: durFrames = 24, bounces = 2, squash = true, fallS, children,
}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const dur = fallS !== undefined ? Math.max(1, Math.round(fallS * fps)) : durFrames;
  const t = f - d;
  const dy = to[1] - from[1];
  const dx = to[0] - from[0];
  let x = from[0];
  let y = from[1];
  let sq = 0;
  if (t >= dur) {
    // bounces: each takes 55 % of the previous time and 30 % of the height
    let start = dur;
    let h = Math.abs(dy) * 0.3;
    let len = dur * 0.55;
    x = to[0];
    y = to[1];
    for (let b = 0; b < bounces; b++) {
      if (t >= start && t < start + len) {
        const u = (t - start) / len;
        y = to[1] - h * 4 * u * (1 - u);
        break;
      }
      if (t >= start + len - 1 && t < start + len + 1) sq = 1;
      start += len;
      h *= 0.3;
      len *= 0.55;
    }
    if (t >= dur - 1 && t < dur + 2) sq = 1;
  } else if (t >= 0) {
    const u = EASE.fall(t / dur);
    x = from[0] + dx * (t / dur);
    y = from[1] + dy * u;
  }
  const k = squash && sq ? T.timing.squashAmp : 0;
  return (
    <g transform={`translate(${x},${y})`}>
      <g transform={k ? `scale(${1 + k},${1 - k})` : undefined}>{children}</g>
    </g>
  );
};

// ------------------------------------------------------------------ walk cycle
/**
 * A character walking from `from` to `to` over `dur` frames starting at `d`, facing the direction of
 * travel, feet on the ground line (y is the feet). Before `d` it stands at `from`; after arrival it
 * stands at `to` (pass `arrive` to change the pose on arrival, e.g. {expr: 'surprised'}). The walker
 * is the mascot unless `mascot={false}`, which draws a plain Character with the `char` props.
 */
export const Walk: React.FC<{from: [number, number]; to: [number, number]; d?: number; dur?: number; run?: boolean; mascot?: boolean; char?: Omit<CharProps, 'x' | 'y' | 'legs' | 'flip'>; arrive?: Partial<CharProps>}> = ({
  from, to, d = 0, dur = 60, run = false, mascot = true, char = {}, arrive = {},
}) => {
  const f = useCurrentFrame();
  const t = clamp01((f - d) / dur);
  const walking = f >= d && t < 1;
  const x = from[0] + (to[0] - from[0]) * t;
  const y = from[1] + (to[1] - from[1]) * t;
  const flip = to[0] < from[0];
  const props: CharProps = {...char, ...(t >= 1 ? arrive : {}), x, y, flip, legs: walking ? (run ? 'run' : 'walk') : 'stand'};
  return mascot ? <Mascot {...props} /> : <Character {...props} />;
};

// ------------------------------------------------------------------ camera
export type CamPose = {x?: number; y?: number; z?: number};
/**
 * Camera move inside a shot: zoom `z` around the focus point (x, y), from `from` to `to` over `dur`
 * frames starting at `d`. Wrap the whole shot: `<Camera from={{z: 1}} to={{x: 1300, y: 460, z: 1.6}} d={20} dur={40}>`.
 * Keep z between 1 and 2 and the focus inside the frame, so no canvas edge shows (the engine's own
 * slow drift adds up to 7 %). The pan is the change of focus; `<Pan>` and `<ZoomIn>` are shortcuts.
 */
/**
 * Why the camera moves and what it lands on. Not drawn: the motion lint (tools/motion/lint.py) reads them
 * and warns when a camera move has none, or pushes past the bound.
 */
export type CamIntent = {purpose?: string; landsOn?: string};

export const Camera: React.FC<{from?: CamPose; to: CamPose; d?: number; dur?: number; ease?: (t: number) => number; children: React.ReactNode; w?: number; h?: number} & CamIntent> = ({
  from = {}, to, d = 0, dur = 40, ease = EASE.move, children, w = 1920, h = 1080,
}) => {
  const f = useCurrentFrame();
  // an isolate render freezes cameras at their start: camera motion earns no credit
  const t = ISOLATING ? 0 : ease(clamp01((f - d) / dur));
  const a = {x: w / 2, y: h / 2, z: 1, ...from};
  const b = {x: a.x, y: a.y, z: a.z, ...to};
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const z = a.z + (b.z - a.z) * t;
  return <g transform={`translate(${w / 2},${h / 2}) scale(${z}) translate(${-x},${-y})`}>{children}</g>;
};

export const ZoomIn: React.FC<{x: number; y: number; z?: number; d?: number; dur?: number; children: React.ReactNode} & CamIntent> = ({x, y, z = 1.5, d = 0, dur = 40, children}) => (
  <Camera to={{x, y, z}} d={d} dur={dur}>{children}</Camera>
);

export const Pan: React.FC<{dx: number; dy?: number; d?: number; dur?: number; children: React.ReactNode} & CamIntent> = ({dx, dy = 0, d = 0, dur = 60, children}) => (
  <Camera to={{x: 960 + dx, y: 540 + dy, z: 1.08}} from={{z: 1.08}} d={d} dur={dur}>{children}</Camera>
);

// ------------------------------------------------------------------ parallax
const ParallaxCtx = createContext<{dx: number; dy: number}>({dx: 0, dy: 0});
/**
 * Parallax: a slow pan of (dx, dy) px over `dur` frames; each `Layer` moves by its `depth` share
 * of it (0 = far background, stays put; 1 = foreground, moves the full distance). Use 3 layers at most.
 */
export const Parallax: React.FC<{dx: number; dy?: number; d?: number; dur?: number; children: React.ReactNode}> = ({dx, dy = 0, d = 0, dur = 90, children}) => {
  const f = useCurrentFrame();
  const t = EASE.move(clamp01((f - d) / dur));
  const k = ISOLATING ? 0 : t;
  return <ParallaxCtx.Provider value={{dx: dx * k, dy: dy * k}}>{children}</ParallaxCtx.Provider>;
};

export const Layer: React.FC<{depth: number; children: React.ReactNode}> = ({depth, children}) => {
  const {dx, dy} = useContext(ParallaxCtx);
  return <g transform={`translate(${-dx * depth},${-dy * depth})`}>{children}</g>;
};

// ------------------------------------------------------------------ step-by-step diagrams
/**
 * A diagram that builds step by step: child i pops in at frame `at[i]` (frames relative to the shot),
 * anchored at its own (x, y) if given in `anchors`. Time the steps to the words that name them.
 * `useStep(at)` returns the index of the current step for drawing connectors or counters.
 */
export const Steps: React.FC<{at: number[]; anchors?: [number, number][]; children: React.ReactNode}> = ({at, anchors = [], children}) => {
  const kids = React.Children.toArray(children);
  return (
    <>
      {kids.map((k, i) => (
        <Pop key={i} d={at[i] ?? at[at.length - 1] + (i - at.length + 1) * T.timing.popStagger[1]} x={anchors[i]?.[0]} y={anchors[i]?.[1]}>
          {k}
        </Pop>
      ))}
    </>
  );
};

export const useStep = (at: number[]): number => {
  const f = useCurrentFrame();
  let i = -1;
  at.forEach((a, k) => {
    if (f >= a) i = k;
  });
  return i;
};

/** A number that counts from `from` to `to` over `dur` frames (for a diagram or a gauge label). */
export const useCount = (from: number, to: number, d = 0, dur = 30): number => {
  const f = useCurrentFrame();
  return Math.round(interpolate(f, [d, d + dur], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE.move}));
};

// ------------------------------------------------------------------ morph
/**
 * One drawing turns into another in place: from `at` the first one squashes down and fades while the
 * second grows out of the same spot with a small overshoot, over `dur` frames. Anchor (x, y) is the
 * base both drawings stand on.
 */
export const Morph: React.FC<{x: number; y: number; at: number; dur?: number; from: React.ReactNode; to: React.ReactNode}> = ({x, y, at, dur = 16, from, to}) => {
  const f = useCurrentFrame();
  const t = clamp01((f - at) / dur);
  const a = Easing.in(Easing.cubic)(clamp01(t * 1.6));
  const b = clamp01((t - 0.35) / 0.65);
  const over = b <= 0 ? 0 : 1 + Math.sin(b * Math.PI) * 0.12 * (1 - b) + (Easing.out(Easing.back(1.6))(b) - 1);
  return (
    <g>
      {a < 1 && (
        <g transform={`translate(${x},${y}) scale(${1 + a * 0.15},${1 - a * 0.85}) translate(${-x},${-y})`} opacity={1 - a}>
          {from}
        </g>
      )}
      {b > 0 && (
        <g transform={`translate(${x},${y}) scale(${Math.max(0.01, over)}) translate(${-x},${-y})`} opacity={Math.min(1, b * 2)}>
          {to}
        </g>
      )}
    </g>
  );
};
