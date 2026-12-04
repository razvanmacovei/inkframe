// The stage system: how elements enter, hold focus and leave, and where they sit. Reusable and
// video-agnostic.
//
//   Show      every element ENTERS with a preset (pop, rise, drop, slideL, slideR, grow, fade, swing)
//             and EXITS with a preset (fade, shrink, sink, up, slideL, slideR) at the end of its beat.
//             The engine extends every beat by `beatTail` frames, so the exit plays while the next
//             beat enters: nothing pops in, nothing is cut.
//   Title, Tag, Note
//             the big word, the red pill and the handwritten label as Show elements, placed in the
//             title zone by default.
//   Focus, Dim
//             one focus at a time: a timeline of keys; every Dim whose key is not the active one fades
//             to `dimOpacity` and shrinks a little.
//   Z, zone() the layout grid with safe areas (theme tokens "layout"): title, mascot, diagram,
//             mascotR, diagramL, center, safe. `Fit` scales a drawing into a zone box.
//   LiveMascot
//             the theme's mascot, calm by default: a small idle bob and breath, blinks, and a little
//             hair follow-through. Walks, squash, anticipation and hair kicks run only when a key
//             changes pose or position (x, y, arms, legs, walk, jump), not on expression or look
//             alone. Moves with anticipation, or a walk for long ones. In a beat with a storyboard
//             (useStoryboard) it starts from the planned expression, pose and position of its
//             character unless the shot says otherwise.
//   Stage     the scene-level layer (SceneDef.stage) that persists across beats: the mascot lives
//             there, so a new beat changes what it does instead of cutting it away and back.
//
// Frames are relative to the component's Sequence: inside a shot, 0 is the start of the beat; inside a
// SceneDef.stage, 0 is the start of the scene and `b(i, off)` converts "beat i, frame off" to it.
import React, {createContext, useContext} from 'react';
import {Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {C, FONT_HAND, FONT_MARKER} from '../theme';
import {T} from '../tokens';
import {Mascot} from '../slots';
import {Arms, CharProps, Character, Expr, Legs, rigPose} from './Character';
import {RigPt, RigReport, RigSeen, rigHead, rigToScreen} from './rig';
import {RRect} from './rough';
import {fitPill} from './text';
import {springAt} from './anim';
import {backOut, cubicIn, cubicOut} from '../motion/curves';
import {Act, MotionDecl, idleFrame} from '../motion/isolate';
import {castOf, positionX, type Storyboard} from '../storyboard';

const EX = T.enterExit;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

// ------------------------------------------------------------------ beat context
/**
 * Provided by Video.tsx around every shot: `d` is the beat's nominal length (frames until the next
 * beat starts) and `tail` the extra frames the beat keeps playing under the next one. Show uses `d`
 * as its default exit time. Outside a video (a proof still, a thumbnail) the context is {d: Infinity}.
 */
export const BeatCtx = createContext<{d: number; tail: number}>({d: Infinity, tail: 0});
export const useBeatLen = () => useContext(BeatCtx).d;

// ------------------------------------------------------------------ storyboard context
/**
 * Provided by Video.tsx next to BeatCtx: the beat's storyboard from script.json (normalized, null when
 * the beat has none), whether the video is a Short, and `filmed`, true when the composition already
 * films the storyboard camera at the scene camera (a scene that drifts), so StoryboardCam stays out of
 * it. `scene` holds every beat's storyboard of the scene (for a SceneDef.stage, outside any beat).
 * Outside a video: no storyboard.
 */
export type StoryboardState = {board: Storyboard | null; scene: (Storyboard | null)[]; short: boolean; filmed: boolean};
export const StoryboardCtx = createContext<StoryboardState>({board: null, scene: [], short: false, filmed: false});
/** The storyboard of the beat being drawn (docs/storyboard.md), or null. */
export const useStoryboard = (): Storyboard | null => useContext(StoryboardCtx).board;
/** Every beat's storyboard of the scene being drawn (null where a beat has none), for a scene layer. */
export const useSceneStoryboards = (): (Storyboard | null)[] => useContext(StoryboardCtx).scene;

// ------------------------------------------------------------------ layout grid
export type Box = {x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; w: number; h: number};
const box = (b: number[]): Box => ({x0: b[0], y0: b[1], x1: b[2], y1: b[3], cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1]});
export type ZoneName = 'safe' | 'title' | 'mascot' | 'diagram' | 'mascotR' | 'diagramL' | 'center';
const mk = (o: Record<string, number[]>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== '_doc').map(([k, v]) => [k, box(v)])) as Record<ZoneName, Box>;
/** The layout grid of a long video (1920x1080). The mascot's feet sit on Z.mascot.y1 (the ground line, y 900). */
export const Z = mk(T.layout.long as unknown as Record<string, number[]>);
/** The layout grid of a Short (1080x1920). */
export const ZS = mk(T.layout.short as unknown as Record<string, number[]>);
export const zone = (name: ZoneName, short = false): Box => (short ? ZS : Z)[name];

/** Scale a drawing of size w x h (drawn around 0,0 at its center) to fit inside a zone box. */
export const Fit: React.FC<{z: Box; w: number; h: number; pad?: number; children: React.ReactNode}> = ({z, w, h, pad = 0, children}) => {
  const k = Math.min((z.w - pad * 2) / w, (z.h - pad * 2) / h, 1);
  return <g transform={`translate(${z.cx},${z.cy}) scale(${k})`}>{children}</g>;
};

// ------------------------------------------------------------------ enter and exit presets
export type Enter = 'pop' | 'rise' | 'drop' | 'slideL' | 'slideR' | 'grow' | 'fade' | 'swing';
export type Exit = 'fade' | 'shrink' | 'sink' | 'up' | 'slideL' | 'slideR' | 'none';
type Pose = {dx: number; dy: number; sx: number; sy: number; rot: number; o: number};
const REST: Pose = {dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, o: 1};

/** The pose of an entering element, t = frames since its enter started. */
export const enterPose = (kind: Enter, t: number, fps: number, dur = EX.enterFrames): Pose => {
  if (t >= dur * 2.5) return REST;
  // the theme's enter springs (tokens motion.spring.presets enterPop, enterGrow, ...)
  const sp = (preset: string) => springAt(t, fps, preset);
  const o = clamp01(t / 6);
  switch (kind) {
    case 'pop': {
      const k = sp('enterPop');
      return {...REST, sx: k, sy: k, o};
    }
    case 'grow': {
      // stretch up from the base, then settle: anchor at the element's bottom (pass y = its base)
      const k = sp('enterGrow');
      return {...REST, sx: 0.6 + 0.4 * k, sy: k, o};
    }
    case 'rise': {
      const k = sp('enterRise');
      return {...REST, dy: 70 * (1 - k), o: clamp01(t / 6)};
    }
    case 'slideL':
    case 'slideR': {
      const k = sp('enterSlide');
      const s = kind === 'slideL' ? -1 : 1;
      return {...REST, dx: s * 340 * (1 - k), o: clamp01(t / 5), rot: s * 4 * (1 - k)};
    }
    case 'swing': {
      const k = sp('enterSwing');
      return {...REST, rot: -18 * (1 - k), sx: 0.85 + 0.15 * k, sy: 0.85 + 0.15 * k, o};
    }
    case 'drop': {
      // gravity from 260 px above, a squash on contact, one small bounce
      const fall = Math.max(6, Math.round(dur * 0.7));
      if (t < fall) {
        const u = Easing.in(Easing.quad)(t / fall);
        return {...REST, dy: -260 * (1 - u), o: clamp01(t / 3), sx: 0.94, sy: 1.08};
      }
      const u = t - fall;
      const bounce = u < 10 ? -26 * Math.sin((u / 10) * Math.PI) : 0;
      const sq = u < 5 ? T.timing.squashAmp * (1 - u / 5) : 0;
      return {...REST, dy: bounce, sx: 1 + sq, sy: 1 - sq};
    }
    case 'fade':
    default:
      return {...REST, o: Easing.out(Easing.cubic)(clamp01(t / dur))};
  }
};

/**
 * The pose of an exiting element, t = frames since its exit started (0..dur). Exits ease in and out, and
 * the fade runs over the whole exit, so the change is spread evenly: nothing blinks out in its last frame
 * (an ease-in-only exit does most of its change in the final two frames, which reads as a cut).
 */
export const exitPose = (kind: Exit, t: number, dur = EX.exitFrames): Pose => {
  if (kind === 'none' || t <= 0) return REST;
  const u = clamp01(t / dur);
  const e = Easing.inOut(Easing.quad)(u);
  const o = 1 - Easing.inOut(Easing.sin)(u);
  switch (kind) {
    case 'shrink': {
      // shrinks to 70 % while fading out (no anticipation bump: on a big element it reads as a jump)
      const k = 1 - 0.3 * e;
      return {...REST, sx: k, sy: k, o};
    }
    case 'sink':
      return {...REST, dy: 60 * e, o};
    case 'up':
      return {...REST, dy: -70 * e, o};
    case 'slideL':
    case 'slideR': {
      const sgn = kind === 'slideL' ? -1 : 1;
      return {...REST, dx: sgn * 360 * e, o};
    }
    case 'fade':
    default:
      return {...REST, sx: 1 - 0.05 * e, sy: 1 - 0.05 * e, o};
  }
};

/**
 * A decisive entrance: the travel takes exactly `n` frames on one curve (back out for pop, grow and
 * swing; cubic out for the others; a cubic-in fall for drop), then the element rests. Used by Show when
 * `inS` is given. Entrances of 0.11 to 0.28 s read as decisive (kit/motion/README.md).
 */
export const decisiveEnterPose = (kind: Enter, t: number, n: number): Pose => {
  const q = clamp01(t / Math.max(1, n));
  const o = clamp01(t / Math.max(1, n * 0.5));
  const k = backOut(1.7)(q);
  const c = cubicOut(q);
  switch (kind) {
    case 'pop':
      return {...REST, sx: k, sy: k, o};
    case 'grow':
      return {...REST, sx: 0.6 + 0.4 * k, sy: k, o};
    case 'swing':
      return {...REST, rot: -18 * (1 - k), sx: 0.85 + 0.15 * k, sy: 0.85 + 0.15 * k, o};
    case 'rise':
      return {...REST, dy: 70 * (1 - c), o};
    case 'slideL':
    case 'slideR': {
      const sgn = kind === 'slideL' ? -1 : 1;
      return {...REST, dx: sgn * 340 * (1 - c), rot: sgn * 4 * (1 - c), o};
    }
    case 'drop': {
      if (t < n) return {...REST, dy: -260 * (1 - cubicIn(q)), o: clamp01(t / 3), sx: 0.94, sy: 1.08};
      const u = t - n;
      const sq = u < 4 ? T.timing.squashAmp * (1 - u / 4) : 0;
      return {...REST, sx: 1 + sq, sy: 1 - sq};
    }
    case 'fade':
    default:
      return {...REST, o: c};
  }
};

/** A decisive exit over `n` frames: geometry on cubic in (leaves fast), opacity linear so it never blinks out. */
export const decisiveExitPose = (kind: Exit, t: number, n: number): Pose => {
  if (kind === 'none' || t <= 0) return REST;
  const u = clamp01(t / Math.max(1, n));
  const e = cubicIn(u);
  const o = 1 - u;
  switch (kind) {
    case 'shrink': {
      const k = 1 - 0.3 * e;
      return {...REST, sx: k, sy: k, o};
    }
    case 'sink':
      return {...REST, dy: 60 * e, o};
    case 'up':
      return {...REST, dy: -70 * e, o};
    case 'slideL':
    case 'slideR':
      return {...REST, dx: (kind === 'slideL' ? -1 : 1) * 360 * e, o};
    case 'fade':
    default:
      return {...REST, sx: 1 - 0.05 * e, sy: 1 - 0.05 * e, o};
  }
};

const poseTransform = (p: Pose, x: number, y: number) =>
  `translate(${x + p.dx},${y + p.dy}) rotate(${p.rot}) scale(${p.sx},${p.sy}) translate(${-x},${-y})`;

/**
 * The universal wrapper. Enters at `at` with the `in` preset around the anchor (x, y), exits at
 * `out` (default: the end of the beat, from BeatCtx) with the `exit` preset. Before `at` and after the
 * exit it draws nothing. `at` may be negative to be settled on frame 0 (a Short's opening).
 * `out={false}` keeps it until its Sequence ends (only for layers that end under a chapter card).
 * Decisive durations: `inS` (seconds) makes the entrance travel exactly that long on one curve, `outS`
 * makes the exit a cubic-in of that length (decisiveEnterPose, decisiveExitPose). Without them the
 * spring presets play as before. `motion` declares the element a principal-motion layer (inkframe/motion).
 */
export const Show: React.FC<{
  x?: number; y?: number; at?: number; out?: number | false; in?: Enter; exit?: Exit; inDur?: number; outDur?: number; inS?: number; outS?: number;
  motion?: MotionDecl; children: React.ReactNode;
}> = ({x = 960, y = 540, at = EX.defaultAt, out, in: inKind = 'pop', exit, inDur = EX.enterFrames, outDur = EX.exitFrames, inS, outS, motion, children}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const beat = useContext(BeatCtx).d;
  const outAt = out === false ? Infinity : out ?? beat;
  const exitKind: Exit = exit ?? (inKind === 'pop' || inKind === 'grow' || inKind === 'swing' ? 'shrink' : inKind === 'rise' ? 'up' : inKind === 'drop' ? 'sink' : 'fade');
  const exitLen = outS !== undefined ? Math.max(1, Math.round(outS * fps)) : outDur;
  if (f < at) return null;
  if (f >= outAt + exitLen) return null;
  const pin = inS !== undefined ? decisiveEnterPose(inKind, f - at, Math.max(1, Math.round(inS * fps))) : enterPose(inKind, f - at, fps, inDur);
  const pout = outS !== undefined ? decisiveExitPose(exitKind, f - outAt, exitLen) : exitPose(exitKind, f - outAt, outDur);
  const p: Pose = {dx: pin.dx + pout.dx, dy: pin.dy + pout.dy, sx: pin.sx * pout.sx, sy: pin.sy * pout.sy, rot: pin.rot + pout.rot, o: pin.o * pout.o};
  if (p.o <= 0.002 || p.sx <= 0.002 || p.sy <= 0.002) return null;
  const body = (
    <g transform={poseTransform(p, x, y)} opacity={p.o < 0.999 ? p.o : undefined}>
      {children}
    </g>
  );
  return motion ? <Act motion={motion}>{body}</Act> : body;
};

// ------------------------------------------------------------------ text as Show elements
/** Big marker word. Defaults to the title zone; yellow for the key word, white otherwise. */
export const Title: React.FC<{
  text: string; x?: number; y?: number; size?: number; color?: string; rot?: number; at?: number; out?: number | false; in?: Enter; exit?: Exit; anchor?: 'middle' | 'start' | 'end';
}> = ({text, x = Z.title.cx, y = Z.title.cy, size = T.type.word, color = C.white, rot = -3, at, out, in: inKind = 'pop', exit, anchor = 'middle'}) => (
  <Show x={x} y={y} at={at} out={out} in={inKind} exit={exit}>
    <g transform={`translate(${x},${y}) rotate(${rot})`} data-frame="label">
      <text x={0} y={size * 0.35} textAnchor={anchor} fontFamily={FONT_MARKER} fontSize={size} fill={color} stroke={C.ink}
        strokeWidth={size * T.type.wordStrokeRatio} strokeLinejoin="round" paintOrder="stroke" style={{letterSpacing: 2}}>
        {text}
      </text>
    </g>
  </Show>
);

/** Red pill label: sized from the glyph metrics like Pill, entering and exiting with Show. */
export const Tag: React.FC<{
  text: string; x?: number; y?: number; size?: number; color?: string; textColor?: string; rot?: number; maxW?: number; at?: number; out?: number | false; in?: Enter; exit?: Exit;
}> = ({text, x = Z.title.cx, y = Z.title.y1 - 40, size = T.type.pill, color = C.red, textColor = C.white, rot = -2, maxW, at, out, in: inKind = 'swing', exit}) => {
  const L = fitPill(text, size, 'pill', maxW);
  return (
    <Show x={x} y={y} at={at} out={out} in={inKind} exit={exit}>
      <g transform={`translate(${x},${y}) rotate(${rot})`} data-frame="label">
        <RRect x={-L.w / 2} y={-L.h / 2} w={L.w} h={L.h} r={L.r} fill={color} sw={7} seed={'pill' + text} />
        {L.lines.map((l, i) => (
          <text key={i} x={l.x} y={l.y} textAnchor="start" fontFamily={FONT_MARKER} fontSize={L.size} fill={textColor}>
            {l.text}
          </text>
        ))}
      </g>
    </Show>
  );
};

/** Handwritten label (the theme's hand font) that rises in and fades out. */
export const Note: React.FC<{text: string; x: number; y: number; size?: number; color?: string; at?: number; out?: number | false; anchor?: 'middle' | 'start' | 'end'; rot?: number}> = ({
  text, x, y, size = T.type.label, color = C.ink, at, out, anchor = 'middle', rot = 0,
}) => (
  <Show x={x} y={y} at={at} out={out} in="rise" exit="fade">
    <text data-frame="label" x={x} y={y} textAnchor={anchor} fontFamily={FONT_HAND} fontSize={size} fill={color} transform={rot ? `rotate(${rot},${x},${y})` : undefined}>
      {text}
    </text>
  </Show>
);

// ------------------------------------------------------------------ focus and hierarchy
const FocusCtx = createContext<{active: string | null; prev: string | null; since: number} | null>(null);
/**
 * One focus at a time. `at` is a timeline of [frame, key] (sorted): from that frame on, the Dim with that
 * key is the focus and every other Dim inside this Focus dims. Key null = nothing dimmed.
 */
export const Focus: React.FC<{at: [number, string | null][]; children: React.ReactNode}> = ({at, children}) => {
  const f = useCurrentFrame();
  let active: string | null = null;
  let prev: string | null = null;
  let since = -Infinity;
  for (const [fr, k] of at) {
    if (f >= fr) {
      prev = active;
      active = k;
      since = fr;
    } else break;
  }
  return <FocusCtx.Provider value={{active, prev, since}}>{children}</FocusCtx.Provider>;
};

/** An element that dims when the Focus around it points at another key (anchor x, y for the shrink). */
export const Dim: React.FC<{k: string; x?: number; y?: number; children: React.ReactNode}> = ({k, x = 960, y = 540, children}) => {
  const ctx = useContext(FocusCtx);
  const f = useCurrentFrame();
  if (!ctx) return <>{children}</>;
  const t = Easing.inOut(Easing.cubic)(clamp01((f - ctx.since) / EX.focusFrames));
  const level = (key: string | null) => (key === null || key === k ? 1 : 0); // 1 = full, 0 = dim
  const from = ctx.since === -Infinity ? level(ctx.active) : level(ctx.prev);
  const to = level(ctx.active);
  const v = from + (to - from) * t;
  const o = EX.dimOpacity + (1 - EX.dimOpacity) * v;
  const sc = EX.dimScale + (1 - EX.dimScale) * v;
  if (v >= 0.999) return <>{children}</>;
  return (
    <g opacity={o} transform={`translate(${x},${y}) scale(${sc}) translate(${-x},${-y})`}>
      {children}
    </g>
  );
};

// ------------------------------------------------------------------ LiveMascot
export type MascotKey = Partial<{
  expr: Expr; arms: Arms; legs: Legs; look: number; x: number; y: number; s: number; flip: boolean; tilt: number; walk: boolean; jump: boolean;
}>;
type MascotState = Required<Omit<MascotKey, 'walk' | 'jump'>>;

/** A key that changes the body (pose or position). Expression, look, tilt, scale and flip are not. */
export const isBodyKey = (k: MascotKey): boolean =>
  k.walk === true || k.jump === true || k.x !== undefined || k.y !== undefined || k.arms !== undefined || k.legs !== undefined;

/**
 * What LiveMascot's `over` gets each frame. The first six are the placement (feet at x, y, scale s);
 * the rest is the body motion of the Character as drawn this frame (the theme's seed and props
 * included), so a held card or a hat follows the body instead of drifting against it.
 *   bob, lift   the idle bob and the breathing lift of the head and arms, in character units
 *   breath      breathing depth times the inhale phase (0 = no breath, up to CharProps.breathe)
 *   tilt        the head tilt in degrees (character units, as CharProps.tilt)
 *   hands       the hand centers [back, front] in screen units (scale, flip, bob and breathing applied)
 *   head        the head center in screen units and its screen rotation: draw head-unit things at
 *               `translate(head.x,head.y) rotate(head.tilt) scale(flip ? -s : s, s)`
 * Callbacks that read only the first six draw exactly as before (static against the body).
 */
export type OverState = {
  x: number; y: number; s: number; flip: boolean; expr: Expr; f: number;
  bob: number; lift: number; breath: number; tilt: number;
  hands: [RigPt, RigPt];
  head: {x: number; y: number; tilt: number};
};

/** `over`'s output, drawn after the body so the Character has reported its pose by then. */
const OverSlot: React.FC<{draw: () => React.ReactNode}> = ({draw}) => <>{draw()}</>;

/**
 * The mascot, calm by default: give a timeline of keys [frame, changes] (frames relative to the component).
 * Between keys it keeps a small idle (bob, breath, blinks, a little hair follow-through). On a key that
 * changes pose or position (x, y, arms, legs, walk, jump), not expression or look alone: an anticipation
 * dip 4 frames before, then squash and stretch, and a hair kick; arms blend to the new pose; a change of
 * x moves with anticipation and overshoot, or walks when `walk: true` (or when the move is over 260 px).
 * `enter` brings it in (pop, rise, slideL, slideR, walkL, walkR) and `exitAt` takes it out with `exit`.
 * `mascot={false}` animates a plain Character with the `char` props.
 */
/** Frames over which a finished walk settles: the stride eases out, a change of facing turns.
 *  Theme token timing.walkSettle (default true); false keeps the older one-frame snap (parity renders). */
const WALK_SETTLE = 8;
const SETTLE_ON = (T.timing as {walkSettle?: boolean}).walkSettle !== false;
/** Stride and turn of a walk that ended `since` frames ago, facing `walkFacing`, now facing `facing`. */
const settleAt = (since: number, walkFacing: boolean, facing: boolean): {walkK: number; turn: number; flip: boolean} | null => {
  const u = since / WALK_SETTLE;
  if (!SETTLE_ON || u < 0 || u >= 1) return null;
  return {
    walkK: 1 - Easing.out(Easing.quad)(u),
    turn: walkFacing === facing ? 1 : Math.max(0.08, Math.abs(Math.cos(u * Math.PI))),
    flip: walkFacing === facing || u >= 0.5 ? facing : walkFacing,
  };
};

/**
 * Keys in frame order. LiveMascot folds its keys up to the current frame and stops at the first one
 * ahead, so a list written out of order would silently drop every key after a later one. The sort is
 * stable: keys on the same frame keep their written order, and a list already in order is unchanged.
 */
export const orderedKeys = <K,>(keys: [number, K][]): [number, K][] => {
  for (let i = 1; i < keys.length; i++) if (keys[i][0] < keys[i - 1][0]) return [...keys].sort((a, b) => a[0] - b[0]);
  return keys;
};

export const LiveMascot: React.FC<{
  keys: [number, MascotKey][]; x?: number; y?: number; s?: number; enter?: Enter | 'walkL' | 'walkR' | 'none'; at?: number; exitAt?: number; exit?: Exit;
  char?: Omit<CharProps, 'x' | 'y' | 's' | 'expr' | 'arms' | 'legs' | 'look' | 'flip' | 'tilt' | 'hairSway' | 'armsFrom' | 'armsK'>;
  mascot?: boolean;
  /** Something held or worn by the character (a card in the hands, a puffed face, a hat): drawn at its live
   *  position, inside the squash, with its current state (OverState). Returns SVG in screen units, for a
   *  character whose feet are at x, y and scale s; `hands` and `head` carry the body motion, so use them
   *  for anything that must stay on the hands or the head. A thing worn on the body or the head can also
   *  go in `char={{bodyOverlay, headOverlay}}` (drawn by the Character, in its own units). */
  over?: (st: OverState) => React.ReactNode;
  /** Declares the mascot a principal-motion layer (inkframe/motion). Its idle life earns no credit. */
  motion?: MotionDecl;
  /** Its role for the framing check (src/framing.tsx): 'key' (default, never cut by the left, right or top
   *  edge of the picture) or 'free' (a deliberate entrance across the frame edge, not judged). */
  framing?: 'key' | 'free';
  /** The storyboard character this one plays (default "mascot" for the mascot, none for a plain
   *  Character): its planned expression, pose and position are the starting state when the shot gives
   *  no `x` and no key sets them (docs/storyboard.md). Keys and `x` always win. */
  cast?: string;
}> = ({keys, x: xProp, y = Z.mascot.y1, s = 1.15, enter = 'none', at = 0, exitAt, exit = 'fade', char = {}, mascot = true, over, motion, framing = 'key', cast}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const sb = useContext(StoryboardCtx);
  // the storyboard's plan for this character, under everything the shot says itself
  const who = cast ?? (mascot ? 'mascot' : undefined);
  const plan = who ? castOf(sb.board, who) : undefined;
  const planX = xProp === undefined && plan?.position ? positionX(plan.position, sb.short) : undefined;
  if (planX === null) return null; // planned offscreen and the shot gives no x: not in the picture
  const x = xProp ?? planX ?? Z.mascot.cx;
  const base: MascotState = {expr: plan?.expression ?? 'neutral', arms: plan?.arms ?? 'down', legs: plan?.legs ?? 'stand', look: 0, x, y, s, flip: false, tilt: 0};
  // fold the keys up to frame f; remember the previous state at the last change of each channel
  let cur: MascotState = {...base};
  let prev: MascotState = {...base};
  let lastKey = -Infinity;
  let moveFrom = {x, y};
  let moveAt = -Infinity;
  let moveWalk = false;
  let armsAt = -Infinity;
  let armsFrom: Arms = base.arms;
  let jumpAt = -Infinity;
  let lastBody = false;
  const ordered = orderedKeys(keys);
  for (const [kf, k] of ordered) {
    if (kf > f) break;
    prev = {...cur};
    if ((k.x !== undefined && k.x !== cur.x) || (k.y !== undefined && k.y !== cur.y)) {
      moveFrom = {x: cur.x, y: cur.y};
      moveAt = kf;
      moveWalk = k.walk ?? Math.abs((k.x ?? cur.x) - cur.x) > 260;
    }
    if (k.arms !== undefined && k.arms !== cur.arms) {
      armsFrom = cur.arms;
      armsAt = kf;
    }
    if (k.jump) jumpAt = kf;
    lastBody = isBodyKey(k);
    cur = {...cur, ...(Object.fromEntries(Object.entries(k).filter(([n]) => n !== 'walk' && n !== 'jump')) as Partial<MascotState>)};
    lastKey = kf;
  }
  // the next key (for the anticipation dip before a body key)
  const next = ordered.find(([kf]) => kf > f);
  const nextBody = !!(next && isBodyKey(next[1]));
  // position: anticipation move or walk
  const dist = Math.hypot(cur.x - moveFrom.x, cur.y - moveFrom.y);
  const moveDur = moveWalk ? Math.max(24, Math.round(dist / 9)) : 20;
  const mt = clamp01((f - moveAt) / moveDur);
  let px = cur.x;
  let py = cur.y;
  let legs = cur.legs;
  let flip = cur.flip;
  // after a walk: the stride eases out and a change of facing is a quick turn (the body narrows
  // through edge-on), over WALK_SETTLE frames, instead of a one-frame snap to the standing pose
  let walkK = 1;
  let turn = 1;
  const keyed = moveWalk && moveAt > -Infinity && mt >= 1 ? settleAt(f - moveAt - moveDur, cur.x < moveFrom.x, cur.flip) : null;
  if (keyed) {
    legs = 'walk';
    ({walkK, turn, flip} = keyed);
  }
  if (moveAt > -Infinity && mt < 1) {
    let p: number;
    if (moveWalk) p = Easing.inOut(Easing.sin)(mt);
    else if (mt < 0.2) p = -0.08 * Easing.out(Easing.quad)(mt / 0.2);
    else if (mt < 0.75) p = -0.08 + 1.13 * Easing.inOut(Easing.cubic)((mt - 0.2) / 0.55);
    else p = 1.05 - 0.05 * Easing.out(Easing.quad)((mt - 0.75) / 0.25);
    px = moveFrom.x + (cur.x - moveFrom.x) * p;
    py = moveFrom.y + (cur.y - moveFrom.y) * p;
    if (moveWalk) {
      legs = 'walk';
      flip = cur.x < moveFrom.x;
    }
  }
  // squash and stretch: after a body key, and a dip 4 frames before the next body key (anticipation)
  const since = f - lastKey;
  let sq = 0;
  if (lastBody && since >= 0 && since < 16) {
    const u = since / 16;
    sq = u < 0.3 ? -0.07 * Math.sin((u / 0.3) * Math.PI / 2) : u < 0.65 ? -0.07 + (0.07 * 1.6 * (u - 0.3)) / 0.35 : 0.042 * (1 - (u - 0.65) / 0.35);
  }
  if (nextBody && next && next[0] - f <= 4 && next[0] - f > 0) sq = -0.035 * (1 - (next[0] - f) / 4);
  // a jump: up 70 px and back with gravity
  let jy = 0;
  const jt = f - jumpAt;
  if (jt >= 0 && jt < 18) jy = -70 * 4 * (jt / 18) * (1 - jt / 18);
  // arm blend over 7 frames
  const armsK = clamp01((f - armsAt) / 7);
  // follow-through: a small idle sway, plus a kick only after a body key; the head tilts on curiosity
  const kick = lastBody && since >= 0 && since < 40 ? 16 * Math.exp(-since / 9) * Math.sin(since * 0.55) : 0;
  const fi = idleFrame(f);
  const hairSway = 1.5 * Math.sin(fi / 9 + 3 - 1.3) + kick + (moveAt > -Infinity && mt < 1 ? (cur.x > moveFrom.x ? -10 : 10) : 0);
  const wantTilt = cur.tilt || (cur.expr === 'curious' ? 6 : cur.expr === 'worried' ? -4 : cur.expr === 'smug' ? 5 : 0);
  const prevTilt = prev.tilt || (prev.expr === 'curious' ? 6 : prev.expr === 'worried' ? -4 : prev.expr === 'smug' ? 5 : 0);
  const tilt = prevTilt + (wantTilt - prevTilt) * Easing.inOut(Easing.cubic)(clamp01(since / 10));
  // look stays where the key set it; no idle saccade (it read as fidgeting)
  const look = cur.look;
  // enter and exit
  let pose: Pose = REST;
  let ex = 0;
  if (enter === 'walkL' || enter === 'walkR') {
    const wd = 34;
    const wt = clamp01((f - at) / wd);
    if (f < at) return null;
    if (wt < 1) {
      ex = (enter === 'walkL' ? -1 : 1) * 520 * (1 - Easing.out(Easing.sin)(wt));
      legs = 'walk';
      flip = enter === 'walkR';
    } else {
      // the entrance walk settles like a keyed one (unless a keyed move is under way)
      const entered = moveAt > -Infinity && mt < 1 ? null : settleAt(f - at - wd, enter === 'walkR', flip);
      if (entered) {
        legs = 'walk';
        ({walkK, turn, flip} = entered);
      }
    }
  } else if (enter !== 'none') {
    if (f < at) return null;
    pose = enterPose(enter, f - at, fps);
  }
  if (exitAt !== undefined) {
    if (f >= exitAt + EX.exitFrames) return null;
    const po = exitPose(exit, f - exitAt);
    pose = {dx: pose.dx + po.dx, dy: pose.dy + po.dy, sx: pose.sx * po.sx, sy: pose.sy * po.sy, rot: pose.rot + po.rot, o: pose.o * po.o};
  }
  const X = px + ex;
  const Y = py + jy;
  // a walk-in from outside the frame crosses its edge on purpose: not judged by the framing check
  const role = framing === 'key' && ex !== 0 ? 'free' : framing;
  const props: CharProps = {
    ...char, x: X, y: Y, s: cur.s, flip, expr: cur.expr, arms: cur.arms, legs, look, tilt, hairSway, armsFrom, armsK, breathe: char.breathe ?? 0.25,
    ...(walkK < 1 ? {walkK} : {}),
  };
  const body = mascot ? <Mascot {...props} /> : <Character {...props} />;
  // `over` follows the Character as drawn: the first one under the body reports its pose (with the
  // theme's own seed and props); a theme Mascot without a Character falls back to these props
  const seen: {r: RigSeen | null} = {r: null};
  const drawOver = () => {
    const r = seen.r ?? {pose: rigPose(props, f), x: X, y: Y, s: cur.s, flip, rotate: props.rotate ?? 0};
    const {pose: rp} = r;
    const hands: [RigPt, RigPt] = [rigToScreen(r, rp.hands[0]), rigToScreen(r, rp.hands[1])];
    return over!({x: X, y: Y, s: cur.s, flip, expr: cur.expr, f, bob: rp.bob, lift: rp.lift, breath: rp.depth * rp.inhale, tilt: rp.tilt, hands, head: rigHead(r)});
  };
  const drawn = (
    <g transform={poseTransform(pose, X, Y)} opacity={pose.o < 0.999 ? pose.o : undefined} data-frame={role} data-frame-id={role === 'key' ? 'mascot' : undefined}>
      <g transform={sq || turn < 1 ? `translate(${X},${Y}) scale(${(1 - sq) * turn},${1 + sq}) translate(${-X},${-Y})` : undefined}>
        {over ? <RigReport.Provider value={(r) => { seen.r ??= r; }}>{body}</RigReport.Provider> : body}
        {over ? <OverSlot draw={drawOver} /> : null}
      </g>
    </g>
  );
  return motion ? <Act motion={motion}>{drawn}</Act> : drawn;
};

// ------------------------------------------------------------------ the scene layer
/** Props of a SceneDef.stage component: `b(i, off)` = frame of beat i (+ off) from the scene start. */
export type StageProps = {b: (i: number, off?: number) => number; starts: number[]; d: number};
export type StageFC = React.FC<StageProps>;

/** A beat-keyed timeline helper: maps [beatIndex, offsetFrames, value] rows to [frame, value]. */
export const beatKeys = <V,>(b: StageProps['b'], rows: [number, number, V][]): [number, V][] => rows.map(([i, off, v]) => [b(i, off), v]);

/**
 * LiveMascot keys from the storyboards of a scene, for a mascot that lives in the scene layer (outside
 * every beat, so it gets no storyboard by itself): on the first frame of each beat whose storyboard plans
 * `cast`, a key with its expression, arms, legs and position (offscreen is skipped). Put the stage's own
 * keys after these: on the same frame the later key wins.
 *   <LiveMascot keys={[...storyboardKeys(b, useSceneStoryboards()), ...myKeys]} />
 */
export const storyboardKeys = (b: StageProps['b'], boards: (Storyboard | null)[], o: {cast?: string; short?: boolean} = {}): [number, MascotKey][] => {
  const out: [number, MascotKey][] = [];
  boards.forEach((sb, i) => {
    const c = castOf(sb, o.cast);
    if (!c) return;
    const x = c.position ? positionX(c.position, o.short) : null;
    const k: MascotKey = {
      ...(c.expression ? {expr: c.expression} : {}), ...(c.arms ? {arms: c.arms} : {}), ...(c.legs ? {legs: c.legs} : {}), ...(x !== null ? {x} : {}),
    };
    if (Object.keys(k).length) out.push([b(i), k]);
  });
  return out;
};

/** The index of the beat playing at the current frame (inside a stage). */
export const useBeatIndex = (starts: number[]): number => {
  const f = useCurrentFrame();
  let i = 0;
  starts.forEach((s, k) => {
    if (f >= s) i = k;
  });
  return i;
};

/** 0..1 eased progress between two frames, for a value that changes inside a shot or a stage. */
export const useEase = (from: number, dur: number, ease: (t: number) => number = Easing.inOut(Easing.cubic)) => {
  const f = useCurrentFrame();
  return ease(clamp01((f - from) / Math.max(1, dur)));
};

/** interpolate() with clamping, the usual case in shots. */
export const lerpAt = (f: number, a: number, b: number, from: number, to: number) =>
  interpolate(f, [a, b], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
