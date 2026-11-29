import React, {useContext} from 'react';
import {useCurrentFrame} from 'remotion';
import {C, STROKE} from '../theme';
import {T} from '../tokens';
import {CharacterBoil, RCircle, RCurve, RPoly, RRect} from './rough';
import {solveArm, solveLeg, V} from './contact';
import {idleFrame} from '../motion/isolate';
import {blinkAt, levelAt, mouthOpen, Mood, MOOD_EXPR} from '../motion/face';
import {ARM_BONES, ikArm, stableSide, trackRig, twoBone} from '../motion/ik';
import {RigPose, RigPt, RigReport, useRigTag} from './rig';

export type Expr =
  | 'happy' | 'curious' | 'surprised' | 'sleepy' | 'asleep' | 'worried'
  | 'scared' | 'grin' | 'neutral' | 'dazed' | 'smug' | 'yawn';
export type Arms = 'down' | 'wave' | 'point' | 'up' | 'shrug' | 'hips' | 'think' | 'reach' | 'hold';
export type Legs = 'stand' | 'walk' | 'run' | 'sit';
export type Hair = 'short' | 'bun' | 'bald' | 'curly' | 'long' | 'kid' | 'none';
/**
 * A custom hair shape, drawn in head units (head center at 0,0, radius 96) over the head:
 * `color` is the character's hairColor, `seed` its seed, `sway` the follow-through angle in degrees
 * (CharProps.hairSway). A theme uses it to give its mascot a look of its own.
 */
export type HairProps = {color: string; seed: string; sway: number};
export type HairFC = React.FC<HairProps>;

export type CharProps = {
  x?: number;
  y?: number;
  s?: number;
  flip?: boolean;
  expr?: Expr;
  arms?: Arms;
  legs?: Legs;
  hair?: Hair | HairFC;
  hairColor?: string;
  shirt?: string;
  pants?: string;
  /** Color of a front pocket on the shirt (a hoodie pocket); absent = no pocket. Not drawn on a lab coat. */
  pocket?: string;
  skin?: string;
  glasses?: boolean;
  labcoat?: boolean;
  headOnly?: boolean;
  /**
   * The idle bob (the whole body rises and falls `timing.bobAmp` units, default 1). Default on, but off when `hands` or `feet`
   * contact points are given, so the hands and feet stay on their targets. `bob={true}` keeps it with
   * contact points too (the targets then ride along with the body).
   */
  bob?: boolean;
  seed?: string;
  look?: number; // pupil x offset -1..1
  rotate?: number;
  /** For expr="yawn": how wide the yawn is, 0 (closed) to 1 (full gape). Animate it for a yawn that opens and closes. */
  yawn?: number;
  /**
   * Contact points (character units: feet at y=0, head at y=-300, before scale and flip).
   * `feet` = [back foot, front foot] soles, `hands` = [back hand, front hand] centers.
   * When set, the limbs are solved with two-bone IK so the foot or hand lands exactly on
   * the point (pedal, floor, handle) and override `legs` / `arms`. See src/draw/contact.ts.
   * With them the bob is off unless `bob` is set (see `bob`).
   */
  feet?: [V, V];
  hands?: [V, V];
  /**
   * Idle breathing for long holds: the chest swells and the shoulders and head lift a few pixels on a
   * slow ~3.5 s cycle. Off by default. `true` = normal depth, a number = depth multiplier (0.5 subtle,
   * 1.5 deep sigh). Arms with `hands` contact points stay put, so props held with IK keep their contact.
   */
  breathe?: boolean | number;
  /**
   * Secondary motion (all off by default). `hairSway`: a custom hair shape sways by this many degrees
   * (follow-through, driven by LiveMascot). `tilt`: head tilt in degrees. `armsFrom` + `armsK`: blend
   * the arm pose from `armsFrom` (k = 0) to `arms` (k = 1), so a pose change moves instead of snapping.
   */
  hairSway?: number;
  tilt?: number;
  armsFrom?: Arms;
  armsK?: number;
  /**
   * Colors of the face: `faceInk` for the pupils, eye outlines, lids, brows, mouth and glasses (default
   * the palette ink), `faceLight` for the eye whites and highlights (default the palette white). A theme
   * that draws light lines on a dark ground gives its mascot a pale head and a dark face this way.
   */
  faceInk?: string;
  faceLight?: string;
  /** 0..1, the stride of a walk (legs 'walk' or 'run'): 1 the full stride (default), 0 standing. LiveMascot
   *  eases it to 0 over a few frames when a walk ends, so the legs settle instead of snapping. */
  walkK?: number;
  /**
   * Opt-in face life (inkframe/motion face.ts). `speechLevels`: per-frame voice levels (index 0 = this
   * component's frame 0, from speech-levels.json via levelsFrom); the mouth opens with the voice and is
   * closed below 0.09. `mood`: a discrete mood that sets the expression when `expr` is not given, and
   * switches the blink to the natural 2.4 to 4.2 s schedule.
   */
  speechLevels?: readonly number[];
  mood?: Mood;
  /**
   * Opt-in rig integrity (inkframe/motion ik.ts): the arms keep fixed bones (two-bone IK to the pose's
   * hand, on the side of the pose's elbow), and dev assertions report a target out of reach, a joint
   * faster than half a bone per frame, an elbow flip and a head turn over 20 degrees or 7 per frame.
   * Off by default: the pose table draws as it always has.
   */
  ik?: boolean;
  /**
   * Things worn on the body (a tie, lapels, buttons, a watch chain), drawn in character units (feet at
   * y=0, head center at y=-300, before scale and flip) in front of the torso and the head. They move
   * with the body: the idle bob and the breathing swell of the torso about the hips. Not drawn with
   * `headOnly`. A theme Mascot passes its clothing here instead of drawing it in a group beside the
   * Character, which only gets the outer position and drifts against the torso.
   */
  bodyOverlay?: React.ReactNode;
  /**
   * Things worn on the head (a hat, a puffed face, a headband), drawn in head units (head center at 0,0,
   * radius 96, like a HairFC) in front of the face, inside the head: they tilt with it and move with the
   * breathing lift and the bob. Drawn with `headOnly` too.
   */
  headOverlay?: React.ReactNode;
};

const SW = STROKE;

const Eyes: React.FC<{expr: Expr; seed: string; look: number; blink: boolean; yawn: number; ink?: string; light?: string}> = ({expr, seed, look, blink, yawn, ink = C.ink, light = C.white}) => {
  const ex = 34;
  const ey = -8;
  if (expr === 'yawn' && yawn > 0.35) {
    // eyes squeezed shut, pulled up at the outer corners
    const q = Math.min(1, (yawn - 0.35) / 0.4) * 6;
    return (
      <>
        <RCurve pts={[[-ex - 20, ey - q], [-ex, ey + 4], [-ex + 18, ey + 2]]} seed={seed + 'yl'} sw={6} stroke={ink} />
        <RCurve pts={[[ex - 18, ey + 2], [ex, ey + 4], [ex + 20, ey - q]]} seed={seed + 'yr'} sw={6} stroke={ink} />
      </>
    );
  }
  const closed = expr === 'asleep' || blink;
  if (closed) {
    return (
      <>
        <RCurve pts={[[-ex - 18, ey], [-ex, ey + 9], [-ex + 18, ey]]} seed={seed + 'el'} sw={6} stroke={ink} />
        <RCurve pts={[[ex - 18, ey], [ex, ey + 9], [ex + 18, ey]]} seed={seed + 'er'} sw={6} stroke={ink} />
      </>
    );
  }
  const big = expr === 'surprised' || expr === 'scared';
  const rx = big ? 22 : 18;
  const ry = big ? 27 : 22;
  const pr = expr === 'scared' ? 6 : big ? 9 : 10;
  const px = look * 7;
  const lid = expr === 'sleepy' || expr === 'dazed' || expr === 'smug' || expr === 'yawn';
  return (
    <>
      {[-ex, ex].map((cx, i) => (
        <g key={i}>
          <RCircle cx={cx} cy={ey} r={rx} ry={ry} sw={5} seed={seed + 'e' + i} fill={light} stroke={ink} />
          <circle cx={cx + px} cy={ey + (lid ? 6 : 2)} r={pr} fill={ink} />
          <circle cx={cx + px + 3.5} cy={ey - 2 + (lid ? 6 : 0)} r={3} fill={light} />
          {lid && (
            <path
              d={`M${cx - rx - 3},${ey - ry - 3} L${cx + rx + 3},${ey - ry - 3} L${cx + rx + 3},${ey + (expr === 'dazed' ? 0 : -2)} Q${cx},${ey + 6} ${cx - rx - 3},${ey + (expr === 'dazed' ? 0 : -2)} Z`}
              fill={C.skin}
              stroke={ink}
              strokeWidth={5}
              strokeLinejoin="round"
            />
          )}
        </g>
      ))}
    </>
  );
};

const Brows: React.FC<{expr: Expr; seed: string; ink?: string}> = ({expr, seed, ink = C.ink}) => {
  const y = -48;
  const map: Partial<Record<Expr, [number, number, number, number]>> = {
    // [leftInnerDy, leftOuterDy, rightInnerDy, rightOuterDy]
    curious: [0, 0, -14, -6],
    surprised: [-14, -10, -14, -10],
    scared: [-16, -6, -16, -6],
    worried: [-10, 4, -10, 4],
    happy: [-4, -2, -4, -2],
    grin: [-4, -2, -4, -2],
    smug: [6, -2, 6, -2],
    yawn: [-12, -2, -12, -2],
  };
  const m = map[expr];
  if (!m) return null;
  return (
    <>
      <RCurve pts={[[-58, y + m[1]], [-20, y + m[0]]]} seed={seed + 'bl'} sw={6} stroke={ink} />
      <RCurve pts={[[20, y + m[2]], [58, y + m[3]]]} seed={seed + 'br'} sw={6} stroke={ink} />
    </>
  );
};

const Mouth: React.FC<{expr: Expr; seed: string; yawn: number; talk?: number; ink?: string}> = ({expr, seed, yawn, talk, ink = C.ink}) => {
  const y = 38;
  if (talk && talk > 0 && expr !== 'yawn' && expr !== 'asleep') {
    // speaking: an open mouth sized by the voice level
    return <RCircle cx={0} cy={y + 4} r={14 + 6 * talk} ry={3 + 15 * talk} fill={ink} stroke={ink} sw={4} seed={seed + 'talk'} amp={0.015} />;
  }
  switch (expr) {
    case 'yawn': {
      // a tall gaping oval with a tongue, sized by the yawn amount
      const o = Math.max(0, Math.min(1, yawn));
      const rx = 12 + 18 * o;
      const ry = 7 + 31 * o;
      const cy = y - 2 + 8 * o;
      return (
        <g>
          <RCircle cx={0} cy={cy} r={rx} ry={ry} fill={ink} stroke={ink} sw={4} seed={seed + 'ym'} amp={0.015} />
          {o > 0.3 && <ellipse cx={0} cy={cy + ry * 0.55} rx={rx * 0.6} ry={ry * 0.28} fill={C.red} />}
        </g>
      );
    }
    case 'happy':
      return <RCurve pts={[[-24, y - 4], [0, y + 12], [24, y - 4]]} seed={seed + 'm'} sw={6} stroke={ink} />;
    case 'grin':
      return <RPoly pts={[[-30, y - 6], [30, y - 6], [0, y + 24]]} fill={C.red} stroke={ink} seed={seed + 'm'} sw={5} amp={1.5} />;
    case 'surprised':
      return <RCircle cx={0} cy={y + 4} r={13} ry={16} fill={ink} stroke={ink} sw={4} seed={seed + 'm'} />;
    case 'scared':
      return <RCurve pts={[[-24, y + 6], [-12, y - 2], [0, y + 6], [12, y - 2], [24, y + 6]]} seed={seed + 'm'} sw={6} stroke={ink} />;
    case 'worried':
      return <RCurve pts={[[-20, y + 8], [0, y - 2], [20, y + 8]]} seed={seed + 'm'} sw={6} stroke={ink} />;
    case 'asleep':
      return <RCircle cx={4} cy={y + 2} r={7} ry={8} fill={ink} stroke={ink} sw={3} seed={seed + 'm'} />;
    case 'sleepy':
    case 'dazed':
      return <RCurve pts={[[-14, y + 2], [14, y + 4]]} seed={seed + 'm'} sw={6} stroke={ink} />;
    case 'curious':
      return <RCurve pts={[[-10, y + 4], [8, y], [20, y - 6]]} seed={seed + 'm'} sw={6} stroke={ink} />;
    case 'smug':
      return <RCurve pts={[[-20, y + 2], [6, y + 6], [24, y - 8]]} seed={seed + 'm'} sw={6} stroke={ink} />;
    default:
      return <RCurve pts={[[-16, y + 2], [16, y + 2]]} seed={seed + 'm'} sw={6} stroke={ink} />;
  }
};

const HairShape: React.FC<{hair: Hair; color: string; seed: string}> = ({hair, color, seed}) => {
  switch (hair) {
    case 'short':
      return <path d="M-92,-20 C-100,-90 -40,-118 10,-112 C70,-108 100,-70 92,-20 C70,-60 30,-70 -10,-66 C-50,-64 -80,-50 -92,-20Z" fill={color} stroke={C.ink} strokeWidth={SW} strokeLinejoin="round" />;
    case 'bun':
      return (
        <>
          <RCircle cx={0} cy={-112} r={32} fill={color} seed={seed + 'bun'} />
          <path d="M-94,-10 C-104,-90 -40,-112 0,-110 C50,-110 104,-80 94,-10 C80,-56 40,-74 0,-72 C-40,-72 -80,-56 -94,-10Z" fill={color} stroke={C.ink} strokeWidth={SW} strokeLinejoin="round" />
        </>
      );
    case 'curly':
      return (
        <>
          {[-70, -38, -4, 30, 64].map((cx, i) => (
            <RCircle key={i} cx={cx} cy={-86 + Math.abs(cx) * 0.25} r={30} fill={color} seed={seed + 'cu' + i} />
          ))}
        </>
      );
    case 'long':
      return <path d="M-96,40 C-112,-80 -50,-114 0,-112 C60,-112 112,-80 96,40 L80,40 C84,-30 50,-66 0,-66 C-50,-66 -84,-30 -80,40Z" fill={color} stroke={C.ink} strokeWidth={SW} strokeLinejoin="round" />;
    case 'kid':
      return <path d="M-90,-30 C-90,-96 -30,-114 10,-110 C60,-106 96,-70 90,-30 L70,-56 L50,-40 L30,-62 L6,-44 L-16,-64 L-40,-42 L-62,-60Z" fill={color} stroke={C.ink} strokeWidth={SW} strokeLinejoin="round" />;
    default:
      return null;
  }
};

export const Head: React.FC<{
  expr: Expr; hair: Hair | HairFC; hairColor: string; skin: string; glasses?: boolean; seed: string; look: number; yawn?: number; hairSway?: number; tilt?: number;
  /** Mouth opening 0..1 while speaking (opt-in). */
  talk?: number;
  /** Blink on the natural 2.4 to 4.2 s schedule instead of the fixed one (opt-in). */
  naturalBlink?: boolean;
  /** Colors of the face (CharProps.faceInk, faceLight). */
  faceInk?: string;
  faceLight?: string;
  /** Drawn last, in head units, inside the tilt (CharProps.headOverlay). */
  overlay?: React.ReactNode;
}> = ({expr, hair, hairColor, skin, glasses, seed, look, yawn = 1, hairSway = 0, tilt = 0, talk, naturalBlink, faceInk = C.ink, faceLight = C.white, overlay}) => {
  const frame = useCurrentFrame();
  // natural blink: every ~3.7s for 4 frames, offset by seed
  const off = (seed.length * 37) % 97;
  const blink = (naturalBlink ? blinkAt(seed, idleFrame(frame)) : (idleFrame(frame) + off) % 111 < 4) && expr !== 'asleep';
  const CustomHair = typeof hair === 'function' ? hair : null;
  return (
    <g transform={tilt ? `rotate(${tilt},0,80)` : undefined}>
      {hair === 'long' && <HairShape hair={hair} color={hairColor} seed={seed} />}
      <RCircle cx={0} cy={0} r={96} fill={skin} seed={seed + 'head'} amp={0.02} />
      {CustomHair ? <CustomHair color={hairColor} seed={seed} sway={hairSway} /> : hair !== 'long' && <HairShape hair={hair as Hair} color={hairColor} seed={seed} />}
      {expr !== 'asleep' && (
        <>
          <ellipse cx={-62} cy={26} rx={15} ry={9} fill={C.pink} opacity={0.75} />
          <ellipse cx={62} cy={26} rx={15} ry={9} fill={C.pink} opacity={0.75} />
        </>
      )}
      <Eyes expr={expr} seed={seed} look={look} blink={blink && expr !== 'yawn'} yawn={yawn} ink={faceInk} light={faceLight} />
      <Brows expr={expr} seed={seed} ink={faceInk} />
      <Mouth expr={expr} seed={seed} yawn={yawn} talk={talk} ink={faceInk} />
      {glasses && (
        <g fill="none" stroke={faceInk} strokeWidth={5}>
          <circle cx={-34} cy={-8} r={28} />
          <circle cx={34} cy={-8} r={28} />
          <line x1={-6} y1={-10} x2={6} y2={-10} />
        </g>
      )}
      {overlay}
    </g>
  );
};

// Arm endpoints relative to shoulder, by pose: [elbow, hand]
export type Seg = [[number, number], [number, number]];
/** Arm endpoints of a pose, relative to the shoulder: [elbow, hand] (exported for the rig assertions). */
export const armPose = (arms: Arms, side: -1 | 1, _t: number): Seg => {
  // wave and up hold still while posed; a continuous wiggle read as fidgeting.
  switch (arms) {
    case 'wave':
      return side === 1 ? [[40, -50], [70, -120]] : [[-14, 60], [-20, 120]];
    case 'point':
      return side === 1 ? [[60, 0], [130, -16]] : [[-14, 60], [-20, 120]];
    case 'up':
      return [[side * 50, -60], [side * 80, -130]];
    case 'shrug':
      return [[side * 60, 20], [side * 100, -30]];
    case 'hips':
      return [[side * 60, 40], [side * 20, 90]];
    case 'think':
      return side === 1 ? [[50, 60], [10, -10]] : [[-14, 60], [-20, 120]];
    case 'reach':
      return [[side * 50 + 30, 10], [side * 30 + 110, 0]];
    case 'hold':
      return [[side * 40, 60], [side * 20 + 0, 70]];
    default:
      return [[side * 14, 60], [side * 20, 120]];
  }
};

/** Shoulder height and hip of the body (character units). */
const SHOULDER_Y = -190;
const HIP = -70;

/**
 * The body motion of a Character on `frame` (the frame its useCurrentFrame() returns): the bob, the
 * breathing (inhale, lift, the torso transform), the head tilt and the arms as drawn (pose blend, walk
 * swing, `ik`, `hands` targets and the breathing lift applied). Pure: Character draws from it, and
 * anything that must follow the body (LiveMascot `over`, a test) reads the same numbers. `track` runs
 * the `ik` dev assertions (Character only, once per frame).
 */
export const rigPose = (p: CharProps, frame: number, track = false): RigPose => {
  const {arms = 'down', legs = 'stand', seed = 'ch', hands, feet, breathe, tilt = 0, armsFrom, armsK = 1, ik, walkK = 1} = p;
  const bob = p.bob ?? !(hands || feet);
  const idle = idleFrame(frame);
  const timing = T.timing as {bobAmp?: number; bobPeriodFrames?: number; breathFrames?: number};
  const bobAmp = typeof timing.bobAmp === 'number' ? timing.bobAmp : 1;
  const bobPeriod = typeof timing.bobPeriodFrames === 'number' && timing.bobPeriodFrames > 0 ? timing.bobPeriodFrames : 56;
  const breathFrames = typeof timing.breathFrames === 'number' && timing.breathFrames > 0 ? timing.breathFrames : 105;
  const by = bob ? Math.sin((idle / bobPeriod) * Math.PI * 2 + seed.length) * bobAmp : 0;
  // idle breathing: 0..1 inhale phase, breathFrames per breath (theme token timing.breathFrames)
  const bAmp = breathe === true ? 1 : typeof breathe === 'number' ? breathe : 0;
  const inhale = bAmp ? (1 - Math.cos((idle / breathFrames) * Math.PI * 2 + seed.length)) / 2 : 0;
  const lift = -3.2 * bAmp * inhale;
  const walking = legs === 'walk' || legs === 'run';
  const sp = legs === 'run' ? 0.5 : 0.28;
  const sw = walking ? Math.sin(frame * sp) * walkK : 0;
  const armSw = walking ? sw * 0.5 : 0;
  // breathing swells the torso up from the hips (at full inhale the shoulders rise about as far as the head lift)
  const breath = bAmp ? `translate(0,${HIP}) scale(${1 + 0.012 * bAmp * inhale},${1 + 0.026 * bAmp * inhale}) translate(0,${-HIP})` : undefined;
  const arm = (side: -1 | 1): RigPt[] => {
    let [e, h] = armPose(arms, side, idle);
    if (armsFrom && armsFrom !== arms && armsK < 1) {
      // blend from the previous pose: a pose change moves instead of snapping
      const [e0, h0] = armPose(armsFrom, side, idle);
      const k = Math.max(0, Math.min(1, armsK));
      const mix = (a: [number, number], b: [number, number]): [number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      e = mix(e0, e);
      h = mix(h0, h);
    }
    const sx = side * 50;
    const rot = (pt: [number, number]): [number, number] => [pt[0] + armSw * side * 30 * (pt[1] / 120), pt[1]];
    const E = rot(e);
    const H = rot(h);
    let pts: RigPt[] = [[sx, SHOULDER_Y + 20], [sx + E[0], SHOULDER_Y + 20 + E[1] * 0.5 + 10], [sx + H[0], SHOULDER_Y + 20 + H[1]]];
    if (hands) {
      const A = solveArm(side, hands[side < 0 ? 0 : 1]);
      pts = [A.root, A.joint, A.end];
    } else if (ik) {
      // the same solve as ikArm; the dev assertions (reach, speed, flip, head turn) only when tracking
      const r = track
        ? ikArm(pts[0], pts[1], pts[2], undefined, frame)
        : twoBone(pts[0], pts[2], ARM_BONES[0], ARM_BONES[1], stableSide(pts[0], pts[2], ARM_BONES[0], ARM_BONES[1], pts[1]));
      if (track) trackRig(`${seed}:${side}`, frame, pts[0], r, tilt);
      pts = [pts[0], r.elbow, r.hand];
    }
    if (lift && !hands) pts = pts.map(([px, py]) => [px, py + lift] as RigPt);
    return pts;
  };
  const back = arm(-1);
  const front = arm(1);
  return {bob: by, depth: bAmp, inhale, lift, breath, tilt, arms: [back, front], hands: [back[2], front[2]]};
};

export const Character: React.FC<CharProps> = (props) => {
  const {
    x = 0, y = 0, s = 1, flip = false, expr: exprProp, mood, speechLevels, legs = 'stand', hair = 'short',
    hairColor = C.hairBrown, shirt = C.mustard, pants = C.navy, pocket, skin = C.skin, glasses, labcoat, headOnly,
    seed = 'ch', look = 0, rotate = 0, yawn = 1, feet, hairSway = 0, tilt = 0, faceInk, faceLight, walkK = 1, bodyOverlay, headOverlay,
  } = props;
  const frame = useCurrentFrame();
  const report = useContext(RigReport);
  const tag = useRigTag();
  const expr: Expr = exprProp ?? (mood ? MOOD_EXPR[mood] : 'happy');
  const talk = speechLevels ? mouthOpen(levelAt(speechLevels, frame)) : undefined;
  const naturalBlink = mood !== undefined;
  const pose = rigPose(props, frame, !headOnly);
  report?.({pose, x, y, s, flip, rotate});
  const {bob: by, lift, breath} = pose;
  const walking = legs === 'walk' || legs === 'run';
  const sp = legs === 'run' ? 0.5 : 0.28;
  const sw = walking ? Math.sin(frame * sp) * walkK : 0;
  const tr = `translate(${x},${y}) scale(${flip ? -s : s},${s}) rotate(${rotate})`;
  // the rig check's markers (RigTag on): which group is which; off, no attribute is added
  const rig = (name: string) => (tag ? {'data-rig': name} : {});
  const head = (
    <Head expr={expr} hair={hair} hairColor={hairColor} skin={skin} glasses={glasses} seed={seed} look={look} yawn={yawn} hairSway={hairSway} tilt={tilt} talk={talk} naturalBlink={naturalBlink} faceInk={faceInk} faceLight={faceLight} overlay={headOverlay} />
  );

  if (headOnly) {
    return (
      <CharacterBoil>
        <g transform={tr} {...rig('character')}>
          <g transform={`translate(0,${by})`} {...rig('bob')}>
            {tag ? <g data-rig="head">{head}</g> : head}
          </g>
        </g>
      </CharacterBoil>
    );
  }

  // Coordinates: feet at y=0, head center at y=-300.
  const shoulderY = SHOULDER_Y;
  const hip = HIP;
  const legLen = 70;
  const legPts = (side: -1 | 1): [number, number][] => {
    if (feet) {
      const L = solveLeg(side, feet[side < 0 ? 0 : 1]);
      return [L.root, L.joint, L.end];
    }
    if (legs === 'sit') return [[side * 26, hip], [side * 26 + 60, hip + 4], [side * 26 + 64, hip + 66]];
    const a = walking ? sw * side * 0.6 : 0;
    const kx = side * 24 + Math.sin(a) * 30;
    const fx = side * 26 + Math.sin(a) * 60;
    const fy = hip + legLen + (walking ? -Math.max(0, Math.cos(a + Math.PI / 2 * side)) * 12 : 0);
    return [[side * 24, hip], [kx, hip + legLen * 0.5], [fx, fy]];
  };
  const coat = labcoat ? C.white : shirt;

  return (
    <CharacterBoil>
    <g transform={tr} {...rig('character')}>
      <g transform={`translate(0,${by})`} {...rig('bob')}>
        {/* legs */}
        {([-1, 1] as const).map((side) => {
          const pts = legPts(side);
          const f = pts[pts.length - 1];
          return (
            <g key={side}>
              <RCurve pts={pts} stroke={C.ink} sw={30} seed={seed + 'lego' + side} amp={1} />
              <RCurve pts={pts} stroke={pants} sw={18} seed={seed + 'leg' + side} amp={1} />
              {feet ? (
                // contact mode: sole centered on the target, toes forward
                <RCircle cx={f[0] + 8} cy={f[1]} r={22} ry={13} fill={C.ink} sw={4} seed={seed + 'foot' + side} />
              ) : (
                <RCircle cx={f[0] + side * 10} cy={f[1] - 2} r={22} ry={13} fill={C.ink} sw={4} seed={seed + 'foot' + side} />
              )}
            </g>
          );
        })}
        {/* arms behind body */}
        {([-1, 1] as const).map((side) => {
          const pts = pose.arms[side < 0 ? 0 : 1];
          return (
            <g key={side} {...rig('arm')}>
              <RCurve pts={pts} stroke={C.ink} sw={30} seed={seed + 'armo' + side} amp={1} />
              <RCurve pts={pts} stroke={coat} sw={18} seed={seed + 'arm' + side} amp={1} />
              <RCircle cx={pts[2][0]} cy={pts[2][1]} r={17} fill={skin} sw={5} seed={seed + 'hand' + side} />
            </g>
          );
        })}
        {/* torso (breathing scales it up from the hips) */}
        <g transform={breath} {...rig('torso')}>
        <RPoly
          pts={[[-56, shoulderY], [56, shoulderY], [72, hip + 6], [-72, hip + 6]]}
          fill={coat}
          seed={seed + 'torso'}
          amp={2}
        />
        {labcoat && <RPoly pts={[[-14, shoulderY + 2], [0, shoulderY + 40], [14, shoulderY + 2]]} fill={shirt} seed={seed + 'tie'} sw={5} />}
        {!labcoat && pocket && (
          // hoodie pocket
          <RPoly pts={[[-34, hip - 50], [34, hip - 50], [42, hip - 8], [-42, hip - 8]]} fill={pocket} seed={seed + 'pocket'} sw={5} amp={1.5} />
        )}
        </g>
        <g transform={`translate(0,${-300 + lift})`} {...rig('head')}>
          {head}
        </g>
        {/* clothing worn on the body, in front of the torso and the head, with the torso's breathing */}
        {bodyOverlay != null && <g transform={breath} {...rig('body-overlay')}>{bodyOverlay}</g>}
      </g>
    </g>
    </CharacterBoil>
  );
};
