// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Terminal: a developer's desktop. Soft aurora blooms of indigo, cyan and fuchsia drift behind a
// thin menu bar, and a large frosted glass terminal window fills the frame: a command types itself
// out, a block progress bar fills, the run reports done in emerald, a block cursor blinks after a
// yellow prompt sigil, and a small side pane draws a live cyan sparkline. Light ink on the dark glass.
// Chapter cards open a new tab and type the title. Exports the theme slots and, in `props`,
// Backdrop, Frame and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RCurve, RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const GLASS = C.paper;
const TEXT = C.ink;
const PROMPT = C.yellow;
const CYAN = C.teal;
const GREEN = C.grass;
const VIOLET = C.purple;
const MONO = 3;
/** The typing loop: the session replays every eight seconds so a long shot never freezes. */
const LOOP = 240;

/** `s` typed out at one character per `cps` frames from frame `at`. */
const typed = (s: string, f: number, at: number, cps = 1.6) => s.slice(0, Math.max(0, Math.floor((f - at) / cps)));

/** The aurora desktop: dark indigo with blooms of color that drift, and a thin menu bar. */
const Desktop: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const blooms: [number, number, number, string][] = [
    [0.18, 0.2, 0.55, '#4f46e5'],
    [0.82, 0.18, 0.5, '#22d3ee'],
    [0.7, 0.85, 0.6, '#d946ef'],
    [0.2, 0.9, 0.45, '#0ea5e9'],
  ];
  return (
    <g>
      <defs>
        {blooms.map(([, , , c], i) => (
          <radialGradient key={i} id={`tm-bloom-${i}`} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor={c} stopOpacity={0.75} />
            <stop offset="1" stopColor={c} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      <rect width={w} height={h} fill="#0d0b24" />
      {blooms.map(([x, y, r], i) => {
        const dx = Math.sin(f / (80 + i * 17) + i * 1.9) * w * 0.06;
        const dy = Math.cos(f / (95 + i * 13) + i) * h * 0.05;
        const rr = Math.max(w, h) * r;
        return <ellipse key={i} cx={x * w + dx} cy={y * h + dy} rx={rr} ry={rr * 0.7} fill={`url(#tm-bloom-${i})`} />;
      })}
      <rect x={0} y={0} width={w} height={50} fill="#ffffff" opacity={0.1} />
      <circle cx={34} cy={33} r={7} fill={TEXT} opacity={0.7} />
      {['File', 'Edit', 'View', 'Window'].map((m, i) => (
        <text key={m} x={64 + i * 90} y={41} fontFamily={FONT_HAND} fontSize={22} fill={TEXT} opacity={0.75}>{m}</text>
      ))}
      <rect x={w - 150} y={27} width={26} height={13} rx={3} fill="none" stroke={TEXT} strokeWidth={2} opacity={0.6} />
      <rect x={w - 147} y={30} width={16} height={7} fill={GREEN} opacity={0.8} />
      <circle cx={w - 90} cy={33} r={7} fill="none" stroke={TEXT} strokeWidth={2} opacity={0.6} />
      <rect x={w - 66} y={27} width={36} height={12} rx={6} fill={TEXT} opacity={0.45} />
    </g>
  );
};

/** The session: the prompt lines of one loop, at (x, y), `size` px type. */
const Session: React.FC<{x: number; y: number; size: number; barW: number; f: number}> = ({x, y, size, barW, f: f0}) => {
  const f = ((f0 % LOOP) + LOOP) % LOOP;
  const lh = size * 1.3;
  const cmd = typed('make spark --all', f, 6);
  const fill = interpolate(f, [44, 100], [0, 1], {...clamp, easing: Easing.inOut(Easing.quad)});
  const cells = 16;
  const cursorOn = Math.floor(f0 / 15) % 2 === 0;
  const text = (s: string, row: number, color: string, dx = 0, op = 1) => (
    <text x={x + dx} y={y + row * lh} fontFamily={FONT_MARKER} fontSize={size} fill={color} letterSpacing={MONO} opacity={op}>{s}</text>
  );
  const sig = size * 0.9;
  const cmdW = cmd.length * size * 0.56;
  const last = f >= 104 ? 4 : f >= 36 ? -1 : 0;
  return (
    <g>
      {text('$', 0, PROMPT)}
      {text(cmd, 0, TEXT, sig)}
      {f >= 36 && text('building idea', 1, CYAN, sig, 0.9)}
      {f >= 40 && (
        <g>
          {Array.from({length: cells}).map((_, i) => (
            <rect key={i} x={x + sig + i * (barW / cells)} y={y + 2 * lh - size * 0.72} width={barW / cells - 4} height={size * 0.78} fill={i < Math.round(fill * cells) ? GREEN : TEXT} opacity={i < Math.round(fill * cells) ? 0.95 : 0.15} />
          ))}
          {text(`${Math.round(fill * 100)}%`, 2, TEXT, sig + barW + size * 0.5, 0.85)}
        </g>
      )}
      {f >= 104 && text('done in 140ms', 3, GREEN, sig)}
      {f >= 104 && text('$', 4, PROMPT)}
      {cursorOn && (
        <rect x={last === 4 ? x + sig : last === 0 ? x + sig + cmdW + 4 : x + sig + barW + size * 2.6} y={y + Math.max(0, last === -1 ? 2 : last) * lh - size * 0.75} width={size * 0.55} height={size * 0.9} fill={TEXT} opacity={0.85} />
      )}
    </g>
  );
};

/** A live sparkline in a small side pane. */
const Spark: React.FC<{x: number; y: number; w: number; h: number; f: number}> = ({x, y, w, h, f}) => {
  const n = 32;
  const pts = Array.from({length: n}, (_, i) => {
    const t = (f + i * 6) / 30;
    const v = 0.5 + 0.28 * Math.sin(t * 1.7) + 0.16 * Math.sin(t * 4.3 + 1) + 0.06 * Math.sin(t * 9.1);
    return `${(x + (i / (n - 1)) * w).toFixed(1)},${(y + h - v * h).toFixed(1)}`;
  });
  return (
    <g>
      <rect x={x - 16} y={y - 40} width={w + 32} height={h + 56} rx={14} fill="#ffffff" opacity={0.06} stroke={CYAN} strokeOpacity={0.3} strokeWidth={1.5} />
      <text x={x} y={y - 12} fontFamily={FONT_HAND} fontSize={22} fill={TEXT} opacity={0.7}>cpu</text>
      <polyline points={pts.join(' ')} fill="none" stroke={CYAN} strokeWidth={3} strokeLinejoin="round" />
      <polyline points={pts.join(' ')} fill="none" stroke={VIOLET} strokeWidth={2} opacity={0.5} transform={`translate(0,${h * 0.18})`} />
    </g>
  );
};

/** The frosted window: dark glass with a hairline cyan rim, a title bar with three muted dots. */
const Window: React.FC<{x: number; y: number; w: number; h: number; title: string}> = ({x, y, w, h, title}) => (
  <g>
    <defs>
      <filter id="tm-lift" x="-10%" y="-10%" width="120%" height="130%">
        <feDropShadow dx={0} dy={18} stdDeviation={20} floodColor="#000000" floodOpacity={0.45} />
      </filter>
      <linearGradient id="tm-glass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={GLASS} stopOpacity={0.8} />
        <stop offset="1" stopColor={GLASS} stopOpacity={0.9} />
      </linearGradient>
    </defs>
    <rect x={x} y={y} width={w} height={h} rx={22} fill="url(#tm-glass)" filter="url(#tm-lift)" />
    <rect x={x} y={y} width={w} height={h} rx={22} fill="none" stroke={CYAN} strokeOpacity={0.35} strokeWidth={2} />
    <path d={`M${x + 22},${y} H${x + w - 22} A22,22 0 0 1 ${x + w},${y + 22} V${y + 48} H${x} V${y + 22} A22,22 0 0 1 ${x + 22},${y} Z`} fill="#ffffff" opacity={0.07} />
    {[0, 1, 2].map((i) => (
      <circle key={i} cx={x + 30 + i * 26} cy={y + 24} r={8} fill={['#7c8496', '#9aa1b0', '#b6bcc8'][i]} />
    ))}
    <text x={x + w / 2} y={y + 33} textAnchor="middle" fontFamily={FONT_HAND} fontSize={24} fill={TEXT} opacity={0.75}>{title}</text>
  </g>
);

/** The desktop with the terminal window open; the session types in the top band (16:9) or beside the figure (9:16). */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const open = interpolate(f, [0, 16], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const win = short ? {x: 36, y: 80, w: w - 72, h: 1280} : {x: 50, y: 72, w: w - 100, h: 860};
  const cx = win.x + win.w / 2;
  const cy = win.y + win.h / 2;
  return (
    <g>
      <Desktop w={w} h={h} />
      <g opacity={open} transform={`translate(${cx},${cy}) scale(${0.94 + 0.06 * open}) translate(${-cx},${-cy})`}>
        <Window {...win} title="~/spark" />
        {short ? (
          <>
            <Session x={560} y={930} size={28} barW={260} f={f} />
            <Spark x={620} y={1170} w={340} h={70} f={f} />
          </>
        ) : (
          <>
            <Session x={110} y={150} size={30} barW={380} f={f} />
            <Spark x={1440} y={170} w={340} h={90} f={f} />
          </>
        )}
      </g>
    </g>
  );
};

/** The figures glow faintly, as if lit by the screen. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="tm-glow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx={0} dy={0} stdDeviation={10} floodColor="#22d3ee" floodOpacity={0.28} />
      </filter>
    </defs>
    <g filter="url(#tm-glow)">{children}</g>
  </>
);

/** A sheen across the glass and a soft darkening at the corners. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 90) * 0.04;
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id="tm-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset={0.2 + drift} stopColor="#ffffff" stopOpacity={0} />
          <stop offset={0.32 + drift} stopColor="#ffffff" stopOpacity={0.05} />
          <stop offset={0.44 + drift} stopColor="#ffffff" stopOpacity={0} />
        </linearGradient>
        <radialGradient id="tm-vig" cx="50%" cy="50%" r="72%">
          <stop offset="0.7" stopColor="#000000" stopOpacity={0} />
          <stop offset="1" stopColor="#000000" stopOpacity={0.4} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#tm-sheen)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#tm-vig)" />
    </g>
  );
};

/** Messy hair and over-ear headphones (the band over the crown, a cup at each ear). */
const Headphones: HairFC = ({color, seed, sway}) => (
  <g>
    <g transform={sway ? `rotate(${sway * 0.5},0,-90)` : undefined}>
      <RPoly pts={[[-82, -62], [-90, -96], [-60, -124], [-30, -116], [-10, -140], [20, -120], [52, -132], [86, -98], [84, -62], [40, -86], [-20, -90]]} fill={color} seed={seed + 'hair'} sw={5} amp={1.2} />
    </g>
    <RCurve pts={[[-98, -40], [-92, -110], [-40, -150], [40, -150], [92, -110], [98, -40]]} stroke={C.greyDark} sw={12} seed={seed + 'band'} amp={0.5} />
    <RPoly pts={[[-112, -64], [-92, -64], [-92, -6], [-112, -6]]} fill={C.purple} seed={seed + 'cupL'} sw={5} amp={0.5} />
    <RPoly pts={[[92, -64], [112, -64], [112, -6], [92, -6]]} fill={C.purple} seed={seed + 'cupR'} sw={5} amp={0.5} />
  </g>
);

/** The developer: a violet hoodie, grey trousers, headphones. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Headphones} hairColor={C.hairBrown} shirt={C.purple} pants={C.greyDark} faceInk="#0b1021" faceLight="#ffffff" seed="term" {...p} />
);

/** The project name after a prompt sigil, with a block cursor. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const f = useCurrentFrame();
  const name = T.brand.name.toLowerCase();
  const wd = name.length * size * 0.58;
  return (
    <g>
      <text x={-wd / 2 - size * 0.8} y={0} fontFamily={FONT_MARKER} fontSize={size} fill={PROMPT}>{'>'}</text>
      <text x={-wd / 2} y={0} fontFamily={FONT_MARKER} fontSize={size} fill={TEXT} letterSpacing={size * 0.04}>{name}</text>
      {Math.floor(f / 15) % 2 === 0 && <rect x={wd / 2 + size * 0.2} y={-size * 0.78} width={size * 0.5} height={size * 0.9} fill={CYAN} />}
    </g>
  );
};

/** The label as a command-palette chip: dark glass, a cyan rim, a yellow sigil. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.52 + size * 1.6;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={size * 0.25} fill="#05070f" opacity={0.92} stroke={CYAN} strokeWidth={2.5} />
      <text x={x - wd / 2 + size * 0.45} y={y} fontFamily={FONT_MARKER} fontSize={size * 0.8} fill={PROMPT}>#</text>
      <text x={x + size * 0.3} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.8} fill={TEXT} letterSpacing={2}>{text}</text>
    </g>
  );
};

/** The chapter card: a new tab slides into the tab bar and the title types out after the prompt. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 10], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outK = interpolate(f, [duration - 10, duration - 1], [1, 0], clamp);
  const tab = interpolate(f, [4, 14], [0, 1], {...clamp, easing: Easing.out(Easing.back(1.4))});
  const lines = titleLines(title);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(100, 1400 / (longest * 0.62));
  const total = lines.join('').length;
  let left = Math.floor(interpolate(f, [14, 14 + total * 1.2], [0, total], clamp));
  const done = left >= total;
  const cursorOn = Math.floor(f / 12) % 2 === 0;
  const y0 = lines.length > 1 ? 520 : 590;
  return (
    <AbsoluteFill style={{opacity: inK * outK}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Desktop w={1920} h={1080} />
        <Window x={120} y={110} w={1680} h={860} title={`chapter ${index}`} />
        {/* the tab bar: an old tab and the new one sliding in */}
        <rect x={150} y={170} width={300} height={52} rx={10} fill="#ffffff" opacity={0.06} />
        <text x={300} y={205} textAnchor="middle" fontFamily={FONT_HAND} fontSize={26} fill={TEXT} opacity={0.5}>{index > 1 ? `chapter ${index - 1}` : 'start'}</text>
        <g opacity={tab} transform={`translate(${(1 - tab) * 120},0)`}>
          <rect x={462} y={170} width={300} height={52} rx={10} fill={CYAN} opacity={0.18} stroke={CYAN} strokeWidth={2} />
          <text x={612} y={205} textAnchor="middle" fontFamily={FONT_HAND} fontSize={26} fill={TEXT}>{`chapter ${index}`}</text>
        </g>
        {first && (
          <g transform="translate(960,330)">
            <Wordmark size={48} />
          </g>
        )}
        {lines.map((l, i) => {
          const shown = l.slice(0, Math.max(0, left));
          left -= l.length;
          const wd = l.length * size * 0.56;
          return (
            <g key={i}>
              {i === 0 && <text x={960 - wd / 2 - size * 0.8} y={y0} fontFamily={FONT_MARKER} fontSize={size} fill={PROMPT}>$</text>}
              <text x={960 - wd / 2} y={y0 + i * size * 1.2} fontFamily={FONT_MARKER} fontSize={size} fill={TEXT}>{shown}</text>
            </g>
          );
        })}
        {cursorOn && (
          <rect x={960 + Math.max(...lines.map((l) => l.length)) * size * 0.28 + 10} y={y0 + (lines.length - 1) * size * 1.2 - size * 0.8} width={size * 0.5} height={size * 0.9} fill={done ? GREEN : TEXT} opacity={0.85} />
        )}
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the desktop and window, the developer waves, the name and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 12], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Desktop w={1920} h={1080} />
        <Window x={50} y={62} w={1820} h={870} title="~/spark" />
        <Frame w={1920} h={1080}>
          <Mascot x={420} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1200,470)">
          <Wordmark size={90} />
        </g>
        <Label x={1200} y={600} size={50} text={line ?? T.brand.endLine} />
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Label};
