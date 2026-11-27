// Retro broadcast: an 80s television picture. A studio set in faded warm colors with diagonal
// stripes; over it scanlines, a slight color fringe (Frame), a tracking band that rolls down, a
// rounded CRT bezel with curvature shading and an on-screen channel number (Overlay). The chapter
// card is a channel change: static, color bars, the channel number and the title on a lower third.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RCircle, RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const OSD = '#9ff09a';
const BARS = ['#d8d3c4', '#d9c45a', '#5fb3b0', '#69a95a', '#b0629f', '#b4544b', '#4e5f9e'];

/** The studio set: a warm wall, a band of diagonal stripes, round lamps, a stage riser. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1240 : 905;
  const band = short ? 520 : 300;
  const bandY = short ? 330 : 170;
  const stripes = [C.orange, C.mustard, C.teal, C.red];
  return (
    <g>
      <defs>
        <clipPath id="rb-band">
          <rect x={0} y={bandY} width={w} height={band} />
        </clipPath>
        <linearGradient id="rb-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.wall} />
          <stop offset="1" stopColor={C.paper} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill="url(#rb-wall)" />
      <g clipPath="url(#rb-band)">
        {Array.from({length: 40}).map((_, i) => {
          const x = -h + i * 110 + ((f * 0.6) % 440);
          return <path key={i} d={`M${x},${bandY + band} l${band},${-band} l70,0 l${-band},${band}z`} fill={stripes[i % 4]} opacity={0.85} />;
        })}
      </g>
      <rect x={0} y={bandY - 10} width={w} height={10} fill={C.ink} opacity={0.8} />
      <rect x={0} y={bandY + band} width={w} height={10} fill={C.ink} opacity={0.8} />
      {[0.5, 0.94].map((k, i) => (
        <g key={i}>
          <circle cx={w * k} cy={bandY + band + (short ? 140 : 90)} r={short ? 44 : 34} fill={C.cream} stroke={C.ink} strokeWidth={5} />
          <circle cx={w * k} cy={bandY + band + (short ? 140 : 90)} r={short ? 26 : 20} fill={C.yellow} opacity={0.6 + 0.4 * Math.abs(Math.sin(f / 14 + i))} />
        </g>
      ))}
      <rect x={0} y={ground - 6} width={w} height={h - ground + 6} fill={C.woodDark} />
      <rect x={0} y={ground - 6} width={w} height={16} fill={C.wood} stroke={C.ink} strokeWidth={5} />
      {Array.from({length: Math.ceil(w / 160)}).map((_, i) => (
        <line key={i} x1={i * 160} y1={ground + 10} x2={i * 160 - 40} y2={h} stroke={C.ink} strokeWidth={3} opacity={0.25} />
      ))}
    </g>
  );
};

/** The color fringe of a tired picture tube: red slips right, blue slips left. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="rb-fringe" x="-5%" y="-5%" width="110%" height="110%">
        <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
        <feOffset in="r" dx={3} result="r2" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
        <feOffset in="b" dx={-3} result="b2" />
        <feBlend in="r2" in2="g" mode="screen" result="rg" />
        <feBlend in="rg" in2="b2" mode="screen" />
      </filter>
    </defs>
    <g filter="url(#rb-fringe)">{children}</g>
  </>
);

/** Scanlines, a little snow, the tracking band, the curved glass and bezel, the channel number. */
export const Overlay: React.FC<Area & {channel?: number}> = ({w, h, short, channel = 4}) => {
  const f = useCurrentFrame();
  const bandY = ((f * 9) % (h + 400)) - 200;
  const r = short ? 70 : 90;
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id="rb-scan" width={8} height={4} patternUnits="userSpaceOnUse">
          <rect width={8} height={2} fill="#000" opacity={0.16} />
        </pattern>
        <filter id="rb-snow" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={f % 17} />
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -0.6" />
        </filter>
        <radialGradient id="rb-curve" cx="50%" cy="50%" r="70%">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="0.92" stopColor="#000" stopOpacity={0.35} />
          <stop offset="1" stopColor="#000" stopOpacity={0.6} />
        </radialGradient>
        <radialGradient id="rb-glare" cx="30%" cy="18%" r="45%">
          <stop offset="0" stopColor="#fff" stopOpacity={0.14} />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="rb-track" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0} />
          <stop offset="0.5" stopColor="#fff" stopOpacity={0.09} />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <mask id="rb-bezel">
          <rect x={-60} y={-60} width={w + 120} height={h + 120} fill="white" />
          <rect x={14} y={14} width={w - 28} height={h - 28} rx={r} fill="black" />
        </mask>
      </defs>
      <rect x={-60} y={-60} width={w + 120} height={h + 120} fill="url(#rb-scan)" />
      <rect x={-60} y={-60} width={w + 120} height={h + 120} filter="url(#rb-snow)" opacity={0.07} />
      <rect x={-60} y={bandY} width={w + 120} height={120} fill="url(#rb-track)" />
      <rect x={-60} y={-60} width={w + 120} height={h + 120} fill="url(#rb-curve)" />
      <rect x={-60} y={-60} width={w + 120} height={h + 120} fill="url(#rb-glare)" />
      <rect x={-60} y={-60} width={w + 120} height={h + 120} fill="#0d0b10" mask="url(#rb-bezel)" />
      <text x={short ? 90 : 110} y={short ? 230 : 120} fontFamily={FONT_MARKER} fontSize={short ? 56 : 52} fill={OSD} opacity={0.9} stroke="#0b2a0a" strokeWidth={3} paintOrder="stroke">
        CH {String(channel).padStart(2, '0')}
      </text>
    </g>
  );
};

/** Feathered hair with a terry headband. */
const Feathered: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.5},0,-90)` : undefined}>
    <RPoly pts={[[-104, 10], [-110, -60], [-80, -116], [-20, -138], [44, -132], [96, -100], [112, -40], [104, 14], [84, -30], [60, -66], [0, -76], [-60, -66], [-86, -30]]} fill={color} seed={seed + 'puff'} amp={2} />
    <RPoly pts={[[-92, -66], [-40, -84], [40, -84], [92, -66], [92, -46], [40, -62], [-40, -62], [-92, -46]]} fill={C.white} seed={seed + 'band'} sw={5} amp={1} />
    <RPoly pts={[[-92, -58], [92, -58], [92, -52], [-92, -52]]} fill={C.red} stroke="none" seed={seed + 'stripe'} amp={0.5} />
  </g>
);

/** The presenter: feathered hair, headband, a teal track jacket. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Feathered} hairColor={C.hairBrown} shirt={C.teal} pants={C.navy} seed="rb" {...p} />
);

/** The project name as a station ident: chunky letters on a striped pill. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.7 + size * 1.2;
  return (
    <g>
      <rect x={-wd / 2} y={-size * 1.05} width={wd} height={size * 1.45} rx={size * 0.7} fill={C.ink} />
      {[C.orange, C.mustard, C.teal].map((c, i) => (
        <rect key={i} x={-wd / 2 + size * 0.4} y={-size * 0.9 + i * size * 0.4} width={wd - size * 0.8} height={size * 0.3} rx={size * 0.15} fill={c} opacity={0.35} />
      ))}
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white}>{T.brand.name}</text>
    </g>
  );
};

/** The channel change: a burst of static, color bars, the channel number, the title on a lower third. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const snowIn = f < 6;
  const snowOut = f > duration - 6;
  const roll = f < 10 ? (1 - f / 10) * 140 * Math.sin(f * 2.3) : 0;
  const third = interpolate(f, [10, 18], [0, 1], {...clamp, easing: Easing.out(Easing.back(1.2))});
  const lines = titleLines(title.toUpperCase());
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g transform={`translate(0,${roll})`}>
          {BARS.map((c, i) => (
            <rect key={i} x={(i * 1920) / 7} y={-200} width={1920 / 7 + 1} height={1020} fill={c} />
          ))}
          {BARS.slice().reverse().map((c, i) => (
            <rect key={'b' + i} x={(i * 1920) / 7} y={820} width={1920 / 7 + 1} height={80} fill={i % 2 ? '#1a1a1a' : c} />
          ))}
          <rect x={0} y={900} width={1920} height={400} fill="#151318" />
        </g>
        <g transform={`translate(${(1 - third) * -1400},0)`}>
          <rect x={120} y={lines.length > 1 ? 560 : 640} width={1680} height={lines.length > 1 ? 300 : 200} fill="#151318" opacity={0.9} />
          <rect x={120} y={lines.length > 1 ? 560 : 640} width={24} height={lines.length > 1 ? 300 : 200} fill={C.orange} />
          {lines.map((l, i) => (
            <text key={i} x={190} y={(lines.length > 1 ? 680 : 770) + i * 120} fontFamily={FONT_MARKER} fontSize={T.type.chapterTitleTwoLines} fill={C.white}>{l}</text>
          ))}
        </g>
        {first && (
          <g transform="translate(1600,140)">
            <Wordmark size={46} />
          </g>
        )}
        <Overlay w={1920} h={1080} channel={index} />
        {(snowIn || snowOut) && (
          <g>
            <defs>
              <filter id="rb-static" x="0" y="0" width="100%" height="100%">
                <feTurbulence type="fractalNoise" baseFrequency="0.75 0.2" numOctaves={1} seed={f} />
                <feColorMatrix type="saturate" values="0" />
              </filter>
            </defs>
            <rect width={1920} height={1080} filter="url(#rb-static)" opacity={snowIn ? 1 - f / 6 : (f - (duration - 6)) / 6} />
          </g>
        )}
      </svg>
    </AbsoluteFill>
  );
};

/** The sign-off: the set, the presenter waving, the ident and the line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 8], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={420} y={905} s={1.1} expr="grin" arms="wave" />
          <g transform="translate(1200,620)">
            <Wordmark size={90} />
          </g>
          <text x={1200} y={760} textAnchor="middle" fontFamily={FONT_HAND} fontSize={60} fill={C.ink}>{line ?? T.brand.endLine}</text>
        </Frame>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** A studio spotlight disc (an extra prop). */
const Spot: React.FC<{x: number; y: number; r?: number}> = ({x, y, r = 60}) => <RCircle cx={x} cy={y} r={r} fill={C.yellow} seed={'spot' + random('s')} />;

export const props = {Backdrop, Frame, Spot};
