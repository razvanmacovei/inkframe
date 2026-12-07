// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Microfiche: an archive inspection table. Warm sepia cotton framed by brass millimeter rulers,
// old newspaper clippings laid at slight angles (a masthead, a headline block, columns of text as
// grey bars, a crimson underline), and an optical loupe gliding over one of them: inside its brass
// bezel the same clipping is drawn again, magnified, under a curved specular arc. Chapter cards are
// a front page with the title as the headline, lit by a bulb flash. Exports the theme slots and, in
// `props`, Backdrop, Clipping, Loupe and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
type Place = {x: number; y: number; w: number; h: number; rot: number; seed: string; head?: string};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const INK = C.ink;
const BRASS = C.mustard;
const CRIMSON = C.red;
const PAPER = C.cream;

/** A newspaper clipping in its own box: masthead, headline block, ruled columns of grey text bars. */
const Clipping: React.FC<Place> = ({x, y, w, h, rot, seed, head = 'THE MORNING RECORD'}) => {
  const cols = w > 420 ? 3 : 2;
  const pad = 18;
  const colW = (w - pad * 2 - (cols - 1) * 14) / cols;
  const top = 118;
  return (
    <g transform={`rotate(${rot},${x + w / 2},${y + h / 2})`}>
      <rect x={x + 5} y={y + 7} width={w} height={h} fill="#6b5536" opacity={0.18} />
      <rect x={x} y={y} width={w} height={h} fill={PAPER} />
      <rect x={x} y={y} width={w} height={h} fill="#c9a86b" opacity={0.12} />
      <text x={x + w / 2} y={y + 42} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={Math.min(30, w / 14)} fill={INK} letterSpacing={2}>{head}</text>
      <line x1={x + pad} y1={y + 54} x2={x + w - pad} y2={y + 54} stroke={INK} strokeWidth={2} />
      <line x1={x + pad} y1={y + 59} x2={x + w - pad} y2={y + 59} stroke={INK} strokeWidth={1} />
      {/* the headline: two heavy bars and a crimson underline */}
      <rect x={x + pad} y={y + 70} width={w - pad * 2} height={14} fill={INK} opacity={0.85} />
      <rect x={x + pad} y={y + 90} width={(w - pad * 2) * 0.7} height={14} fill={INK} opacity={0.85} />
      <line x1={x + pad} y1={y + 111} x2={x + pad + (w - pad * 2) * 0.55} y2={y + 111} stroke={CRIMSON} strokeWidth={4} />
      {Array.from({length: cols}).map((_, c) => {
        const cx = x + pad + c * (colW + 14);
        const n = Math.floor((h - top - pad) / 13);
        return (
          <g key={c}>
            {c > 0 && <line x1={cx - 7} y1={y + top} x2={cx - 7} y2={y + h - pad} stroke={INK} strokeWidth={1} opacity={0.3} />}
            {Array.from({length: Math.max(0, n)}).map((__, r) => (
              <rect key={r} x={cx} y={y + top + r * 13} width={colW * (r % 7 === 6 ? 0.5 : 0.82 + 0.18 * random(seed + c + 'r' + r))} height={6} fill="#5c5247" opacity={0.42} />
            ))}
          </g>
        );
      })}
    </g>
  );
};

/** The optical loupe: the clipping again, magnified 1.55x inside a brass bezel, with a specular arc and a handle. */
const Loupe: React.FC<{cx: number; cy: number; r: number; target: Place; id: string}> = ({cx, cy, r, target, id}) => (
  <g>
    <defs>
      <clipPath id={`mf-lens-${id}`}>
        <circle cx={cx} cy={cy} r={r} />
      </clipPath>
      <radialGradient id={`mf-glass-${id}`} cx="40%" cy="35%" r="70%">
        <stop offset="0" stopColor="#ffffff" stopOpacity={0.08} />
        <stop offset="1" stopColor="#7a5a20" stopOpacity={0.22} />
      </radialGradient>
    </defs>
    <line x1={cx + r * 0.72} y1={cy + r * 0.72} x2={cx + r * 1.6} y2={cy + r * 1.6} stroke={INK} strokeWidth={r * 0.2} strokeLinecap="round" />
    <line x1={cx + r * 0.72} y1={cy + r * 0.72} x2={cx + r * 0.98} y2={cy + r * 0.98} stroke={BRASS} strokeWidth={r * 0.24} />
    <circle cx={cx + 6} cy={cy + 10} r={r + 4} fill="#3a2a10" opacity={0.2} />
    <g clipPath={`url(#mf-lens-${id})`}>
      <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} fill={C.paper} />
      <g transform={`translate(${cx},${cy}) scale(1.55) translate(${-cx},${-cy})`}>
        <Clipping {...target} />
      </g>
      {/* what only the lens shows: a crimson highlight on the line under it */}
      <rect x={cx - r} y={cy - 8} width={r * 2} height={16} fill={CRIMSON} opacity={0.32} />
      <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} fill={`url(#mf-glass-${id})`} />
    </g>
    <circle cx={cx} cy={cy} r={r} fill="none" stroke={BRASS} strokeWidth={r * 0.12} />
    <circle cx={cx} cy={cy} r={r * 1.05} fill="none" stroke="#7a5408" strokeWidth={2} />
    <path d={`M${cx - r * 0.7},${cy - r * 0.35} A${r * 0.8},${r * 0.8} 0 0 1 ${cx - r * 0.2},${cy - r * 0.78}`} fill="none" stroke="#ffffff" strokeWidth={r * 0.07} strokeLinecap="round" opacity={0.75} />
  </g>
);

/** Brass millimeter rulers along the edges of the table. */
const Rulers: React.FC<Area> = ({w, h}) => {
  const band = 48;
  return (
    <g>
      <rect x={0} y={0} width={w} height={band} fill={BRASS} opacity={0.85} />
      <rect x={0} y={h - band} width={w} height={band} fill={BRASS} opacity={0.85} />
      <g stroke="#4a3306" strokeWidth={1.5}>
        {Array.from({length: Math.floor(w / 12) + 1}).map((_, i) => {
          const l = i % 10 === 0 ? 40 : i % 5 === 0 ? 30 : 22;
          return (
            <g key={i}>
              <line x1={i * 12} y1={0} x2={i * 12} y2={l} />
              <line x1={i * 12} y1={h} x2={i * 12} y2={h - l} />
            </g>
          );
        })}
      </g>
    </g>
  );
};

/** Where the clippings lie, per format: away from the middle of the content zones. */
const places = (w: number, h: number, short?: boolean): Place[] =>
  short
    ? [
        {x: 70, y: 90, w: 520, h: 330, rot: -4, seed: 'a', head: 'THE MORNING RECORD'},
        {x: 560, y: 170, w: 470, h: 300, rot: 3, seed: 'b', head: 'EVENING ARCHIVE'},
        {x: 640, y: 1040, w: 400, h: 330, rot: 5, seed: 'c', head: 'THE WEEKLY'},
      ]
    : [
        {x: 70, y: 60, w: 520, h: 330, rot: -4, seed: 'a', head: 'THE MORNING RECORD'},
        {x: 660, y: 44, w: 560, h: 300, rot: 2, seed: 'b', head: 'EVENING ARCHIVE'},
        {x: 1470, y: 560, w: 400, h: 340, rot: 5, seed: 'c', head: 'THE WEEKLY'},
      ];

/** The table: sepia cotton, rulers, the clippings, and the loupe gliding over one of them. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const P = places(w, h, short);
  const t = P[1];
  const glide = Math.sin(f / 70);
  const lx = t.x + t.w * (short ? 0.42 + 0.2 * glide : 0.5 + 0.3 * glide);
  const ly = t.y + t.h * (0.55 + 0.12 * Math.sin(f / 45));
  const settle = interpolate(f, [0, 24], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  return (
    <g>
      <defs>
        <radialGradient id="mf-table" cx="50%" cy="45%" r="75%">
          <stop offset="0" stopColor="#efe7d3" />
          <stop offset="1" stopColor={C.paper} />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill="url(#mf-table)" />
      <Rulers w={w} h={h} />
      {P.map((p, i) => (
        <g key={i} opacity={interpolate(f, [i * 5, i * 5 + 12], [0, 1], clamp)} transform={`translate(0,${(1 - interpolate(f, [i * 5, i * 5 + 14], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)})) * -30})`}>
          <Clipping {...p} />
        </g>
      ))}
      <g opacity={settle}>
        <Loupe cx={lx} cy={ly} r={short ? 90 : 96} target={t} id={short ? 's' : 'l'} />
      </g>
    </g>
  );
};

/** Sepia at the edges and a faint film grain, like a reader's lamp on old stock. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="mf-vig" cx="50%" cy="48%" r="72%">
          <stop offset="0.6" stopColor="#5a3d14" stopOpacity={0} />
          <stop offset="1" stopColor="#5a3d14" stopOpacity={0.35} />
        </radialGradient>
        <filter id="mf-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={f % 13} />
          <feColorMatrix type="matrix" values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.1  0 0 0 1.6 -0.8" />
        </filter>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#mf-vig)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#mf-grain)" opacity={0.12} />
    </g>
  );
};

/** Neat hair and a green-tinted editor's eyeshade. */
const Eyeshade: HairFC = ({color, seed, sway}) => (
  <g>
    <g transform={sway ? `rotate(${sway * 0.4},0,-90)` : undefined}>
      <RPoly pts={[[-84, -58], [-82, -100], [-46, -128], [0, -134], [46, -126], [84, -98], [86, -58], [50, -86], [0, -92], [-50, -86]]} fill={color} seed={seed + 'hair'} sw={5} amp={0.8} />
    </g>
    <RPoly pts={[[-92, -96], [92, -96], [104, -64], [-104, -64]]} fill="#3f7d5a" seed={seed + 'shade'} sw={5} amp={0.6} />
    <RPoly pts={[[-90, -100], [90, -100], [90, -92], [-90, -92]]} fill={INK} seed={seed + 'band'} sw={3} amp={0.4} />
  </g>
);

/** The archivist: a brown cardigan, navy trousers, round glasses, an editor's eyeshade. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Eyeshade} hairColor={C.hairBrown} shirt={C.wood} pants={C.navy} glasses seed="archive" {...p} />
);

/** The project name as a masthead: capitals between two rules. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.72 + size;
  return (
    <g>
      <line x1={-wd / 2} y1={-size * 1.0} x2={wd / 2} y2={-size * 1.0} stroke={INK} strokeWidth={size / 20} />
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={INK} letterSpacing={size * 0.08}>{T.brand.name.toUpperCase()}</text>
      <line x1={-wd / 2} y1={size * 0.25} x2={wd / 2} y2={size * 0.25} stroke={INK} strokeWidth={size / 20} />
      <line x1={-wd / 2} y1={size * 0.36} x2={wd / 2} y2={size * 0.36} stroke={INK} strokeWidth={size / 40} />
    </g>
  );
};

/** The label as a pasted pull quote: a cream slip with a crimson rule under the words. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.5 + size * 1.2;
  return (
    <g transform={`rotate(-1.5,${x},${y})`}>
      <rect x={x - wd / 2 + 5} y={y - size * 0.95 + 7} width={wd} height={size * 1.45} fill="#6b5536" opacity={0.18} />
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.45} fill={PAPER} stroke={BRASS} strokeWidth={2} />
      <text x={x} y={y} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size * 0.9} fill={INK}>{text}</text>
      <path d={`M${x - wd * 0.36},${y + size * 0.2} q${wd * 0.36},${size * 0.16} ${wd * 0.72},0`} fill="none" stroke={CRIMSON} strokeWidth={4} strokeLinecap="round" />
    </g>
  );
};

/** The chapter card: a bulb flash, then a front page with a masthead and the title as the headline. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const flash = interpolate(f, [0, 3, 12], [0, 1, 0], clamp);
  const outK = interpolate(f, [duration - 12, duration - 1], [1, 0], clamp);
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(110, 1300 / (longest * 0.66));
  const under = interpolate(f, [14, 34], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const page = interpolate(f, [2, 10], [0, 1], clamp);
  const headY = lines.length > 1 ? 500 : 560;
  return (
    <AbsoluteFill style={{opacity: outK}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <g opacity={page} transform="rotate(-1,960,540)">
          <rect x={240 + 8} y={110 + 10} width={1440} height={880} fill="#6b5536" opacity={0.2} />
          <rect x={240} y={110} width={1440} height={880} fill={PAPER} />
          <text x={960} y={230} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={84} fill={INK} letterSpacing={6}>{first ? T.brand.name.toUpperCase() : 'THE ARCHIVE'}</text>
          <line x1={300} y1={262} x2={1620} y2={262} stroke={INK} strokeWidth={4} />
          <line x1={300} y1={300} x2={1620} y2={300} stroke={INK} strokeWidth={2} />
          <text x={310} y={290} fontFamily={FONT_HAND} fontSize={28} fill={INK}>{`CHAPTER ${index}`}</text>
          <text x={1610} y={290} textAnchor="end" fontFamily={FONT_HAND} fontSize={28} fill={INK}>LATE EDITION</text>
          {lines.map((l, i) => (
            <text key={i} x={960} y={headY + i * size * 1.1} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={INK}>{l}</text>
          ))}
          <line x1={960 - 520 * under} y1={headY + (lines.length - 1) * size * 1.1 + 40} x2={960 + 520 * under} y2={headY + (lines.length - 1) * size * 1.1 + 40} stroke={CRIMSON} strokeWidth={8} strokeLinecap="round" />
          {Array.from({length: 4}).map((_, c) => (
            <g key={c}>
              {Array.from({length: 7}).map((__, r) => (
                <rect key={r} x={300 + c * 335} y={800 + r * 22} width={300 * (r === 6 ? 0.5 : 0.95)} height={8} fill="#5c5247" opacity={0.4} />
              ))}
            </g>
          ))}
        </g>
        <rect width={1920} height={1080} fill="#fffbe8" opacity={flash} />
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the table, the archivist waves, the masthead and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 14], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Mascot x={430} y={900} s={1.1} expr="happy" arms="wave" />
        <g transform="translate(1200,540)">
          <Wordmark size={84} />
        </g>
        <Label x={1200} y={700} size={56} text={line ?? T.brand.endLine} />
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Clipping, Loupe, Label};
