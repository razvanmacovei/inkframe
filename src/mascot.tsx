// The mascot props of a video: script.json "mascot", an opaque object the project's theme reads (an
// outfit name, colors, ...). The composition provides it; every Mascot the engine or a shot draws
// through the theme slot gets it as default props (the shot's own props win), and theme code reads it
// with useMascotStyle(). Outside a video (proof sheets, brand stills) it is {}.
//
//   import {useMascotStyle} from 'inkframe/mascot';
//   const {outfit = 'plain'} = useMascotStyle();
import React, {createContext, useContext} from 'react';

export type MascotStyle = Record<string, unknown>;

const EMPTY: MascotStyle = Object.freeze({}) as MascotStyle;
const Ctx = createContext<MascotStyle>(EMPTY);

/** The video's mascot props (script.json "mascot"), {} when it sets none. */
export const useMascotStyle = (): MascotStyle => useContext(Ctx);

/** Keep only a plain object: anything else (null, an array, a string) is no mascot props. */
export const mascotStyleOf = (v: unknown): MascotStyle =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as MascotStyle) : EMPTY;

export const MascotStyleProvider: React.FC<{value: unknown; children?: React.ReactNode}> = ({value, children}) =>
  React.createElement(Ctx.Provider, {value: mascotStyleOf(value)}, children);

/** A component wrapped in the provider (the stills of Root.tsx). */
export const withMascotStyle = <P extends object>(C: React.ComponentType<P>, value: unknown): React.FC<P> => {
  const W: React.FC<P> = (p) => React.createElement(MascotStyleProvider, {value}, React.createElement(C, p));
  W.displayName = `WithMascotStyle(${C.displayName ?? C.name ?? 'Component'})`;
  return W;
};
