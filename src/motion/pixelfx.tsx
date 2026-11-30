// PixelFX: a vendored pixel-art effect (src/fx/pixelfx, MIT, see NOTICE.md) drawn as one layer of a shot.
//
//   <PixelFX effect="campfire" x={960} y={820} />                         an ambient loop, its origin at (x, y)
//   <PixelFX effect="cartoon-pow" x={1200} y={500} at={mark} scale={5} />  a one-shot that starts on frame `at`
//   <PixelFX effect="diamond-wipe" at={d - 30} />                          a screen effect covers the frame
//
// Deterministic: the picture of frame f depends on f alone. Pure effects draw from their time; simulated
// ones are stepped from their start at a fixed 1/fps per frame (120 Hz inside, core/fx.js), so a render tab
// that jumps to any frame replays the same steps and draws the same pixels. The seed is fixed (default 1).
// Drawn on a canvas at the effect's own pixel size and scaled up nearest-neighbor (`image-rendering:
// pixelated`), inside a foreignObject so it moves with the scene camera like any other layer.
//
// Checks: the layer carries data-frame="free" (the framing probe does not judge an effect that is meant to
// fill or leave the frame). An effect with no `motion` declaration is ambient: an isolate render freezes it
// at its first frame, like line boil. With `motion={{id, role, reason}}` it is a declared layer (Act) and
// earns principal-motion credit; the contrast check then measures it like any declared layer.
import React, {useLayoutEffect, useRef} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {PIXELFX, clearFrame, composite, createFrame, createFx, type FxFrame, type FxInstance} from '../fx/pixelfx/registry.js';
import {Act, ISOLATING, type MotionDecl} from './isolate';
import {PIXELFX_NAMES, fxFrames, isScreenFx, type PixelFxName} from '../fx';

export {PIXELFX_NAMES, isScreenFx, fxFrames, type PixelFxName};

export type PixelFXProps = {
  effect: PixelFxName;
  /** Where the effect origin lands, in the shot coordinates. Ignored for a screen effect (it covers the frame). */
  x?: number;
  y?: number;
  /** Screen pixels per effect pixel (default 4; a screen effect fills the frame width). */
  scale?: number;
  /** The frame of the shot on which it starts (default 0). */
  at?: number;
  /** The seed of its randomness (default 1): the same seed draws the same effect. */
  seed?: number;
  /** The effect's own options on top of its defaults (palette, light, flip, ...). */
  options?: Record<string, unknown>;
  opacity?: number;
  /** Declare it as principal motion (an Act layer); without, it is ambient. */
  motion?: MotionDecl;
};

export type FxSim = {inst: FxInstance; step: number; frame: FxFrame; img: Uint8ClampedArray};

/** The effect stepped to `step` frames after its start, continuing `prev` when it is not past that step. */
export const stepFx = (effect: PixelFxName, seed: number, options: Record<string, unknown> | undefined, fps: number, step: number, prev?: FxSim | null): FxSim => {
  const mod = PIXELFX[effect];
  const [w, h] = mod.meta.size;
  const [ox, oy] = mod.meta.origin;
  let s = prev && prev.step <= step ? prev : null;
  if (!s) s = {inst: createFx(mod, {...(options ?? {}), x: ox, y: oy, seed}), step: 0, frame: createFrame(w, h), img: new Uint8ClampedArray(w * h * 4)};
  while (s.step < step) {
    s.inst.update(1 / fps);
    s.step++;
  }
  return s;
};

/** The RGBA pixels of the effect at its current step (transparent where it draws nothing). */
export const fxPixels = (s: FxSim): Uint8ClampedArray => {
  clearFrame(s.frame);
  s.inst.draw(s.frame);
  return composite(s.frame, s.img, null);
};

export const PixelFX: React.FC<PixelFXProps> = ({effect, x = 0, y = 0, scale, at = 0, seed = 1, options, opacity, motion}) => {
  const f = useCurrentFrame();
  const {fps, width} = useVideoConfig();
  const mod = PIXELFX[effect];
  if (!mod) throw new Error(`PixelFX: no effect "${effect}". Known: ${PIXELFX_NAMES.join(', ')}`);
  const [w, h] = mod.meta.size;
  const [ox, oy] = mod.meta.origin;
  const fill = isScreenFx(effect) && scale === undefined;
  const k = scale ?? (fill ? width / w : 4);
  // an ambient effect freezes in an isolate render, a declared one plays
  const local = ISOLATING && !motion ? Math.min(0, f - at) : f - at;
  // a one-shot is gone after its duration and the fade of core/fx.js
  const over = !mod.meta.loop && local > fxFrames(effect, fps) + Math.ceil(0.3 * fps);
  const shown = local >= 0 && !over;
  const ref = useRef<HTMLCanvasElement>(null);
  const sim = useRef<FxSim | null>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = shown && c ? c.getContext('2d') : null;
    if (!ctx) return;
    sim.current = stepFx(effect, seed, options, fps, local, sim.current);
    const px = fxPixels(sim.current);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0);
  });
  if (!shown) return null;
  const left = fill ? 0 : x - ox * k;
  const top = fill ? 0 : y - oy * k;
  const layer = (
    <foreignObject x={left} y={top} width={w * k} height={h * k} data-frame="free" data-pixelfx={effect} opacity={opacity}>
      <canvas ref={ref} width={w} height={h} style={{width: w * k, height: h * k, imageRendering: 'pixelated', display: 'block'}} />
    </foreignObject>
  );
  return motion ? <Act motion={motion}>{layer}</Act> : layer;
};
