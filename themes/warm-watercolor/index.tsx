// Warm watercolor: pastel washes on warm cotton paper. The washes are soft shapes pushed about by a
// low-frequency noise (feTurbulence + feDisplacementMap), with a darker rim where the pigment pooled
// (the bloom); the drawn content gets a soft edge and pigment granulation; the paper has a grain and
// a warm light falls from the upper left. Exports the theme slots and, in `props`, Backdrop, Frame
// and Overlay.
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

/** The filters: a wash (ragged, bled edge with a pooled rim), the soft contour, the paper grain. */
const WashDefs: React.FC = () => (
  <defs>
    <filter id="wc-wash" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves={3} seed={4} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={44} xChannelSelector="R" yChannelSelector="G" result="d" />
      <feGaussianBlur in="d" stdDeviation={4} result="soft" />
      {/* uneven density: the pigment settles thicker in some places than in others */}
      <feTurbulence type="fractalNoise" baseFrequency="0.005" numOctaves={3} seed={21} result="dens" />
      <feColorMatrix in="dens" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.6 0 0 0 -0.05" result="densA" />
      <feComposite in="soft" in2="densA" operator="in" result="body" />
      {/* the bloom: the edge of the wash, darker, where the pigment pooled as it dried */}
      <feMorphology in="d" operator="erode" radius={9} result="inner" />
      <feComposite in="d" in2="inner" operator="out" result="rim" />
      <feGaussianBlur in="rim" stdDeviation={2.5} result="rimSoft" />
      <feColorMatrix in="rimSoft" type="matrix" values="0.72 0 0 0 0  0 0.68 0 0 0  0 0 0.7 0 0  0 0 0 0.75 0" result="rimDark" />
      <feMerge>
        <feMergeNode in="body" />
        <feMergeNode in="rimDark" />
      </feMerge>
    </filter>
    <filter id="wc-soft" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={2} seed={7} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={5} xChannelSelector="R" yChannelSelector="G" result="d" />
      <feGaussianBlur in="d" stdDeviation={0.7} result="b" />
      <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves={1} seed={3} result="g" />
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0 0.15  0 0 0 -0.35 0.2" result="gA" />
      <feComposite in="gA" in2="b" operator="in" result="gIn" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="gIn" />
      </feMerge>
    </filter>
    <filter id="wc-grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves={2} seed={12} result="t" />
      <feDiffuseLighting in="t" surfaceScale={1.6} lightingColor="#fff6e6" result="l">
        <feDistantLight azimuth={225} elevation={50} />
      </feDiffuseLighting>
      <feColorMatrix in="l" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.28  -1 0 0 0 0.92" />
    </filter>
  </defs>
);

/** A wash that spreads in from nothing over `dur` frames from `at` (pigment soaking into wet paper). */
const Wash: React.FC<{at: number; dur?: number; children: React.ReactNode; o?: number}> = ({at, dur = 24, children, o = 0.75}) => {
  const f = useCurrentFrame();
  const k = interpolate(f, [at, at + dur], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  if (k <= 0) return null;
  return <g opacity={o * k} filter="url(#wc-wash)">{children}</g>;
};

/** The painting: sky, a warm sun bloom, two hills and a pool of shade for the ground. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const ground = short ? 1240 : 905;
  return (
    <g>
      <WashDefs />
      <rect width={w} height={h} fill={C.paper} />
      <Wash at={-10} o={0.55}>
        <rect x={-w * 0.1} y={-h * 0.1} width={w * 1.2} height={ground - h * 0.02} fill={C.skyDay} />
      </Wash>
      <Wash at={-6} o={0.65}>
        <circle cx={short ? w * 0.74 : w * 0.8} cy={short ? h * 0.16 : h * 0.2} r={short ? 150 : 130} fill={C.sun} />
      </Wash>
      <Wash at={0} o={0.6}>
        <ellipse cx={w * 0.25} cy={ground + 30} rx={w * 0.5} ry={short ? 240 : 170} fill={C.grassDark} />
      </Wash>
      <Wash at={4} o={0.6}>
        <ellipse cx={w * 0.85} cy={ground + 60} rx={w * 0.55} ry={short ? 280 : 200} fill={C.grass} />
        <rect x={-w * 0.1} y={ground + 40} width={w * 1.2} height={h} fill={C.grass} />
      </Wash>
      <Wash at={8} o={0.4}>
        <ellipse cx={short ? w * 0.3 : w * 0.24} cy={ground + 8} rx={short ? 260 : 230} ry={26} fill={C.greyDark} />
      </Wash>
    </g>
  );
};

/** The soft contour and granulation on everything drawn in the beat. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <WashDefs />
    <g filter="url(#wc-soft)">{children}</g>
  </>
);

/** Warm light from the upper left, a warm falloff at the edges and the paper grain on top. */
export const Overlay: React.FC<Area> = ({w, h}) => (
  <g pointerEvents="none">
    <defs>
      <radialGradient id="wc-light" cx="18%" cy="8%" r="95%">
        <stop offset="0" stopColor="#fff1c9" stopOpacity={0.3} />
        <stop offset="0.55" stopColor="#ffe2b0" stopOpacity={0} />
        <stop offset="1" stopColor="#b9875e" stopOpacity={0.2} />
      </radialGradient>
    </defs>
    <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#wc-light)" style={{mixBlendMode: 'multiply'}} />
    <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#wc-grain)" opacity={0.55} />
  </g>
);

/** A wide straw sun hat with a ribbon. */
const SunHat: HairFC = ({color, seed, sway}) => (
  <g transform={`rotate(${-6 + sway * 0.4},0,-80)`}>
    <RPoly pts={[[-40, -30], [-60, -60], [-40, -84], [0, -90], [40, -84], [60, -60], [40, -30]]} fill={C.hairBrown} seed={seed + 'locks'} sw={4} amp={1} />
    <RPoly pts={[[-150, -70], [-90, -92], [0, -98], [90, -92], [150, -70], [90, -60], [0, -58], [-90, -60]]} fill={color} seed={seed + 'brim'} sw={4.5} amp={1.5} />
    <RPoly pts={[[-66, -84], [-60, -140], [-20, -160], [20, -160], [60, -140], [66, -84]]} fill={color} seed={seed + 'crown'} sw={4.5} amp={1.5} />
    <RPoly pts={[[-64, -100], [64, -100], [65, -84], [-65, -84]]} fill={C.red} seed={seed + 'ribbon'} sw={3.5} amp={0.8} />
    <RCurve pts={[[60, -92], [96, -70], [104, -40]]} stroke={C.red} sw={8} seed={seed + 'tail'} amp={1} />
  </g>
);

/** The watercolor mascot: straw sun hat, peach smock, sage trousers, a firm sepia contour. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={SunHat} hairColor={C.yellow} shirt={C.orange} pants={C.teal} seed="wc" {...p} />
);

/** The project name painted in a wash. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.red} stroke={C.ink} strokeWidth={size / 24} paintOrder="stroke" opacity={0.9}>
    {T.brand.name}
  </text>
);

/** The chapter card: a fresh sheet, a wash blooms across it, the title is lettered over the wash. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 14], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outK = interpolate(f, [duration - 16, duration - 1], [1, 0], clamp);
  const lines = titleLines(title);
  return (
    <AbsoluteFill style={{opacity: inK * outK}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <WashDefs />
        <rect width={1920} height={1080} fill={C.paper} />
        <Wash at={0} dur={30} o={0.7}>
          <ellipse cx={960} cy={560} rx={760} ry={250} fill={[C.blue, C.pink, C.teal, C.yellow][index % 4]} />
        </Wash>
        {first && (
          <g transform="translate(960,230)">
            <Wordmark size={60} />
          </g>
        )}
        <g opacity={interpolate(f, [8, 24], [0, 1], clamp)}>
          <text x={960} y={lines.length > 1 ? 450 : 490} textAnchor="middle" fontFamily={FONT_HAND} fontSize={T.type.chapterPart} fill={C.ink}>chapter {index}</text>
          {lines.map((l, i) => (
            <text key={i} x={960} y={(lines.length > 1 ? 570 : 610) + i * 120} textAnchor="middle" fontFamily={FONT_HAND} fontSize={T.type.chapterTitle} fill={C.ink}>{l}</text>
          ))}
        </g>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the painted meadow, the mascot waving, the name and the line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 18], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <g filter="url(#wc-soft)">
          <Mascot x={460} y={905} s={1.1} expr="happy" arms="wave" />
        </g>
        <g transform="translate(1180,440)">
          <Wordmark size={110} />
        </g>
        <text x={1180} y={540} textAnchor="middle" fontFamily={FONT_HAND} fontSize={58} fill={C.ink}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Wash, WashDefs};
