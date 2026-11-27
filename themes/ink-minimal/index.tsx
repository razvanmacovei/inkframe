// Ink minimal: a fine black line on white paper, one vermilion accent, calm and sparse. The set is
// almost empty: a horizon drawn in one stroke and the accent sun. Exports the theme slots and, in
// `props`, Backdrop and Overlay (the paper's faint tooth).
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RCircle, RCurve} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ACCENT = C.red;

/** The paper: white, a horizon in one long stroke that draws itself, a small accent sun. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1240 : 905;
  const draw = interpolate(f, [0, 30], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const len = w * 1.2;
  return (
    <g>
      <rect width={w} height={h} fill={C.paper} />
      <path
        d={`M${w * 0.06},${ground} C${w * 0.3},${ground - 6} ${w * 0.6},${ground + 5} ${w * 0.94},${ground - 2}`}
        fill="none" stroke={C.ink} strokeWidth={3} strokeLinecap="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - draw)}
      />
      <circle cx={short ? w * 0.78 : w * 0.86} cy={short ? h * 0.14 : h * 0.17} r={short ? 34 : 30} fill={ACCENT} opacity={interpolate(f, [18, 40], [0, 1], clamp)} />
    </g>
  );
};

/** The paper's tooth: a very faint grain. */
export const Overlay: React.FC<Area> = ({w, h}) => (
  <g pointerEvents="none">
    <defs>
      <filter id="im-tooth" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={2} />
        <feColorMatrix type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.08  0 0 0 0 0.08  0 0 0 0.9 -0.48" />
      </filter>
    </defs>
    <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#im-tooth)" opacity={0.35} />
  </g>
);

/** One brush flick across the crown. */
const Flick: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.5},0,-90)` : undefined}>
    <RCurve pts={[[-70, -64], [-30, -100], [24, -104], [70, -78], [96, -40]]} stroke={color} sw={9} seed={seed + 'flick'} amp={1} />
    <RCurve pts={[[10, -104], [30, -128], [58, -132]]} stroke={color} sw={6} seed={seed + 'tip'} amp={1} />
  </g>
);

/** The minimal mascot: white body, black trousers, one brush flick of hair, the accent as a scarf dot. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Flick} hairColor={C.ink} shirt={C.white} pants={C.navy} seed="ink" {...p} />
);

/** The project name in the hand font, with the accent dot. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <g>
    <text x={0} y={0} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={C.ink} letterSpacing={size * 0.08}>
      {T.brand.name.toLowerCase()}
    </text>
    <circle cx={size * 0.2 + (T.brand.name.length * size) / 3.4} cy={-size * 0.12} r={size * 0.11} fill={ACCENT} />
  </g>
);

/** The chapter card: a white page, a line drawn across it, the number in the accent, the title in ink. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 12], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outK = interpolate(f, [duration - 14, duration - 1], [1, 0], clamp);
  const line = interpolate(f, [4, 30], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const lines = titleLines(title);
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: C.paper}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        {first && (
          <g transform="translate(960,200)">
            <Wordmark size={44} />
          </g>
        )}
        <text x={960} y={420} textAnchor="middle" fontFamily={FONT_HAND} fontSize={64} fill={ACCENT}>
          {String(index).padStart(2, '0')}
        </text>
        <line x1={960 - 300 * line} y1={470} x2={960 + 300 * line} y2={470} stroke={C.ink} strokeWidth={3} strokeLinecap="round" />
        <g opacity={interpolate(f, [10, 26], [0, 1], clamp)}>
          {lines.map((l, i) => (
            <text key={i} x={960} y={580 + i * 110} textAnchor="middle" fontFamily={FONT_HAND} fontSize={96} fill={C.ink}>
              {l}
            </text>
          ))}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the page, the mascot with a small wave, the name and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 18], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Mascot x={520} y={905} s={1.1} expr="happy" arms="wave" />
        <g transform="translate(1200,470)">
          <Wordmark size={96} />
        </g>
        <text x={1200} y={580} textAnchor="middle" fontFamily={FONT_HAND} fontSize={54} fill={C.greyDark}>{line ?? T.brand.endLine}</text>
      </svg>
    </AbsoluteFill>
  );
};

/** A single accent dot that settles in (an extra prop for emphasis). */
const Dot: React.FC<{x: number; y: number; r?: number}> = ({x, y, r = 18}) => <RCircle cx={x} cy={y} r={r} fill={ACCENT} stroke={ACCENT} sw={2} seed="dot" />;

export const props = {Backdrop, Dot};
