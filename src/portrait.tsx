// The native portrait layout of a Short (1080x1920): zones from the theme tokens (short.zones) and a
// helper that places and scales a subject for the tall frame.
//
//   import {ZP, PortraitFit} from 'inkframe/portrait';
//   <PortraitFit z={ZP.subject} w={420} h={420}><Clock x={0} y={0} /></PortraitFit>
//   <PortraitFit z={ZP.mascot} w={260} h={560} anchor="bottom"><Mascot x={0} y={0} /></PortraitFit>
//
// Zones (default theme, frame pixels):
//   safe      [65, 154, 950, 1574]  the frame minus the platform UI (left 6%, right 12%, top 8%, bottom 18%)
//   content   [65, 154, 950, 1340]  every layer except the background and the captions
//   title     [65, 154, 950, 390]   words at the top
//   subject   [65, 390, 950, 1290]  the premise: frame 0 shows it large
//   diagram   [65, 390, 950, 700]   a diagram above a standing character
//   mascot    [65, 700, 950, 1290]  a character (about a third of the frame height), feet on the ground line (y1)
//   captions  [90, 1345, 950, 1572] the caption band of a native Short (short.captionSize), clear of the player's UI
// The safe area is off center (wider margin on the right, where the platform's buttons are): center
// a subject on ZP.safe.cx, not on the frame's 540.
//
// One scene for both formats: lay it out in frameZones(short) (or FZ from inkframe/format, the zones of
// the video being rendered). A Short stacks title, diagram and character; a long video sets the
// character beside the diagram. The same shot code then composes for either ratio.
import React from 'react';
import {T} from './tokens';
import {Z, type Box} from './draw/stage';

export type PortraitZone = 'safe' | 'content' | 'title' | 'subject' | 'diagram' | 'mascot' | 'captions';

const box = (b: number[]): Box => ({x0: b[0], y0: b[1], x1: b[2], y1: b[3], cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1]});

type ShortTokens = {backgrounds?: string; safeFrac?: Record<'left' | 'right' | 'top' | 'bottom', number>; zones?: Record<string, number[]>};
const SHORT_T = ((T as unknown as {short?: ShortTokens}).short ?? {}) as ShortTokens;

/** The portrait zones as boxes (x0, y0, x1, y1, cx, cy, w, h). */
export const ZP = Object.fromEntries(Object.entries(SHORT_T.zones ?? {}).map(([k, v]) => [k, box(v)])) as Record<PortraitZone, Box>;

/** The safe area computed from short.safeFrac for a w x h frame (the source of the safe zone). */
export const safeFromFrac = (w: number, h: number, f = SHORT_T.safeFrac ?? {left: 0.06, right: 0.12, top: 0.08, bottom: 0.18}): Box =>
  box([Math.round(w * f.left), Math.round(h * f.top), Math.round(w * (1 - f.right)), Math.round(h * (1 - f.bottom))]);

export type Anchor = 'center' | 'bottom' | 'top';

/**
 * The scale that fits a w x h drawing into the zone with `pad` px of margin. Unlike stage `Fit` it
 * scales up as well as down (a portrait subject should fill its zone), capped at `max`.
 */
export const fitScale = (z: Box, w: number, h: number, pad = 0, max = Infinity): number =>
  Math.max(0, Math.min((z.w - pad * 2) / w, (z.h - pad * 2) / h, max));

/** Where the drawing's origin goes: its center (center), its base (bottom: feet at 0) or its top. */
export const fitOrigin = (z: Box, anchor: Anchor, pad = 0): [number, number] =>
  anchor === 'bottom' ? [z.cx, z.y1 - pad] : anchor === 'top' ? [z.cx, z.y0 + pad] : [z.cx, z.cy];

/** The box a w x h drawing takes once placed (for checks and for laying out around it). */
export const fitBox = (z: Box, w: number, h: number, opts: {pad?: number; max?: number; anchor?: Anchor} = {}): Box => {
  const {pad = 0, max = Infinity, anchor = 'center'} = opts;
  const k = fitScale(z, w, h, pad, max);
  const [x, y] = fitOrigin(z, anchor, pad);
  const W = w * k;
  const H = h * k;
  const y0 = anchor === 'bottom' ? y - H : anchor === 'top' ? y : y - H / 2;
  return box([x - W / 2, y0, x + W / 2, y0 + H]);
};

/**
 * Place and scale a subject for the portrait frame. The children draw around (0, 0): their center
 * (anchor "center"), their base, a character's feet (anchor "bottom"), or their top (anchor "top").
 * `w` and `h` are the drawing's size at scale 1.
 */
export const PortraitFit: React.FC<{z?: Box; w: number; h: number; pad?: number; max?: number; anchor?: Anchor; children: React.ReactNode}> = ({
  z = ZP.subject, w, h, pad = 0, max = Infinity, anchor = 'center', children,
}) => {
  const k = fitScale(z, w, h, pad, max);
  const [x, y] = fitOrigin(z, anchor, pad);
  return <g transform={`translate(${x},${y}) scale(${k})`}>{children}</g>;
};

/** The smallest box holding both zones (a subject that may also use the title band when a beat has no title). */
export const zoneUnion = (a: Box, b: Box): Box => box([Math.min(a.x0, b.x0), Math.min(a.y0, b.y0), Math.max(a.x1, b.x1), Math.max(a.y1, b.y1)]);

/** Share of the safe area that a box covers (the first-frame rule measures the subject this way). */
export const shareOfSafe = (b: Pick<Box, 'x0' | 'y0' | 'x1' | 'y1'>, safe: Box = ZP.safe): number => {
  const w = Math.max(0, Math.min(b.x1, safe.x1) - Math.max(b.x0, safe.x0));
  const h = Math.max(0, Math.min(b.y1, safe.y1) - Math.max(b.y0, safe.y0));
  return (w * h) / (safe.w * safe.h);
};

/** The zones a shot lays out in, for either format (see frameZones). */
export type FrameZones = {
  /** where every layer stays */
  safe: Box;
  title: Box;
  /** the premise, large: a Short's middle, a long video's center */
  subject: Box;
  diagram: Box;
  /** a character beside or under the diagram; its feet go on mascot.y1 (the ground line) */
  mascot: Box;
  /** true for a Short: the diagram sits above the character, not beside it */
  stacked: boolean;
};

/**
 * The zones of a Short (the portrait zones ZP, the safe area cut at the caption band) or of a long
 * video (the layout grid Z: title on top, character on the left, diagram on the right).
 */
export const frameZones = (short: boolean): FrameZones =>
  short
    ? {safe: ZP.content, title: ZP.title, subject: ZP.subject, diagram: ZP.diagram, mascot: ZP.mascot, stacked: true}
    : {safe: Z.safe, title: Z.title, subject: Z.center, diagram: Z.diagram, mascot: Z.mascot, stacked: false};
