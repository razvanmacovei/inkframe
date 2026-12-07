// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Isometric: a sunlit miniature city on a limestone plinth, seen in a true isometric projection. Slate
// avenues with white dashed lanes, an orange sawtooth-roofed hub, cobalt glass towers and emerald
// parks with little trees pop up block by block on a spring, and small vans run the avenue loop.
// Bright daylight sky, soft contact shadows, slate type with one orange accent. Exports the theme
// slots and, in `props`, Backdrop, City, Frame and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
type Pt = [number, number];
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const FPS = 30;
const SLATE = C.navy;
const ACCENT = C.orange;
const N = 7;
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

/** The projection: grid units to screen pixels around an origin (the plinth's back corner). */
const projector = (ox: number, oy: number, u: number) => (x: number, y: number, z = 0): Pt => [ox + (x - y) * COS * u, oy + (x + y) * SIN * u - z * u];
const poly = (pts: Pt[]) => pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');

/** A shaded box: top, left-front and right-front faces. */
const Box: React.FC<{p: ReturnType<typeof projector>; x: number; y: number; w: number; d: number; z?: number; h: number; top: string; left: string; right: string}> = ({p, x, y, w, d, z = 0, h, top, left, right}) => (
  <g stroke={SLATE} strokeWidth={1.5} strokeLinejoin="round">
    <polygon points={poly([p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)])} fill={left} />
    <polygon points={poly([p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)])} fill={right} />
    <polygon points={poly([p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)])} fill={top} />
  </g>
);

type Item = {key: number; draw: (k: number) => React.ReactNode; at: number};

/** The miniature city on its plinth. Roads run along column 2 and row 4; everything else is blocks. */
const City: React.FC<{ox: number; oy: number; u: number}> = ({ox, oy, u}) => {
  const f = useCurrentFrame();
  const p = projector(ox, oy, u);
  const pop = (at: number) => spring({frame: f - at, fps: FPS, config: {damping: 11, stiffness: 160, mass: 0.6}});
  const road = (x: number, y: number) => x === 2 || y === 4;
  const items: Item[] = [];
  // the hub: a long orange shed with a sawtooth roof
  items.push({
    key: 0 + 0 + 1.5,
    at: 6,
    draw: (k) => (
      <g>
        <Box p={p} x={0.15} y={0.15} w={1.7} d={1.7} h={0.8 * k} top="#fdba74" left={ACCENT} right="#c2410c" />
        {k > 0.6 &&
          [0, 1, 2].map((i) => {
            const y0 = 0.15 + i * 0.57;
            const z = 0.8 * k;
            const y1 = y0 + 0.57;
            return (
              <g key={i} stroke={SLATE} strokeWidth={1.5} strokeLinejoin="round">
                <polygon points={poly([p(0.15, y0, z), p(1.85, y0, z), p(1.85, y1, z + 0.35), p(0.15, y1, z + 0.35)])} fill="#fdba74" />
                <polygon points={poly([p(1.85, y0, z), p(1.85, y1, z), p(1.85, y1, z + 0.35)])} fill="#c2410c" />
                <polygon points={poly([p(0.15, y1, z), p(1.85, y1, z), p(1.85, y1, z + 0.35), p(0.15, y1, z + 0.35)])} fill="#bfdbfe" />
              </g>
            );
          })}
      </g>
    ),
  });
  // the glass towers
  const towers: [number, number, number][] = [[3.2, 0.2, 2.6], [4.4, 0.3, 1.8], [5.6, 2.2, 3.2], [6.1, 0.4, 2.1], [0.3, 5.3, 1.6], [5.4, 5.4, 2.4]];
  towers.forEach(([x, y, hgt], i) =>
    items.push({
      key: x + y + 0.8,
      at: 10 + i * 3,
      draw: (k) => (
        <g>
          <Box p={p} x={x} y={y} w={0.75} d={0.75} h={hgt * k} top="#bfdbfe" left={C.blue} right="#1e40af" />
          {Array.from({length: Math.floor(hgt * k * 3)}).map((_, j) => {
            const z = 0.2 + j * 0.33;
            return <line key={j} x1={p(x, y + 0.75, z)[0]} y1={p(x, y + 0.75, z)[1]} x2={p(x + 0.75, y + 0.75, z)[0]} y2={p(x + 0.75, y + 0.75, z)[1]} stroke="#93c5fd" strokeWidth={1.5} opacity={0.8} />;
          })}
        </g>
      ),
    }),
  );
  // the parks: a green lawn with trees
  const parks: [number, number][] = [[0, 2], [1, 3], [3, 2], [4, 3], [3, 5], [1, 6], [6, 6], [4, 6]];
  parks.forEach(([x, y], i) =>
    items.push({
      key: x + y + 0.2,
      at: 18 + i * 2,
      draw: (k) => {
        const [tx, ty] = p(x + 0.5, y + 0.5, 0.1);
        const s = u * 0.32 * k;
        return (
          <g>
            <Box p={p} x={x + 0.08} y={y + 0.08} w={0.84} d={0.84} h={0.1} top="#6ee7b7" left={C.leaf} right={C.grassDark} />
            {k > 0.05 && (
              <g>
                <line x1={tx} y1={ty} x2={tx} y2={ty - s * 0.6} stroke="#6b4f2a" strokeWidth={3} />
                <polygon points={poly([[tx - s * 0.5, ty - s * 0.45], [tx + s * 0.5, ty - s * 0.45], [tx, ty - s * 1.8]])} fill={C.leaf} stroke={SLATE} strokeWidth={1.5} />
              </g>
            )}
          </g>
        );
      },
    }),
  );
  // the vans: two along the row, two along the column, in lanes, round and round
  const vans: [number, number, string][] = [];
  for (let i = 0; i < 2; i++) {
    const t = (((f / FPS) * 0.9 + i * 3.4) % (N + 1)) - 0.5;
    vans.push([t, 4.3, i ? C.leaf : ACCENT]);
    const s = (((f / FPS) * 0.75 + i * 3.1) % (N + 1)) - 0.5;
    vans.push([2.55, N - s, i ? ACCENT : C.leaf]);
  }
  vans.forEach(([x, y, col], i) =>
    items.push({key: x + y + 0.5, at: 30, draw: (k) => (k > 0.5 && x > -0.3 && x < N - 0.1 && y > -0.3 && y < N - 0.1 ? <Box p={p} x={x} y={y} w={i % 2 ? 0.28 : 0.42} d={i % 2 ? 0.42 : 0.28} z={0.02} h={0.26} top="#ffffff" left={col} right={SLATE} /> : null)}),
  );
  items.sort((a, b) => a.key - b.key);
  const plinth = interpolate(f, [0, 12], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  return (
    <g opacity={plinth} transform={`translate(0,${(1 - plinth) * 30})`}>
      <ellipse cx={p(N, N)[0]} cy={p(N, N)[1] + u * 0.9} rx={N * COS * u * 1.05} ry={u * 0.9} fill={SLATE} opacity={0.12} />
      <Box p={p} x={0} y={0} w={N} d={N} z={-0.55} h={0.55} top="#f1ece2" left="#e3dccd" right="#cfc6b3" />
      {Array.from({length: N * N}).map((_, i) => {
        const x = i % N;
        const y = Math.floor(i / N);
        return road(x, y) ? <polygon key={i} points={poly([p(x, y), p(x + 1, y), p(x + 1, y + 1), p(x, y + 1)])} fill="#1e293b" /> : null;
      })}
      <line x1={p(2.5, 0)[0]} y1={p(2.5, 0)[1]} x2={p(2.5, N)[0]} y2={p(2.5, N)[1]} stroke="#ffffff" strokeWidth={2} strokeDasharray="10 9" />
      <line x1={p(0, 4.5)[0]} y1={p(0, 4.5)[1]} x2={p(N, 4.5)[0]} y2={p(N, 4.5)[1]} stroke="#ffffff" strokeWidth={2} strokeDasharray="10 9" />
      {items.map((it, i) => (
        <g key={i}>{it.draw(pop(it.at))}</g>
      ))}
    </g>
  );
};

/** The sky and the city: the plinth sits behind the diagram zone, low enough to leave the figures clear. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const ground = short ? 1290 : 900;
  return (
    <g>
      <defs>
        <linearGradient id="iso-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ddf0ff" />
          <stop offset="1" stopColor="#f8fafc" />
        </linearGradient>
        <radialGradient id="iso-sun" cx="85%" cy="0%" r="60%">
          <stop offset="0" stopColor="#fff7d6" stopOpacity={0.9} />
          <stop offset="1" stopColor="#fff7d6" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill="url(#iso-sky)" />
      <rect width={w} height={h} fill="url(#iso-sun)" />
      {short ? <City ox={w * 0.62} oy={380} u={56} /> : <City ox={w * 0.66} oy={300} u={68} />}
      <rect x={0} y={ground} width={w} height={h - ground} fill="#eef2f6" />
      <line x1={0} y1={ground} x2={w} y2={ground} stroke={SLATE} strokeWidth={2} opacity={0.25} />
    </g>
  );
};

/** Figures stand in the same sun as the model: a soft shadow cast down and to the left. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="iso-sunlit" x="-20%" y="-20%" width="140%" height="150%">
        <feDropShadow dx={-8} dy={8} stdDeviation={6} floodColor="#1e293b" floodOpacity={0.18} />
      </filter>
    </defs>
    <g filter="url(#iso-sunlit)">{children}</g>
  </>
);

/** Tilt-shift: a soft haze at the top and bottom of the frame. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const haze = 0.32 + 0.04 * Math.sin(f / 50);
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id="iso-tilt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8fafc" stopOpacity={haze} />
          <stop offset="0.16" stopColor="#f8fafc" stopOpacity={0} />
          <stop offset="0.86" stopColor="#f8fafc" stopOpacity={0} />
          <stop offset="1" stopColor="#f8fafc" stopOpacity={haze} />
        </linearGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#iso-tilt)" />
    </g>
  );
};

/** Short hair under an orange courier cap with a peak. */
const CourierCap: HairFC = ({color, seed}) => (
  <g>
    <RPoly pts={[[-84, -60], [-86, -92], [86, -92], [84, -60], [40, -74], [-40, -74]]} fill={color} seed={seed + 'hair'} sw={5} amp={0.6} />
    <RPoly pts={[[-80, -86], [-72, -122], [-34, -140], [10, -142], [52, -132], [80, -100], [82, -84]]} fill={C.orange} seed={seed + 'cap'} sw={5} amp={0.6} />
    <RPoly pts={[[40, -92], [130, -90], [124, -76], [36, -80]]} fill={C.orange} seed={seed + 'peak'} sw={5} amp={0.5} />
  </g>
);

/** The courier: a cobalt jacket, slate trousers, an orange cap. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={CourierCap} hairColor={C.hairBrown} shirt={C.blue} pants={C.navy} seed="iso" {...p} />
);

/** The project name on an isometric slab. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.66 + size;
  const d = size * 0.3;
  return (
    <g>
      <polygon points={poly([[-wd / 2, size * 0.35], [wd / 2, size * 0.35], [wd / 2 + d, size * 0.35 + d * 0.6], [-wd / 2 + d, size * 0.35 + d * 0.6]])} fill="#c2410c" />
      <rect x={-wd / 2} y={-size * 0.95} width={wd} height={size * 1.3} fill={ACCENT} />
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white}>{T.brand.name}</text>
    </g>
  );
};

/** The label as a dispatch pin: a slate chip with a pointer and an orange dot. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.5 + size * 1.2;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={size * 0.2} fill={SLATE} />
      <polygon points={poly([[x - 14, y + size * 0.4], [x + 14, y + size * 0.4], [x, y + size * 0.7]])} fill={SLATE} />
      <circle cx={x - wd / 2 + size * 0.55} cy={y - size * 0.28} r={size * 0.15} fill={ACCENT} />
      <text x={x + size * 0.2} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.8} fill={C.white}>{text}</text>
    </g>
  );
};

/** The chapter card: slate shutters part over the model city, the title is a block in front of it. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const open = interpolate(f, [0, 14], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)}) * interpolate(f, [duration - 14, duration - 1], [1, 0], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const k = spring({frame: f - 10, fps: FPS, config: {damping: 13, stiffness: 150, mass: 0.7}});
  const lines = titleLines(title);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(104, 1300 / (longest * 0.6));
  const bw = Math.min(1500, longest * size * 0.62 + 160);
  const bh = lines.length * size * 1.15 + 90;
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <rect width={1920} height={1080} fill="#f8fafc" opacity={0.55} />
        <g transform={`translate(960,${560 + (1 - k) * 60})`} opacity={Math.min(1, k * 1.4)}>
          {first && (
            <g transform={`translate(0,${-bh / 2 - 110})`}>
              <Wordmark size={46} />
            </g>
          )}
          <polygon points={poly([[-bw / 2, bh / 2], [bw / 2, bh / 2], [bw / 2 + 40, bh / 2 + 24], [-bw / 2 + 40, bh / 2 + 24]])} fill="#0f172a" />
          <polygon points={poly([[bw / 2, -bh / 2], [bw / 2 + 40, -bh / 2 + 24], [bw / 2 + 40, bh / 2 + 24], [bw / 2, bh / 2]])} fill="#334155" />
          <rect x={-bw / 2} y={-bh / 2} width={bw} height={bh} fill={SLATE} />
          <rect x={-bw / 2} y={-bh / 2} width={150} height={44} fill={ACCENT} />
          <text x={-bw / 2 + 75} y={-bh / 2 + 32} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={28} fill={C.white}>{`BLOCK ${index}`}</text>
          {lines.map((l, i) => (
            <text key={i} x={0} y={-bh / 2 + 60 + size * 0.95 + i * size * 1.15} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white}>{l}</text>
          ))}
        </g>
        <rect x={0} y={-540 * open} width={1920} height={540} fill={SLATE} />
        <rect x={0} y={540 + 540 * open} width={1920} height={540} fill={SLATE} />
        <rect x={0} y={540 - 3 - 540 * open} width={1920} height={6} fill={ACCENT} opacity={1 - open} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the model city, the courier waves, the name on its slab and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <rect width={1920} height={1080} fill="#f8fafc" opacity={0.35} />
        <Frame w={1920} h={1080}>
          <Mascot x={420} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1180,200)">
          <Wordmark size={84} />
        </g>
        <Label x={1180} y={340} size={52} text={line ?? T.brand.endLine} />
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, City, Frame, Label};
