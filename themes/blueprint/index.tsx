// Blueprint: white lines on technical blue. A grid, a border with registration marks, a title block,
// dimension marks on the mascot zone and the drawing that builds itself: inside Frame every stroke is
// drawn on with a dash offset, then the fills come up. Exports the theme slots and, in `props`,
// Backdrop, Frame, Overlay and Bulb (the demo prop, drawn on with its own dimension).
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {Static} from 'inkframe/draw/rig';
import {RCircle, RCurve, RLine, RPoly, RRect} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const LINE = C.ink;
const ease = Easing.inOut(Easing.cubic);

/** CSS that draws every stroke under `.${cls}` on: `p` 0 (nothing) to 1 (drawn), fills after the lines. */
const BuildStyle: React.FC<{cls: string; p: number}> = ({cls, p}) => {
  const dash = 2600;
  const line = Math.min(1, p / 0.7);
  const fill = Math.max(0, (p - 0.55) / 0.45);
  if (p >= 1) return null;
  return (
    <style>{`.${cls} path, .${cls} circle, .${cls} line, .${cls} ellipse, .${cls} rect { stroke-dasharray: ${dash}; stroke-dashoffset: ${(dash * (1 - line)).toFixed(1)}; fill-opacity: ${fill.toFixed(3)}; }`}</style>
  );
};

/** A dimension line from a to b with end ticks, extension marks and a label at its middle. */
const Dim: React.FC<{x1: number; y1: number; x2: number; y2: number; label: string; k?: number; size?: number}> = ({x1, y1, x2, y2, label, k = 1, size = 30}) => {
  const x = x1 + (x2 - x1) * k;
  const y = y1 + (y2 - y1) * k;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const nx = -Math.sin(ang) * 14;
  const ny = Math.cos(ang) * 14;
  const deg = (ang * 180) / Math.PI;
  return (
    <g stroke={LINE} strokeWidth={2} fill="none" opacity={0.85}>
      <line x1={x1} y1={y1} x2={x} y2={y} />
      <line x1={x1 - nx} y1={y1 - ny} x2={x1 + nx} y2={y1 + ny} />
      {k >= 1 && <line x1={x2 - nx} y1={y2 - ny} x2={x2 + nx} y2={y2 + ny} />}
      <path d={`M${x1},${y1} l${Math.cos(ang + 0.35) * 18},${Math.sin(ang + 0.35) * 18} M${x1},${y1} l${Math.cos(ang - 0.35) * 18},${Math.sin(ang - 0.35) * 18}`} />
      {k >= 1 && (
        <g transform={`translate(${(x1 + x2) / 2 + nx * 1.6},${(y1 + y2) / 2 + ny * 1.6}) rotate(${deg > 90 || deg < -90 ? deg + 180 : deg})`}>
          <rect x={-label.length * size * 0.32} y={-size * 0.8} width={label.length * size * 0.64} height={size} fill={C.paper} stroke="none" />
          <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.8} fill={LINE} stroke="none">{label}</text>
        </g>
      )}
    </g>
  );
};

/** The sheet: blue paper, a grid that rules itself in, a border, registration marks and a title block. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const g = interpolate(f, [0, 22], [0, 1], {...clamp, easing: ease});
  const m = 52;
  const minor = 30;
  const tbW = short ? 520 : 560;
  const tbH = 120;
  const tbY = m + 24;
  const ground = short ? 1235 : 900;
  const dk = interpolate(f, [26, 46], [0, 1], {...clamp, easing: ease});
  return (
    <g>
      <defs>
        <pattern id="bp-minor" width={minor} height={minor} patternUnits="userSpaceOnUse">
          <path d={`M${minor},0 L0,0 0,${minor}`} fill="none" stroke={LINE} strokeWidth={1} opacity={0.14} />
        </pattern>
        <pattern id="bp-major" width={minor * 5} height={minor * 5} patternUnits="userSpaceOnUse">
          <path d={`M${minor * 5},0 L0,0 0,${minor * 5}`} fill="none" stroke={LINE} strokeWidth={1.6} opacity={0.26} />
        </pattern>
        <clipPath id="bp-rule">
          <rect x={0} y={0} width={w} height={h * g} />
        </clipPath>
        <radialGradient id="bp-sheet" cx="50%" cy="45%" r="75%">
          <stop offset="0" stopColor="#2560a6" />
          <stop offset="1" stopColor={C.paper} />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill="url(#bp-sheet)" />
      <g clipPath="url(#bp-rule)">
        <rect width={w} height={h} fill="url(#bp-minor)" />
        <rect width={w} height={h} fill="url(#bp-major)" />
      </g>
      <g opacity={g} stroke={LINE} fill="none">
        <rect x={m} y={m} width={w - 2 * m} height={h - 2 * m} strokeWidth={3} />
        <rect x={m + 10} y={m + 10} width={w - 2 * m - 20} height={h - 2 * m - 20} strokeWidth={1.2} />
        {[[m, m], [w - m, m], [m, h - m], [w - m, h - m]].map(([x, y], i) => (
          <g key={i} strokeWidth={1.5}>
            <circle cx={x} cy={y} r={14} />
            <line x1={x - 24} y1={y} x2={x + 24} y2={y} />
            <line x1={x} y1={y - 24} x2={x} y2={y + 24} />
          </g>
        ))}
        {!short && (
          <g transform={`translate(${w - m - 24 - tbW},${tbY})`} strokeWidth={2}>
            <rect width={tbW} height={tbH} fill={C.paper} />
            <line x1={0} y1={tbH / 2} x2={tbW} y2={tbH / 2} />
            <line x1={tbW * 0.55} y1={0} x2={tbW * 0.55} y2={tbH} />
            <text x={18} y={44} fontFamily={FONT_MARKER} fontSize={26} fill={LINE} stroke="none">{T.brand.name.toUpperCase()}</text>
            <text x={18} y={102} fontFamily={FONT_MARKER} fontSize={22} fill={LINE} stroke="none">DWG 001 / SHEET 1</text>
            <text x={tbW * 0.55 + 18} y={44} fontFamily={FONT_MARKER} fontSize={22} fill={LINE} stroke="none">SCALE 1:1</text>
            <text x={tbW * 0.55 + 18} y={102} fontFamily={FONT_MARKER} fontSize={22} fill={LINE} stroke="none">REV A</text>
          </g>
        )}
      </g>
      {/* the ground line, a dash-dot center line ruled across the sheet */}
      {dk > 0 && <line x1={m + 30} y1={ground} x2={m + 30 + (w - 2 * m - 60) * dk} y2={ground} stroke={LINE} strokeWidth={2} strokeDasharray="18 8 4 8" opacity={0.6} />}
    </g>
  );
};

/** The drawing builds itself: strokes draw on over the first second, then the fills come up. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [4, 40], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  return (
    <g className="bp-build">
      <BuildStyle cls="bp-build" p={p} />
      {children}
    </g>
  );
};

/** A faint vignette like a print held to the light. */
export const Overlay: React.FC<Area> = ({w, h}) => (
  <g pointerEvents="none">
    <defs>
      <radialGradient id="bp-vig" cx="50%" cy="50%" r="72%">
        <stop offset="0.65" stopColor="#081a33" stopOpacity={0} />
        <stop offset="1" stopColor="#081a33" stopOpacity={0.4} />
      </radialGradient>
    </defs>
    <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#bp-vig)" />
  </g>
);

/** The filament: two lead wires and a small coil between them (bulb units, glass centered at 0, -20). */
const coilPts = (y0 = 4, x0 = 14, lead = 42): [number, number][] => {
  const pts: [number, number][] = [[-x0, lead], [-x0, y0 + 4]];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const a = t * Math.PI * 2 * 4;
    pts.push([-x0 + 2 * x0 * t + 3 * Math.sin(a), y0 - 7 * Math.cos(a) + 7]);
  }
  pts.push([x0, y0 + 4], [x0, lead]);
  return pts;
};

/** The demo's bulb as a drafted part: center lines, the glass drawn on, a diameter dimension. */
const Bulb: React.FC<{x: number; y: number; s?: number; on: number; at?: number}> = ({x, y, s = 1, on, at = 0}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [at, at + 30], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  const dk = interpolate(f, [at + 20, at + 40], [0, 1], {...clamp, easing: ease});
  return (
    <g className="bp-bulb">
      <style>{`.bp-build .bp-bulb path, .bp-build .bp-bulb circle { stroke-dasharray: 2600; stroke-dashoffset: ${(2600 * (1 - Math.min(1, p / 0.7))).toFixed(1)}; fill-opacity: ${Math.max(0, (p - 0.55) / 0.45).toFixed(3)}; }`}</style>
      <g transform={`translate(${x},${y}) scale(${s})`}>
        <line x1={-130} y1={-20} x2={130} y2={-20} stroke={LINE} strokeWidth={1.5} strokeDasharray="20 6 4 6" opacity={0.6} />
        <line x1={0} y1={-140} x2={0} y2={130} stroke={LINE} strokeWidth={1.5} strokeDasharray="20 6 4 6" opacity={0.6} />
        {on > 0 && <RCircle cx={0} cy={-20} r={78 + 30 * on} fill="none" stroke={C.yellow} sw={2.5} seed="halo" opacity={on} />}
        <RCircle cx={0} cy={-20} r={78} fill={on > 0.5 ? '#3d6faa' : C.white} stroke={on > 0.5 ? C.yellow : LINE} seed="bulb" />
        <RCurve pts={coilPts()} stroke={on > 0.5 ? C.yellow : LINE} sw={3} seed="fil" amp={0.4} />
        <RRect x={-36} y={50} w={72} h={22} fill={C.grey} seed="cap1" />
        <RRect x={-32} y={72} w={64} h={20} fill={C.grey} seed="cap2" />
        <RRect x={-18} y={92} w={36} h={14} fill={C.greyDark} seed="cap3" />
        {dk > 0 && <Dim x1={-78} y1={-128} x2={78} y2={-128} label="D 156" k={dk} size={26} />}
      </g>
    </g>
  );
};

/** A hard hat with a brim and a ridge. */
const HardHat: HairFC = ({color, seed}) => (
  <g>
    <RPoly pts={[[-84, -64], [-74, -112], [-36, -136], [0, -140], [36, -136], [74, -112], [84, -64]]} fill={color} seed={seed + 'dome'} amp={0.6} />
    <RPoly pts={[[-104, -66], [104, -66], [104, -52], [-104, -52]]} fill={color} seed={seed + 'brim'} amp={0.4} />
    <RLine x1={0} y1={-140} x2={0} y2={-68} sw={3} seed={seed + 'ridge'} amp={0.3} />
  </g>
);

/** The face: a near-white head on the blue sheet, features in the navy of the ink lines' shadow. */
const FACE = {skin: '#dce8f8', ink: '#163f75', light: '#ffffff'};

/** The draftsman: a pale head, a pale blue hard hat and shirt that hold against the sheet, glasses, a height dimension beside it. */
export const Mascot: React.FC<MascotProps> = (p) => {
  const s = p.s ?? 1;
  const x = (p.x ?? 0) + (p.flip ? 150 : -150) * s;
  const y = p.y ?? 0;
  return (
    <g>
      {!p.headOnly && <Static why="height dimension"><Dim x1={x} y1={y} x2={x} y2={y - 400 * s} label={`H ${Math.round(400 * s)}`} size={26} /></Static>}
      <Character hair={HardHat} hairColor={C.blue} shirt={C.blue} pants={C.navy} skin={FACE.skin} faceInk={FACE.ink} faceLight={FACE.light} glasses seed="bp" {...p} />
    </g>
  );
};

/** The project name in drafting capitals, boxed. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.72 + size;
  return (
    <g>
      <rect x={-wd / 2} y={-size * 1.05} width={wd} height={size * 1.4} fill="none" stroke={LINE} strokeWidth={size / 18} />
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={LINE} letterSpacing={size * 0.1}>{T.brand.name.toUpperCase()}</text>
    </g>
  );
};

/** The chapter card: a new sheet slides up, its grid rules in, the title is lettered in a title block. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 14], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outK = interpolate(f, [duration - 12, duration - 1], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const lines = titleLines(title.toUpperCase());
  const p = interpolate(f, [10, 34], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  return (
    <AbsoluteFill style={{transform: `translateY(${(1 - inK) * 1080 - outK * 1080}px)`}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <g className="bp-card">
          <BuildStyle cls="bp-card" p={p} />
          <rect x={200} y={330} width={1520} height={lines.length > 1 ? 420 : 320} fill={C.paper} stroke={LINE} strokeWidth={4} />
          <line x1={200} y1={430} x2={1720} y2={430} stroke={LINE} strokeWidth={2} />
          <text x={240} y={400} fontFamily={FONT_MARKER} fontSize={44} fill={LINE}>SECTION {String(index).padStart(2, '0')}</text>
          {first && <text x={1680} y={400} textAnchor="end" fontFamily={FONT_MARKER} fontSize={36} fill={LINE}>{T.brand.name.toUpperCase()}</text>}
          {lines.map((l, i) => (
            <text key={i} x={960} y={560 + i * 120} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={Math.min(96, 1380 / (Math.max(...lines.map((x) => x.length)) * 0.68))} fill={LINE} letterSpacing={6}>{l}</text>
          ))}
        </g>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the sheet, the mascot drawn, the wordmark and the closing note. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={430} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1180,460)">
          <Wordmark size={80} />
        </g>
        <text x={1180} y={580} textAnchor="middle" fontFamily={FONT_HAND} fontSize={54} fill={LINE}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Bulb, Dim};
