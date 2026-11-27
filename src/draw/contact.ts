// Contact rig: where a character's hands and feet go when they use a prop.
//
// Contact rule: characters physically touch the props they use.
// Feet on pedals or the floor, hands on handles, seated on seats. Nothing hovers.
//
// This file is pure math with no imports, so the same code runs in the render
// (Character.tsx, props.tsx) and in QA (tools/contact.mjs runs it with plain node).

export type V = [number, number];

/**
 * Character limb geometry in character units (feet at y=0, head center at y=-300).
 * Must match Character.tsx: hips at y=-70, arm roots at y=-170. In contact mode the
 * limb roots sit near the body's center line (hipX, shoulderX), hidden behind the torso,
 * so a prop seen from the side (bike, chair) reads in profile. Thigh and shin match the
 * seated `legs="sit"` pose (60 forward, 66 down).
 */
export const RIG = {
  hipY: -70,
  hipX: 8,
  shoulderY: -170,
  shoulderX: 30,
  thigh: 60,
  shin: 62,
  upperArm: 70,
  forearm: 70,
  /** the torso's bottom edge is this far below the hip joint: it is what rests on a seat */
  seatDrop: 6,
};

export type Limb = {root: V; joint: V; end: V; reached: boolean; dist: number};

/**
 * Two-bone inverse kinematics: root -> joint -> end, with segment lengths a and b.
 * `prefer` picks which of the two possible bends is used (knees forward: [1, 0];
 * elbows down: [0, 1]). When the target is out of reach the limb points at it fully
 * straight and `reached` is false: QA reports it, the render shows the gap honestly.
 */
export const solveLimb = (root: V, target: V, a: number, b: number, prefer: V): Limb => {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const dist = Math.hypot(dx, dy);
  const base = Math.atan2(dy, dx);
  if (dist >= a + b - 1e-6 || dist < 1e-6) {
    const ang = dist < 1e-6 ? Math.PI / 2 : base;
    const joint: V = [root[0] + Math.cos(ang) * a, root[1] + Math.sin(ang) * a];
    const end: V = [root[0] + Math.cos(ang) * (a + b), root[1] + Math.sin(ang) * (a + b)];
    return {root, joint, end: dist < a + b + 0.5 ? target : end, reached: dist <= a + b + 0.5, dist};
  }
  const lo = Math.abs(a - b);
  const d = Math.max(dist, lo + 1e-6);
  const alpha = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const c1: V = [root[0] + Math.cos(base + alpha) * a, root[1] + Math.sin(base + alpha) * a];
  const c2: V = [root[0] + Math.cos(base - alpha) * a, root[1] + Math.sin(base - alpha) * a];
  const score = (p: V) => (p[0] - root[0]) * prefer[0] + (p[1] - root[1]) * prefer[1];
  return {root, joint: score(c1) >= score(c2) ? c1 : c2, end: target, reached: true, dist};
};

/** Hip and shoulder roots of a character, in character units. side -1 = back, 1 = front. */
export const hipRoot = (side: -1 | 1): V => [side * RIG.hipX, RIG.hipY];
export const shoulderRoot = (side: -1 | 1): V => [side * RIG.shoulderX, RIG.shoulderY];

export const solveLeg = (side: -1 | 1, foot: V) => solveLimb(hipRoot(side), foot, RIG.thigh, RIG.shin, [1, 0]);
export const solveArm = (side: -1 | 1, hand: V) => solveLimb(shoulderRoot(side), hand, RIG.upperArm, RIG.forearm, [0, 1]);

// ---------------------------------------------------------------- exercise bike
/**
 * Stationary exercise bike in bike units (floor at y=0, facing right, rider scale 1).
 * Everything the rider touches is defined here once: the seat top, the two pedals and
 * the two handlebar grips. The drawing (ExerciseBike in props.tsx) and the QA check
 * both read it, so the rider's feet are on the pedals at every crank angle by construction.
 */
export const BIKE = {
  seatTop: -200,
  seatX: [-84, 24] as V,
  rider: [-30, 0] as V, // rider origin x; y is derived from seatTop below
  crank: [30, -130] as V,
  crankR: 22,
  pedalH: 10,
  flywheel: [140, -88] as V,
  flywheelR: 58,
  grips: [[70, -294], [80, -286]] as [V, V],
};

/** Rider origin (feet-at-0 point of the Character) so the torso rests on the seat. */
export const bikeRider = (): V => [BIKE.rider[0], BIKE.seatTop + (-RIG.hipY - RIG.seatDrop)];

/** Pedal centers at crank angle `a` (radians): back foot at a, front foot opposite. */
export const bikePedals = (a: number): [V, V] => [
  [BIKE.crank[0] + Math.cos(a) * BIKE.crankR, BIKE.crank[1] + Math.sin(a) * BIKE.crankR],
  [BIKE.crank[0] + Math.cos(a + Math.PI) * BIKE.crankR, BIKE.crank[1] + Math.sin(a + Math.PI) * BIKE.crankR],
];

/** Hand and foot targets for the rider, in the rider's own character units. */
export const bikeTargets = (a: number): {feet: [V, V]; hands: [V, V]} => {
  const [rx, ry] = bikeRider();
  const toRider = (p: V): V => [p[0] - rx, p[1] - ry];
  const [p0, p1] = bikePedals(a);
  // the sole rests on top of the pedal platform
  const onPedal = (p: V): V => toRider([p[0], p[1] - BIKE.pedalH / 2 - 9]);
  return {feet: [onPedal(p0), onPedal(p1)], hands: [toRider(BIKE.grips[0]), toRider(BIKE.grips[1])]};
};

export type ContactIssue = {what: string; angle: number; gap: number};

/** Check a full crank revolution: every hand and foot must reach its contact point. */
export const checkBike = (steps = 72): ContactIssue[] => {
  const issues: ContactIssue[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const t = bikeTargets(a);
    ([-1, 1] as const).forEach((side, k) => {
      const leg = solveLeg(side, t.feet[k]);
      if (!leg.reached) issues.push({what: `${side < 0 ? 'back' : 'front'} foot off the pedal`, angle: a, gap: leg.dist - RIG.thigh - RIG.shin});
      const arm = solveArm(side, t.hands[k]);
      if (!arm.reached) issues.push({what: `${side < 0 ? 'back' : 'front'} hand off the handlebar`, angle: a, gap: arm.dist - RIG.upperArm - RIG.forearm});
    });
  }
  // seated: the torso bottom must sit on the seat top, within the seat's width
  const [rx, ry] = bikeRider();
  const torsoBottom = ry + RIG.hipY + RIG.seatDrop;
  if (Math.abs(torsoBottom - BIKE.seatTop) > 1) issues.push({what: 'rider not on the seat', angle: 0, gap: torsoBottom - BIKE.seatTop});
  if (rx < BIKE.seatX[0] || rx > BIKE.seatX[1]) issues.push({what: 'rider beside the seat', angle: 0, gap: 0});
  return issues;
};
