// Design tokens, typed for the engine and the shots. The numbers live in the theme's tokens.json
// (themes/default/tokens.json, with the project theme's tokens.json laid over it) and are shared
// with the QA tools. Shots import from here instead of inventing sizes and timings.
//
//   import {T, PALETTE, EASE} from 'inkframe/tokens';
//   <Pop d={T.timing.popStagger[0]}> ... fontSize={T.type.label} ...
//
// `C` in theme.ts stays the palette object every shot already uses; PALETTE lists the same
// values by name so the QA can check that no shot invents a color.
import {Easing} from 'remotion';
import defaults from '../themes/default/tokens.json';
import themeTokens from '@theme/tokens.json';
import {deepMerge} from './merge';

// The project theme's tokens laid over the defaults (the same file when no project theme is set).
const tokens = deepMerge(defaults, themeTokens as Record<string, unknown>);

export const T = tokens;
export const DESIGN_VERSION = tokens.version;
export const PALETTE: Record<string, string> = tokens.palette;
export const PALETTE_HEX = new Set(Object.values(tokens.palette).map((h) => h.toLowerCase()));

/** Easing curves with the meaning the design system gives them. */
export const EASE = {
  /** things arriving: fast start, soft landing */
  arrive: Easing.out(Easing.cubic),
  /** things leaving: soft start, fast exit */
  leave: Easing.in(Easing.cubic),
  /** repositioning in view: ease both ends */
  move: Easing.inOut(Easing.cubic),
  /** gravity: accelerate until contact */
  fall: Easing.in(Easing.quad),
  /** a pop with overshoot (also the spring in anim.tsx usePop) */
  pop: Easing.out(Easing.back(1.7)),
  /** a settle after an overshoot */
  settle: Easing.out(Easing.quad),
};

/** Frames per second and seconds <-> frames helpers. */
export const FPS = tokens.timing.fps;
export const sec = (s: number) => Math.round(s * FPS);
export const frames = sec;

/** Stagger for a list of pop-ins: the i-th element arrives `popStagger` frames after the previous. */
export const stagger = (i: number, step = tokens.timing.popStagger[0]) => i * step;
