// The theme slots as the engine sees them, layer by layer: the project theme's export when it has one,
// else the video's base theme's (script.json "theme"), else the default theme's. Engine code draws the
// mascot and the cards through this file and never names a project's character.
//
// The lookup happens at render time, not at import time: the theme imports the engine's drawing
// library and the drawing library imports this file, so either may be evaluated first.
import React from 'react';
import * as project from '@project-theme';
import * as base from '@base-theme';
import * as fallback from '../themes/default';
import {useMascotStyle} from './mascot';
import type {ChapterCardProps, EndCardProps, MascotProps, OverlayProps, Theme, WordmarkProps} from './types';

type Layer = Partial<Theme> & Record<string, unknown>;
const LAYERS = (): Layer[] => [project as Layer, base as Layer, fallback as Layer];

/** The first layer's export of `name` (project, base, default), or undefined. */
export const themeExport = <T = unknown,>(name: string): T | undefined => {
  for (const l of LAYERS()) if (l[name] !== undefined) return l[name] as T;
  return undefined;
};
const slot = <K extends keyof Theme>(name: K): NonNullable<Theme[K]> => themeExport(name) as NonNullable<Theme[K]>;

/** The project's lead character (theme `Mascot`), with the video's mascot props as defaults. */
export const Mascot: React.FC<MascotProps> = (p) => React.createElement(slot('Mascot'), {...useMascotStyle(), ...p});
/** The card between two scenes of a long video (theme `ChapterCard`). */
export const ChapterCard: React.FC<ChapterCardProps> = (p) => React.createElement(slot('ChapterCard'), p);
/** The closing card of a long video (theme `EndCard`). */
export const EndCard: React.FC<EndCardProps> = (p) => React.createElement(slot('EndCard'), p);
/** The project name as drawn lettering (theme `Wordmark`). */
export const Wordmark: React.FC<WordmarkProps> = (p) => React.createElement(slot('Wordmark'), p);
/**
 * The theme's optional overlay (theme `Overlay`): drawn over each scene, outside the camera drift,
 * above the shots and below the captions. Without one nothing is drawn (the default theme has none).
 */
export const Overlay: React.FC<OverlayProps> = (p) => {
  const O = themeExport<React.FC<OverlayProps>>('Overlay');
  return O ? React.createElement(O, p) : null;
};
/** The theme's extra drawn objects, by name (the project's over the base theme's over the default theme's). */
export const themeProps = (): Record<string, React.FC<any>> => ({...(fallback as Layer).props, ...(base as Layer).props, ...(project as Layer).props});
