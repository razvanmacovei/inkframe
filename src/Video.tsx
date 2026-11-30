import React from 'react';
import {AbsoluteFill, Audio, Easing, getInputProps, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
// Per-video data comes from the folder selected with VIDEO_DIR (see remotion.config.ts):
//   @video/timeline.json  real audio timings, written by the voice stage
//   @video/script.json    title and optional settings (format, music, endCardLine)
//   @video/shots          SCENES: one SceneDef per scene id, one shot per beat
// The mascot, the chapter card and the end card come from the theme (src/slots.tsx).
import timeline from '@video/timeline.json';
import script from '@video/script.json';
import {SCENES} from '@video/shots';
import {C} from './theme';
import fontMetrics from '@theme/fonts/metrics.json';
import {CAPTION_STYLE, buildChunks as buildCaptionChunks, captionConfig, captionLook, chunkAt, shortCaptionBand, type CaptionBox, type Chunk} from './captions';
import {chapterCardRules, chapterCardSeconds} from './cards';
import {Background} from './draw/backgrounds';
import {BeatCtx, StoryboardCtx} from './draw/stage';
import {fxPlacement, sceneStoryboards, storyboardMoves, type StoryFx} from './storyboard';
import {shotCam} from './motion/shot';
import {PixelFX, fxFrames} from './motion/pixelfx';
import {ChapterCard, EndCard, Overlay} from './slots';
import {MascotStyleProvider} from './mascot';
import {FPS, T} from './tokens';
import {ISOLATING, IsolateStyle} from './motion/isolate';
import {FRAMING_PROBE, FramingProbe} from './framing';
import {CONTACT_PROBE, ContactProbe} from './contactProbe';
import {RigTag} from './draw/rig';
import {driftAt} from './drift';
import type {Scene, ScriptMeta, ShotDef, Timeline} from './types';

export const TL = timeline as Timeline;
const META = script as unknown as ScriptMeta;
const HAS_MUSIC = META.music !== false;

/**
 * Composition format, from script.json "format". A Short is vertical, keeps everything out of the
 * Shorts player UI, has no chapter cards and no end card, and loops (last frame = first frame).
 */
export const SHORT = META.format === 'short';
/** Sound effects premixed into audio/sfx.wav; their cue list sits in timeline.json. */
const HAS_SFX = (TL.sfx?.length ?? 0) > 0;
/** The sound stage wrote the finished audio/mix.wav (timeline "mix": true): play only that. */
const HAS_MIX = TL.mix === true;
export const W = SHORT ? T.space.short[0] : T.space.frame[0];
export const H = SHORT ? T.space.short[1] : T.space.frame[1];
/**
 * Shorts caption band (insets and font size): a band above the player's own text, clear of the buttons on
 * the right. Native Shorts: tokens short.zones.captions at short.captionSize; compat: space.shortBand.
 */
export const SHORT_CAPTION_BAND = shortCaptionBand(T as Record<string, any>);

/**
 * Layer probe for the portrait check (tools/portraitcheck.py), from the input prop `portraitProbe`:
 * "bg" draws only the backgrounds (same camera), "fg" everything but the captions. The difference of
 * the two is what a Short puts in front of its background.
 */
const PROBE = (getInputProps() as {portraitProbe?: string}).portraitProbe;
const BG_ONLY = PROBE === 'bg';
// "nocap": everything but the captions, the theme's Overlay kept (the contrast check's caption-less frame)
const NO_CAPTIONS = PROBE === 'bg' || PROBE === 'fg' || PROBE === 'nocap';
/**
 * Input prop `stillCamera: true`: the camera holds still as in an isolate render (no drift), so probe
 * stills of one frame (full, fg, bg, isolate) register pixel for pixel. Normal renders never set it.
 */
const STILL_CAM = (getInputProps() as {stillCamera?: boolean}).stillCamera === true;

export {FPS};
const fr = (s: number) => Math.round(s * FPS);

// ------------------------------------------------------------ captions
// Chunking lives in captions.ts (pure, shared with tools/captioncheck.py and the .srt). The grouping
// is the theme token captions.grouping: "semantic" or "length" (the original chunking, bit-exact).
export const CAPTIONS = captionConfig(T as Record<string, any>, SHORT, fontMetrics as Record<string, unknown>);
export const buildChunks = (): Chunk[] => buildCaptionChunks(TL.scenes, CAPTIONS);

const CHUNKS = buildChunks();
/** The caption look (tokens captions.style; without it the original white, ink-stroked hand lettering). */
const LOOK = captionLook(T as Record<string, any>);

/** A #rgb or #rrggbb color at an opacity, as rgba() (any other color string is returned as is). */
const withAlpha = (hex: string, a: number): string => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};
const boxStyle = (b: CaptionBox): React.CSSProperties => ({
  background: withAlpha(b.fill, b.opacity ?? 1),
  borderRadius: b.radius,
  padding: `${b.padY}px ${b.padX}px`,
  ...(b.border ? {border: `${b.borderWidth ?? 2}px solid ${b.border}`} : {}),
});

const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  // show chunk from its start until next chunk start (or its end + 0.4s)
  const idx = chunkAt(CHUNKS, t, CAPTIONS);
  if (idx < 0) return null;
  const ch = CHUNKS[idx];
  const age = t - ch.start;
  const k = interpolate(age, [-CAPTIONS.lead, 0.12], [0.85, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2))});
  const band = SHORT_CAPTION_BAND;
  return (
    <div
      style={{
        position: 'absolute',
        display: 'flex',
        justifyContent: 'center',
        transform: `scale(${k})`,
        ...(SHORT
          ? {left: band.left, right: band.right, top: band.top, height: band.bottom - band.top, alignItems: 'center'}
          : {left: 0, right: 0, bottom: 46}),
      }}
    >
      <div
        data-frame="caption"
        data-frame-id="caption"
        style={{
          fontFamily: LOOK.family,
          fontSize: SHORT ? SHORT_CAPTION_BAND.size : T.type.caption,
          lineHeight: 1.05,
          color: LOOK.fill,
          WebkitTextStroke: `${LOOK.strokeWidth}px ${LOOK.stroke}`,
          paintOrder: 'stroke fill',
          textAlign: 'center',
          maxWidth: SHORT ? W - band.left - band.right : CAPTION_STYLE.longMaxWidth,
          letterSpacing: CAPTION_STYLE.letterSpacing,
          ...(LOOK.uppercase ? {textTransform: 'uppercase'} : {}),
          ...(LOOK.shadow ? {textShadow: LOOK.shadow} : {}),
          ...(LOOK.box ? boxStyle(LOOK.box) : {}),
        }}
      >
        {ch.words.map((w, i) => {
          const active = t >= w.s - 0.03 && t < (ch.words[i + 1]?.s ?? ch.end + CAPTIONS.tail);
          return (
            <span key={i} style={{color: active ? LOOK.active : LOOK.fill, display: 'inline-block', ...(LOOK.activeCue === 'underline' ? {position: 'relative' as const} : {}), margin: `0 ${CAPTION_STYLE.margin}px`, transform: active && LOOK.activeLift ? `translateY(-${LOOK.activeLift}px)` : undefined}}>
              {w.w}
              {active && LOOK.activeCue === 'underline' && (
                // the non-hue cue: a bar under the spoken word, outlined like the letters (no layout change)
                <span
                  style={{
                    position: 'absolute', left: '0.06em', right: '0.06em', bottom: '-0.04em', height: '0.13em',
                    background: LOOK.active, border: `${Math.max(2, Math.round(LOOK.strokeWidth / 3))}px solid ${LOOK.stroke}`, borderRadius: '0.07em',
                  }}
                />
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
};

// ------------------------------------------------------------ chapter cards
// Between two scenes of a long video the theme's ChapterCard plays: long enough to read its title
// (chapterCardSeconds). The pause between scenes is sized so most of the card plays over silence,
// and the card holds a short moment while the next scene's narration starts. timeline.chapterCards
// carries the written timings; without them the card is placed from the scene start.
const HOLD_INTO_NARRATION = chapterCardRules.holdIntoNarration;

export {chapterCardSeconds};

/** Where and how long a chapter card plays, in seconds. */
export const chapterCardTiming = (sc: Scene, written?: {start: number; duration: number}): {start: number; duration: number} => {
  if (written) return {start: written.start, duration: written.duration};
  const want = chapterCardSeconds(sc.chapter);
  return {start: sc.start - (want - HOLD_INTO_NARRATION), duration: want};
};

/** Beats overlap by this many frames, so a beat's exits play under the next beat's entrances. */
const BEAT_TAIL = T.enterExit.beatTail;

/**
 * A chapter card wipes its title across the frame as it comes and goes: the framing check judges the
 * card only while it holds (not in its first and last `CARD_MOVE_FRAMES` frames).
 */
const CARD_MOVE_FRAMES = 15;
const CardFraming: React.FC<{duration: number; children: React.ReactNode}> = ({duration, children}) => {
  const f = useCurrentFrame();
  const moving = f < CARD_MOVE_FRAMES || f >= duration - CARD_MOVE_FRAMES;
  return <div data-frame={moving ? 'free' : undefined} style={{display: 'contents'}}>{children}</div>;
};

// ------------------------------------------------------------ backgrounds
// A Short draws each background's portrait composition (tokens short.backgrounds "native"), or,
// with "cover", the 1920x1080 composition scaled to cover the vertical frame (a centered crop).
const NATIVE_BG = (T as {short?: {backgrounds?: string}}).short?.backgrounds !== 'cover';
const Bg: React.FC<{name: string}> = ({name}) => {
  if (!SHORT) return <Background name={name} />;
  if (NATIVE_BG) return <Background name={name} portrait />;
  const k = H / 1080;
  return (
    <g transform={`translate(${(W - 1920 * k) / 2},0) scale(${k})`}>
      <Background name={name} />
    </g>
  );
};

// ------------------------------------------------------------ scene renderer
const BeatView: React.FC<{shot: ShotDef; dur: number}> = ({shot, dur}) => {
  const Comp = typeof shot === 'function' ? shot : shot.C;
  const bg = typeof shot === 'function' ? undefined : shot.bg;
  return (
    <>
      {bg && <Bg name={bg} />}
      {!BG_ONLY && <Comp d={dur} />}
    </>
  );
};

/** The scene layer: drawn for the whole scene, over the background and under the shots. */
const StageLayer: React.FC<{def: (typeof SCENES)[string]; scene: Scene; s0: number; total: number}> = ({def, scene, s0, total}) => {
  const starts = scene.beats.map((b, i) => (i === 0 ? 0 : fr(b.start) - s0));
  const b = (i: number, off = 0) => (starts[Math.max(0, Math.min(starts.length - 1, i))] ?? 0) + off;
  const Stage = def.stage!;
  return <Stage b={b} starts={starts} d={total} />;
};

/**
 * A storyboard `transition: "dissolve"`: the beat's shot fades in over `frames` (the beat overlap), on top
 * of the previous shot, which keeps playing under it for those frames. `cut` (the default) draws as always.
 */
const DissolveIn: React.FC<{frames: number; children: React.ReactNode}> = ({frames, children}) => {
  const k = Math.max(0, Math.min(1, useCurrentFrame() / Math.max(1, frames)));
  return <g opacity={k < 1 ? k : undefined}>{children}</g>;
};

/**
 * A storyboard `fx`: one PixelFX per entry at its place, starting `at` seconds into the beat ("end": it
 * ends on the beat end). Ambient (no motion declaration): an isolate render freezes it.
 */
const BeatFx: React.FC<{fx: StoryFx[]; len: number}> = ({fx, len}) => (
  <>
    {fx.map((e, j) => {
      const {x, y} = e.x !== undefined && e.y !== undefined ? {x: e.x, y: e.y} : fxPlacement(e.place, e.effect, [W, H]);
      const at = e.at === 'end' ? Math.max(0, len - fxFrames(e.effect, FPS)) : fr(e.at);
      return <PixelFX key={j} effect={e.effect} x={x} y={y} scale={e.scale} at={at} />;
    })}
  </>
);

// ------------------------------------------------------------ camera drift
export {DRIFT} from './drift';

const SceneView: React.FC<{scene: Scene; sceneIdx: number; seqFrom: number}> = ({scene, sceneIdx, seqFrom}) => {
  const f = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const def = SCENES[scene.id];
  if (!def) throw new Error(`No shots for scene "${scene.id}". Add it to SCENES in the video's shots/index.ts.`);
  const s0 = seqFrom; // frame at which this scene's Sequence starts
  // A Short has no tail: its last shot ends exactly on the last frame, so `d` is true and
  // LoopSeam (anim.tsx) can land the frame-0 composition on the very last frame.
  const total = SHORT && sceneIdx === TL.scenes.length - 1 ? durationInFrames - s0 : fr(scene.end) - s0 + 30;
  // gentle continuous camera drift for the whole scene. A Short loops, so its drift
  // runs whole cycles over the video (phase 0 at frame 0 and at the end) and the seam does not jump.
  // The ranges are the tokens timing.driftZoom [min, max] and timing.driftPan [x, y]; a Short drifts a
  // little less (0.8 of the zoom swing, 6/7 of the x pan, half of the y pan).
  // a scene with `drift: false` keeps a still camera (its shots carry their own, motivated camera moves)
  const mode = ISOLATING || STILL_CAM || def.drift === false ? 'still' : SHORT ? 'short' : 'long';
  const {z, px, py} = driftAt(mode, f, sceneIdx, seqFrom, durationInFrames);
  // the storyboard of every beat (script.json beat field `storyboard`; null where a beat has none)
  const boards = sceneStoryboards(META, scene.id);
  const span = (i: number) => {
    const from = i === 0 ? 0 : fr(scene.beats[i].start) - s0;
    const to = i + 1 < scene.beats.length ? fr(scene.beats[i + 1].start) - s0 : total;
    return {from, to};
  };
  // the storyboard camera: a scene that drifts films it here, over every layer (background, stage, shots);
  // a scene with `drift: false` leaves it to its shots (StoryboardCam). Still in isolate and still-camera renders.
  const filmed = def.drift !== false && boards.some((sb) => sb?.camera);
  const moves = filmed && mode !== 'still'
    ? storyboardMoves(scene.beats.map((_, i) => ({board: boards[i] ?? null, at: span(i).from, len: span(i).to - span(i).from})), {view: [W, H], subjects: def.subjects, short: SHORT, fps: FPS})
    : null;
  const cam = moves ? shotCam(f, {x: W / 2, y: H / 2, z: 1}, moves, [W, H], [0, 0, W, H]) : null;
  const world = (
    <>
      {def.bg && <Bg name={def.bg} />}
      {def.stage && !BG_ONLY && (
        <StoryboardCtx.Provider value={{board: null, scene: boards, short: SHORT, filmed}}>
          <StageLayer def={def} scene={scene} s0={s0} total={total} />
        </StoryboardCtx.Provider>
      )}
      {scene.beats.map((_b, i) => {
        const {from, to} = span(i);
        const last = i + 1 >= scene.beats.length;
        const shot = def.shots[i];
        if (!shot) return null;
        // a beat keeps playing BEAT_TAIL frames under the next one, so its exits are seen
        const tail = last ? 0 : BEAT_TAIL;
        const board = boards[i] ?? null;
        // a Short's first frame is its loop seam: its first beat never dissolves in
        const dissolve = board?.transition === 'dissolve' && BEAT_TAIL > 0 && !(SHORT && sceneIdx === 0 && i === 0);
        const view = <BeatView shot={shot} dur={to - from} />;
        return (
          <Sequence key={i} from={from} durationInFrames={Math.max(1, to - from + tail)} layout="none">
            <BeatCtx.Provider value={{d: to - from, tail}}>
              <StoryboardCtx.Provider value={{board, scene: boards, short: SHORT, filmed}}>
                {dissolve ? <DissolveIn frames={BEAT_TAIL}>{view}</DissolveIn> : view}
                {!BG_ONLY && board && board.fx.length > 0 && <BeatFx fx={board.fx} len={to - from} />}
              </StoryboardCtx.Provider>
            </BeatCtx.Provider>
          </Sequence>
        );
      })}
    </>
  );
  return (
    <AbsoluteFill>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{position: 'absolute'}}>
        <g transform={`translate(${W / 2},${H / 2}) scale(${z}) translate(${-W / 2 + px},${-H / 2 + py})`}>
          {cam ? <g transform={`translate(${W / 2},${H / 2}) scale(${cam.z}) translate(${-cam.x},${-cam.y})`}>{world}</g> : world}
        </g>
        {!BG_ONLY && PROBE !== 'fg' && <Overlay {...(def.overlay?.(f) ?? {})} w={W} h={H} short={SHORT} />}
      </svg>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------ music ducking
// The bed sits quietly under the voice and comes up a little in the pauses: speech intervals from the
// word timings (gaps under 0.35 s merged), 0.2 s attack, 0.45 s release.
const SPEECH: [number, number][] = (() => {
  const iv: [number, number][] = [];
  for (const sc of TL.scenes) for (const b of sc.beats) for (const w of b.words) {
    const last = iv[iv.length - 1];
    if (last && w.s - last[1] < 0.35) last[1] = Math.max(last[1], w.e);
    else iv.push([w.s, w.e]);
  }
  return iv;
})();
const DUCKED = 0.05;
const OPEN = 0.1;
export const duckLevel = (f: number): number => {
  const t = f / FPS;
  let k = 0; // 1 = fully ducked
  for (const [a, b] of SPEECH) {
    if (t < a - 0.2) break;
    if (t <= b) {
      k = Math.max(k, Math.min(1, (t - (a - 0.2)) / 0.2));
    } else if (t < b + 0.45) {
      k = Math.max(k, 1 - (t - b) / 0.45);
    }
  }
  return OPEN + (DUCKED - OPEN) * k;
};

export const MainVideo: React.FC = () => {
  const {durationInFrames} = useVideoConfig();
  return (
    <MascotStyleProvider value={META.mascot}>
    {/* the contact probe measures rig parts (a lying head, a seated torso): the rig tags are on only then */}
    <RigTag.Provider value={CONTACT_PROBE}>
    <AbsoluteFill style={{background: C.paper}}>
      {TL.scenes.map((sc, i) => {
        const from = i === 0 ? 0 : fr(sc.start);
        const next = TL.scenes[i + 1];
        const to = next ? fr(next.start) : durationInFrames;
        return (
          <Sequence key={sc.id} from={from} durationInFrames={to - from} name={sc.id}>
            <SceneView scene={sc} sceneIdx={i} seqFrom={from} />
          </Sequence>
        );
      })}
      {!SHORT && !BG_ONLY && TL.scenes.slice(1).map((sc, i) => {
        const timing = chapterCardTiming(sc, TL.chapterCards?.find((c) => c.sceneId === sc.id));
        const durFrames = Math.max(1, fr(timing.duration));
        return (
          <Sequence key={'sw' + sc.id} from={fr(timing.start)} durationInFrames={durFrames} name={'chapter-' + sc.id}>
            <CardFraming duration={durFrames}>
              <ChapterCard title={sc.chapter} index={i + 1} duration={durFrames} first={i === 0} />
            </CardFraming>
          </Sequence>
        );
      })}
      {!SHORT && !BG_ONLY && (
        <Sequence from={fr(TL.scenes[TL.scenes.length - 1].end)} name="endcard">
          <EndCard line={META.endCardLine} />
        </Sequence>
      )}
      {!NO_CAPTIONS && <Captions />}
      {ISOLATING && <IsolateStyle />}
      {FRAMING_PROBE && <FramingProbe short={SHORT} />}
      {CONTACT_PROBE && <ContactProbe />}
      {HAS_MIX && <Audio src={staticFile('mix.wav')} />}
      {!HAS_MIX && <Audio src={staticFile('narration.wav')} />}
      {!HAS_MIX && HAS_SFX && <Audio src={staticFile('sfx.wav')} />}
      {!HAS_MIX && HAS_MUSIC && <Audio
        src={staticFile('music.wav')}
        volume={(f) => {
          const endStart = fr(TL.scenes[TL.scenes.length - 1].end);
          // a Short loops: very short fades so the bed does not dip at the seam, and no end lift
          const [fin, fout] = SHORT ? [6, 9] : [45, 60];
          const fadeIn = interpolate(f, [0, fin], [0, 1], {extrapolateRight: 'clamp'});
          const lift = SHORT ? 0 : interpolate(f, [endStart, endStart + 20], [0, 0.22], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
          const fadeOut = interpolate(f, [durationInFrames - fout, durationInFrames - 1], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
          return (duckLevel(f) + lift) * fadeIn * fadeOut;
        }}
      />}
    </AbsoluteFill>
    </RigTag.Provider>
    </MascotStyleProvider>
  );
};
