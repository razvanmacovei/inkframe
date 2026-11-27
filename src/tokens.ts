// Design tokens, typed for the engine and the shots. The numbers live in the theme's tokens.json
// (themes/default/tokens.json, then the video's base theme, then the project theme's) and are shared
// with the QA tools. Shots import from here instead of inventing sizes and timings.
//
//   import {T, PALETTE, EASE} from 'inkframe/tokens';
//   <Pop d={T.timing.popStagger[0]}> ... fontSize={T.type.label} ...
//
// `C` in theme.ts stays the palette object every shot already uses; PALETTE lists the same
// values by name so the QA can check that no shot invents a color.
import {Easing} from 'remotion';
import defaults from '../themes/default/tokens.json';
import baseTokens from '@base-theme/tokens.json';
import themeTokens from '@theme/tokens.json';
import {layerTokens} from './merge';

// The video's base theme id (script.json "theme" or the profile's), set by the bundle
// (src/webpack-aliases.mjs); undefined in a bundle or a test that never sets it: no base theme.
declare const __INKFRAME_BASE_THEME__: string | undefined;
const BASE_ID: string | null = typeof __INKFRAME_BASE_THEME__ === 'string' ? __INKFRAME_BASE_THEME__ : null;

// Later wins: the defaults, the base theme, the project theme, the project's "bases.<id>" section.
// Without a base theme: the project theme's tokens laid over the defaults (the same file when no
// project theme is set), as always.
const tokens = layerTokens(defaults, baseTokens as Record<string, unknown>, themeTokens as Record<string, unknown>, BASE_ID);

export const T = tokens;
/** The video's base theme id (themes/<id>), or null when the video has none. */
export const BASE_THEME = BASE_ID;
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
