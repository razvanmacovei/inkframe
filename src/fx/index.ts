// The vendored pixel effects (src/fx/pixelfx), without React: their ids and timing. The component is
// src/motion/pixelfx.tsx (PixelFX).
import {PIXELFX} from './pixelfx/registry.js';

export type PixelFxName = keyof typeof PIXELFX;
/** Every vendored effect id. */
export const PIXELFX_NAMES = Object.keys(PIXELFX) as PixelFxName[];

/** True for an effect drawn on the whole 320 x 180 screen (the transitions and the weather). */
export const isScreenFx = (name: PixelFxName): boolean => {
  const [w, h] = PIXELFX[name].meta.size;
  return w >= 320 && Math.abs(w / h - 16 / 9) < 0.05;
};

/** How long an effect runs once, in frames (a loop runs as long as its shot). */
export const fxFrames = (name: PixelFxName, fps: number): number => Math.round(PIXELFX[name].meta.duration * fps);
