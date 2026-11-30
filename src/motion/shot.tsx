// Shot grammar: shot sizes and camera moves as first-class values, so a scene reads like a film
// (establishing, wide, medium, close-up, insert; a pan, a push-in, a cut) instead of one camera that
// drifts through every beat. Pure functions (tested in tests/motion/shot.test.ts) plus one component.
//
//   const moves: Move[] = [
//     {kind: 'pan', at: 0, dur: 150, to: {x: 1400, y: 500, z: 1.1}},   // establishing pan
//     {kind: 'cut', at: b(1), to: frameOn(STORE, 'wide', {third: 'right'})},
//     {kind: 'push', at: b(2), dur: 60, to: frameOn(SUBJECT, 'medium')},    // push-in on the subject
//   ];
//   <ShotCam start={{x: 600, y: 420, z: 1.2}} moves={moves} bounds={[-400, -200, 2400, 1200]}>...</ShotCam>
//
// A shot needs no mascot: an establishing or insert shot draws only its set. The framing check
// (`inkframe framing`, cli/framing.ts) measures what the camera actually shows at every sampled frame.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {curveOf, type CurveName} from './curves';

/** Film shot sizes, widest first. */
export const SHOT_SIZES = ['establishing', 'wide', 'medium', 'closeup', 'insert'] as const;
export type ShotSize = (typeof SHOT_SIZES)[number];
/** Camera moves: a cut (instant), a pan (travel, any zoom), a push-in (zoom in), a pull-out (zoom out), a hold. */
export const MOVE_KINDS = ['cut', 'pan', 'push', 'pull', 'hold'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

/** A framing: x, y the world point at the center of the screen, z the zoom (1 = world units are screen pixels). */
export type Cam = {x?: number; y?: number; z?: number};
export type CamPose = {x: number; y: number; z: number};
/** A box [x0, y0, x1, y1]. */
export type Box = [number, number, number, number];

export type Move =
  | {kind: 'cut'; at: number; to: Cam}
  | {kind: 'pan' | 'push' | 'pull'; at: number; dur: number; to: Cam; curve?: CurveName}
  | {kind: 'hold'; at: number};

/**
 * How much of the picture height the subject box fills at each size. An establishing shot shows the
 * place with the subject small in it; an insert fills the frame with one object.
 */
export const SIZE_FILL: Record<ShotSize, number> = {establishing: 0.3, wide: 0.55, medium: 0.72, closeup: 0.84, insert: 0.78};

/** Problems with a move list: out of order, a push that does not zoom in, a pull that does not zoom out, no duration. */
export const moveErrors = (start: Cam, moves: Move[]): string[] => {
  const errs: string[] = [];
  let z = start.z ?? 1;
  let last = -Infinity;
  moves.forEach((m, i) => {
    if (!(MOVE_KINDS as readonly string[]).includes(m.kind)) errs.push(`move ${i}: unknown kind "${m.kind}" (${MOVE_KINDS.join(', ')})`);
    if (m.at < last) errs.push(`move ${i} (${m.kind}) at frame ${m.at} starts before the move before it (${last})`);
    last = m.at;
    if (m.kind === 'hold') return;
    if ((m.kind === 'pan' || m.kind === 'push' || m.kind === 'pull') && !(m.dur > 0)) errs.push(`move ${i} (${m.kind}) needs a duration over 0 frames`);
    const to = m.to.z ?? z;
    if (m.kind === 'push' && !(to > z)) errs.push(`move ${i} is a push-in but the zoom goes from ${z} to ${to}`);
    if (m.kind === 'pull' && !(to < z)) errs.push(`move ${i} is a pull-out but the zoom goes from ${z} to ${to}`);
    z = to;
  });
  return errs;
};

/** The pose that keeps a view of `view` [w, h] inside `bounds` (when given): the zoom never shows past the world. */
export const clampToBounds = (p: CamPose, view: [number, number], bounds?: Box): CamPose => {
  if (!bounds) return p;
  const [x0, y0, x1, y1] = bounds;
  const z = Math.max(p.z, view[0] / (x1 - x0), view[1] / (y1 - y0));
  const hw = view[0] / 2 / z;
  const hh = view[1] / 2 / z;
  return {z, x: Math.max(x0 + hw, Math.min(x1 - hw, p.x)), y: Math.max(y0 + hh, Math.min(y1 - hh, p.y))};
};

/**
 * The camera pose at frame `f`: `start`, then each move from its frame on. A cut lands at once; a pan,
 * push or pull travels from wherever the camera is when it starts (even mid move) to its target over
 * `dur` frames on its curve (default inOut, cubic in-out); a hold keeps the pose. Omitted target fields keep
 * the previous target's value.
 */
export const shotCam = (f: number, start: Cam, moves: Move[], view: [number, number] = [1920, 1080], bounds?: Box): CamPose => {
  const s: CamPose = {x: start.x ?? view[0] / 2, y: start.y ?? view[1] / 2, z: start.z ?? 1};
  let from = s;
  let to = s;
  let at = -Infinity;
  let dur = 0;
  let curve = curveOf('inOut');
  const poseAt = (t: number): CamPose => {
    const k = dur <= 0 ? 1 : curve(Math.max(0, Math.min(1, (t - at) / dur)));
    return {x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k};
  };
  for (const m of moves) {
    if (m.at > f) break;
    const now = poseAt(m.at);
    if (m.kind === 'hold') {
      from = now;
      to = now;
      dur = 0;
      at = m.at;
      continue;
    }
    from = now;
    to = {x: m.to.x ?? to.x, y: m.to.y ?? to.y, z: m.to.z ?? to.z};
    at = m.at;
    dur = m.kind === 'cut' ? 0 : m.dur;
    curve = curveOf(m.kind === 'cut' ? 'linear' : m.curve ?? 'inOut');
  }
  return clampToBounds(poseAt(f), view, bounds);
};

/** Where a world point lands on screen under a pose. */
export const toScreenAt = (p: CamPose, wx: number, wy: number, view: [number, number] = [1920, 1080]): [number, number] => [
  view[0] / 2 + (wx - p.x) * p.z,
  view[1] / 2 + (wy - p.y) * p.z,
];

/** A world box as it lands on screen under a pose. */
export const boxOnScreen = (p: CamPose, b: Box, view: [number, number] = [1920, 1080]): Box => {
  const [ax, ay] = toScreenAt(p, b[0], b[1], view);
  const [bx, by] = toScreenAt(p, b[2], b[3], view);
  return [ax, ay, bx, by];
};

export type FrameOpts = {
  /** Where the subject's center sits across the picture: on the left or right third line, or centered. */
  third?: 'left' | 'center' | 'right';
  /** The visible picture [x0, y0, x1, y1] (the frame minus a letterbox). Default: the whole view. */
  picture?: Box;
  /** Space above the subject as a share of the picture height. Default: a third of the free height. */
  headroom?: number;
  /** Overrides the size's fill (share of the picture height the subject takes). */
  fill?: number;
  view?: [number, number];
};

/**
 * The camera that frames a world `subject` box at a shot size: the subject fills SIZE_FILL of the
 * picture height (never more than 90 % of its width), its center on a third line (or centered), with
 * headroom above it. The subject box is what must stay whole on screen: for a medium shot of a
 * character, pass the box from the top of the head to the waist.
 */
export const frameOn = (subject: Box, size: ShotSize, o: FrameOpts = {}): CamPose => {
  const view = o.view ?? [1920, 1080];
  const pic = o.picture ?? [0, 0, view[0], view[1]];
  const pw = pic[2] - pic[0];
  const ph = pic[3] - pic[1];
  const sw = Math.max(1, subject[2] - subject[0]);
  const sh = Math.max(1, subject[3] - subject[1]);
  const fill = o.fill ?? SIZE_FILL[size];
  const z = Math.min((fill * ph) / sh, (0.9 * pw) / sw);
  const third = o.third ?? 'center';
  const sx = pic[0] + pw * (third === 'left' ? 1 / 3 : third === 'right' ? 2 / 3 : 1 / 2);
  const free = ph - sh * z;
  const head = o.headroom !== undefined ? o.headroom * ph : free / 3;
  const top = pic[1] + head;
  const cx = (subject[0] + subject[2]) / 2;
  // screen = view/2 + (world - cam) * z  =>  cam = world - (screen - view/2) / z
  return {z, x: cx - (sx - view[0] / 2) / z, y: subject[1] - (top - view[1] / 2) / z};
};

/**
 * The camera of a shot: the world drawn as children, filmed by `start` and `moves` (frames of this
 * component's timeline). `bounds` keeps the view inside the drawn world.
 */
export const ShotCam: React.FC<{start: Cam; moves: Move[]; bounds?: Box; children: React.ReactNode}> = ({start, moves, bounds, children}) => {
  const f = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const p = shotCam(f, start, moves, [width, height], bounds);
  return <g transform={`translate(${width / 2},${height / 2}) scale(${p.z}) translate(${-p.x},${-p.y})`}>{children}</g>;
};

/**
 * Marks an element for the framing check: `label` text must stay inside title-safe; `key` elements
 * (a character, the subject of the shot) must never be cut by the left, right or top edge of the
 * picture; `prop` (a bounded drawn object: a clock, a lamp, a picture frame, a window) must never be
 * cut by any edge while any of it shows; `set` text may leave the picture whole but is never shown
 * cut; `bleed` is scenery meant to run off the frame (a wall, a floor, a rug, a bed in a close-up):
 * the element itself is not judged, props and text inside it still are; `free` is not checked, nor
 * anything inside it (an entrance across the frame edge, a deliberate crop).
 */
export const Framed: React.FC<{role: 'label' | 'key' | 'prop' | 'set' | 'bleed' | 'free'; id?: string; children: React.ReactNode}> = ({role, id, children}) => (
  <g data-frame={role} data-frame-id={id}>
    {children}
  </g>
);

/**
 * The opacity of each shot of a sequence at frame `f`: shot i starts at `starts[i]` and dissolves in
 * over `dissolve` frames on top of shot i - 1, which stays fully drawn underneath until the dissolve
 * ends (no dip to black). 0 frames is a hard cut (the qa pops check fails a one-frame cut between
 * beats; 8 to 12 frames reads as a cut and passes). Shots that are not visible get 0.
 */
export const shotOpacities = (f: number, starts: number[], dissolve = 10): number[] => {
  const n = starts.length;
  const out = new Array(n).fill(0);
  let top = -1;
  for (let i = 0; i < n; i++) if (f >= starts[i]) top = i;
  if (top < 0) return out;
  const k = dissolve > 0 ? Math.max(0, Math.min(1, (f - starts[top]) / dissolve)) : 1;
  out[top] = top === 0 ? 1 : k;
  if (top > 0 && k < 1) out[top - 1] = 1;
  return out;
};

/**
 * Shots in sequence, film style: each `{at, C}` is a full-frame shot from frame `at` (this component's
 * timeline) to the next one, joined by a dissolve of `dissolve` frames. Only the visible shots are
 * drawn; each shot gets its own frame count from its start (`useCurrentFrame` inside it counts from 0).
 */
export const ShotSeq: React.FC<{shots: {at: number; C: React.FC<{f: number}>}[]; dissolve?: number}> = ({shots, dissolve = 10}) => {
  const f = useCurrentFrame();
  const o = shotOpacities(f, shots.map((s) => s.at), dissolve);
  return (
    <>
      {shots.map((s, i) =>
        o[i] > 0 ? (
          <g key={i} opacity={o[i] < 1 ? o[i] : undefined}>
            <s.C f={f - s.at} />
          </g>
        ) : null,
      )}
    </>
  );
};
