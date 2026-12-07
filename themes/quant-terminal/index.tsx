// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Quant terminal: a dense market terminal in amber on obsidian. A ticker tape scrolls across the top
// with made-up symbols; four panes under amber function-key headers hold scrolling candlesticks with a
// moving average, a stepped depth ladder of bids and asks, a convex exposure curve with a drifting
// crosshair, and a small table of risk figures. Every number is seeded noise of the frame. The panes
// are dimmed where the content stands, faint scanlines lie over everything, and figures carry a pale
// rim. Exports the theme slots and, in `props`, Backdrop, Frame and Label.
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
const AMBER = C.sun;
const BID = C.teal;
const ASK = C.red;
const SIGNAL = C.blue;
const OBSIDIAN = C.paper;
const HAIR = '#1e293b';

/** A made-up price series: a few slow waves and a seeded jitter, the same for every frame. */
const price = (i: number) => 100 + 9 * Math.sin(i * 0.19) + 5 * Math.sin(i * 0.053 + 1.3) + 3 * Math.sin(i * 0.41 + 0.7) + (random('qt-c' + i) - 0.5) * 2.6;

/** The four panes: 2x2 at 16:9, a column of four at 9:16. */
const panes = (w: number, h: number, short?: boolean): Box[] => {
  const x0 = short ? 36 : 40;
  const y0 = short ? 130 : 72;
  const y1 = short ? 1330 : 900;
  const cols = short ? 1 : 2;
  const rows = short ? 4 : 2;
  const gap = 16;
  const pw = (w - 2 * x0 - gap * (cols - 1)) / cols;
  const ph = (y1 - y0 - gap * (rows - 1)) / rows;
  return Array.from({length: 4}, (_, i) => ({x: x0 + (i % cols) * (pw + gap), y: y0 + Math.floor(i / cols) * (ph + gap), w: pw, h: ph}));
};

const HEAD = 30;
const TITLES = ['F1  PRICE  ALPHA  1M', 'F2  DEPTH  LEVEL 2', 'F3  EXPOSURE  CURVE', 'F4  RISK  SHEET'];

/** Candles that scroll left, a moving average over them, the last price tagged in amber. */
const Candles: React.FC<{b: Box; f: number}> = ({b, f}) => {
  const cw = 18;
  const n = Math.floor((b.w - 90) / cw);
  const shift = f / 5;
  const first = Math.floor(shift);
  const frac = shift - first;
  const top = b.y + HEAD + 18;
  const hgt = b.h - HEAD - 36;
  const y = (p: number) => top + hgt * (1 - (p - 82) / 36);
  const ma = (i: number) => (price(i) + price(i - 1) + price(i - 2) + price(i - 3) + price(i - 4) + price(i - 5)) / 6;
  const xs = (j: number) => b.x + 12 + (j - frac) * cw;
  const last = price(first + n);
  return (
    <g>
      {[0.25, 0.5, 0.75].map((u) => (
        <line key={u} x1={b.x + 8} y1={top + hgt * u} x2={b.x + b.w - 80} y2={top + hgt * u} stroke={HAIR} strokeWidth={1} />
      ))}
      {Array.from({length: n + 1}).map((_, j) => {
        const i = first + j;
        const o = price(i - 1);
        const c = price(i);
        const hi = Math.max(o, c) + random('qt-h' + i) * 1.6;
        const lo = Math.min(o, c) - random('qt-l' + i) * 1.6;
        const up = c >= o;
        const x = xs(j);
        if (x < b.x + 6) return null;
        return (
          <g key={i}>
            <line x1={x + cw * 0.4} y1={y(hi)} x2={x + cw * 0.4} y2={y(lo)} stroke={up ? BID : ASK} strokeWidth={2} />
            <rect x={x} y={y(Math.max(o, c))} width={cw * 0.8} height={Math.max(2, Math.abs(y(o) - y(c)))} fill={up ? BID : ASK} />
          </g>
        );
      })}
      <polyline
        points={Array.from({length: n + 1}, (_, j) => `${(xs(j) + cw * 0.4).toFixed(1)},${y(ma(first + j)).toFixed(1)}`).filter((_, j) => xs(j) >= b.x + 6).join(' ')}
        fill="none" stroke={SIGNAL} strokeWidth={2.5}
      />
      <rect x={b.x + b.w - 78} y={y(last) - 14} width={70} height={28} fill={AMBER} />
      <text x={b.x + b.w - 43} y={y(last) + 8} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={18} fill={OBSIDIAN}>{last.toFixed(1)}</text>
    </g>
  );
};

/** The depth ladder: bids to the left of the mid line, asks to the right, stepping every few frames. */
const Depth: React.FC<{b: Box; f: number}> = ({b, f}) => {
  const step = Math.floor(f / 6);
  const rows = 12;
  const top = b.y + HEAD + 12;
  const rh = (b.h - HEAD - 24) / rows;
  const mid = b.x + b.w / 2;
  const half = b.w / 2 - 70;
  return (
    <g>
      {Array.from({length: rows}).map((_, j) => {
        const far = Math.abs(j - rows / 2 + 0.5) / (rows / 2);
        const v = (0.25 + 0.75 * far) * (0.7 + 0.3 * random(`qt-d${j}-${step}`));
        const bid = j >= rows / 2;
        return (
          <g key={j}>
            <rect x={bid ? mid - v * half : mid} y={top + j * rh + 2} width={v * half} height={rh - 4} fill={bid ? BID : ASK} opacity={0.75} />
            <text x={bid ? b.x + 14 : b.x + b.w - 14} y={top + j * rh + rh * 0.72} textAnchor={bid ? 'start' : 'end'} fontFamily={FONT_MARKER} fontSize={Math.min(18, rh * 0.7)} fill={C.grey}>{(100 + (rows / 2 - j) * 0.05).toFixed(2)}</text>
          </g>
        );
      })}
      <line x1={mid} y1={top} x2={mid} y2={b.y + b.h - 10} stroke={AMBER} strokeWidth={2} strokeDasharray="6 5" />
    </g>
  );
};

/** A convex exposure curve over a zero line, a crosshair drifting along it. */
const Curve: React.FC<{b: Box; f: number}> = ({b, f}) => {
  const top = b.y + HEAD + 16;
  const hgt = b.h - HEAD - 32;
  const zero = top + hgt * 0.55;
  const pts = Array.from({length: 41}, (_, j) => {
    const u = j / 40;
    const v = 1.4 * (u - 0.45) * (u - 0.45) - 0.12 + 0.03 * Math.sin(u * 9 + f / 20);
    return [b.x + 16 + u * (b.w - 32), zero - v * hgt * 1.4] as const;
  });
  const cu = 0.5 + 0.35 * Math.sin(f / 70);
  const cp = pts[Math.round(cu * 40)];
  return (
    <g>
      <line x1={b.x + 10} y1={zero} x2={b.x + b.w - 10} y2={zero} stroke={C.greyDark} strokeWidth={1.5} strokeDasharray="8 6" />
      <polyline points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" stroke={AMBER} strokeWidth={3.5} />
      <line x1={cp[0]} y1={top} x2={cp[0]} y2={b.y + b.h - 10} stroke={SIGNAL} strokeWidth={1.5} />
      <line x1={b.x + 10} y1={cp[1]} x2={b.x + b.w - 10} y2={cp[1]} stroke={SIGNAL} strokeWidth={1.5} />
      <circle cx={cp[0]} cy={cp[1]} r={7} fill={SIGNAL} />
    </g>
  );
};

/** The risk sheet: three figures that tick now and then. */
const Sheet: React.FC<{b: Box; f: number}> = ({b, f}) => {
  const step = Math.floor(f / 15);
  const rows = [
    {k: 'SHARPE', v: (2.3 + 0.2 * random('qt-s' + step)).toFixed(2), c: C.white},
    {k: 'ALPHA', v: '+' + (4.2 + random('qt-a' + step)).toFixed(1) + '%', c: BID},
    {k: 'MAX DRAWDOWN', v: '-' + (5.8 + random('qt-m' + step)).toFixed(1) + '%', c: ASK},
  ];
  const rh = (b.h - HEAD - 20) / 3;
  const size = Math.min(54, rh * 0.5);
  return (
    <g>
      {rows.map((r, i) => (
        <g key={r.k}>
          <text x={b.x + 22} y={b.y + HEAD + 10 + rh * i + rh * 0.62} fontFamily={FONT_MARKER} fontSize={size * 0.42} fill={C.grey} letterSpacing={2}>{r.k}</text>
          <text x={b.x + b.w - 22} y={b.y + HEAD + 10 + rh * i + rh * 0.7} textAnchor="end" fontFamily={FONT_MARKER} fontSize={size} fill={r.c}>{r.v}</text>
          {i < 2 && <line x1={b.x + 16} y1={b.y + HEAD + 10 + rh * (i + 1)} x2={b.x + b.w - 16} y2={b.y + HEAD + 10 + rh * (i + 1)} stroke={HAIR} strokeWidth={1} />}
        </g>
      ))}
    </g>
  );
};

const SYMBOLS = ['ALPHA', 'BETA', 'GAMMA', 'DELTA', 'SIGMA', 'OMEGA', 'KAPPA', 'THETA', 'ZETA', 'LAMBDA'];

/** The ticker tape: symbols, prices and moves, stepping and scrolling left without a seam. */
const Ticker: React.FC<{w: number; y: number; f: number}> = ({w, y, f}) => {
  const item = 300;
  const total = SYMBOLS.length * item;
  const x0 = -((f * 3) % total);
  const step = Math.floor(f / 10);
  return (
    <g>
      <rect x={0} y={y} width={w} height={52} fill="#0b0f16" />
      <line x1={0} y1={y + 52} x2={w} y2={y + 52} stroke={AMBER} strokeWidth={2} opacity={0.6} />
      {[0, 1].flatMap((copy) =>
        SYMBOLS.map((s, i) => {
          const x = x0 + copy * total + i * item;
          if (x > w || x + item < 0) return null;
          const chg = (random(`qt-t${i}-${step}`) - 0.45) * 3;
          const up = chg >= 0;
          return (
            <g key={copy + s}>
              <text x={x + 16} y={y + 35} fontFamily={FONT_MARKER} fontSize={24} fill={AMBER}>{s}</text>
              <text x={x + 140} y={y + 35} fontFamily={FONT_MARKER} fontSize={22} fill={C.white}>{(60 + i * 17.3 + chg).toFixed(2)}</text>
              <path d={up ? `M${x + 238},${y + 32} l9,-14 l9,14 Z` : `M${x + 238},${y + 18} l9,14 l9,-14 Z`} fill={up ? BID : ASK} />
              <text x={x + 260} y={y + 35} fontFamily={FONT_MARKER} fontSize={18} fill={up ? BID : ASK}>{Math.abs(chg).toFixed(1)}</text>
            </g>
          );
        }),
      )}
    </g>
  );
};

/** One pane: a hairline frame, an amber function-key header, its instrument. */
const Pane: React.FC<{b: Box; i: number; f: number; dim: number}> = ({b, i, f, dim}) => (
  <g>
    <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="#090d14" stroke={HAIR} strokeWidth={1.5} />
    <rect x={b.x} y={b.y} width={b.w} height={HEAD} fill="#111722" />
    <rect x={b.x} y={b.y} width={44} height={HEAD} fill={AMBER} />
    <text x={b.x + 22} y={b.y + 22} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={18} fill={OBSIDIAN}>{`F${i + 1}`}</text>
    <text x={b.x + 58} y={b.y + 22} fontFamily={FONT_MARKER} fontSize={17} fill={AMBER} letterSpacing={2}>{TITLES[i].slice(4)}</text>
    <text x={b.x + b.w - 12} y={b.y + 22} textAnchor="end" fontFamily={FONT_MARKER} fontSize={17} fill={C.grey}>{'<GO>'}</text>
    <g opacity={dim}>
      {i === 0 && <Candles b={b} f={f} />}
      {i === 1 && <Depth b={b} f={f} />}
      {i === 2 && <Curve b={b} f={f} />}
      {i === 3 && <Sheet b={b} f={f} />}
    </g>
  </g>
);

/** The terminal: obsidian, the ticker, the four panes, a dark veil where the content stands. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const on = interpolate(f, [0, 14], [0, 1], clamp);
  const grid = panes(w, h, short);
  return (
    <g>
      <defs>
        <radialGradient id="qt-veil" cx={short ? '45%' : '50%'} cy={short ? '48%' : '58%'} r="60%">
          <stop offset="0" stopColor={OBSIDIAN} stopOpacity={0.6} />
          <stop offset="1" stopColor={OBSIDIAN} stopOpacity={0.15} />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill={OBSIDIAN} />
      <Ticker w={w} y={short ? 66 : 8} f={f} />
      <g opacity={on}>
        {grid.map((b, i) => (
          <Pane key={i} b={b} i={i} f={f} dim={0.7} />
        ))}
      </g>
      <rect width={w} height={h} fill="url(#qt-veil)" />
    </g>
  );
};

/** A pale rim around every figure so the dark lines read on the dark terminal. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="qt-rim" x="-10%" y="-10%" width="120%" height="120%">
        <feMorphology in="SourceAlpha" operator="dilate" radius={4} result="out" />
        <feComposite in="out" in2="SourceAlpha" operator="out" result="halo" />
        <feFlood floodColor="#e2e8f0" floodOpacity={0.55} />
        <feComposite in2="halo" operator="in" result="rim" />
        <feMerge>
          <feMergeNode in="rim" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <g filter="url(#qt-rim)">{children}</g>
  </>
);

/** Faint scanlines, a slow refresh band rolling down, dark corners. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const band = ((f * 6) % (h + 400)) - 200;
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id="qt-scan" width={4} height={4} patternUnits="userSpaceOnUse">
          <rect width={4} height={1.5} fill="#000" />
        </pattern>
        <linearGradient id="qt-band" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity={0} />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity={0.035} />
          <stop offset="1" stopColor="#ffffff" stopOpacity={0} />
        </linearGradient>
        <radialGradient id="qt-vig" cx="50%" cy="50%" r="75%">
          <stop offset="0.6" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.5} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#qt-scan)" opacity={0.13} />
      <rect x={-40} y={band} width={w + 80} height={200} fill="url(#qt-band)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#qt-vig)" />
    </g>
  );
};

/** Slicked-back hair and a headset: the band over the crown, an ear cup and a microphone boom. */
const Headset: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.3},0,-90)` : undefined}>
    <RPoly pts={[[-84, -62], [-82, -106], [-44, -134], [8, -140], [56, -128], [86, -100], [88, -62], [50, -110], [-10, -118], [-58, -100]]} fill={color} seed={seed + 'slick'} sw={5} amp={0.5} />
    <path d="M-96,-40 C-100,-150 100,-150 96,-40" fill="none" stroke="#2b3340" strokeWidth={12} strokeLinecap="round" />
    <rect x={-112} y={-56} width={28} height={44} rx={10} fill="#2b3340" stroke={C.ink} strokeWidth={4} />
    <path d="M-98,-16 C-92,30 -60,48 -24,44" fill="none" stroke="#2b3340" strokeWidth={6} strokeLinecap="round" />
    <circle cx={-22} cy={44} r={9} fill={AMBER} stroke={C.ink} strokeWidth={3} />
  </g>
);

/** The trader: a pale shirt, navy trousers, slicked hair under a headset with an amber mic. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Headset} hairColor={C.hairBrown} shirt={C.grey} pants={C.navy} seed="quant" {...p} />
);

/** The project name in amber capitals with a function-key tag. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const half = (T.brand.name.length * size * 0.86) / 2;
  return (
    <g>
      <rect x={-half - size * 1.3} y={-size * 0.85} width={size * 1.1} height={size * 0.95} fill={AMBER} />
      <text x={-half - size * 0.75} y={-size * 0.12} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.6} fill={OBSIDIAN}>F0</text>
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={AMBER} letterSpacing={size * 0.08}>{T.brand.name.toUpperCase()}</text>
    </g>
  );
};

/** The label as a terminal tag: black, an amber edge, white capitals, an amber GO key. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.5 + size * 2.6;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.3} fill="#000000" stroke={AMBER} strokeWidth={3} />
      <text x={x - size * 0.9} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.72} fill={C.white}>{text.toUpperCase()}</text>
      <rect x={x + wd / 2 - size * 1.75} y={y - size * 0.72} width={size * 1.5} height={size * 0.85} fill={AMBER} />
      <text x={x + wd / 2 - size} y={y - size * 0.1} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.5} fill={OBSIDIAN}>GO</text>
    </g>
  );
};

/** The chapter card: an amber blade wipes in, a command line types the section, the title in white. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const blade = interpolate(f, [0, 14], [-1, 1.4], {...clamp, easing: Easing.inOut(Easing.quad)});
  const outBlade = interpolate(f, [duration - 14, duration - 1], [-1, 1.4], {...clamp, easing: Easing.inOut(Easing.quad)});
  const stage = interpolate(f, [5, 9], [0, 1], clamp) * interpolate(f, [duration - 8, duration - 4], [1, 0], clamp);
  const cmd = `> SECTION ${String(index).padStart(2, '0')} <GO>`;
  const typed = Math.floor(interpolate(f, [8, 8 + cmd.length * 0.9], [0, cmd.length], clamp));
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(110, 1500 / (longest * 0.66));
  const show = interpolate(f, [16, 26], [0, 1], clamp);
  const Blade: React.FC<{p: number; color: string}> = ({p, color}) => (
    <path d={`M${-600 + p * 2600},0 L${p * 2600},0 L${-420 + p * 2600},1080 L${-1020 + p * 2600},1080 Z`} fill={color} />
  );
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g opacity={stage}>
          <rect width={1920} height={1080} fill={OBSIDIAN} />
          <Ticker w={1920} y={8} f={f} />
          {first && (
            <g transform="translate(960,230)">
              <Wordmark size={48} />
            </g>
          )}
          <text x={300} y={430} fontFamily={FONT_MARKER} fontSize={44} fill={AMBER} letterSpacing={4}>{cmd.slice(0, typed)}{f % 16 < 8 ? '_' : ''}</text>
          <g opacity={show}>
            {lines.map((l, i) => (
              <text key={i} x={300} y={570 + i * size * 1.1} fontFamily={FONT_MARKER} fontSize={size} fill={C.white}>{l}</text>
            ))}
            <rect x={300} y={570 + (lines.length - 1) * size * 1.1 + 40} width={420 * show} height={8} fill={AMBER} />
          </g>
          <Overlay w={1920} h={1080} />
        </g>
        {f < 16 && <Blade p={blade} color={AMBER} />}
        {f >= duration - 15 && <Blade p={outBlade} color="#000000" />}
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the terminal, the trader waves, the name and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <rect width={1920} height={1080} fill={OBSIDIAN} opacity={0.5} />
        <Frame w={1920} h={1080}>
          <Mascot x={480} y={900} s={1.1} expr="smug" arms="wave" />
        </Frame>
        <g transform="translate(1200,470)">
          <Wordmark size={74} />
        </g>
        <text x={1200} y={585} textAnchor="middle" fontFamily={FONT_HAND} fontSize={54} fill={C.white}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Label};
