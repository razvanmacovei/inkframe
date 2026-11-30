// The storyboard of a beat (script.json beat field `storyboard`, docs/storyboard.md): the shot list a
// script plans before anything is drawn. Pure helpers here (no React); the context and the hook are in
// src/draw/stage.tsx (useStoryboard), the camera helper in src/motion/storyboard.tsx (StoryboardCam).
//
// The lists below are the same as tools/storyboard.py (the validator); tests/tools-core/test_storyboard.py
// checks that they agree. Every value maps to something the engine already draws:
//   shot        the film sizes of src/motion/shot.tsx (frameOn), "close-up" is read as "closeup"
//   camera      ShotCam moves: static = hold, push-in = push, pull-out = pull, pan-left / pan-right = pan,
//               zoom-detail = a bigger push that lands on a subject (camera.on)
//   characters  the rig: expression = Expr, pose = Arms and Legs (src/draw/Character.tsx), position = a
//               place in the layout grid (left, center, right) or offscreen (not drawn)
//   transition  cut (the beat overlap of enterExit.beatTail, as always) or dissolve (the new shot fades in
//               over the old one during that overlap)
//   fx          the vendored pixel effects of src/motion/pixelfx.tsx (PixelFX), placed by fxPlacement
import {T} from './tokens';
import {DIRECTING} from './motion/defaults';
import {clampToBounds, SHOT_SIZES, type Box as CamBox, type CamPose, type Move, type ShotSize} from './motion/shot';
import type {Arms, Expr, Legs} from './draw/Character';
import type {Mood} from './motion/face';
import {isScreenFx, type PixelFxName} from './fx';

/** The keys a storyboard may carry. A key that starts with "_" is a note and is ignored. */
export const STORYBOARD_KEYS = ['shot', 'camera', 'characters', 'action', 'props', 'background', 'intent', 'emotion', 'transition', 'fx'] as const;
/** Spellings read as a shot size. */
export const SHOT_ALIASES: Record<string, ShotSize> = {'close-up': 'closeup'};
export const CAMERA_MOVES = ['static', 'push-in', 'pull-out', 'pan-left', 'pan-right', 'zoom-detail'] as const;
export const EXPRESSIONS = ['happy', 'curious', 'surprised', 'sleepy', 'asleep', 'worried', 'scared', 'grin', 'neutral', 'dazed', 'smug', 'yawn'] as const;
export const ARM_POSES = ['down', 'wave', 'point', 'up', 'shrug', 'hips', 'think', 'reach', 'hold'] as const;
export const LEG_POSES = ['stand', 'walk', 'run', 'sit'] as const;
export const POSITIONS = ['left', 'center', 'right', 'offscreen'] as const;
/** The moods of src/motion/face.ts (MOOD_EXPR): what the viewer should feel. */
export const EMOTIONS = ['calm', 'pleased', 'delighted', 'curious', 'surprised', 'worried', 'tired', 'smug'] as const;
export const TRANSITIONS = ['cut', 'dissolve'] as const;
/** The PixelFX effects a beat may play (src/motion/pixelfx.tsx). */
export const FX_EFFECTS = ['campfire', 'fireflies', 'rain', 'snow', 'cartoon-pow', 'hit-spark', 'poof', 'confetti', 'diamond-wipe', 'iris'] as const;
/** Where an effect plays in the frame (fxPlacement); a screen effect covers the frame and ignores it. */
export const FX_PLACES = ['left', 'center', 'right', 'floor', 'sky'] as const;

export type CameraMove = (typeof CAMERA_MOVES)[number];
export type Position = (typeof POSITIONS)[number];
export type Transition = (typeof TRANSITIONS)[number];
export type StoryCamera = {move: CameraMove; on?: string; purpose?: string};
export type StoryCharacter = {id: string; expression?: Expr; arms?: Arms; legs?: Legs; position?: Position};
export type FxPlace = (typeof FX_PLACES)[number];
/** An effect of the beat: it starts `at` seconds after the beat start, or ends on the beat end ("end"). */
export type StoryFx = {effect: PixelFxName; at: number | 'end'; place?: FxPlace; x?: number; y?: number; scale?: number};
/** A beat's storyboard, normalized: aliases resolved, the camera always an object, unknown values dropped. */
export type Storyboard = {
  shot?: ShotSize;
  camera?: StoryCamera;
  characters: StoryCharacter[];
  action?: string;
  props: string[];
  background?: string;
  intent?: string;
  emotion?: Mood;
  transition: Transition;
  fx: StoryFx[];
};

// the lists are the rig's own types, no more and no fewer (a compile error otherwise)
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _expr: Same<Expr, (typeof EXPRESSIONS)[number]> = true;
const _arms: Same<Arms, (typeof ARM_POSES)[number]> = true;
const _legs: Same<Legs, (typeof LEG_POSES)[number]> = true;
const _mood: Same<Mood, (typeof EMOTIONS)[number]> = true;
const _size: Same<ShotSize, (typeof SHOT_SIZES)[number]> = true;
const _fx: Same<PixelFxName, (typeof FX_EFFECTS)[number]> = true;
void [_expr, _arms, _legs, _mood, _size, _fx];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const inList = <L extends readonly string[]>(list: L, v: unknown): v is L[number] => typeof v === 'string' && (list as readonly string[]).includes(v);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

/** A shot size from its written form ("close-up" is "closeup"), or undefined. */
export const shotSizeOf = (v: unknown): ShotSize | undefined => {
  const s = typeof v === 'string' ? SHOT_ALIASES[v] ?? v : v;
  return inList(SHOT_SIZES, s) ? s : undefined;
};

/** The camera as an object: "push-in" and {move: "push-in"} are the same. */
export const cameraOf = (v: unknown): StoryCamera | undefined => {
  const o = typeof v === 'string' ? {move: v} : isObj(v) ? v : null;
  if (!o || !inList(CAMERA_MOVES, o.move)) return undefined;
  return {move: o.move, ...(text(o.on) ? {on: o.on as string} : {}), ...(text(o.purpose) ? {purpose: o.purpose as string} : {})};
};

/** A pose: one arm pose, one leg pose, or a list of one of each (["think", "sit"]). */
export const poseOf = (v: unknown): {arms?: Arms; legs?: Legs} => {
  const out: {arms?: Arms; legs?: Legs} = {};
  for (const p of Array.isArray(v) ? v : [v]) {
    if (inList(ARM_POSES, p)) out.arms ??= p;
    else if (inList(LEG_POSES, p)) out.legs ??= p;
  }
  return out;
};

const characterOf = (v: unknown): StoryCharacter | null => {
  if (!isObj(v)) return null;
  return {
    id: text(v.id) ?? 'mascot',
    ...(inList(EXPRESSIONS, v.expression) ? {expression: v.expression} : {}),
    ...poseOf(v.pose),
    ...(inList(POSITIONS, v.position) ? {position: v.position} : {}),
  };
};

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** One effect: "rain" and {effect: "rain"} are the same; `at` defaults to 0 (a negative or bad one too). */
export const fxOf = (v: unknown): StoryFx | null => {
  const o = typeof v === 'string' ? {effect: v} : isObj(v) ? v : null;
  if (!o || !inList(FX_EFFECTS, o.effect)) return null;
  const at = o.at === 'end' ? 'end' : num(o.at) && o.at >= 0 ? o.at : 0;
  return {
    effect: o.effect,
    at,
    ...(inList(FX_PLACES, o.place) ? {place: o.place} : {}),
    ...(num(o.x) && num(o.y) ? {x: o.x, y: o.y} : {}),
    ...(num(o.scale) && o.scale > 0 ? {scale: o.scale} : {}),
  };
};

/**
 * The normalized storyboard of a beat, or null when the beat has none. `beatShot` is the beat's `shot`
 * field ({size, move, mascot}): its size is the storyboard's shot when the storyboard names none. The
 * validator (`inkframe storyboard`) reports bad values; here they are dropped, so a render never fails on one.
 */
export const normalizeStoryboard = (raw: unknown, beatShot?: unknown): Storyboard | null => {
  if (!isObj(raw)) return null;
  const shot = shotSizeOf(raw.shot) ?? (isObj(beatShot) ? shotSizeOf(beatShot.size) : undefined);
  const camera = cameraOf(raw.camera);
  return {
    ...(shot ? {shot} : {}),
    ...(camera ? {camera} : {}),
    characters: Array.isArray(raw.characters) ? raw.characters.map(characterOf).filter((c): c is StoryCharacter => c !== null) : [],
    ...(text(raw.action) ? {action: raw.action as string} : {}),
    props: Array.isArray(raw.props) ? raw.props.filter((p): p is string => typeof p === 'string' && !!p.trim()) : [],
    ...(text(raw.background) ? {background: raw.background as string} : {}),
    ...(text(raw.intent) ? {intent: raw.intent as string} : {}),
    ...(inList(EMOTIONS, raw.emotion) ? {emotion: raw.emotion} : {}),
    transition: inList(TRANSITIONS, raw.transition) ? raw.transition : 'cut',
    fx: (Array.isArray(raw.fx) ? raw.fx : raw.fx === undefined ? [] : [raw.fx]).map(fxOf).filter((e): e is StoryFx => e !== null),
  };
};

type ScriptLike = {scenes?: {id?: string; beats?: unknown[]}[]};

/** The storyboard of beat `i` of scene `sceneId` in a script.json, or null (a string beat, no storyboard). */
export const storyboardAt = (script: ScriptLike, sceneId: string, i: number): Storyboard | null => {
  const b = script.scenes?.find((s) => s.id === sceneId)?.beats?.[i];
  return isObj(b) && 'storyboard' in b ? normalizeStoryboard(b.storyboard, b.shot) : null;
};

/** Every beat's storyboard of a scene (null where a beat has none). */
export const sceneStoryboards = (script: ScriptLike, sceneId: string): (Storyboard | null)[] =>
  (script.scenes?.find((s) => s.id === sceneId)?.beats ?? []).map((_, i) => storyboardAt(script, sceneId, i));

/** The character a storyboard plans for `cast` (default "mascot": a character with that id or with no id). */
export const castOf = (sb: Storyboard | null | undefined, cast = 'mascot'): StoryCharacter | undefined => sb?.characters.find((c) => c.id === cast);

// ------------------------------------------------------------------ positions
type ShortTokens = {zones?: Record<string, number[]>};
const LONG = T.layout.long as unknown as Record<string, number[]>;
const SHORT_MASCOT = ((T as unknown as {short?: ShortTokens}).short?.zones?.mascot ?? [65, 700, 950, 1290]) as number[];
const mid = (b: number[]) => (b[0] + b[2]) / 2;

/**
 * Where a position puts a character's feet across the frame. A long video: left is the mascot zone
 * (where LiveMascot stands by default), right the mirrored mascotR zone, center the center zone. A
 * Short: the quarter lines and the middle of the portrait mascot zone (tokens short.zones.mascot).
 * `offscreen` has no x: the character is not drawn.
 */
export const positionX = (p: Position, short = false): number | null => {
  if (p === 'offscreen') return null;
  if (short) {
    const [x0, , x1] = SHORT_MASCOT;
    return p === 'left' ? x0 + (x1 - x0) / 4 : p === 'right' ? x0 + ((x1 - x0) * 3) / 4 : mid(SHORT_MASCOT);
  }
  return mid(p === 'left' ? LONG.mascot : p === 'right' ? LONG.mascotR : LONG.center);
};

// ------------------------------------------------------------------ effects
/**
 * Where an effect's origin lands in a frame of size `view`: left, center and right at 25, 50 and 75 % of
 * the width and 78 % of the height (the default is center), floor at 50 % / 88 %, sky at 50 % / 22 %.
 * A screen effect covers the frame and ignores the place (its point is the frame center).
 */
export const fxPlacement = (place: FxPlace | undefined, effect: PixelFxName, view: [number, number]): {x: number; y: number} => {
  const [w, h] = view;
  if (isScreenFx(effect)) return {x: w / 2, y: h / 2};
  const [kx, ky] = place === 'left' ? [0.25, 0.78] : place === 'right' ? [0.75, 0.78] : place === 'floor' ? [0.5, 0.88] : place === 'sky' ? [0.5, 0.22] : [0.5, 0.78];
  return {x: w * kx, y: h * ky};
};

// ------------------------------------------------------------------ the camera
/** A layout zone as a world box [x0, y0, x1, y1]: long zones (layout.long), Short zones (short.zones). */
export const zoneBox = (name: string, short = false): CamBox | undefined => {
  const z = short ? (T as unknown as {short?: ShortTokens}).short?.zones?.[name] : LONG[name];
  return Array.isArray(z) && z.length === 4 ? (z as CamBox) : undefined;
};

export type CamBeat = {board: Storyboard | null; at: number; len: number};
export type CamOpts = {
  view?: [number, number];
  /** The framing the camera starts from (default: the whole frame at zoom 1). */
  start?: CamPose;
  /** The world the camera may show (default: the frame). */
  bounds?: CamBox;
  /** Named world boxes a zoom-detail can land on (SceneDef.subjects); layout zone names always work. */
  subjects?: Record<string, CamBox>;
  short?: boolean;
  fps?: number;
};

/**
 * The ShotCam moves that film the storyboard cameras of a run of beats (a scene, or one shot), or null
 * when no beat plans a camera. The moves chain: each starts where the last one left the camera, and a
 * beat without a camera holds it.
 *   static      hold
 *   push-in     push: the zoom times 1 + pushMax (never past 1 + pushRareMax), over the beat
 *   pull-out    pull back to the start framing over the beat; from the start framing it cuts in by
 *               pushMax at the beat start, then pulls (a pull-out always starts close)
 *   pan-left    pan: travel left (right) over the beat, at a zoom of at least 1 + pushMax so no edge shows
 *   pan-right
 *   zoom-detail push to 1 + pushRareMax toward camera.on (a SceneDef.subjects box or a layout zone; the
 *               frame center otherwise), landing within cameraLandS, then hold
 * Every target is kept inside `bounds`.
 */
export const storyboardMoves = (beats: CamBeat[], o: CamOpts = {}): Move[] | null => {
  if (!beats.some((b) => b.board?.camera)) return null;
  const view = o.view ?? [1920, 1080];
  const bounds = o.bounds ?? [0, 0, view[0], view[1]];
  const fps = o.fps ?? 30;
  const home: CamPose = {x: o.start?.x ?? view[0] / 2, y: o.start?.y ?? view[1] / 2, z: o.start?.z ?? 1};
  const push = DIRECTING.pushMax;
  const cap = home.z * (1 + DIRECTING.pushRareMax);
  const fit = (p: CamPose) => clampToBounds(p, view, bounds);
  let cur = fit(home);
  const moves: Move[] = [];
  for (const {board, at, len} of beats) {
    const c = board?.camera;
    if (!c) continue;
    const dur = Math.max(1, len);
    if (c.move === 'static') {
      moves.push({kind: 'hold', at});
      continue;
    }
    if (c.move === 'push-in') {
      const z = Math.min(cap, cur.z * (1 + push));
      if (z <= cur.z + 1e-9) {
        moves.push({kind: 'hold', at});
        continue;
      }
      const to = fit({...cur, z});
      moves.push({kind: 'push', at, dur, to});
      cur = to;
    } else if (c.move === 'pull-out') {
      if (cur.z <= home.z + 1e-9) {
        const close = fit({...home, z: home.z * (1 + push)});
        moves.push({kind: 'cut', at, to: close});
      }
      const to = fit(home);
      moves.push({kind: 'pull', at, dur, to});
      cur = to;
    } else if (c.move === 'pan-left' || c.move === 'pan-right') {
      // 90 % of the way from the start framing to the edge of the world the zoom allows
      const z = Math.max(cur.z, home.z * (1 + push));
      const edge = c.move === 'pan-left' ? bounds[0] + view[0] / 2 / z : bounds[2] - view[0] / 2 / z;
      const to = fit({x: home.x + 0.9 * (edge - home.x), y: cur.y, z});
      moves.push({kind: 'pan', at, dur, to});
      cur = to;
    } else if (c.move === 'zoom-detail') {
      const box = (c.on && (o.subjects?.[c.on] ?? zoneBox(c.on, o.short))) || undefined;
      const z = Math.max(cur.z, cap);
      const to = fit({x: box ? (box[0] + box[2]) / 2 : home.x, y: box ? (box[1] + box[3]) / 2 : home.y, z});
      moves.push({kind: 'push', at, dur: Math.max(1, Math.min(dur, Math.round(DIRECTING.cameraLandS * fps))), to});
      cur = to;
    }
  }
  return moves;
};

// ------------------------------------------------------------------ a one-line summary
/** "medium, push-in, curious, dissolve": the storyboard in a few words (the contact sheet's index). */
export const storyboardSummary = (sb: Storyboard | null | undefined): string => {
  if (!sb) return '';
  const who = castOf(sb) ?? sb.characters[0];
  const cam = sb.camera ? sb.camera.move + (sb.camera.on ? ` on ${sb.camera.on}` : '') : '';
  return [sb.shot, cam, who?.expression, sb.transition !== 'cut' ? sb.transition : ''].filter(Boolean).join(', ');
};
