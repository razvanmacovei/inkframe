// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Bento keynote: a daylight launch stage. A bright silver floor ruled with hairlines carries six satin
// tiles (a 3x2 grid at 16:9, 2x3 at 9:16) that snap in one after another on a spring; each tile holds
// one quiet instrument (a compute die, a tachometer, a power bar, a rising curve, the two frame
// ratios, a spectrum). A titanium sheen sweeps the grid now and then. Slate type, cobalt and violet
// detail, one orange accent. Exports the theme slots and, in `props`, Backdrop, Frame and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
type Box = {x: number; y: number; w: number; h: number};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const FPS = 30;
const SLATE = C.ink;
const ACCENT = C.orange;

/** The six tiles: a 3x2 grid in 16:9, 2x3 in 9:16, inside the frame's safe margins. */
const tiles = (w: number, h: number, short?: boolean): Box[] => {
  const cols = short ? 2 : 3;
  const rows = short ? 3 : 2;
  const x0 = short ? 72 : 96;
  const y0 = short ? 260 : 110;
  const y1 = short ? 1330 : 900;
  const gap = short ? 22 : 24;
  const tw = (w - 2 * x0 - gap * (cols - 1)) / cols;
  const th = (y1 - y0 - gap * (rows - 1)) / rows;
  return Array.from({length: 6}, (_, i) => ({x: x0 + (i % cols) * (tw + gap), y: y0 + Math.floor(i / cols) * (th + gap), w: tw, h: th}));
};

/** How far tile i has snapped in at frame f (a spring, staggered). */
const snap = (f: number, i: number) => spring({frame: f - 2 - i * 4, fps: FPS, config: {damping: 14, stiffness: 170, mass: 0.7}});

/** One quiet instrument per tile, drawn around the tile's center at a size that fits the tile. */
const Instrument: React.FC<{i: number; b: Box; f: number}> = ({i, b, f}) => {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const k = Math.min(b.w, b.h) / 340;
  const t = f / FPS;
  switch (i) {
    case 0: {
      // a compute die: a dark package with a 4x4 core array that pulses, traces running out
      const s = 120 * k;
      return (
        <g>
          {Array.from({length: 12}).map((_, j) => {
            const a = (j / 12) * Math.PI * 2;
            return <line key={j} x1={cx + Math.cos(a) * s * 0.75} y1={cy + Math.sin(a) * s * 0.75} x2={cx + Math.cos(a) * s * 1.35} y2={cy + Math.sin(a) * s * 1.35} stroke={C.blue} strokeWidth={3 * k} opacity={0.35} />;
          })}
          <rect x={cx - s / 2} y={cy - s / 2} width={s} height={s} rx={10 * k} fill={SLATE} />
          {Array.from({length: 16}).map((_, j) => {
            const on = 0.35 + 0.65 * Math.max(0, Math.sin(t * 3 + j * 1.7));
            const c = s / 5;
            return <rect key={j} x={cx - s / 2 + c * 0.5 + (j % 4) * c} y={cy - s / 2 + c * 0.5 + Math.floor(j / 4) * c} width={c * 0.78} height={c * 0.78} rx={2} fill={j % 3 ? C.blue : C.purple} opacity={on} />;
          })}
        </g>
      );
    }
    case 1: {
      // a tachometer: 36 ticks on an arc and a needle that sweeps
      const r = 110 * k;
      const sweep = -120 + 240 * (0.5 + 0.5 * Math.sin(t * 1.3));
      return (
        <g>
          {Array.from({length: 37}).map((_, j) => {
            const a = ((-120 + j * (240 / 36) - 90) * Math.PI) / 180;
            const long = j % 6 === 0;
            return <line key={j} x1={cx + Math.cos(a) * r} y1={cy + Math.sin(a) * r} x2={cx + Math.cos(a) * (r - (long ? 22 : 12) * k)} y2={cy + Math.sin(a) * (r - (long ? 22 : 12) * k)} stroke={long ? SLATE : C.greyDark} strokeWidth={(long ? 4 : 2) * k} opacity={0.6} />;
          })}
          <line x1={cx} y1={cy} x2={cx + Math.cos(((sweep - 90) * Math.PI) / 180) * r * 0.82} y2={cy + Math.sin(((sweep - 90) * Math.PI) / 180) * r * 0.82} stroke={C.blue} strokeWidth={6 * k} strokeLinecap="round" />
          <circle cx={cx} cy={cy} r={9 * k} fill={SLATE} />
        </g>
      );
    }
    case 2: {
      // a power bar: fourteen cells that fill, the last ones in the accent
      const n = 14;
      const bw = 230 * k;
      const lit = Math.floor((n + 1) * (0.5 + 0.5 * Math.sin(t * 0.9 - 1)));
      return (
        <g>
          <rect x={cx - bw / 2 - 8 * k} y={cy - 34 * k} width={bw + 16 * k} height={68 * k} rx={12 * k} fill="none" stroke={SLATE} strokeWidth={4 * k} opacity={0.55} />
          <rect x={cx + bw / 2 + 8 * k} y={cy - 14 * k} width={10 * k} height={28 * k} rx={3} fill={SLATE} opacity={0.55} />
          {Array.from({length: n}).map((_, j) => (
            <rect key={j} x={cx - bw / 2 + j * (bw / n) + 2} y={cy - 24 * k} width={bw / n - 4} height={48 * k} rx={3} fill={j >= n - 3 ? ACCENT : C.grassDark} opacity={j < lit ? 0.85 : 0.12} />
          ))}
        </g>
      );
    }
    case 3: {
      // a rising curve over a baseline, drawn on and held
      const bw = 240 * k;
      const p = interpolate(((f % 150) + 150) % 150, [0, 60], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
      const pts = Array.from({length: 21}, (_, j) => {
        const u = j / 20;
        return [cx - bw / 2 + u * bw, cy + 60 * k - Math.pow(u, 2.2) * 130 * k] as const;
      });
      const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L');
      return (
        <g>
          <line x1={cx - bw / 2} y1={cy + 64 * k} x2={cx + bw / 2} y2={cy + 64 * k} stroke={SLATE} strokeWidth={3 * k} opacity={0.4} />
          <path d={d} fill="none" stroke={C.purple} strokeWidth={6 * k} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} opacity={0.8} />
          <circle cx={pts[20][0]} cy={pts[20][1]} r={10 * k} fill={ACCENT} opacity={p} />
        </g>
      );
    }
    case 4: {
      // the two frame ratios, a wide and a tall frame interlocked, breathing in turn
      const a = 0.5 + 0.5 * Math.sin(t * 1.1);
      return (
        <g fill="none" strokeWidth={5 * k} strokeLinejoin="round">
          <rect x={cx - 120 * k} y={cy - 60 * k} width={176 * k} height={99 * k} rx={8 * k} stroke={C.blue} opacity={0.35 + 0.45 * a} />
          <rect x={cx + 2 * k} y={cy - 96 * k} width={92 * k} height={164 * k} rx={8 * k} stroke={C.purple} opacity={0.8 - 0.45 * a} />
        </g>
      );
    }
    default: {
      // a spectrum: eighteen bands that move, the loudest in the accent
      const n = 18;
      const bw = 250 * k;
      return (
        <g>
          {Array.from({length: n}).map((_, j) => {
            const v = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.1 + j * 0.62) * Math.cos(t * 0.7 + j * 0.31));
            const hgt = 130 * k * v;
            return <rect key={j} x={cx - bw / 2 + j * (bw / n) + 2} y={cy + 66 * k - hgt} width={bw / n - 4} height={hgt} rx={2} fill={v > 0.85 ? ACCENT : C.blue} opacity={0.7} />;
          })}
          <line x1={cx - bw / 2} y1={cy - 60 * k} x2={cx + bw / 2} y2={cy - 60 * k} stroke={ACCENT} strokeWidth={2 * k} strokeDasharray={`${8 * k} ${6 * k}`} opacity={0.6} />
        </g>
      );
    }
  }
};

/** The stage: a silver floor with hairlines, the six tiles snapping in, a sheen across them now and then. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const grid = tiles(w, h, short);
  const cycle = 180;
  const sheen = interpolate(((f - 40) % cycle + cycle) % cycle, [0, 40], [-0.3, 1.3], clamp);
  const hair = 48;
  return (
    <g>
      <defs>
        <linearGradient id="bk-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f5f7fb" />
          <stop offset="0.55" stopColor={C.paper} />
          <stop offset="1" stopColor="#dfe5f0" />
        </linearGradient>
        <pattern id="bk-hair" width={hair} height={hair} patternUnits="userSpaceOnUse">
          <path d={`M${hair},0 L0,0 0,${hair}`} fill="none" stroke={SLATE} strokeWidth={1} opacity={0.05} />
        </pattern>
        <filter id="bk-lift" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx={0} dy={10} stdDeviation={12} floodColor="#1e293b" floodOpacity={0.12} />
        </filter>
        <linearGradient id="bk-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.white} />
          <stop offset="1" stopColor={C.cream} />
        </linearGradient>
        <linearGradient id="bk-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={C.white} stopOpacity={0} />
          <stop offset="0.5" stopColor={C.white} stopOpacity={0.75} />
          <stop offset="1" stopColor={C.white} stopOpacity={0} />
        </linearGradient>
        <clipPath id="bk-tiles">
          {grid.map((b, i) => (
            <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx={28} />
          ))}
        </clipPath>
      </defs>
      <rect width={w} height={h} fill="url(#bk-floor)" />
      <rect width={w} height={h} fill="url(#bk-hair)" />
      {grid.map((b, i) => {
        const k = snap(f, i);
        const s = 0.86 + 0.14 * k;
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        return (
          <g key={i} opacity={Math.min(1, k * 1.4)} transform={`translate(${cx},${cy + (1 - k) * 40}) scale(${s}) translate(${-cx},${-cy})`}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={28} fill="url(#bk-tile)" stroke="#e1e6ee" strokeWidth={1.5} filter="url(#bk-lift)" />
            <g opacity={0.5}>
              <Instrument i={i} b={b} f={f} />
            </g>
          </g>
        );
      })}
      {/* the titanium sheen: a diagonal band of light that crosses the grid */}
      <g clipPath="url(#bk-tiles)">
        <rect x={-w * 0.5 + sheen * w * 1.5} y={-h * 0.2} width={w * 0.22} height={h * 1.4} fill="url(#bk-sheen)" transform={`skewX(-20)`} opacity={0.55} />
      </g>
    </g>
  );
};

/** The drawing sits on the stage like a satin object: a soft contact shadow under everything drawn. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="bk-object" x="-20%" y="-20%" width="140%" height="150%">
        <feDropShadow dx={0} dy={8} stdDeviation={9} floodColor="#0f172a" floodOpacity={0.16} />
      </filter>
    </defs>
    <g filter="url(#bk-object)">{children}</g>
  </>
);

/** Daylight from above: a bright falloff at the top and a whisper of vignette at the corners. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const breathe = 0.5 + 0.05 * Math.sin(f / 45);
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id="bk-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity={breathe} />
          <stop offset="0.3" stopColor="#ffffff" stopOpacity={0} />
        </linearGradient>
        <radialGradient id="bk-vig" cx="50%" cy="45%" r="75%">
          <stop offset="0.7" stopColor="#64748b" stopOpacity={0} />
          <stop offset="1" stopColor="#64748b" stopOpacity={0.16} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h * 0.45} fill="url(#bk-sky)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#bk-vig)" />
    </g>
  );
};

/** A neat side part. */
const SidePart: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.4},0,-90)` : undefined}>
    <RPoly pts={[[-82, -60], [-80, -104], [-40, -132], [10, -136], [58, -124], [86, -92], [88, -62], [60, -96], [6, -104], [-30, -100], [-58, -86]]} fill={color} seed={seed + 'part'} sw={5} amp={0.6} />
  </g>
);

/** The presenter: a slate crew neck, grey trousers, a neat side part. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={SidePart} hairColor={C.hairBrown} shirt={C.navy} pants={C.greyDark} seed="keynote" {...p} />
);

/** The project name in slate lettering with the orange square after it. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const half = (T.brand.name.length * size * 0.62) / 2;
  return (
    <g>
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={SLATE} letterSpacing={size * 0.02}>{T.brand.name}</text>
      <rect x={half + size * 0.18} y={-size * 0.3} width={size * 0.28} height={size * 0.28} rx={size * 0.05} fill={ACCENT} />
    </g>
  );
};

/** The label as a keynote chip: a white pill with a hairline edge and slate type. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.5 + size * 1.2;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={size * 0.67} fill={C.white} stroke="#d5dbe5" strokeWidth={2} />
      <circle cx={x - wd / 2 + size * 0.6} cy={y - size * 0.28} r={size * 0.14} fill={ACCENT} />
      <text x={x + size * 0.2} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.8} fill={SLATE}>{text}</text>
    </g>
  );
};

/** The chapter card: an orange shutter blade crosses the frame, the silver stage stays with a chapter chip and the title in slate. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const blade = interpolate(f, [0, 14], [-1, 1.4], {...clamp, easing: Easing.inOut(Easing.quad)});
  const outBlade = interpolate(f, [duration - 14, duration - 1], [-1, 1.4], {...clamp, easing: Easing.inOut(Easing.quad)});
  const stage = interpolate(f, [5, 9], [0, 1], clamp) * interpolate(f, [duration - 8, duration - 4], [1, 0], clamp);
  const k = spring({frame: f - 10, fps: FPS, config: {damping: 15, stiffness: 160, mass: 0.7}});
  const lines = titleLines(title);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(120, 1500 / (longest * 0.6));
  const Blade: React.FC<{p: number; color: string}> = ({p, color}) => (
    <path d={`M${-600 + p * 2600},0 L${p * 2600},0 L${-420 + p * 2600},1080 L${-1020 + p * 2600},1080 Z`} fill={color} />
  );
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g opacity={stage}>
          <Backdrop w={1920} h={1080} />
          <rect width={1920} height={1080} fill={C.paper} opacity={0.82} />
          <g opacity={Math.min(1, k * 1.3)} transform={`translate(0,${(1 - k) * 40})`}>
            {first && (
              <g transform="translate(960,230)">
                <Wordmark size={50} />
              </g>
            )}
            <rect x={960 - 150} y={first ? 330 : 360} width={300} height={64} rx={32} fill={C.white} stroke="#d5dbe5" strokeWidth={2} />
            <text x={960} y={(first ? 330 : 360) + 45} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={34} fill={C.blue}>{`Chapter ${String(index).padStart(2, '0')}`}</text>
            {lines.map((l, i) => (
              <text key={i} x={960} y={(lines.length > 1 ? 560 : 620) + i * size * 1.1} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={SLATE}>{l}</text>
            ))}
            <rect x={960 - 60} y={lines.length > 1 ? 560 + size * 1.1 + 50 : 680} width={120} height={8} rx={4} fill={ACCENT} />
          </g>
        </g>
        {f < 16 && <Blade p={blade} color={ACCENT} />}
        {f >= duration - 15 && <Blade p={outBlade} color={SLATE} />}
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the stage, the presenter waves, the name and the closing line in the middle tiles. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <rect width={1920} height={1080} fill={C.paper} opacity={0.6} />
        <Frame w={1920} h={1080}>
          <Mascot x={420} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1180,470)">
          <Wordmark size={92} />
        </g>
        <text x={1180} y={580} textAnchor="middle" fontFamily={FONT_HAND} fontSize={56} fill={C.greyDark}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Label};
