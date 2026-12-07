// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Launch shot helpers (`import {...} from 'inkframe/launch'`), for product and open-source launch videos
// (the optional kit/launch module and its template). The ideas follow the upstream launch styles (a bento
// spec wall, a terminal that types, a before/after wipe, a versus split, a pricing tier spotlight, a stat
// counter); the code is our own and draws everything in SVG with the theme palette and fonts, so each
// helper looks right on every theme (bento-keynote, terminal, quant-terminal, liquid-glass, ...).
//
//   <BentoGrid tiles={[{title: 'Local', value: '0 ms'}, ...]} focus={2} at={6} />
//   <Terminal lines={[{cmd: 'npx your-tool init'}, {out: 'ready in 1.2 s'}]} at={4} />
//   <BeforeAfter before={<Messy />} after={<Clean />} at={10} dur={40} />
//   <Versus left={{name: 'Old way'}} right={{name: 'New way'}} rows={[{label: 'Setup', a: 0.3, b: 0.9}]} />
//   <PricingTiers tiers={[...]} spotlight={1} badge="most picked" />
//   <StatCounter value={12400} suffix="+" label="weekly installs" />
//
// Every helper is a pure function of the frame (useCurrentFrame) and its props: no Math.random, no clock,
// so any frame renders the same pixels on its own. `at` is the frame of the shot where the helper starts
// (default 0). Text carries data-frame="label" so the framing probe and the read check measure it. The
// timing follows the progressive build of the skills: the container first, then the main motion, then
// the punch, then a hold.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {springAt} from './draw/anim';
import {RRect} from './draw/rough';
import {frameZones} from './portrait';
import {C, FONT_HAND, FONT_MARKER} from './theme';
import {FPS} from './tokens';

// ------------------------------------------------------------------ pure timing and layout (tested)
export type Rect = {x: number; y: number; w: number; h: number};
/** [x0, y0, x1, y1] in frame pixels. */
export type BoxArr = [number, number, number, number];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Cubic ease in and out on 0..1. */
export const easeInOut = (t: number): number => {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
/** Cubic ease out on 0..1. */
export const easeOut = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
/** 0..1 over `dur` frames from `at`, eased in and out. */
export const progress = (frame: number, at: number, dur: number): number => easeInOut(dur <= 0 ? (frame >= at ? 1 : 0) : (frame - at) / dur);
/** The theme's pop spring from frame `at` (0 before it): a container snapping in. */
export const snap = (frame: number, at: number): number => (frame < at ? 0 : springAt(frame - at, FPS, 'pop'));

/** The default layout box of a helper: the content area under the title band and above the captions,
 * per aspect (a Short: the theme's portrait subject zone, inside the platform safe area). */
export const launchBox = (short: boolean): BoxArr => {
  if (!short) return [140, 250, 1780, 860];
  const z = frameZones(true).subject;
  return [z.x0, z.y0, z.x1, z.y1];
};

/** A font size that keeps `text` inside `maxW` (glyphs about 0.56 of the size wide), never above `size`. */
export const fitSize = (text: string, size: number, maxW: number): number => Math.max(8, Math.min(size, maxW / Math.max(1, text.length * 0.56)));

/** Cells of a bento grid: tiles placed row by row in `cols` columns, a `wide` tile spanning two. */
export const bentoCells = (tiles: {wide?: boolean}[], box: BoxArr, cols: number, gap: number): Rect[] => {
  const pos: {c: number; r: number; span: number}[] = [];
  let c = 0;
  let r = 0;
  for (const t of tiles) {
    const span = t.wide && cols > 1 ? 2 : 1;
    if (c + span > cols) {
      c = 0;
      r++;
    }
    pos.push({c, r, span});
    c += span;
    if (c >= cols) {
      c = 0;
      r++;
    }
  }
  const rows = Math.max(1, (pos.length ? pos[pos.length - 1].r : 0) + 1);
  const [x0, y0, x1, y1] = box;
  const cw = (x1 - x0 - gap * (cols - 1)) / cols;
  const rh = (y1 - y0 - gap * (rows - 1)) / rows;
  return pos.map((p) => ({x: x0 + p.c * (cw + gap), y: y0 + p.r * (rh + gap), w: cw * p.span + gap * (p.span - 1), h: rh}));
};

export type TermLine = {cmd?: string; out?: string};
/** What a terminal shows at `frame`: commands typed at `cps` characters a second, each output line
 * appearing whole `outDelay` frames after the line before it is complete. */
export const typedLines = (lines: TermLine[], frame: number, at = 0, cps = 24, outDelay = 6): {shown: {kind: 'cmd' | 'out'; text: string}[]; typing: number; done: boolean} => {
  const perChar = FPS / cps;
  let t = at;
  const shown: {kind: 'cmd' | 'out'; text: string}[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.cmd !== undefined) {
      const len = l.cmd.length;
      const n = Math.max(0, Math.min(len, Math.floor((frame - t) / perChar)));
      if (frame < t) return {shown, typing: -1, done: false};
      shown.push({kind: 'cmd', text: l.cmd.slice(0, n)});
      if (n < len) return {shown, typing: shown.length - 1, done: false};
      t += len * perChar + outDelay;
    } else {
      if (frame < t) return {shown, typing: -1, done: false};
      shown.push({kind: 'out', text: l.out ?? ''});
      t += outDelay;
    }
  }
  return {shown, typing: -1, done: true};
};

/** The counter value at `frame`: from `from` to `to` over `dur` frames from `at`, eased out. */
export const countAt = (frame: number, at: number, dur: number, from: number, to: number): number => from + (to - from) * easeOut(dur <= 0 ? 1 : (frame - at) / dur);
/** A number with `decimals` places and thousands separators (1,240.5). */
export const formatCount = (v: number, decimals = 0): string => {
  const s = Math.abs(v).toFixed(decimals);
  const [int, frac] = s.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (v < 0 && Number(s) !== 0 ? '-' : '') + grouped + (frac ? '.' + frac : '');
};

// ------------------------------------------------------------------ shared drawing
const Txt: React.FC<{x: number; y: number; text: string; size: number; maxW: number; fill: string; font?: string; anchor?: 'start' | 'middle' | 'end'; opacity?: number}> = ({
  x, y, text, size, maxW, fill, font = FONT_HAND, anchor = 'middle', opacity,
}) => (
  <text data-frame="label" x={x} y={y} textAnchor={anchor} fontFamily={font} fontSize={fitSize(text, size, maxW)} fill={fill} opacity={opacity}>
    {text}
  </text>
);

/** Scale a group around (cx, cy). */
const scaled = (cx: number, cy: number, s: number) => `translate(${cx},${cy}) scale(${s}) translate(${-cx},${-cy})`;

// ------------------------------------------------------------------ BentoGrid
export type BentoTile = {title: string; value?: string; note?: string; color?: string; wide?: boolean};
export const BentoGrid: React.FC<{
  tiles: BentoTile[];
  short?: boolean;
  box?: BoxArr;
  cols?: number;
  gap?: number;
  at?: number;
  /** Frames between two tiles snapping in (default 4). */
  stagger?: number;
  /** A tile index to spotlight: the others dim. */
  focus?: number;
  /** The frame (of the shot) the focus starts dimming the others (default: after the last tile lands). */
  focusAt?: number;
}> = ({tiles, short = false, box, cols, gap = 24, at = 0, stagger = 4, focus, focusAt}) => {
  const f = useCurrentFrame();
  const b = box ?? launchBox(short);
  const k = cols ?? (short ? 2 : 3);
  const cells = bentoCells(tiles, b, k, gap);
  const fAt = focusAt ?? at + stagger * tiles.length + 12;
  const dim = focus === undefined ? 0 : progress(f, fAt, 10);
  return (
    <g data-launch="bento">
      {tiles.map((t, i) => {
        const r = cells[i];
        const s = snap(f, at + i * stagger);
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const on = focus === i;
        const alpha = on ? 1 : 1 - 0.7 * dim;
        const accent = t.color ?? (i % 3 === 0 ? C.blue : i % 3 === 1 ? C.purple : C.orange);
        const vSize = Math.min(r.h * 0.38, 120);
        return (
          <g key={i} transform={scaled(cx, cy, 0.85 + 0.15 * s + (on ? 0.04 * dim : 0))} opacity={Math.min(1, s * 1.4) * alpha}>
            <RRect x={r.x} y={r.y} w={r.w} h={r.h} r={22} fill={C.white} stroke={on ? accent : C.grey} sw={on ? 6 : 3} seed={'bento' + i} />
            <rect x={r.x + 28} y={r.y + 26} width={56} height={8} rx={4} fill={accent} />
            {t.value ? <Txt x={cx} y={cy + vSize * 0.2} text={t.value} size={vSize} maxW={r.w - 48} fill={C.ink} font={FONT_MARKER} /> : null}
            <Txt x={cx} y={r.y + r.h - 34} text={t.title} size={Math.min(44, r.h * 0.16)} maxW={r.w - 48} fill={C.greyDark} />
            {t.note ? <Txt x={cx} y={r.y + 62} text={t.note} size={30} maxW={r.w - 120} fill={accent} /> : null}
          </g>
        );
      })}
    </g>
  );
};

// ------------------------------------------------------------------ Terminal
export const Terminal: React.FC<{
  lines: TermLine[];
  short?: boolean;
  box?: BoxArr;
  title?: string;
  at?: number;
  /** Characters typed a second (default 24). */
  cps?: number;
  size?: number;
}> = ({lines, short = false, box, title = 'terminal', at = 0, cps = 24, size}) => {
  const f = useCurrentFrame();
  const fs = size ?? (short ? 46 : 44);
  const lh = fs * 1.45;
  // without a box the window is as tall as its lines need, centered in the content area
  const area = launchBox(short);
  const need = Math.min(area[3] - area[1], 64 + 60 + lh * Math.max(2, lines.length) + 30);
  const mid = (area[1] + area[3]) / 2;
  const [x0, y0, x1, y1] = box ?? [area[0], mid - need / 2, area[2], mid + need / 2];
  const w = x1 - x0;
  const h = y1 - y0;
  const s = snap(f, at);
  const {shown, typing, done} = typedLines(lines, f, at + 10, cps);
  const blink = Math.floor(f / 15) % 2 === 0;
  const maxRows = Math.max(1, Math.floor((h - 120) / lh));
  const rows = shown.slice(-maxRows);
  const off = shown.length - rows.length;
  return (
    <g data-launch="terminal" transform={scaled(x0 + w / 2, y0 + h / 2, 0.92 + 0.08 * s)} opacity={Math.min(1, s * 1.4)}>
      <RRect x={x0} y={y0} w={w} h={h} r={20} fill={C.navy} stroke={C.ink} sw={5} seed="term" />
      <rect x={x0} y={y0} width={w} height={64} rx={20} fill={C.ink} />
      {[C.red, C.yellow, C.grass].map((c, i) => (
        <circle key={i} cx={x0 + 40 + i * 34} cy={y0 + 32} r={11} fill={c} />
      ))}
      <Txt x={x0 + w / 2} y={y0 + 44} text={title} size={30} maxW={w - 260} fill={C.grey} />
      {rows.map((l, i) => {
        const y = y0 + 64 + 30 + lh * (i + 0.75);
        const isTyping = off + i === typing || (done && i === rows.length - 1 && l.kind === 'cmd');
        const prompt = l.kind === 'cmd' ? '$ ' : '';
        const text = prompt + l.text + (isTyping && blink ? '_' : '');
        return (
          <text key={i} data-frame="label" x={x0 + 40} y={y} fontFamily={FONT_HAND} fontSize={fitSize(prompt + l.text + '_', fs, w - 80)}
            fill={l.kind === 'cmd' ? C.cream : C.grass}>
            {text}
          </text>
        );
      })}
    </g>
  );
};

// ------------------------------------------------------------------ BeforeAfter
export const BeforeAfter: React.FC<{
  before: React.ReactNode;
  after: React.ReactNode;
  short?: boolean;
  box?: BoxArr;
  at?: number;
  /** Frames of the wipe (default 40). */
  dur?: number;
  labels?: [string, string];
  /** A clip id unique in the shot (default "launch-wipe"). */
  id?: string;
}> = ({before, after, short = false, box, at = 0, dur = 40, labels = ['before', 'after'], id = 'launch-wipe'}) => {
  const f = useCurrentFrame();
  const [x0, y0, x1, y1] = box ?? launchBox(short);
  const w = x1 - x0;
  const h = y1 - y0;
  const p = progress(f, at + 8, dur);
  const seam = x0 + w * p;
  const s = snap(f, at);
  return (
    <g data-launch="wipe" opacity={Math.min(1, s * 1.4)}>
      <defs>
        <clipPath id={`${id}-before`}>
          <rect x={seam} y={y0} width={Math.max(0, x1 - seam)} height={h} />
        </clipPath>
        <clipPath id={`${id}-after`}>
          <rect x={x0} y={y0} width={Math.max(0, seam - x0)} height={h} />
        </clipPath>
      </defs>
      <RRect x={x0} y={y0} w={w} h={h} r={18} fill={C.cream} stroke={C.ink} sw={4} seed="wipe" />
      <g clipPath={`url(#${id}-before)`}>{before}</g>
      <g clipPath={`url(#${id}-after)`}>{after}</g>
      {p > 0 && p < 1 ? (
        <g>
          <line x1={seam} y1={y0} x2={seam} y2={y1} stroke={C.orange} strokeWidth={8} />
          <circle cx={seam} cy={y0 + h / 2} r={30} fill={C.orange} stroke={C.ink} strokeWidth={4} />
        </g>
      ) : null}
      <Txt x={x1 - 30} y={y0 + 60} text={labels[0]} size={40} maxW={w / 2 - 60} fill={C.greyDark} anchor="end" opacity={1 - p} />
      <Txt x={x0 + 30} y={y0 + 60} text={labels[1]} size={40} maxW={w / 2 - 60} fill={C.ink} anchor="start" opacity={p} />
    </g>
  );
};

// ------------------------------------------------------------------ Versus
export type VersusSide = {name: string; score?: string; color?: string};
export type VersusRow = {label: string; a: number; b: number};
export const Versus: React.FC<{
  left: VersusSide;
  right: VersusSide;
  rows: VersusRow[];
  short?: boolean;
  box?: BoxArr;
  at?: number;
  /** Frames between two rows (default 10). */
  stagger?: number;
}> = ({left, right, rows, short = false, box, at = 0, stagger = 10}) => {
  const f = useCurrentFrame();
  const [x0, y0, x1, y1] = box ?? launchBox(short);
  const w = x1 - x0;
  const h = y1 - y0;
  const cx = x0 + w / 2;
  const plateH = short ? 170 : 140;
  const slide = easeOut((f - at) / 14);
  const ca = left.color ?? C.blue;
  const cb = right.color ?? C.orange;
  const rowTop = y0 + plateH + 50;
  const rowH = Math.min(short ? 180 : 110, (y1 - rowTop) / Math.max(1, rows.length));
  const half = w / 2 - 40;
  const plate = (side: VersusSide, c: string, sign: -1 | 1) => {
    const px = sign < 0 ? x0 : cx + 20;
    return (
      <g transform={`translate(${sign * (1 - slide) * w * 0.5},0)`}>
        <RRect x={px} y={y0} w={w / 2 - 20} h={plateH} r={18} fill={c} stroke={C.ink} sw={5} seed={'vs' + sign} />
        <Txt x={px + (w / 2 - 20) / 2} y={y0 + plateH * (side.score ? 0.42 : 0.62)} text={side.name} size={short ? 58 : 56} maxW={w / 2 - 80} fill={C.white} font={FONT_MARKER} />
        {side.score ? <Txt x={px + (w / 2 - 20) / 2} y={y0 + plateH * 0.84} text={side.score} size={44} maxW={w / 2 - 80} fill={C.white} /> : null}
      </g>
    );
  };
  return (
    <g data-launch="versus">
      {plate(left, ca, -1)}
      {plate(right, cb, 1)}
      <g transform={scaled(cx, y0 + plateH / 2, snap(f, at + 12))}>
        <circle cx={cx} cy={y0 + plateH / 2} r={54} fill={C.yellow} stroke={C.ink} strokeWidth={5} />
        <text data-frame="label" x={cx} y={y0 + plateH / 2 + 17} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={48} fill={C.ink}>VS</text>
      </g>
      {rows.map((r, i) => {
        const p = progress(f, at + 20 + i * stagger, 18);
        const y = rowTop + i * rowH;
        const barY = y + rowH * 0.5;
        const bh = Math.min(34, rowH * 0.3);
        const wa = half * clamp01(r.a) * p;
        const wb = half * clamp01(r.b) * p;
        const lead = p >= 1 ? (r.a > r.b ? -1 : r.b > r.a ? 1 : 0) : 0;
        return (
          <g key={i}>
            <Txt x={cx} y={y + rowH * 0.3} text={r.label} size={short ? 42 : 36} maxW={w * 0.6} fill={C.ink} />
            <rect x={cx - 10 - wa} y={barY} width={wa} height={bh} rx={bh / 2} fill={ca} opacity={lead === 1 ? 0.45 : 1} />
            <rect x={cx + 10} y={barY} width={wb} height={bh} rx={bh / 2} fill={cb} opacity={lead === -1 ? 0.45 : 1} />
          </g>
        );
      })}
    </g>
  );
};

// ------------------------------------------------------------------ PricingTiers
export type Tier = {name: string; price: string; period?: string; features?: string[]};
export const PricingTiers: React.FC<{
  tiers: Tier[];
  /** The tier index in the spotlight. */
  spotlight: number;
  badge?: string;
  short?: boolean;
  box?: BoxArr;
  at?: number;
  /** The frame (of the shot) the spotlight lands (default: after every card is in). */
  spotAt?: number;
}> = ({tiers, spotlight, badge, short = false, box, at = 0, spotAt}) => {
  const f = useCurrentFrame();
  const [x0, y0, x1, y1] = box ?? launchBox(short);
  const n = Math.max(1, tiers.length);
  const gap = 30;
  const sAt = spotAt ?? at + n * 6 + 14;
  const lift = progress(f, sAt, 14);
  const cells: Rect[] = short
    ? tiers.map((_, i) => ({x: x0, y: y0 + i * ((y1 - y0 + gap) / n), w: x1 - x0, h: (y1 - y0 + gap) / n - gap}))
    : tiers.map((_, i) => ({x: x0 + i * ((x1 - x0 + gap) / n), y: y0 + 40, w: (x1 - x0 + gap) / n - gap, h: y1 - y0 - 40}));
  const order = tiers.map((_, i) => i).sort((a, b) => (a === spotlight ? 1 : b === spotlight ? -1 : a - b));
  return (
    <g data-launch="pricing">
      {order.map((i) => {
        const t = tiers[i];
        const r = cells[i];
        const on = i === spotlight;
        const s = snap(f, at + i * 6);
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const k = (0.88 + 0.12 * s) * (on ? 1 + 0.06 * lift : 1 - 0.04 * lift);
        const feats = (t.features ?? []).slice(0, short ? 1 : 3);
        return (
          <g key={i} transform={scaled(cx, cy, k)} opacity={Math.min(1, s * 1.4) * (on ? 1 : 1 - 0.35 * lift)}>
            <RRect x={r.x} y={r.y} w={r.w} h={r.h} r={22} fill={on ? C.ink : C.white} stroke={on ? C.orange : C.grey} sw={on ? 4 + 4 * lift : 3} seed={'tier' + i} />
            <Txt x={cx} y={r.y + (short ? r.h * 0.34 : on && badge ? 100 : 80)} text={t.name} size={short ? 44 : 46} maxW={r.w - 60} fill={on ? C.cream : C.greyDark} />
            <Txt x={cx} y={r.y + (short ? r.h * 0.74 : r.h * 0.42)} text={t.price + (t.period ? ' ' + t.period : '')} size={short ? 80 : 84} maxW={r.w - 60} fill={on ? C.white : C.ink} font={FONT_MARKER} />
            {feats.map((ft, j) => (
              <Txt key={j} x={cx} y={short ? r.y + r.h * 0.94 : r.y + r.h * 0.6 + j * 52} text={ft} size={34} maxW={r.w - 60} fill={on ? C.grey : C.greyDark} />
            ))}
            {on && badge ? (
              <g opacity={lift}>
                <RRect x={cx - 150} y={r.y - 34} w={300} h={64} r={32} fill={C.orange} stroke={C.ink} sw={4} seed="badge" />
                <Txt x={cx} y={r.y + 10} text={badge} size={34} maxW={260} fill={C.white} />
              </g>
            ) : null}
          </g>
        );
      })}
    </g>
  );
};

// ------------------------------------------------------------------ StatCounter
export const StatCounter: React.FC<{
  value: number;
  from?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  label?: string;
  x?: number;
  y?: number;
  size?: number;
  color?: string;
  at?: number;
  /** Frames of the count (default 40); the punch lands when it ends. */
  dur?: number;
  maxW?: number;
}> = ({value, from = 0, prefix = '', suffix = '', decimals = 0, label, x = 960, y = 560, size = 220, color, at = 0, dur = 40, maxW = 1500}) => {
  const f = useCurrentFrame();
  const v = f < at ? from : countAt(f, at, dur, from, value);
  const land = at + dur;
  const punch = f < land ? 0 : 1 - snap(f, land);
  const text = prefix + formatCount(v, decimals) + suffix;
  const full = prefix + formatCount(value, decimals) + suffix;
  const fs = fitSize(full, size, maxW);
  const s = snap(f, at - 6);
  return (
    <g data-launch="stat" transform={scaled(x, y, (0.8 + 0.2 * s) * (1 + 0.1 * Math.max(0, punch)))} opacity={Math.min(1, s * 1.4)}>
      <text data-frame="label" x={x} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={fs} fill={color ?? C.ink}>
        {text}
      </text>
      {label ? <Txt x={x} y={y + fs * 0.32 + 60} text={label} size={56} maxW={maxW} fill={C.greyDark} /> : null}
    </g>
  );
};
