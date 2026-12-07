// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Neon timeline: a rainy city night told as a chronicle. A navy sky over a skyline of lit windows,
// neon signs in teal and pink that hum and flicker, a wet street that mirrors every light, two rain
// fields at different speeds, a searchlight sweeping through mist, and a timeline rail along the top
// whose clock runs with the frame past the night's exhibits. Figures carry a teal and pink rim of
// neon (Frame). Exports the theme slots and, in `props`, Backdrop, Frame, Rail and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const NIGHT = '#090f22';
const TEAL = '#67dfd5';
const PINK = '#e77898';
const BRASS = '#d1a76d';
const CREAM = '#e7e7d7';

/** The clock of the chronicle: 22:54 at frame 0, one minute per second of video. */
const clock = (f: number) => {
  const m = (22 * 60 + 54 + Math.floor(f / 30)) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** A neon flicker: mostly on, with seeded short drops. */
const hum = (f: number, seed: string) => (random(`${seed}-${Math.floor(f / 3)}`) > 0.93 ? 0.35 : 0.92 + 0.08 * Math.sin(f / 2.3));

/** The skyline: building blocks with seeded lit windows, and the neon signs on them. */
const City: React.FC<{w: number; ground: number; f: number}> = ({w, ground, f}) => {
  const n = Math.ceil(w / 150) + 1;
  return (
    <g>
      {Array.from({length: n}).map((_, i) => {
        const bw = 120 + random('nt-bw' + i) * 90;
        const x = i * 150 - 40 + random('nt-bx' + i) * 30;
        const bh = 220 + random('nt-bh' + i) * 380;
        const far = i % 2 === 0;
        const cols = Math.floor(bw / 30);
        const rows = Math.floor(bh / 42);
        return (
          <g key={i} opacity={far ? 0.75 : 1}>
            <rect x={x} y={ground - bh - (far ? 60 : 0)} width={bw} height={bh + (far ? 60 : 0)} fill={far ? '#111a38' : '#0b1128'} />
            {Array.from({length: cols * rows}).map((__, j) => {
              const lit = random(`nt-wl${i}-${j}`);
              if (lit < 0.62) return null;
              const on = random(`nt-wf${i}-${j}-${Math.floor(f / 45)}`) > 0.06;
              return <rect key={j} x={x + 10 + (j % cols) * 30} y={ground - bh - (far ? 60 : 0) + 18 + Math.floor(j / cols) * 42} width={14} height={20} fill={lit > 0.9 ? TEAL : BRASS} opacity={on ? 0.55 : 0.12} />;
            })}
          </g>
        );
      })}
    </g>
  );
};

/** One neon sign: a glowing tube outline and a word. */
const Sign: React.FC<{x: number; y: number; text: string; color: string; f: number; seed: string; size?: number}> = ({x, y, text, color, f, seed, size = 46}) => {
  const k = hum(f, seed);
  const wd = text.length * size * 0.72 + size;
  return (
    <g opacity={k}>
      <rect x={x - wd / 2} y={y - size * 1.05} width={wd} height={size * 1.5} rx={size * 0.3} fill="none" stroke={color} strokeWidth={12} opacity={0.25} filter="url(#nt-glow)" />
      <rect x={x - wd / 2} y={y - size * 1.05} width={wd} height={size * 1.5} rx={size * 0.3} fill="#060a18" fillOpacity={0.6} stroke={color} strokeWidth={4} />
      <text x={x} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={color} letterSpacing={size * 0.15}>{text}</text>
    </g>
  );
};

/** The timeline rail: ticks, five exhibits, a playhead running with the clock and its time. */
const Rail: React.FC<{w: number; y: number; f: number; x0?: number; x1?: number; above?: boolean}> = ({w, y, f, x0 = 120, x1 = w - 120, above = false}) => {
  const p = (((f / 30) % 20) + 20) % 20 / 20;
  const px = x0 + (x1 - x0) * p;
  const ticks = 40;
  return (
    <g>
      <line x1={x0} y1={y} x2={x1} y2={y} stroke={CREAM} strokeWidth={2} opacity={0.45} />
      {Array.from({length: ticks + 1}).map((_, i) => (
        <line key={i} x1={x0 + ((x1 - x0) * i) / ticks} y1={y - (i % 5 === 0 ? 12 : 6)} x2={x0 + ((x1 - x0) * i) / ticks} y2={y} stroke={CREAM} strokeWidth={i % 5 === 0 ? 2 : 1} opacity={0.45} />
      ))}
      {[0.1, 0.3, 0.5, 0.7, 0.9].map((k, i) => {
        const passed = p >= k;
        const x = x0 + (x1 - x0) * k;
        return <path key={i} d={`M${x},${y - 11} L${x + 11},${y} L${x},${y + 11} L${x - 11},${y} Z`} fill={passed ? PINK : NIGHT} stroke={PINK} strokeWidth={2.5} />;
      })}
      <line x1={x0} y1={y} x2={px} y2={y} stroke={TEAL} strokeWidth={4} />
      <circle cx={px} cy={y} r={9} fill={TEAL} />
      <g transform={`translate(${Math.min(x1 - 70, Math.max(x0 + 70, px))},${y + (above ? -34 : 44)})`}>
        <rect x={-64} y={-28} width={128} height={40} rx={8} fill="#060a18" stroke={TEAL} strokeWidth={2} />
        <text x={0} y={2} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={28} fill={TEAL} letterSpacing={3}>{clock(f)}</text>
      </g>
    </g>
  );
};

/** The night street: sky, searchlight and mist, the city and its signs, the wet mirror below, the rail. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1290 : 900;
  const beam = Math.sin(f / 70) * 26;
  const scene = (
    <g>
      <City w={w} ground={ground} f={f} />
      <Sign x={short ? w * 0.74 : w * 0.66} y={ground - (short ? 170 : 470)} text="OPEN" color={PINK} f={f} seed="nt-s1" />
      <Sign x={short ? w * 0.3 : w * 0.9} y={ground - (short ? 760 : 360)} text="24H" color={TEAL} f={f} seed="nt-s2" size={40} />
      <Sign x={short ? w * 0.8 : w * 0.4} y={ground - (short ? 380 : 560)} text="HOTEL" color={TEAL} f={f + 17} seed="nt-s3" size={36} />
    </g>
  );
  return (
    <g>
      <defs>
        <linearGradient id="nt-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={NIGHT} />
          <stop offset="1" stopColor="#1c2350" />
        </linearGradient>
        <linearGradient id="nt-street" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1430" />
          <stop offset="1" stopColor="#05080f" />
        </linearGradient>
        <linearGradient id="nt-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={CREAM} stopOpacity={0.13} />
          <stop offset="1" stopColor={CREAM} stopOpacity={0} />
        </linearGradient>
        <filter id="nt-glow" x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation={8} />
        </filter>
        <filter id="nt-wet" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="2 7" />
        </filter>
      </defs>
      <rect width={w} height={h} fill="url(#nt-sky)" />
      {/* the searchlight sweeping through the mist */}
      <g transform={`rotate(${beam},${w * 0.55},${ground})`}>
        <path d={`M${w * 0.55 - 14},${ground} L${w * 0.55 - 260},-40 L${w * 0.55 + 260},-40 L${w * 0.55 + 14},${ground} Z`} fill="url(#nt-beam)" />
      </g>
      <ellipse cx={w * 0.5 + Math.sin(f / 90) * 120} cy={ground - 260} rx={w * 0.5} ry={110} fill="#8fa3d8" opacity={0.07} filter="url(#nt-glow)" />
      {scene}
      {/* the wet street: the city again, upside down, blurred and rippled */}
      <rect x={0} y={ground} width={w} height={h - ground} fill="url(#nt-street)" />
      <g transform={`translate(0,${ground * 2 + 6}) scale(1,-1)`} opacity={0.4} filter="url(#nt-wet)">
        {scene}
      </g>
      {Array.from({length: 12}).map((_, i) => (
        <rect key={i} x={0} y={ground + 14 + i * 34 + ((f * 0.6 + i * 11) % 30)} width={w} height={3} fill={NIGHT} opacity={0.5} />
      ))}
      <rect x={0} y={ground} width={w} height={3} fill={TEAL} opacity={0.35} />
      <Rail w={w} y={short ? 170 : 58} f={f} x0={short ? 90 : 120} x1={short ? w - 90 : w - 120} above={short} />
    </g>
  );
};

/** The figures in the neon: a teal rim on one side, a pink rim on the other, so they read on the dark. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="nt-rim" x="-10%" y="-10%" width="120%" height="120%">
        <feMorphology in="SourceAlpha" operator="dilate" radius={4} result="out" />
        <feComposite in="out" in2="SourceAlpha" operator="out" result="halo" />
        <feOffset in="SourceAlpha" dx={6} dy={0} result="right" />
        <feComposite in="halo" in2="right" operator="out" result="left" />
        <feFlood floodColor={TEAL} />
        <feComposite in2="left" operator="in" result="teal" />
        <feComposite in="halo" in2="left" operator="out" result="rightSide" />
        <feFlood floodColor={PINK} />
        <feComposite in2="rightSide" operator="in" result="pink" />
        <feMerge>
          <feMergeNode in="teal" />
          <feMergeNode in="pink" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <g filter="url(#nt-rim)">{children}</g>
  </>
);

/** Two rain fields at different speeds and slants, and a soft vignette. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const field = (n: number, speed: number, len: number, slant: number, op: number, seed: string) => (
    <g stroke="#a9b8e0" strokeWidth={seed === 'far' ? 1.5 : 2.5} opacity={op}>
      {Array.from({length: n}).map((_, i) => {
        const x = random(`nt-${seed}x${i}`) * (w + 300) - 150;
        const y = ((random(`nt-${seed}y${i}`) * (h + 200) + f * speed) % (h + 200)) - 100;
        return <line key={i} x1={x} y1={y} x2={x + slant} y2={y + len} />;
      })}
    </g>
  );
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="nt-vig" cx="50%" cy="50%" r="72%">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.6} />
        </radialGradient>
      </defs>
      {field(60, 26, 28, -6, 0.22, 'far')}
      {field(36, 48, 52, -14, 0.3, 'near')}
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#nt-vig)" />
    </g>
  );
};

/** A knit cap with a turned-up band. */
const Beanie: HairFC = ({color, seed}) => (
  <g>
    <RPoly pts={[[-90, -50], [-86, -102], [-52, -134], [0, -142], [52, -134], [86, -102], [90, -50]]} fill={color} seed={seed + 'cap'} sw={5} amp={0.6} />
    <RPoly pts={[[-94, -70], [94, -70], [94, -44], [-94, -44]]} fill={TEAL} seed={seed + 'band'} sw={5} amp={0.4} />
  </g>
);

/** The night courier: a pink knit cap, a dark raincoat with a reflective teal strip. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character
    hair={Beanie}
    hairColor={PINK}
    shirt="#26305a"
    pants="#151b36"
    seed="neon"
    bodyOverlay={<rect x={-60} y={-150} width={120} height={10} rx={5} fill={TEAL} opacity={0.9} />}
    {...p}
  />
);

/** The project name as a neon sign: a pink tube and its glow. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <g>
    <defs>
      <filter id="nt-wm-glow" x="-20%" y="-60%" width="140%" height="220%">
        <feGaussianBlur stdDeviation={size / 8} />
      </filter>
    </defs>
    <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill="none" stroke={PINK} strokeWidth={size / 6} opacity={0.6} filter="url(#nt-wm-glow)" letterSpacing={size * 0.1}>{T.brand.name.toUpperCase()}</text>
    <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={CREAM} stroke={PINK} strokeWidth={size / 22} letterSpacing={size * 0.1}>{T.brand.name.toUpperCase()}</text>
  </g>
);

/** The label as an evidence tag in teal neon, the time it was logged in its corner. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const f = useCurrentFrame();
  const wd = text.length * size * 0.55 + size * 1.2;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 1.3} width={wd} height={size * 1.7} rx={size * 0.2} fill="#060a18" stroke={TEAL} strokeWidth={3} />
      <text x={x + wd / 2 - 16} y={y - size * 0.86} textAnchor="end" fontFamily={FONT_MARKER} fontSize={size * 0.3} fill={PINK} letterSpacing={3}>{`LOGGED ${clock(f)}`}</text>
      <text x={x} y={y + size * 0.05} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.78} fill={CREAM}>{text}</text>
    </g>
  );
};

/** The chapter card: an evidence file slides in on the dark with its tab, a time stamp and the title. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 18], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outK = interpolate(f, [duration - 14, duration - 1], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(96, 1250 / (longest * 0.68));
  const tube = hum(f, 'nt-card') * interpolate(f, [14, 20], [0, 1], clamp);
  return (
    <AbsoluteFill style={{background: NIGHT, opacity: 1 - outK}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <defs>
          <filter id="nt-card-glow" x="-10%" y="-200%" width="120%" height="500%">
            <feGaussianBlur stdDeviation={8} />
          </filter>
        </defs>
        <Rail w={1920} y={80} f={f + index * 300} />
        <g transform={`translate(${(1 - inK) * 1400},0) rotate(-2,960,600)`}>
          <path d="M300,300 L330,240 L640,240 L670,300 Z" fill="#1f2a52" />
          <text x={485} y={284} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={30} fill={TEAL} letterSpacing={4}>{`EXHIBIT ${String(index).padStart(2, '0')}`}</text>
          <rect x={300} y={300} width={1320} height={lines.length > 1 ? 560 : 460} rx={10} fill="#141c3d" stroke="#2c3870" strokeWidth={3} />
          <text x={1560} y={370} textAnchor="end" fontFamily={FONT_MARKER} fontSize={40} fill={PINK} letterSpacing={4}>{clock(f + index * 300)}</text>
          {first && (
            <g transform="translate(560,380)">
              <Wordmark size={40} />
            </g>
          )}
          {lines.map((l, i) => (
            <text key={i} x={960} y={(lines.length > 1 ? 560 : 610) + i * size * 1.1} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={CREAM} letterSpacing={5}>{l}</text>
          ))}
          <rect x={660} y={lines.length > 1 ? 790 : 690} width={600} height={6} rx={3} fill={PINK} opacity={tube} />
          <rect x={660} y={lines.length > 1 ? 790 : 690} width={600} height={6} rx={3} fill={PINK} opacity={tube * 0.8} filter="url(#nt-card-glow)" />
        </g>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the street at night, the courier waves, the name in neon and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 18], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <rect width={1920} height={1080} fill={NIGHT} opacity={0.35} />
        <Frame w={1920} h={1080}>
          <Mascot x={430} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1200,480)">
          <Wordmark size={92} />
        </g>
        <text x={1200} y={590} textAnchor="middle" fontFamily={FONT_HAND} fontSize={56} fill={CREAM}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Rail, Label};
