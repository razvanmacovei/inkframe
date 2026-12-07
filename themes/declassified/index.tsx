// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Declassified: an archive file open on a cold steel desk. A manila folder fills the frame (an index
// tab, a double red security border, a paperclip), an inner sheet carries typed lines and black
// redaction bars, and an ultraviolet scan bar sweeps down the sheet again and again: wherever it has
// passed, the bars dissolve into glowing cyan ink. A red rubber stamp sits at an angle. Exports the
// theme slots and, in `props`, Backdrop, Stamp and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
type Box = {x: number; y: number; w: number; h: number};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const STEEL = '#12161f';
const MANILA = C.paper;
const SHEET = '#faf5e8';
const UV = '#00f5d4';
const CRIMSON = '#ef4444';
const CENSOR = '#18181b';
const SCAN = 180;

/** A rubber stamp: a double-ruled box with spaced capitals, in crimson, slightly worn. */
const Stamp: React.FC<{x: number; y: number; text?: string; size?: number; rot?: number; opacity?: number}> = ({x, y, text = 'DECLASSIFIED', size = 54, rot = -12, opacity = 0.85}) => {
  const wd = text.length * size * 0.74 + size;
  const ht = size * 1.6;
  return (
    <g transform={`translate(${x},${y}) rotate(${rot})`} opacity={opacity}>
      <rect x={-wd / 2} y={-ht / 2} width={wd} height={ht} rx={6} fill="none" stroke={CRIMSON} strokeWidth={size / 9} />
      <rect x={-wd / 2 + size / 5} y={-ht / 2 + size / 5} width={wd - (size * 2) / 5} height={ht - (size * 2) / 5} rx={4} fill="none" stroke={CRIMSON} strokeWidth={size / 22} />
      <text x={0} y={size * 0.34} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={CRIMSON} letterSpacing={size * 0.12}>{text}</text>
    </g>
  );
};

/** The inner sheet: typed lines, redaction bars that dissolve into cyan where the scan has passed. */
const Sheet: React.FC<{b: Box; f: number; rot?: number}> = ({b, f, rot = 0}) => {
  const cyc = ((f % SCAN) + SCAN) % SCAN;
  const sweep = interpolate(cyc, [10, 150], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});
  const scanY = b.y + 70 + sweep * (b.h - 110);
  const refill = interpolate(cyc, [160, 179], [0, 1], clamp);
  const rows = Math.floor((b.h - 150) / 46);
  return (
    <g transform={`rotate(${rot},${b.x + b.w / 2},${b.y + b.h / 2})`}>
      <rect x={b.x + 8} y={b.y + 10} width={b.w} height={b.h} fill="#000000" opacity={0.18} />
      <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={SHEET} />
      <text x={b.x + 120} y={b.y + 62} fontFamily={FONT_MARKER} fontSize={30} fill={CENSOR} opacity={0.75} letterSpacing={3}>CABLE 07 / EYES ONLY</text>
      <line x1={b.x + 36} y1={b.y + 80} x2={b.x + b.w - 36} y2={b.y + 80} stroke={CENSOR} strokeWidth={2} opacity={0.5} />
      {Array.from({length: rows}).map((_, i) => {
        const y = b.y + 120 + i * 46;
        const words = 3 + Math.floor(random('dc-w' + i) * 4);
        let x = b.x + 36;
        const end = b.x + b.w - 36;
        return (
          <g key={i}>
            {Array.from({length: words}).map((__, j) => {
              const ww = Math.min(end - x, 40 + random(`dc-ww${i}-${j}`) * 120);
              const x0 = x;
              x += ww + 16;
              if (ww <= 10) return null;
              const redacted = random(`dc-r${i}-${j}`) > 0.62;
              if (!redacted) return <rect key={j} x={x0} y={y - 12} width={ww} height={10} rx={2} fill={CENSOR} opacity={0.32} />;
              const passed = y < scanY ? Math.min(1, (scanY - y) / 60) : 0;
              const shown = Math.max(0, passed - refill);
              return (
                <g key={j}>
                  <rect x={x0} y={y - 22} width={ww} height={28} fill={CENSOR} opacity={1 - shown} />
                  <rect x={x0} y={y - 13} width={ww} height={11} rx={2} fill="#0f766e" opacity={shown} />
                </g>
              );
            })}
          </g>
        );
      })}
      {/* the UV bar: a bright core and a cyan-violet corona */}
      {cyc < 158 && (
        <g opacity={interpolate(cyc, [6, 14, 146, 158], [0, 1, 1, 0], clamp)}>
          <rect x={b.x - 12} y={scanY - 26} width={b.w + 24} height={52} fill="#8b5cf6" opacity={0.18} />
          <rect x={b.x - 12} y={scanY - 10} width={b.w + 24} height={20} fill={UV} opacity={0.35} />
          <rect x={b.x - 18} y={scanY - 3} width={b.w + 36} height={6} rx={3} fill={UV} />
        </g>
      )}
    </g>
  );
};

/** A paperclip drawn as one bent wire. */
const Clip: React.FC<{x: number; y: number; rot?: number}> = ({x, y, rot = 8}) => (
  <path transform={`translate(${x},${y}) rotate(${rot})`} d="M0,0 L0,92 A16,16 0 0 0 32,92 L32,14 A10,10 0 0 0 12,14 L12,80" fill="none" stroke="#9aa3b2" strokeWidth={6} strokeLinecap="round" />
);

/** The desk and the open file: steel with micro-grain, the folder with its tab and red border, the sheet, a stamp. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const fold = short ? {x: 40, y: 110, w: w - 80, h: 1500} : {x: 70, y: 60, w: w - 140, h: h - 110};
  const sheet: Box = short ? {x: 150, y: 330, w: 800, h: 560} : {x: 860, y: 140, w: 900, h: 700};
  const settle = interpolate(f, [0, 10], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  return (
    <g>
      <defs>
        <linearGradient id="dc-steel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1b2130" />
          <stop offset="1" stopColor={STEEL} />
        </linearGradient>
        <linearGradient id="dc-manila" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ecd8ad" />
          <stop offset="1" stopColor={MANILA} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill="url(#dc-steel)" />
      {Array.from({length: 60}).map((_, i) => (
        <line key={i} x1={random('dc-gx' + i) * w} y1={(i / 60) * h + random('dc-gy' + i) * 12} x2={random('dc-gx' + i) * w + 200 + random('dc-gl' + i) * 500} y2={(i / 60) * h + random('dc-gy' + i) * 12} stroke="#ffffff" strokeWidth={1} opacity={0.04} />
      ))}
      <g transform={`translate(0,${(1 - settle) * -30})`}>
        {/* the folder: its tab, the body, a double red security border */}
        <rect x={fold.x + 10} y={fold.y + 16} width={fold.w} height={fold.h} rx={10} fill="#000000" opacity={0.4} />
        <path d={`M${fold.x + 40},${fold.y} L${fold.x + 60},${fold.y - 44} L${fold.x + 380},${fold.y - 44} L${fold.x + 400},${fold.y} Z`} fill="#d8bf8c" />
        <text x={fold.x + 220} y={fold.y - 12} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={26} fill={CENSOR} opacity={0.75} letterSpacing={3}>FILE 07 / OMEGA</text>
        <rect x={fold.x} y={fold.y} width={fold.w} height={fold.h} rx={10} fill="url(#dc-manila)" />
        <rect x={fold.x + 22} y={fold.y + 22} width={fold.w - 44} height={fold.h - 44} fill="none" stroke={CRIMSON} strokeWidth={4} opacity={0.75} />
        <rect x={fold.x + 34} y={fold.y + 34} width={fold.w - 68} height={fold.h - 68} fill="none" stroke={CRIMSON} strokeWidth={1.5} opacity={0.75} />
        {!short && <line x1={fold.x + fold.w * 0.44} y1={fold.y + 6} x2={fold.x + fold.w * 0.44} y2={fold.y + fold.h - 6} stroke="#b89a62" strokeWidth={3} />}
        {Array.from({length: 40}).map((_, i) => (
          <line key={i} x1={fold.x + random('dc-fx' + i) * fold.w} y1={fold.y + random('dc-fy' + i) * fold.h} x2={fold.x + random('dc-fx' + i) * fold.w + 30} y2={fold.y + random('dc-fy' + i) * fold.h + 4} stroke="#9c7f4a" strokeWidth={1.2} opacity={0.35} />
        ))}
        <Sheet b={sheet} f={f} rot={short ? -1.2 : 1} />
        <Clip x={sheet.x + 60} y={sheet.y - 30} />
        <Stamp x={short ? w * 0.72 : fold.x + fold.w * 0.22} y={short ? 1080 : fold.y + 150} size={short ? 40 : 46} rot={-11} opacity={0.8} />
      </g>
    </g>
  );
};

/** The desk lamp falloff, a cold vignette and dust motes floating in the light. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="dc-vig" cx="50%" cy="45%" r="72%">
          <stop offset="0.55" stopColor="#05070b" stopOpacity={0} />
          <stop offset="1" stopColor="#05070b" stopOpacity={0.6} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#dc-vig)" />
      {Array.from({length: 26}).map((_, i) => {
        const x = (random('dc-mx' + i) * w + Math.sin(f / 50 + i) * 30) % w;
        const y = (((random('dc-my' + i) * h - f * (0.3 + random('dc-ms' + i) * 0.5)) % h) + h) % h;
        return <circle key={i} cx={x} cy={y} r={1.5 + random('dc-mr' + i) * 2.5} fill="#fff4d6" opacity={0.18 + 0.2 * Math.sin(f / 20 + i) ** 2} />;
      })}
    </g>
  );
};

/** A flat crew cut and an earpiece wire behind the ear. */
const CrewCut: HairFC = ({color, seed}) => (
  <g>
    <RPoly pts={[[-88, -46], [-84, -98], [-50, -122], [0, -128], [50, -122], [84, -98], [88, -46], [70, -78], [0, -92], [-70, -78]]} fill={color} seed={seed + 'crew'} sw={5} amp={0.5} />
    <path d="M92,4 C112,10 112,40 96,58 C90,66 86,74 88,84" fill="none" stroke="#cbd5e1" strokeWidth={5} strokeLinecap="round" />
  </g>
);

/** The analyst: a charcoal suit, a white collar and a thin dark tie, a crew cut, an earpiece. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character
    hair={CrewCut}
    hairColor="#2b2420"
    shirt="#2b2f3a"
    pants={CENSOR}
    seed="dossier"
    bodyOverlay={
      <g>
        <path d="M-26,-214 L0,-188 L26,-214 L14,-176 L-14,-176 Z" fill={SHEET} stroke={C.ink} strokeWidth={3} />
        <path d="M-7,-190 L7,-190 L11,-124 L0,-110 L-11,-124 Z" fill={CRIMSON} stroke={C.ink} strokeWidth={3} />
      </g>
    }
    {...p}
  />
);

/** The project name typed in capitals on a strip of sheet, with a red rule. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.72 + size;
  return (
    <g>
      <rect x={-wd / 2} y={-size * 1.05} width={wd} height={size * 1.4} fill={SHEET} />
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={CENSOR} letterSpacing={size * 0.12}>{T.brand.name.toUpperCase()}</text>
      <rect x={-wd / 2} y={size * 0.25} width={wd} height={size / 12} fill={CRIMSON} />
    </g>
  );
};

/** The label as an evidence tag: a sheet strip with a punched hole, "EXHIBIT A" in red, typed capitals. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const fs = size * 0.7;
  const wd = text.length * fs * 0.74 + size * 1.4;
  return (
    <g transform={`rotate(-2,${x},${y})`}>
      <rect x={x - wd / 2 + 6} y={y - size * 1.25 + 8} width={wd} height={size * 1.65} fill="#000000" opacity={0.25} />
      <rect x={x - wd / 2} y={y - size * 1.25} width={wd} height={size * 1.65} fill={SHEET} stroke={CENSOR} strokeWidth={3} />
      <circle cx={x - wd / 2 + size * 0.4} cy={y - size * 0.42} r={size * 0.13} fill="none" stroke={CENSOR} strokeWidth={3} />
      <text x={x + size * 0.2} y={y - size * 0.62} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.36} fill={CRIMSON} letterSpacing={size * 0.08}>EXHIBIT A</text>
      <text x={x + size * 0.2} y={y + size * 0.1} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={fs} fill={CENSOR} letterSpacing={size * 0.03}>{text.toUpperCase()}</text>
    </g>
  );
};

/** The chapter card: the file on the desk, a stamp slams down with a shake, the title typed on a strip. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 8], [0, 1], clamp);
  const outK = interpolate(f, [duration - 10, duration - 1], [1, 0], clamp);
  const slam = interpolate(f, [8, 15], [2.4, 1], {...clamp, easing: Easing.in(Easing.quad)});
  const hit = f >= 15 ? Math.exp(-(f - 15) / 4) : 0;
  const shake = 10 * hit * Math.sin(f * 2.7);
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(100, 1400 / (longest * 0.68));
  const typed = Math.floor(interpolate(f, [18, 18 + lines.join('').length * 1.2], [0, lines.join('').length], clamp));
  let left = typed;
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: STEEL}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g transform={`translate(${shake},${shake * 0.6})`}>
          <rect x={160} y={110} width={1600} height={860} rx={10} fill={MANILA} />
          <rect x={184} y={134} width={1552} height={812} fill="none" stroke={CRIMSON} strokeWidth={4} opacity={0.75} />
          {first && (
            <g transform="translate(960,250)">
              <Wordmark size={46} />
            </g>
          )}
          <rect x={300} y={lines.length > 1 ? 440 : 480} width={1320} height={lines.length > 1 ? 300 : 190} fill={SHEET} />
          {lines.map((l, i) => {
            const shown = l.slice(0, Math.max(0, left));
            left -= l.length;
            return (
              <text key={i} x={960} y={(lines.length > 1 ? 560 : 605) + i * size * 1.1} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={CENSOR} letterSpacing={4}>{shown}</text>
            );
          })}
          {f >= 8 && (
            <g transform={`translate(1450,330) scale(${slam}) translate(-1450,-330)`} opacity={interpolate(f, [8, 11], [0, 1], clamp)}>
              <Stamp x={1450} y={330} text={`FILE ${String(index).padStart(2, '0')}`} size={64} rot={-10} opacity={0.9} />
            </g>
          )}
        </g>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the open file, the analyst waves, the name and the line, the file stamped closed. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <rect x={860} y={56} width={900} height={790} fill={SHEET} />
        <Mascot x={430} y={900} s={1.1} expr="smug" arms="wave" />
        <g transform="translate(1310,440)">
          <Wordmark size={80} />
        </g>
        <text x={1310} y={570} textAnchor="middle" fontFamily={FONT_HAND} fontSize={54} fill={CENSOR}>{line ?? T.brand.endLine}</text>
        <Stamp x={1310} y={720} text="CASE CLOSED" size={48} rot={-6} opacity={interpolate(f, [20, 26], [0, 0.85], clamp)} />
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Stamp, Label};
