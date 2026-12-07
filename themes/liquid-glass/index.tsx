// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Liquid glass: an editorial gallery in alabaster daylight. An optical mobile hangs in the room: a
// thin balanced arm carries a crimson and a cobalt sphere that swing slowly, and clear glass optics
// (a convex disc and annular lenses with a blue edge and a white glint) turn on their threads, narrowing
// to an edge and opening again. Soft shadows pool on the pale floor. Calm, long eases. Exports the
// theme slots and, in `props`, Backdrop, Lens and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {FONT_HAND} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ALABASTER = '#fbf9f5';
const INK = '#14161c';
const CRIMSON = '#e11d48';
const COBALT = '#2f5fd0';
const EDGE = '#93c5fd';
const SLATE = '#5a5e6b';

/** The shared glass gradients (one set per drawing, ids prefixed). */
const GlassDefs: React.FC<{id: string}> = ({id}) => (
  <defs>
    <radialGradient id={`${id}-glass`} cx="38%" cy="34%" r="70%">
      <stop offset="0" stopColor="#ffffff" stopOpacity={0.75} />
      <stop offset="0.55" stopColor="#eaf3ff" stopOpacity={0.28} />
      <stop offset="1" stopColor={EDGE} stopOpacity={0.5} />
    </radialGradient>
    <radialGradient id={`${id}-red`} cx="35%" cy="32%" r="75%">
      <stop offset="0" stopColor="#ff8aa3" />
      <stop offset="0.5" stopColor={CRIMSON} />
      <stop offset="1" stopColor="#8a0f2c" />
    </radialGradient>
    <radialGradient id={`${id}-blue`} cx="35%" cy="32%" r="75%">
      <stop offset="0" stopColor="#9db8ff" />
      <stop offset="0.5" stopColor={COBALT} />
      <stop offset="1" stopColor="#14306e" />
    </radialGradient>
    <filter id={`${id}-soft`} x="-50%" y="-200%" width="200%" height="500%">
      <feGaussianBlur stdDeviation={10} />
    </filter>
  </defs>
);

/**
 * A glass optic turning on its thread: `turn` is the angle in radians (0 faces the viewer, pi/2 is
 * edge-on). `ring` > 0 makes it annular (the hole's share of the radius).
 */
const Lens: React.FC<{cx: number; cy: number; r: number; turn: number; ring?: number; id?: string}> = ({cx, cy, r, turn, ring = 0, id = 'lg'}) => {
  const rx = Math.max(r * 0.06, r * Math.abs(Math.cos(turn)));
  const hole = ring > 0 ? `M${cx - rx * ring},${cy} a${rx * ring},${r * ring} 0 1 0 ${rx * ring * 2},0 a${rx * ring},${r * ring} 0 1 0 ${-rx * ring * 2},0 Z` : '';
  const outer = `M${cx - rx},${cy} a${rx},${r} 0 1 0 ${rx * 2},0 a${rx},${r} 0 1 0 ${-rx * 2},0 Z`;
  return (
    <g>
      <path d={outer + hole} fill={`url(#${id}-glass)`} fillRule="evenodd" stroke={EDGE} strokeWidth={Math.max(3, r * 0.05)} />
      {ring > 0 && <ellipse cx={cx} cy={cy} rx={rx * ring} ry={r * ring} fill="none" stroke={EDGE} strokeWidth={2} opacity={0.8} />}
      <path d={`M${cx - rx * 0.62},${cy - r * 0.42} A${rx * 0.78},${r * 0.78} 0 0 1 ${cx - rx * 0.05},${cy - r * 0.76}`} fill="none" stroke="#ffffff" strokeWidth={Math.max(3, r * 0.07)} strokeLinecap="round" opacity={0.9} />
      <rect x={cx - 3} y={cy - r - 14} width={6} height={16} rx={2} fill={SLATE} />
    </g>
  );
};

/**
 * The mobile: a thread from `top` to the arm's pivot at (x, y); the arm tilts slowly and carries the
 * crimson sphere on the left and the cobalt one on the right, a turning annular lens in between.
 */
const Mobile: React.FC<{x: number; y: number; top: number; span: number; k: number; f: number; floor: number; id: string}> = ({x, y, top, span, k, f, floor, id}) => {
  const tilt = 4 * Math.sin(f / 70);
  const a = (tilt * Math.PI) / 180;
  const ends = [-span / 2, span / 2].map((dx, i) => ({x: x + dx * Math.cos(a), y: y + dx * Math.sin(a), drop: (i ? 130 : 100) * k, r: (i ? 40 : 50) * k}));
  const swing = (i: number) => 10 * k * Math.sin(f / (55 + i * 13) + i);
  return (
    <g>
      {ends.map((e, i) => (
        <ellipse key={'s' + i} cx={e.x + swing(i)} cy={floor + 8} rx={e.r * 1.6} ry={e.r * 0.3} fill={INK} opacity={0.12} filter={`url(#${id}-soft)`} />
      ))}
      <line x1={x} y1={top} x2={x} y2={y} stroke={SLATE} strokeWidth={2} />
      <line x1={ends[0].x} y1={ends[0].y} x2={ends[1].x} y2={ends[1].y} stroke={INK} strokeWidth={4 * k} strokeLinecap="round" />
      <circle cx={x} cy={y} r={6 * k} fill={INK} />
      {ends.map((e, i) => (
        <g key={i}>
          <line x1={e.x} y1={e.y} x2={e.x + swing(i)} y2={e.y + e.drop} stroke={SLATE} strokeWidth={1.5} />
          <circle cx={e.x + swing(i)} cy={e.y + e.drop + e.r} r={e.r} fill={`url(#${id}-${i ? 'blue' : 'red'})`} />
          <circle cx={e.x + swing(i) - e.r * 0.35} cy={e.y + e.drop + e.r * 0.62} r={e.r * 0.16} fill="#ffffff" opacity={0.7} />
        </g>
      ))}
      <line x1={x + span * 0.12} y1={y + span * 0.12 * Math.sin(a)} x2={x + span * 0.12} y2={y + 60 * k} stroke={SLATE} strokeWidth={1.5} />
      <Lens cx={x + span * 0.12} cy={y + 60 * k + 62 * k} r={62 * k} turn={f / 48} ring={0.55} id={id} />
    </g>
  );
};

/** The gallery: an alabaster wall and floor, a soft window light, the mobile and a big turning disc. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1290 : 900;
  const drift = Math.sin(f / 90) * 18;
  return (
    <g>
      <GlassDefs id="lg" />
      <defs>
        <linearGradient id="lg-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor={ALABASTER} />
        </linearGradient>
        <linearGradient id="lg-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efe9df" />
          <stop offset="1" stopColor="#f7f3ec" />
        </linearGradient>
        <linearGradient id="lg-window" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity={0.9} />
          <stop offset="1" stopColor="#ffffff" stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill="url(#lg-wall)" />
      <path d={`M${w * 0.05},0 L${w * 0.32},0 L${w * 0.55},${ground} L${w * 0.2},${ground} Z`} fill="url(#lg-window)" opacity={0.6} />
      <rect x={0} y={ground} width={w} height={h - ground} fill="url(#lg-floor)" />
      <line x1={0} y1={ground} x2={w} y2={ground} stroke="#e4ddd0" strokeWidth={2} />
      {short ? (
        <>
          {/* a standing mobile at the lower right, beside the figure */}
          <line x1={w * 0.8} y1={ground} x2={w * 0.8} y2={ground - 330} stroke={SLATE} strokeWidth={3} />
          <ellipse cx={w * 0.8} cy={ground} rx={60} ry={10} fill={INK} opacity={0.15} />
          <Mobile x={w * 0.8} y={ground - 330} top={ground - 330} span={240} k={0.75} f={f} floor={ground} id="lg" />
          <Lens cx={w * 0.86 + drift * 0.5} cy={250} r={70} turn={f / 64 + 1} id="lg" />
          <line x1={w * 0.86 + drift * 0.5} y1={0} x2={w * 0.86 + drift * 0.5} y2={166} stroke={SLATE} strokeWidth={1.5} />
        </>
      ) : (
        <>
          <Mobile x={w * 0.42} y={80} top={-10} span={420} k={1} f={f} floor={ground} id="lg" />
          <line x1={w * 0.8 + drift} y1={-10} x2={w * 0.8 + drift} y2={86} stroke={SLATE} strokeWidth={1.5} />
          <Lens cx={w * 0.8 + drift} cy={200} r={100} turn={f / 64 + 1} id="lg" />
          <ellipse cx={w * 0.8 + drift} cy={ground + 8} rx={120 * Math.max(0.15, Math.abs(Math.cos(f / 64 + 1)))} ry={16} fill={EDGE} opacity={0.25} filter="url(#lg-soft)" />
        </>
      )}
    </g>
  );
};

/** The figures stand in daylight: a soft shadow under everything drawn. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="lg-object" x="-20%" y="-20%" width="140%" height="150%">
        <feDropShadow dx={10} dy={12} stdDeviation={12} floodColor={INK} floodOpacity={0.12} />
      </filter>
    </defs>
    <g filter="url(#lg-object)">{children}</g>
  </>
);

/** A light that breathes in from the window side and a warm whisper of vignette. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="lg-leak" cx="10%" cy="0%" r="80%">
          <stop offset="0" stopColor="#fff6e6" stopOpacity={0.35 + 0.08 * Math.sin(f / 80)} />
          <stop offset="1" stopColor="#fff6e6" stopOpacity={0} />
        </radialGradient>
        <radialGradient id="lg-vig" cx="50%" cy="50%" r="75%">
          <stop offset="0.7" stopColor="#8a7f6e" stopOpacity={0} />
          <stop offset="1" stopColor="#8a7f6e" stopOpacity={0.14} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#lg-leak)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#lg-vig)" />
    </g>
  );
};

/** A sleek chin-length bob. */
const Bob: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.3},0,-80)` : undefined}>
    <RPoly pts={[[-104, 30], [-102, -60], [-74, -112], [-20, -132], [40, -128], [86, -100], [104, -50], [106, 30], [80, 24], [82, -40], [40, -84], [-30, -90], [-78, -50], [-80, 24]]} fill={color} seed={seed + 'bob'} sw={5} amp={0.5} />
  </g>
);

/** The curator: a black turtleneck, slate trousers, round glasses, a sleek bob. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Bob} hairColor="#2a2622" shirt={INK} pants={SLATE} glasses seed="glass" {...p} />
);

/** The project name in ink with a small glass ring and a crimson point. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const half = (T.brand.name.length * size * 0.56) / 2;
  return (
    <g>
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size * 1.1} fill={INK} letterSpacing={size * 0.06}>{T.brand.name}</text>
      <circle cx={half + size * 0.5} cy={-size * 0.35} r={size * 0.26} fill="none" stroke={EDGE} strokeWidth={size / 14} />
      <circle cx={half + size * 0.5} cy={-size * 0.35} r={size * 0.09} fill={CRIMSON} />
    </g>
  );
};

/** The label as a frosted glass plate: pale, a blue edge, ink type. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.46 + size * 1.4;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={size * 0.3} fill="#ffffff" fillOpacity={0.82} stroke={EDGE} strokeWidth={3} />
      <path d={`M${x - wd / 2 + size * 0.3},${y - size * 0.8} L${x - wd / 2 + size * 1.6},${y - size * 0.8}`} stroke="#ffffff" strokeWidth={4} strokeLinecap="round" />
      <text x={x} y={y} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size * 0.9} fill={INK}>{text}</text>
    </g>
  );
};

/** The chapter card: alabaster, the title in ink; a lens glides across and magnifies the title under it. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 18], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});
  const outK = interpolate(f, [duration - 16, duration - 1], [1, 0], {...clamp, easing: Easing.inOut(Easing.sin)});
  const lx = interpolate(f, [0, duration], [260, 1660], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const ly = 560;
  const r = 210;
  const lines = titleLines(title);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(124, 1500 / (longest * 0.55));
  const words = (
    <g>
      {lines.map((l, i) => (
        <text key={i} x={960} y={(lines.length > 1 ? 540 : 600) + i * size * 1.1} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={INK}>{l}</text>
      ))}
    </g>
  );
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: ALABASTER}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <GlassDefs id="lg-card" />
        <defs>
          <clipPath id="lg-card-lens">
            <circle cx={lx} cy={ly} r={r} />
          </clipPath>
        </defs>
        {first && (
          <g transform="translate(960,220)">
            <Wordmark size={50} />
          </g>
        )}
        <text x={960} y={first ? 340 : 360} textAnchor="middle" fontFamily={FONT_HAND} fontSize={44} fill={SLATE} letterSpacing={10}>{`no. ${String(index).padStart(2, '0')}`}</text>
        {words}
        <ellipse cx={lx + 30} cy={930} rx={r * 0.9} ry={22} fill={EDGE} opacity={0.3} filter="url(#lg-card-soft)" />
        <g clipPath="url(#lg-card-lens)">
          <circle cx={lx} cy={ly} r={r} fill={ALABASTER} />
          <g transform={`translate(${lx},${ly}) scale(1.55) translate(${-lx},${-ly})`}>
            {words}
          </g>
          <circle cx={lx} cy={ly} r={r} fill="url(#lg-card-glass)" opacity={0.55} />
        </g>
        <circle cx={lx} cy={ly} r={r} fill="none" stroke={EDGE} strokeWidth={10} />
        <path d={`M${lx - r * 0.62},${ly - r * 0.42} A${r * 0.78},${r * 0.78} 0 0 1 ${lx - r * 0.05},${ly - r * 0.76}`} fill="none" stroke="#ffffff" strokeWidth={14} strokeLinecap="round" />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the gallery, the curator waves under the mobile, the name and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 20], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)})}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={420} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1200,560)">
          <Wordmark size={92} />
        </g>
        <text x={1200} y={670} textAnchor="middle" fontFamily={FONT_HAND} fontSize={56} fill={SLATE}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Lens, Label};
