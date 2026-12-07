// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Exploded view: a bright engineering spec sheet. Off-white paper with a faint dot grid, a border
// lettered with drawing zones, a small parts list, and an isometric stack of five layers (a finned
// copper lid, silicon dies, a traced interposer, a green substrate, a ball grid) that separates along
// dashed guide rails on a slow spring cycle and closes again, each layer tagged by a numbered leader
// balloon. Graphite line, copper, cyan and green detail. Exports the theme slots and, in `props`,
// Backdrop, Frame, Label and Stack.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RLine, RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
type P3 = [number, number, number];
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const FPS = 30;
const GRAPHITE = C.ink;
const CYCLE = 240;

/** The five layers, bottom to top: thickness, top color, side colors, a name for the parts list. */
const LAYERS = [
  {name: 'BALL GRID', th: 8, top: '#e8b923', left: '#b8901a', right: '#cfa21f'},
  {name: 'SUBSTRATE', th: 14, top: '#10b981', left: '#047857', right: '#059669'},
  {name: 'INTERPOSER', th: 8, top: '#7dd3fc', left: '#0284c7', right: '#38bdf8'},
  {name: 'DIE PAIR', th: 12, top: '#cbd5e1', left: '#64748b', right: '#94a3b8'},
  {name: 'COPPER LID', th: 18, top: '#f59e0b', left: '#b45309', right: '#d97706'},
];

/** How far the stack is apart at frame f: closed, a spring apart, held, a spring back together. */
const explodeAt = (f: number) => {
  const c = ((f % CYCLE) + CYCLE) % CYCLE;
  const cfg = {damping: 13, stiffness: 90, mass: 0.9};
  return spring({frame: c - 30, fps: FPS, config: cfg}) * (1 - spring({frame: c - 180, fps: FPS, config: {...cfg, damping: 16}}));
};

/** An isometric stack centered on cx with its lowest corner at `base`; `e` 0 (closed) to 1 (apart). */
const Stack: React.FC<{cx: number; base: number; s: number; e: number; gap?: number; balloons?: boolean}> = ({cx, base, s, e, gap = 80, balloons = true}) => {
  const S = s;
  const oy = base - S;
  const iso = ([x, y, z]: P3): [number, number] => [cx + (x - y) * 0.866, oy + (x + y) * 0.5 - z];
  const pts = (ps: P3[]) => ps.map((p) => iso(p).map((v) => v.toFixed(1)).join(',')).join(' ');
  const k = S / 130;
  let z = 0;
  const placed = LAYERS.map((l, i) => {
    const z0 = z + i * gap * k * e;
    z += l.th * k;
    return {...l, z0, z1: z0 + l.th * k, i};
  });
  const top = placed[placed.length - 1].z1 + 18 * k;
  const bx = cx + S * 0.866 + 56 * k;
  return (
    <g>
      {/* the guide rails: dashed verticals up from the four corners, shown while apart */}
      <g stroke={GRAPHITE} strokeWidth={1.5} strokeDasharray="10 6" opacity={0.45 * e}>
        {([[0, 0], [S, 0], [S, S], [0, S]] as [number, number][]).map(([x, y], i) => {
          const [a, b] = iso([x, y, -10 * k]);
          const [, c] = iso([x, y, top]);
          return <line key={i} x1={a} y1={b} x2={a} y2={c} />;
        })}
      </g>
      {placed.map((l) => (
        <g key={l.i}>
          <polygon points={pts([[0, S, l.z1], [S, S, l.z1], [S, S, l.z0], [0, S, l.z0]])} fill={l.left} stroke={GRAPHITE} strokeWidth={2} strokeLinejoin="round" />
          <polygon points={pts([[S, 0, l.z1], [S, S, l.z1], [S, S, l.z0], [S, 0, l.z0]])} fill={l.right} stroke={GRAPHITE} strokeWidth={2} strokeLinejoin="round" />
          <polygon points={pts([[0, 0, l.z1], [S, 0, l.z1], [S, S, l.z1], [0, S, l.z1]])} fill={l.top} stroke={GRAPHITE} strokeWidth={2} strokeLinejoin="round" />
          {l.i === 0 &&
            Array.from({length: 25}).map((_, j) => {
              const [x, y] = iso([S * (0.12 + 0.19 * (j % 5)), S * (0.12 + 0.19 * Math.floor(j / 5)), l.z1]);
              return <ellipse key={j} cx={x} cy={y} rx={6 * k} ry={3.4 * k} fill="#fff3c4" stroke="#a07c12" strokeWidth={1} />;
            })}
          {l.i === 1 &&
            Array.from({length: 8}).map((_, j) => {
              const u = 0.1 + 0.8 * ((j % 4) / 3);
              const p: P3 = j < 4 ? [u * S, S * 0.08, l.z1] : [S * 0.92, u * S, l.z1];
              const [x, y] = iso(p);
              return <rect key={j} x={x - 4 * k} y={y - 3 * k} width={8 * k} height={6 * k} fill="#e2e8f0" stroke={GRAPHITE} strokeWidth={1} />;
            })}
          {l.i === 2 && (
            <g stroke="#0c4a6e" strokeWidth={1.6} fill="none" opacity={0.8}>
              {Array.from({length: 6}).map((_, j) => {
                const v = S * (0.18 + 0.13 * j);
                return <polyline key={j} points={pts([[S * 0.08, v, l.z1], [S * 0.45, v, l.z1], [S * 0.55, v + S * 0.06, l.z1], [S * 0.92, v + S * 0.06, l.z1]])} />;
              })}
            </g>
          )}
          {l.i === 3 &&
            [0.12, 0.56].map((u, j) => (
              <polygon key={j} points={pts([[S * u, S * 0.15, l.z1], [S * (u + 0.32), S * 0.15, l.z1], [S * (u + 0.32), S * 0.85, l.z1], [S * u, S * 0.85, l.z1]])} fill="#475569" stroke={GRAPHITE} strokeWidth={1.2} />
            ))}
          {l.i === 4 &&
            Array.from({length: 7}).map((_, j) => {
              const y0 = S * (0.1 + 0.13 * j);
              const fh = 14 * k;
              return (
                <g key={j}>
                  <polygon points={pts([[S * 0.08, y0 + S * 0.05, l.z1 + fh], [S * 0.92, y0 + S * 0.05, l.z1 + fh], [S * 0.92, y0 + S * 0.05, l.z1], [S * 0.08, y0 + S * 0.05, l.z1]])} fill="#b45309" stroke={GRAPHITE} strokeWidth={1.2} />
                  <polygon points={pts([[S * 0.08, y0, l.z1 + fh], [S * 0.92, y0, l.z1 + fh], [S * 0.92, y0 + S * 0.05, l.z1 + fh], [S * 0.08, y0 + S * 0.05, l.z1 + fh]])} fill="#fbbf24" stroke={GRAPHITE} strokeWidth={1.2} />
                </g>
              );
            })}
          {balloons && (() => {
            const [ax, ay] = iso([S, S * 0.5, (l.z0 + l.z1) / 2]);
            const by = ay - 8 * k;
            return (
              <g opacity={0.35 + 0.65 * e}>
                <line x1={ax} y1={ay} x2={bx - 18 * k} y2={by} stroke={GRAPHITE} strokeWidth={1.5} />
                <circle cx={ax} cy={ay} r={3} fill={GRAPHITE} />
                <circle cx={bx} cy={by} r={18 * k} fill={C.white} stroke={GRAPHITE} strokeWidth={2} />
                <text x={bx} y={by + 8 * k} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={22 * k} fill={GRAPHITE}>{5 - l.i}</text>
              </g>
            );
          })()}
        </g>
      ))}
    </g>
  );
};

/** The sheet: paper, a dot grid, a double border lettered with zones, a parts list, the stack. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const e = explodeAt(f);
  const m = 36;
  const g = interpolate(f, [0, 18], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  const cols = short ? 4 : 8;
  const rows = short ? 8 : 4;
  const list = short ? {x: 90, y: 1620} : {x: 100, y: 92};
  const rowH = 28;
  return (
    <g>
      <defs>
        <pattern id="xv-dots" width={30} height={30} patternUnits="userSpaceOnUse">
          <circle cx={15} cy={15} r={1.4} fill={GRAPHITE} opacity={0.16} />
        </pattern>
      </defs>
      <rect width={w} height={h} fill={C.paper} />
      <rect width={w} height={h} fill="url(#xv-dots)" opacity={g} />
      <g stroke={GRAPHITE} fill="none" opacity={0.75 * g}>
        <rect x={m} y={m} width={w - 2 * m} height={h - 2 * m} strokeWidth={2.5} />
        <rect x={m + 14} y={m + 14} width={w - 2 * m - 28} height={h - 2 * m - 28} strokeWidth={1} />
        {Array.from({length: cols + 1}).map((_, i) => (
          <line key={'c' + i} x1={m + 14 + (i * (w - 2 * m - 28)) / cols} y1={m} x2={m + 14 + (i * (w - 2 * m - 28)) / cols} y2={m + 14} strokeWidth={1} />
        ))}
        {Array.from({length: rows + 1}).map((_, i) => (
          <line key={'r' + i} x1={m} y1={m + 14 + (i * (h - 2 * m - 28)) / rows} x2={m + 14} y2={m + 14 + (i * (h - 2 * m - 28)) / rows} strokeWidth={1} />
        ))}
      </g>
      <g opacity={0.7 * g} fontFamily={FONT_MARKER} fontSize={12} fill={GRAPHITE} textAnchor="middle">
        {Array.from({length: cols}).map((_, i) => (
          <text key={'n' + i} x={m + 14 + ((i + 0.5) * (w - 2 * m - 28)) / cols} y={m + 11}>{i + 1}</text>
        ))}
        {Array.from({length: rows}).map((_, i) => (
          <text key={'l' + i} x={m + 7} y={m + 18 + ((i + 0.5) * (h - 2 * m - 28)) / rows}>{'ABCDEFGH'[i]}</text>
        ))}
      </g>
      {/* the parts list */}
      <g transform={`translate(${list.x},${list.y})`} opacity={g}>
        <rect width={340} height={rowH * 6} fill={C.white} stroke={GRAPHITE} strokeWidth={2} />
        <rect width={340} height={rowH} fill={GRAPHITE} />
        <text x={12} y={20} fontFamily={FONT_MARKER} fontSize={16} fill={C.white}>NO.  PART</text>
        <text x={328} y={20} textAnchor="end" fontFamily={FONT_MARKER} fontSize={16} fill={C.white}>QTY</text>
        {LAYERS.slice().reverse().map((l, i) => (
          <g key={i}>
            <line x1={0} y1={rowH * (i + 2)} x2={340} y2={rowH * (i + 2)} stroke={GRAPHITE} strokeWidth={0.8} opacity={0.5} />
            <rect x={12} y={rowH * (i + 1) + 8} width={12} height={12} fill={l.top} stroke={GRAPHITE} strokeWidth={1} />
            <text x={34} y={rowH * (i + 1) + 20} fontFamily={FONT_MARKER} fontSize={15} fill={GRAPHITE}>{`${i + 1}   ${l.name}`}</text>
            <text x={328} y={rowH * (i + 1) + 20} textAnchor="end" fontFamily={FONT_MARKER} fontSize={15} fill={GRAPHITE}>{i === 1 ? 2 : i === 4 ? 25 : 1}</text>
          </g>
        ))}
      </g>
      <g opacity={g}>
        {short ? <Stack cx={790} base={1280} s={100} e={e} gap={56} /> : <Stack cx={1665} base={800} s={130} e={e} gap={70} />}
      </g>
    </g>
  );
};

/** Everything drawn sits on the sheet with a crisp hairline shadow, like a plotted part. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="xv-plot" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx={4} dy={5} stdDeviation={0.6} floodColor="#1f2328" floodOpacity={0.14} />
      </filter>
    </defs>
    <g filter="url(#xv-plot)">{children}</g>
  </>
);

/** Paper under a drafting lamp: a warm center, faintly cooler corners. */
export const Overlay: React.FC<Area> = ({w, h}) => (
  <g pointerEvents="none">
    <defs>
      <radialGradient id="xv-vig" cx="50%" cy="45%" r="78%">
        <stop offset="0.6" stopColor="#5b6470" stopOpacity={0} />
        <stop offset="1" stopColor="#5b6470" stopOpacity={0.14} />
      </radialGradient>
    </defs>
    <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#xv-vig)" />
  </g>
);

/** Cropped hair with a pencil tucked over the ear. */
const PencilCrop: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.3},0,-90)` : undefined}>
    <RPoly pts={[[-80, -66], [-74, -110], [-36, -134], [12, -138], [56, -126], [82, -98], [84, -66], [56, -100], [0, -110], [-50, -98]]} fill={color} seed={seed + 'crop'} sw={5} amp={0.5} />
    <g transform="rotate(-34,70,-96) translate(-6,-22)">
      <rect x={40} y={-78} width={88} height={14} fill={C.yellow} stroke={C.ink} strokeWidth={4} />
      <polygon points="128,-78 150,-71 128,-64" fill={C.skin} stroke={C.ink} strokeWidth={4} strokeLinejoin="round" />
      <RLine x1={40} y1={-78} x2={40} y2={-64} sw={4} seed={seed + 'pen'} amp={0.2} />
    </g>
  </g>
);

/** The engineer: a white lab coat over a cyan shirt, graphite trousers, glasses, a pencil. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={PencilCrop} hairColor={C.hairBrown} shirt={C.blue} pants={C.navy} labcoat glasses seed="exploded" {...p} />
);

/** The project name lettered in a title-block cell. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.66 + size * 1.4;
  return (
    <g>
      <rect x={-wd / 2} y={-size * 1.05} width={wd} height={size * 1.45} fill={C.white} stroke={GRAPHITE} strokeWidth={size / 18} />
      <rect x={-wd / 2} y={-size * 1.05} width={size * 0.36} height={size * 1.45} fill={C.sun} stroke={GRAPHITE} strokeWidth={size / 18} />
      <text x={size * 0.18} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={GRAPHITE} letterSpacing={size * 0.06}>{T.brand.name.toUpperCase()}</text>
    </g>
  );
};

/** The label as a callout: a leader tick and graphite capitals on a white strip. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.42 + size * 1.5;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.3} fill={C.white} stroke={GRAPHITE} strokeWidth={2.5} />
      <circle cx={x - wd / 2 + size * 0.5} cy={y - size * 0.3} r={size * 0.26} fill="none" stroke={GRAPHITE} strokeWidth={2.5} />
      <text x={x - wd / 2 + size * 0.5} y={y - size * 0.12} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.42} fill={GRAPHITE}>A</text>
      <text x={x + size * 0.42} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.66} fill={GRAPHITE}>{text.toUpperCase()}</text>
    </g>
  );
};

/** The chapter card: a clean sheet, a big stack springs apart on the left, the title in a title block. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 10], [0, 1], clamp);
  const outK = interpolate(f, [duration - 12, duration - 1], [1, 0], clamp);
  const e = spring({frame: f - 6, fps: FPS, config: {damping: 12, stiffness: 80, mass: 0.9}});
  const block = interpolate(f, [10, 26], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(84, 980 / (longest * 0.66));
  const bx = 880;
  const bw = 940;
  const bh = 200 + lines.length * size * 1.15;
  const by = 540 - bh / 2;
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: C.paper}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <defs>
          <pattern id="xv-card-dots" width={30} height={30} patternUnits="userSpaceOnUse">
            <circle cx={15} cy={15} r={1.4} fill={GRAPHITE} opacity={0.16} />
          </pattern>
        </defs>
        <rect width={1920} height={1080} fill="url(#xv-card-dots)" />
        <rect x={36} y={36} width={1848} height={1008} fill="none" stroke={GRAPHITE} strokeWidth={2.5} />
        <Stack cx={430} base={900} s={230} e={e} gap={95} balloons={false} />
        <g opacity={block} transform={`translate(${(1 - block) * 60},0)`}>
          <rect x={bx} y={by} width={bw} height={bh} fill={C.white} stroke={GRAPHITE} strokeWidth={4} />
          <line x1={bx} y1={by + 90} x2={bx + bw} y2={by + 90} stroke={GRAPHITE} strokeWidth={2} />
          <line x1={bx + bw * 0.6} y1={by} x2={bx + bw * 0.6} y2={by + 90} stroke={GRAPHITE} strokeWidth={2} />
          <text x={bx + 30} y={by + 62} fontFamily={FONT_MARKER} fontSize={40} fill={GRAPHITE}>{`SECTION ${String(index).padStart(2, '0')}`}</text>
          <text x={bx + bw * 0.6 + 26} y={by + 60} fontFamily={FONT_MARKER} fontSize={30} fill="#b45309">{first ? T.brand.name.toUpperCase() : `SHEET ${index}`}</text>
          {lines.map((l, i) => (
            <text key={i} x={bx + 30} y={by + 90 + 40 + size + i * size * 1.15} fontFamily={FONT_MARKER} fontSize={size} fill={GRAPHITE}>{l}</text>
          ))}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the sheet, the engineer waves, the name in its cell and the closing note. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={520} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1110,470)">
          <Wordmark size={78} />
        </g>
        <text x={1110} y={590} textAnchor="middle" fontFamily={FONT_HAND} fontSize={54} fill={GRAPHITE}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Label, Stack};
