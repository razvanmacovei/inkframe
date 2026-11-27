// The format of the video being rendered and its zones, for shot code that composes for both ratios:
//
//   import {FZ, IS_SHORT} from 'inkframe/format';
//   <Title text="IT LOOPS" x={FZ.title.cx} y={FZ.title.cy} />
//
// Reads @video/script.json "format" (the same field Video.tsx reads). Only a bundle with a video
// resolves @video, so tests import frameZones from inkframe/portrait instead.
import script from '@video/script.json';
import {frameZones} from './portrait';

/** script.json "format" is "short": 1080x1920. */
export const IS_SHORT = (script as {format?: string}).format === 'short';
/** The zones of this video's format (frameZones). */
export const FZ = frameZones(IS_SHORT);
