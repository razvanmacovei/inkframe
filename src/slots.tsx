// The theme slots as the engine sees them: the project theme's export when it has one, else the
// default theme's. Engine code draws the mascot and the cards through this file and never names a
// project's character.
//
// The lookup happens at render time, not at import time: the theme imports the engine's drawing
// library and the drawing library imports this file, so either may be evaluated first.
import React from 'react';
import * as project from '@theme';
import * as fallback from '../themes/default';
import type {ChapterCardProps, EndCardProps, MascotProps, OverlayProps, Theme, WordmarkProps} from './types';

const slot = <K extends keyof Theme>(name: K): NonNullable<Theme[K]> =>
  ((project as Partial<Theme>)[name] ?? (fallback as Theme)[name]) as NonNullable<Theme[K]>;

/** The project's lead character (theme `Mascot`). */
export const Mascot: React.FC<MascotProps> = (p) => React.createElement(slot('Mascot'), p);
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
  const O = (project as Partial<Theme>).Overlay ?? (fallback as Partial<Theme>).Overlay;
  return O ? React.createElement(O, p) : null;
};
/** The theme's extra drawn objects, by name (the project's laid over the default theme's). */
export const themeProps = (): Record<string, React.FC<any>> => ({...(fallback as Partial<Theme>).props, ...(project as Partial<Theme>).props});
