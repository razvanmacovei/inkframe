// Text measurement from the font files themselves (the theme's fonts/metrics.json, generated
// from its TTF files and keyed by font family). No DOM, no canvas, no waiting for fonts: the
// numbers are the same in the first React render, in thumbnails and in QA (the label fit check
// reads the same JSON and label-rules.json).
import metrics from '@theme/fonts/metrics.json';
import RULES from './label-rules.json';
import {T} from '../tokens';

/** A font family that has an entry in the theme's fonts/metrics.json (tokens type.marker, type.hand). */
export type FontName = string;
type FontMetrics = {upm: number; capHeight: number; chars: Record<string, number[]>; kern: Record<string, number>};
const FM = metrics as unknown as Record<FontName, FontMetrics>;

/** Horizontal extent of a string drawn from x=0 with textAnchor="start". */
export type Ink = {adv: number; left: number; right: number; width: number};

const run = (text: string, f: FontMetrics, kern: boolean, spacing: number) => {
  let x = 0;
  let left = Infinity;
  let right = -Infinity;
  const chars = Array.from(text);
  chars.forEach((ch, i) => {
    // unknown characters are measured as a wide capital, so the guess errs on the big side
    const [adv, x0, x1] = f.chars[ch] ?? f.chars.M;
    if (x1 > x0) {
      left = Math.min(left, x + x0);
      right = Math.max(right, x + x1);
    }
    x += adv + spacing;
    if (kern && i + 1 < chars.length) x += f.kern[ch + chars[i + 1]] ?? 0;
  });
  if (left === Infinity) left = right = 0;
  return {adv: x, left, right};
};

/**
 * Measure `text` at `size` px. Takes the union of the kerned and unkerned layouts,
 * so the result holds whether or not the browser applies the font's kerning.
 */
export const measure = (text: string, size: number, font: FontName = T.type.marker, letterSpacing = 0): Ink => {
  const f = FM[font];
  if (!f) throw new Error(`No metrics for font "${font}" in the theme's fonts/metrics.json.`);
  const sp = (letterSpacing * f.upm) / size;
  const a = run(text, f, true, sp);
  const b = run(text, f, false, sp);
  const k = size / f.upm;
  const left = Math.min(a.left, b.left) * k;
  const right = Math.max(a.right, b.right) * k;
  return {adv: Math.max(a.adv, b.adv) * k, left, right, width: right - left};
};

export type PillKind = 'pill' | 'pillS';
export type PillLine = {text: string; x: number; y: number};
export type PillLayout = {
  size: number; w: number; h: number; r: number; lines: PillLine[];
  /** true when the label only fits by shrinking the font */
  shrunk: boolean;
  /** true when the label was wrapped to two lines */
  wrapped: boolean;
  /** true when even 2 lines at the smallest size exceed maxW. The pill still wraps the text; QA fails it. */
  overflow: boolean;
};

const layout = (lines: string[], size: number, kind: PillKind): PillLayout => {
  const R = RULES[kind];
  const h1 = size * R.hRatio;
  const r = h1 / 2;
  // keep every letter inside the straight part of the pill: the round ends (radius r)
  // curve in, so the padding is the full end radius plus outline, wobble and a margin
  const pad = r + R.sw / 2 + R.amp + R.margin * size;
  const inks = lines.map((l) => measure(l, size));
  const w = Math.max(...inks.map((i) => i.width)) + 2 * pad;
  const gap = size * R.lineGap;
  const h = h1 + gap * (lines.length - 1);
  return {
    size, w, h, r,
    lines: lines.map((t, i) => ({text: t, x: -(inks[i].left + inks[i].right) / 2, y: (i - (lines.length - 1) / 2) * gap + size * R.baseline})),
    shrunk: false, wrapped: lines.length > 1, overflow: false,
  };
};

/** Best two-line split: the space that makes the longer line shortest. */
export const splitTwo = (text: string, size: number): string[] | null => {
  const words = text.split(' ');
  if (words.length < 2) return null;
  let best: string[] | null = null;
  let bestW = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const w = Math.max(measure(a, size).width, measure(b, size).width);
    if (w < bestW) {
      bestW = w;
      best = [a, b];
    }
  }
  return best;
};

/**
 * Size a pill label so it always contains its text.
 * Order: one line at full size, one line shrunk down to shrinkFloor1, two lines from
 * full size down to minScale. If nothing fits under maxW the smallest two-line layout is
 * returned with overflow=true (the pill is wider than maxW but still holds the text).
 */
export const fitPill = (text: string, size: number, kind: PillKind = 'pill', maxW?: number): PillLayout => {
  const R = RULES[kind];
  const limit = maxW ?? R.maxW;
  const step = Math.max(1, size * 0.02);
  for (let s = size; s >= size * R.shrinkFloor1 - 1e-6; s -= step) {
    const L = layout([text], s, kind);
    if (L.w <= limit) return {...L, shrunk: s < size};
  }
  const two = splitTwo(text, size);
  if (two) {
    for (let s = size; s >= size * R.minScale - 1e-6; s -= step) {
      const L = layout(two, s, kind);
      if (L.w <= limit) return {...L, shrunk: s < size};
    }
  }
  const s = size * R.minScale;
  return {...layout(two ?? [text], s, kind), shrunk: true, overflow: true};
};
