// Named curves for one segment of motion. Each maps q in [0, 1] to progress (0 at q = 0, 1 at q = 1).
// A curve shapes ONE segment of a track (src/motion/track.ts); a whole scene is never eased with one
// curve. Source: the studied engine (theirs), see kit/motion/README.md.

export type Curve = (q: number) => number;

const clamp01 = (q: number) => (q <= 0 ? 0 : q >= 1 ? 1 : q);

/** Linear: the outer clock. */
export const linear: Curve = (q) => clamp01(q);
/** Cubic in, q^3: exits (slow start, leaves fast). */
export const cubicIn: Curve = (q) => clamp01(q) ** 3;
/** Cubic out, 1 - (1 - q)^3: entrances and decisive travel (fast start, lands softly). */
export const cubicOut: Curve = (q) => 1 - (1 - clamp01(q)) ** 3;
/** Cubic in and out: a move between two rests. */
export const cubicInOut: Curve = (q) => {
  const x = clamp01(q);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

/**
 * Back out: 1 + c3 u^3 + c1 u^2 with u = q - 1 and c3 = c1 + 1. Overshoots past 1, then lands on 1.
 * c1 = 1.7 is the gentle one, 2.2 the strong one (theirs: 2.7/1.7 and 3.2/2.2).
 */
export const backOut = (c1 = 1.7): Curve => (q) => {
  const u = clamp01(q) - 1;
  return 1 + (c1 + 1) * u * u * u + c1 * u * u;
};

/** Hold: stays at the start value until the segment ends, then jumps (a cut, a step). */
export const hold: Curve = (q) => (q >= 1 ? 1 : 0);

export const CURVES = {
  linear,
  in: cubicIn,
  out: cubicOut,
  inOut: cubicInOut,
  back: backOut(1.7),
  backStrong: backOut(2.2),
  hold,
} as const;

export type CurveName = keyof typeof CURVES;

/** A curve by name, or the function itself. */
export const curveOf = (c: CurveName | Curve | undefined): Curve => (typeof c === 'function' ? c : CURVES[c ?? 'linear']);
