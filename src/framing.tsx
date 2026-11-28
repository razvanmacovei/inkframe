// The framing probe: with the render input prop `framingProbe: true` the composition measures, after
// each frame is laid out and its fonts are loaded, the on-screen box of every visible text, label,
// caption and key element, and prints one line per frame to the browser console:
//   INKFRAME_FRAMING {"frame": n, "view": [w, h], "areas": {...}, "items": [...]}
// cli/framing.ts collects those lines (Remotion onBrowserLog) and judges them. Normal renders never
// set the prop; the probe draws nothing (one hidden reference box the size of the composition).
//
// Roles come from the closest data-frame attribute (src/motion/shot.tsx Framed, the engine's Title,
// Tag and Note, the mascot, the captions, the library props): label, key, prop, set, caption, bleed,
// free. Text with no role is judged like set text (never cut); text inside a key or prop element is
// judged with it. A bounded prop (a clock, a lamp, a window frame, a library prop) is measured whole;
// `bleed` marks scenery that is meant to run off the frame (a wall, a floor, a rug): the element
// itself is not judged, but props and text inside it still are.
import React, {useLayoutEffect, useRef} from 'react';
import {continueRender, delayRender, getInputProps, useCurrentFrame, useVideoConfig} from 'remotion';
import {T} from './tokens';

export const FRAMING_PREFIX = 'INKFRAME_FRAMING ';
export const FRAMING_PROBE = typeof window !== 'undefined' && (getInputProps() as {framingProbe?: boolean}).framingProbe === true;

export type FramingTokens = {letterbox: number; titleSafe: number; actionSafe: number; minOpacity: number; tolerance: number};
export const framingTokens = (short: boolean): FramingTokens => {
  const t = ((T as Record<string, any>).framing ?? {}) as Partial<FramingTokens>;
  return {
    letterbox: short ? 0 : t.letterbox ?? 0,
    titleSafe: t.titleSafe ?? 0.05,
    actionSafe: t.actionSafe ?? 0.035,
    minOpacity: t.minOpacity ?? 0.15,
    tolerance: t.tolerance ?? 2,
  };
};

type Box = [number, number, number, number];
/** The picture (frame minus letterbox), title-safe and action-safe inside it, and the frame's own action-safe area. */
export const framingAreas = (w: number, h: number, t: FramingTokens): {frame: Box; picture: Box; title: Box; action: Box; frameAction: Box} => {
  const picture: Box = [0, t.letterbox, w, h - t.letterbox];
  const inset = (b: Box, k: number): Box => [b[0] + w * k, b[1] + h * k, b[2] - w * k, b[3] - h * k];
  return {frame: [0, 0, w, h], picture, title: inset(picture, t.titleSafe), action: inset(picture, t.actionSafe), frameAction: inset([0, 0, w, h], t.actionSafe)};
};

export type FramingItem = {role: 'label' | 'key' | 'prop' | 'set' | 'caption' | 'text'; id: string; box: Box; o: number};

const ROLES = new Set(['label', 'key', 'prop', 'set', 'caption', 'bleed', 'free']);
/** Roles that only describe their own element: role elements and text inside them are still judged. */
const OPEN = new Set(['set', 'bleed']);

/** Product of the opacities from the element up to the root; 0 when hidden. */
const effectiveOpacity = (el: Element): number => {
  let o = 1;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    const v = parseFloat(cs.opacity);
    if (!Number.isNaN(v)) o *= v;
    const a = e.getAttribute('opacity');
    if (a !== null && cs.opacity === '1') {
      const av = parseFloat(a);
      if (!Number.isNaN(av)) o *= av;
    }
    if (o <= 0.001) return 0;
  }
  return o;
};

let ctx2d: CanvasRenderingContext2D | null = null;
/**
 * The ink box of an svg text in client pixels: the glyphs' real ascent and descent (canvas
 * measureText in the element's computed font) instead of the font's em box, which reaches well
 * above the capitals. The horizontal extent is the text's own box. Rotations and scales of every
 * ancestor apply (the four corners go through the screen matrix). Null when it cannot be measured.
 */
const inkBox = (el: SVGTextElement): [number, number, number, number] | null => {
  try {
    const bb = el.getBBox();
    const m = el.getScreenCTM();
    if (!m || bb.width <= 0) return null;
    ctx2d = ctx2d ?? document.createElement('canvas').getContext('2d');
    if (!ctx2d) return null;
    const cs = getComputedStyle(el);
    ctx2d.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const tm = ctx2d.measureText((el.textContent ?? '').trim());
    if (!(tm.fontBoundingBoxAscent > 0) || !(tm.actualBoundingBoxAscent >= 0)) return null;
    const base = bb.y + tm.fontBoundingBoxAscent;
    const y0 = base - tm.actualBoundingBoxAscent;
    const y1 = base + Math.max(0, tm.actualBoundingBoxDescent);
    const pts = [[bb.x, y0], [bb.x + bb.width, y0], [bb.x, y1], [bb.x + bb.width, y1]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  } catch {
    return null;
  }
};

/** The client box of an element: for a role element, the union of its text ink boxes and its other drawings. */
const clientBox = (el: Element): [number, number, number, number] => {
  if (el instanceof SVGTextElement) {
    const ink = inkBox(el);
    if (ink) return ink;
  }
  const r = el.getBoundingClientRect();
  return [r.left, r.top, r.right, r.bottom];
};

/**
 * A label is often a <g> around one text (Title) or a pill and its text (Tag): a group whose only
 * drawn children are texts is measured by their ink; anything else by its full box.
 */
const labelBox = (el: Element): [number, number, number, number] => {
  if (el instanceof SVGTextElement) return clientBox(el);
  const texts = Array.from(el.querySelectorAll('text'));
  const shapes = el.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, image, use, foreignObject');
  if (el instanceof SVGGElement && texts.length && shapes.length === 0) {
    const bs = texts.map(clientBox);
    return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
  }
  return clientBox(el);
};

const inDefs = (el: Element) => !!el.closest('defs, clipPath, mask, pattern, symbol, marker');

const measure = (root: Element | null, w: number): FramingItem[] => {
  const items: FramingItem[] = [];
  // boxes relative to the composition's own box (a page may sit off-screen or scaled while it loads)
  const R = root?.getBoundingClientRect();
  const ox = R?.left ?? 0;
  const oy = R?.top ?? 0;
  const k = R && R.width > 0 ? w / R.width : 1;
  const box = (el: Element): Box => {
    const [l, t, rr, b] = labelBox(el);
    return [(l - ox) * k, (t - oy) * k, (rr - ox) * k, (b - oy) * k];
  };
  // elements that carry a role (the role's element is measured whole)
  for (const el of Array.from(document.querySelectorAll('[data-frame]'))) {
    const role = el.getAttribute('data-frame') ?? '';
    if (!ROLES.has(role) || role === 'free' || OPEN.has(role) || inDefs(el)) continue;
    // a role element inside another role element is judged with its outer one (a set or bleed group is open)
    const outer = el.parentElement?.closest('[data-frame]');
    if (outer && !OPEN.has(outer.getAttribute('data-frame') ?? '')) continue;
    const b = box(el);
    if (b[2] - b[0] <= 0.5 || b[3] - b[1] <= 0.5) continue;
    const id = el.getAttribute('data-frame-id') || (el.textContent ?? '').trim().slice(0, 40) || role;
    items.push({role: role as FramingItem['role'], id, box: b, o: effectiveOpacity(el)});
  }
  // every svg text outside a label, key, prop, caption or free element: set text, never cut
  for (const el of Array.from(document.querySelectorAll('svg text'))) {
    if (inDefs(el)) continue;
    const owner = el.closest('[data-frame]');
    const role = owner?.getAttribute('data-frame');
    if (role && !OPEN.has(role)) continue;
    const t = (el.textContent ?? '').trim();
    if (!t) continue;
    const b = box(el);
    if (b[2] - b[0] <= 0.5 || b[3] - b[1] <= 0.5) continue;
    items.push({role: role === 'set' ? 'set' : 'text', id: t.slice(0, 40), box: b, o: effectiveOpacity(el)});
  }
  return items.map((it) => ({...it, box: it.box.map((v) => Math.round(v * 10) / 10) as Box, o: Math.round(it.o * 1000) / 1000}));
};

/** Mounted last in the composition when `framingProbe` is set: measures and prints one line per frame. */
export const FramingProbe: React.FC<{short: boolean}> = ({short}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const handle = delayRender(`framing probe ${frame}`);
    let done = false;
    const raf = () => new Promise<void>((res) => requestAnimationFrame(() => res()));
    const run = async () => {
      // fonts loaded, then measure until two passes one frame apart agree (a tab's first frame can be
      // measured before its layout settles)
      await document.fonts.ready;
      await raf();
      let items = measure(ref.current, width);
      for (let i = 0; i < 20; i++) {
        await raf();
        await document.fonts.ready;
        const again = measure(ref.current, width);
        const same = JSON.stringify(again) === JSON.stringify(items);
        items = again;
        if (same) break;
      }
      if (done) return;
      done = true;
      const t = framingTokens(short);
      // eslint-disable-next-line no-console
      console.log(FRAMING_PREFIX + JSON.stringify({frame, view: [width, height], tokens: t, areas: framingAreas(width, height, t), items}));
      continueRender(handle);
    };
    run().catch(() => {
      if (!done) {
        done = true;
        continueRender(handle);
      }
    });
    return () => {
      if (!done) {
        done = true;
        continueRender(handle);
      }
    };
  }, [frame, width, height, short]);
  // the reference box: the full composition, drawn nothing
  return <div ref={ref} style={{position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none', visibility: 'hidden'}} />;
};
