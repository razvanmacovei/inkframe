// Rig integrity: two-bone IK with fixed bone lengths, a stable elbow side, and dev assertions on joint
// speed and head turn. Pure math (no React), so tests and tools can run it in plain Node.
//
//   q = (A^2 - B^2 + d^2) / (2d),  h = sqrt(A^2 - q^2),  elbow = shoulder + q u + side h n
//
// with A the upper bone, B the lower bone, d the distance to the target, u the unit vector to it and n
// its left normal. A target out of reach (d outside |A - B| .. A + B) is clamped, never stretched, and
// reported.
import {DIRECTING} from './defaults';

export type P = [number, number];
export type Side = 1 | -1;
export type TwoBone = {elbow: P; hand: P; reached: boolean; clamped: boolean; d: number};

const EPS = 1e-6;

/** Solve one limb. `side` picks the bend (1 = left of the shoulder-to-target line, -1 = right). */
export const twoBone = (shoulder: P, target: P, A: number, B: number, side: Side): TwoBone => {
  const dx = target[0] - shoulder[0];
  const dy = target[1] - shoulder[1];
  const raw = Math.hypot(dx, dy);
  const u: P = raw > EPS ? [dx / raw, dy / raw] : [0, 1];
  const lo = Math.abs(A - B);
  const hi = A + B;
  const d = Math.min(hi, Math.max(lo, raw));
  const clamped = raw > hi + EPS || raw < lo - EPS;
  const q = d > EPS ? (A * A - B * B + d * d) / (2 * d) : 0;
  const h = Math.sqrt(Math.max(0, A * A - q * q));
  const n: P = [-u[1], u[0]];
  const elbow: P = [shoulder[0] + q * u[0] + side * h * n[0], shoulder[1] + q * u[1] + side * h * n[1]];
  const hand: P = [shoulder[0] + d * u[0], shoulder[1] + d * u[1]];
  return {elbow, hand, reached: !clamped, clamped, d: raw};
};

/**
 * The side that keeps the elbow where it was: of the two solutions, the one closer to `prevElbow`.
 * Without a previous elbow, `fallback`. Solving every frame with this side never flips the elbow.
 */
export const stableSide = (shoulder: P, target: P, A: number, B: number, prevElbow: P | null, fallback: Side = 1): Side => {
  if (!prevElbow) return fallback;
  const a = twoBone(shoulder, target, A, B, 1).elbow;
  const b = twoBone(shoulder, target, A, B, -1).elbow;
  const da = Math.hypot(a[0] - prevElbow[0], a[1] - prevElbow[1]);
  const db = Math.hypot(b[0] - prevElbow[0], b[1] - prevElbow[1]);
  return da <= db ? 1 : -1;
};

/** Solve a limb over a sequence of targets (one per frame) with a stable side. */
export const solvePath = (shoulders: P[], targets: P[], A: number, B: number, first: Side = 1): TwoBone[] => {
  const out: TwoBone[] = [];
  let prev: P | null = null;
  let side = first;
  targets.forEach((t, i) => {
    side = stableSide(shoulders[i] ?? shoulders[0], t, A, B, prev, side);
    const r = twoBone(shoulders[i] ?? shoulders[0], t, A, B, side);
    out.push(r);
    prev = r.elbow;
  });
  return out;
};

/** Which side of the shoulder-to-hand line an elbow is on (1 left, -1 right, 0 straight). */
export const elbowSide = (shoulder: P, elbow: P, hand: P): number => {
  const c = (hand[0] - shoulder[0]) * (elbow[1] - shoulder[1]) - (hand[1] - shoulder[1]) * (elbow[0] - shoulder[0]);
  return Math.abs(c) < 1e-6 ? 0 : Math.sign(c);
};

// ------------------------------------------------------------------ dev assertions
export type RigIssue = {kind: 'reach' | 'bone' | 'flip' | 'speed' | 'head'; frame?: number; msg: string};
/** Issues found so far (dev assertions do not throw: the render shows the honest gap). */
export const RIG_ISSUES: RigIssue[] = [];
const SEEN = new Set<string>();
/** The default reporter keeps the last 500 issues and warns once per distinct message in the console. */
let reporter: (i: RigIssue) => void = (i) => {
  RIG_ISSUES.push(i);
  if (RIG_ISSUES.length > 500) RIG_ISSUES.shift();
  if (!SEEN.has(i.msg)) {
    SEEN.add(i.msg);
    console.warn(`[inkframe rig] ${i.kind}: ${i.msg}`);
  }
};
/** Replace the reporter (a test collects, a dev render may console.warn). */
export const onRigIssue = (fn: (i: RigIssue) => void) => {
  reporter = fn;
};
const report = (i: RigIssue) => reporter(i);

/** Report a clamped target. Returns the solve unchanged. */
export const assertReach = (r: TwoBone, A: number, B: number, frame?: number): TwoBone => {
  if (r.clamped) report({kind: 'reach', frame, msg: `target at ${r.d.toFixed(1)} is outside ${Math.abs(A - B).toFixed(1)}..${(A + B).toFixed(1)}: clamped`});
  return r;
};

/** Bone lengths stay fixed (under uniform scale `s`) within `tol` units. */
export const assertBones = (shoulder: P, elbow: P, hand: P, A: number, B: number, s = 1, tol = 0.5, frame?: number): boolean => {
  const a = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]);
  const b = Math.hypot(hand[0] - elbow[0], hand[1] - elbow[1]);
  const ok = Math.abs(a - A * s) <= tol && Math.abs(b - B * s) <= tol;
  if (!ok) report({kind: 'bone', frame, msg: `bones ${a.toFixed(1)} / ${b.toFixed(1)}, expected ${(A * s).toFixed(1)} / ${(B * s).toFixed(1)}`});
  return ok;
};

/** The elbow never changes side between consecutive frames. */
export const assertNoFlip = (sides: number[]): boolean => {
  let ok = true;
  for (let i = 1; i < sides.length; i++) {
    if (sides[i] && sides[i - 1] && sides[i] !== sides[i - 1]) {
      report({kind: 'flip', frame: i, msg: `elbow flips side at frame ${i}`});
      ok = false;
    }
  }
  return ok;
};

/** Joints move at most half the longest bone per frame at 30 fps (scaled by 30 / fps). */
export const assertJointSpeed = (path: P[], longestBone: number, fps = 30): boolean => {
  const max = (longestBone / 2) * (30 / fps);
  let ok = true;
  for (let i = 1; i < path.length; i++) {
    const step = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (step > max + 1e-9) {
      report({kind: 'speed', frame: i, msg: `joint moves ${step.toFixed(1)} in one frame (max ${max.toFixed(1)})`});
      ok = false;
    }
  }
  return ok;
};

/** Head turn stays within the bound and changes at most the step per frame (30 fps). */
export const assertHeadTurn = (degs: number[], max: number = DIRECTING.headTurnMaxDeg, step: number = DIRECTING.headTurnStepDeg, fps = 30): boolean => {
  let ok = true;
  const st = step * (30 / fps);
  degs.forEach((d, i) => {
    if (Math.abs(d) > max + 1e-9) {
      report({kind: 'head', frame: i, msg: `head turn ${d.toFixed(1)} deg over ${max}`});
      ok = false;
    }
    if (i > 0 && Math.abs(d - degs[i - 1]) > st + 1e-9) {
      report({kind: 'head', frame: i, msg: `head turns ${Math.abs(d - degs[i - 1]).toFixed(1)} deg in one frame (max ${st})`});
      ok = false;
    }
  });
  return ok;
};

/** Clamp a head turn sequence to the bound and the per-frame step (to fix a key list, not a render). */
export const clampHeadTurn = (degs: number[], max: number = DIRECTING.headTurnMaxDeg, step: number = DIRECTING.headTurnStepDeg): number[] => {
  const out: number[] = [];
  degs.forEach((d, i) => {
    let v = Math.max(-max, Math.min(max, d));
    if (i > 0) v = Math.max(out[i - 1] - step, Math.min(out[i - 1] + step, v));
    out.push(v);
  });
  return out;
};

// ------------------------------------------------------------------ the rig's arms, solved
/** Bone lengths of the rig's arm in character units (src/draw/contact.ts RIG: 70 and 70). */
export const ARM_BONES: [number, number] = [70, 70];

/**
 * An arm of the existing rig with fixed bones: the pose table gives the hand target and the elbow it
 * wants; the limb is solved with two-bone IK on the side nearest that elbow, so the pose keeps its look
 * while the bones keep their length. Out of reach is clamped and reported (`assertReach`).
 */
export const ikArm = (shoulder: P, wantElbow: P, wantHand: P, bones: [number, number] = ARM_BONES, frame?: number): TwoBone => {
  const [A, B] = bones;
  const side = stableSide(shoulder, wantHand, A, B, wantElbow);
  return assertReach(twoBone(shoulder, wantHand, A, B, side), A, B, frame);
};

const LAST = new Map<string, {frame: number; hand: P; side: number; tilt: number}>();
/**
 * Dev assertions across frames for one limb (`key`: the character seed and the side): joint speed,
 * elbow flip and head turn against the previous frame when it was the frame before (renders that skip
 * or reorder frames are only checked where they are sequential).
 */
export const trackRig = (key: string, frame: number, shoulder: P, r: TwoBone, tilt: number, fps = 30) => {
  const side = elbowSide(shoulder, r.elbow, r.hand);
  const prev = LAST.get(key);
  if (prev && prev.frame === frame - 1) {
    assertJointSpeed([prev.hand, r.hand], Math.max(...ARM_BONES), fps);
    if (prev.side && side) assertNoFlip([prev.side, side]);
    assertHeadTurn([prev.tilt, tilt], DIRECTING.headTurnMaxDeg, DIRECTING.headTurnStepDeg, fps);
  } else if (Math.abs(tilt) > DIRECTING.headTurnMaxDeg) {
    assertHeadTurn([tilt]);
  }
  LAST.set(key, {frame, hand: r.hand, side, tilt});
};
