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

// ---------------------------------------------------------------- support, lying poses, attached props
// Contact by construction (lesson L21 of the first channel, 2026-11-29: a head floated above a lab bed and
// sensor wires ended in the air, and no check measured either). Everything a body or a prop rests on is
// an anchor with a top edge; things are placed FROM their anchors with these solvers, never nudged by eye.
// The same anchors are declared in the drawing (data-anchor, data-contact, data-wire: src/contactProbe.tsx)
// so the gate qa.contact (cli/contact.ts) measures the drawn result on sampled frames.

export type Ellipse = {cx: number; cy: number; rx: number; ry: number};

/** Center y of something of half-height `h` resting on a surface whose top is at `top`, sunk `give` px into it. */
export const restY = (top: number, h: number, give = 0) => top - h + give;

/** A pillow (an ellipse of radii rx, ry) lying on a mattress whose top is at `matTop`, `give` px pressed in. */
export const pillowOn = (matTop: number, cx: number, rx: number, ry: number, give = 10): Ellipse => ({cx, cy: restY(matTop, ry, give), rx, ry});

/** The center of a head of radius r resting on the pillow's top, sunk `sink` px (default a fifth of r), dx along it. */
export const headOnPillow = (p: Ellipse, r: number, sink = 0.2 * r, dx = 0): V => [p.cx + dx, p.cy - p.ry + sink - r];

/** Rig distance from the feet origin to the head center and to the hips (character units, scale 1). */
export const RIG_HEAD = 300;
export const RIG_HIP = 70;

/**
 * The rotation (degrees, negative: the feet point right) that lays a Character of scale s with its head
 * center at `head` down to hips resting at height `hipY` (the mattress top plus half the torso), clamped
 * to [-90, -20]. With the result, lieFrom() gives the origin.
 */
export const lieAngle = (head: V, s: number, hipY: number): number => {
  const d = (RIG_HEAD - RIG_HIP) * s;
  const k = Math.max(-1, Math.min(1, (hipY - head[1]) / d));
  return Math.max(-90, Math.min(-20, -(Math.acos(k) * 180) / Math.PI));
};

/**
 * The Character origin (its feet, as passed to translate) for a lying pose rotated `rot` degrees whose
 * head center lands exactly on `head`. SVG rotate(rot) maps the head (0, -300 s) to (300 s sin, -300 s cos).
 */
export const lieFrom = (head: V, s: number, rot: number): V => {
  const a = (rot * Math.PI) / 180;
  const d = RIG_HEAD * s;
  return [head[0] - d * Math.sin(a), head[1] + d * Math.cos(a)];
};

/** A point on a circle of center c and radius r at screen angle `deg` (0 = right, -90 = up). */
export const onCircle = (c: V, r: number, deg: number): V => {
  const t = (deg * Math.PI) / 180;
  return [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
};

/**
 * The polyline of a cable hanging between two attached ends: it leaves `a` going up by `rise` px (a lead
 * lifted off a head), sags `sag` px below the straight line in the middle (gravity), and arrives at `b`.
 * Both ends are exactly a and b: a wire built from it can never end in the air.
 */
export const hangWire = (a: V, b: V, sag = 60, rise = 0, n = 16): V[] => {
  const pts: V[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t + sag * 4 * t * (1 - t) - rise * Math.sin(Math.PI * Math.min(1, t * 2.5)) * (1 - t);
    pts.push([x, y]);
  }
  pts[0] = a;
  pts[n] = b;
  return pts;
};
