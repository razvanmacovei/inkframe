// Midnight noir: black and greys, hard light falling through blinds onto a wall, a long shadow cast
// behind every figure (Frame draws the content a second time as a skewed, enlarged silhouette), rain,
// film grain and a heavy vignette (Overlay). The one color is amber. Exports the theme slots and, in
// `props`, Backdrop, Frame, Overlay.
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
const AMBER = C.yellow;

/** The wall: dark plaster, a window of light cut into slats by the blinds, a lamp's amber cone, a wet floor. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1240 : 905;
  const flicker = 0.9 + 0.1 * Math.sin(f / 3.1) * Math.sin(f / 7.7);
  const winX = short ? w * 0.12 : w * 0.46;
  const winY = short ? h * 0.12 : h * 0.06;
  const winW = short ? w * 0.8 : w * 0.46;
  const slats = 9;
  return (
    <g>
      <defs>
        <linearGradient id="mn-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0b0e" />
          <stop offset="1" stopColor={C.wall} />
        </linearGradient>
        <radialGradient id="mn-lamp" cx="50%" cy="0%" r="100%">
          <stop offset="0" stopColor={AMBER} stopOpacity={0.55} />
          <stop offset="1" stopColor={AMBER} stopOpacity={0} />
        </radialGradient>
        <linearGradient id="mn-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1a1f" />
          <stop offset="1" stopColor="#070708" />
        </linearGradient>
        <filter id="mn-soft">
          <feGaussianBlur stdDeviation={6} />
        </filter>
      </defs>
      <rect width={w} height={h} fill="url(#mn-wall)" />
      {/* the light through the blinds, thrown on the wall at a slant */}
      <g transform={`translate(${winX},${winY}) skewX(-24)`} opacity={0.36 * flicker} filter="url(#mn-soft)">
        {Array.from({length: slats}).map((_, i) => (
          <rect key={i} x={0} y={i * (ground - winY) / slats / 1.25} width={winW} height={(ground - winY) / slats / 2.2} fill="#c9c2b4" />
        ))}
      </g>
      {/* the lamp: an amber cone from above the frame */}
      <path d={`M${short ? w * 0.7 : w * 0.78},-20 L${short ? w * 0.25 : w * 0.56},${ground} L${short ? w * 1.15 : w * 1.02},${ground} Z`} fill="url(#mn-lamp)" opacity={0.6 * flicker} />
      <rect x={0} y={ground} width={w} height={h - ground} fill="url(#mn-floor)" />
      <rect x={0} y={ground} width={w} height={4} fill="#2e2e34" />
      {/* the wet floor catches the lamp */}
      <ellipse cx={short ? w * 0.68 : w * 0.78} cy={ground + 40} rx={short ? 260 : 360} ry={20} fill={AMBER} opacity={0.14 * flicker} filter="url(#mn-soft)" />
    </g>
  );
};

/** The figures and their long shadow: the content again, as a black silhouette, skewed and enlarged onto the wall. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({short, children}) => {
  const ground = short ? 1240 : 905;
  return (
    <>
      <defs>
        <filter id="mn-sil" x="-20%" y="-20%" width="140%" height="140%">
          <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.85 0" />
          <feGaussianBlur stdDeviation={3} />
        </filter>
        <filter id="mn-rim" x="-10%" y="-10%" width="120%" height="120%">
          {/* a backlight: a pale rim just outside every figure, brighter and amber on the lamp side */}
          <feMorphology in="SourceAlpha" operator="dilate" radius={4} result="out" />
          <feComposite in="out" in2="SourceAlpha" operator="out" result="halo" />
          <feFlood floodColor="#cfc7b8" floodOpacity={0.8} />
          <feComposite in2="halo" operator="in" result="pale" />
          <feOffset in="SourceAlpha" dx={7} dy={4} result="shifted" />
          <feComposite in="halo" in2="shifted" operator="out" result="lampSide" />
          <feFlood floodColor={AMBER} floodOpacity={1} />
          <feComposite in2="lampSide" operator="in" result="amber" />
          <feMerge>
            <feMergeNode in="pale" />
            <feMergeNode in="amber" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#mn-sil)" transform={`translate(0,${ground}) skewX(28) scale(1.35,1.3) translate(80,${-ground})`} opacity={0.6}>
        {children}
      </g>
      <g filter="url(#mn-rim)">{children}</g>
    </>
  );
};

/** Rain, grain and the dark at the edges. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="mn-vig" cx="50%" cy="48%" r="70%">
          <stop offset="0.35" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.85} />
        </radialGradient>
        <filter id="mn-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={1} seed={f % 23} />
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2 -0.95" />
        </filter>
      </defs>
      <g stroke="#9a96a0" strokeWidth={2} opacity={0.28}>
        {Array.from({length: 70}).map((_, i) => {
          const x = random('rx' + i) * (w + 300) - 150;
          const sp = 38 + random('rs' + i) * 22;
          const y = ((random('ry' + i) * (h + 200) + f * sp) % (h + 200)) - 100;
          return <line key={i} x1={x} y1={y} x2={x - 10} y2={y + 46} />;
        })}
      </g>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#mn-vig)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#mn-grain)" opacity={0.08} />
    </g>
  );
};

/** A fedora with a band, the brim pulled low. */
const Fedora: HairFC = ({color, seed}) => (
  <g transform="rotate(-5,0,-60)">
    <RPoly pts={[[-128, -52], [-70, -70], [0, -74], [70, -70], [128, -52], [70, -42], [0, -40], [-70, -42]]} fill={color} seed={seed + 'brim'} amp={1} />
    <RPoly pts={[[-74, -66], [-70, -130], [-30, -146], [0, -134], [30, -146], [70, -130], [74, -66]]} fill={color} seed={seed + 'crown'} amp={1} />
    <RPoly pts={[[-74, -86], [74, -86], [74, -68], [-74, -68]]} fill={C.ink} seed={seed + 'band'} amp={0.6} />
  </g>
);

/** The investigator: fedora, a long coat, dark trousers. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Fedora} hairColor={C.greyDark} shirt={C.grey} pants={C.navy} skin={C.skin} seed="noir" {...p} />
);

/** The project name in pale capitals with an amber rule under it. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <g>
    <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white} letterSpacing={size * 0.12}>{T.brand.name.toUpperCase()}</text>
    <rect x={-size * 2} y={size * 0.25} width={size * 4} height={size / 14} fill={AMBER} />
  </g>
);

/** The chapter card: black, a lamp swings on, the title types out letter by letter in pale capitals. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 16], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const outK = interpolate(f, [duration - 18, duration - 1], [1, 0], clamp);
  const swing = 10 * Math.exp(-f / 40) * Math.sin(f / 6);
  const lines = titleLines(title.toUpperCase());
  const total = lines.join('').length;
  const typed = Math.floor(interpolate(f, [12, 12 + total * 1.6], [0, total], clamp));
  let left = typed;
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: '#050506'}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <defs>
          <radialGradient id="mn-card-lamp" cx="50%" cy="0%" r="90%">
            <stop offset="0" stopColor={AMBER} stopOpacity={0.4} />
            <stop offset="1" stopColor={AMBER} stopOpacity={0} />
          </radialGradient>
        </defs>
        <g transform={`rotate(${swing},960,-40)`}>
          <path d="M960,-40 L560,1080 L1360,1080 Z" fill="url(#mn-card-lamp)" />
          <path d="M920,-40 L1000,-40 L1030,40 L890,40 Z" fill="#26262c" />
        </g>
        {first && (
          <g transform="translate(960,260)">
            <Wordmark size={52} />
          </g>
        )}
        <text x={960} y={lines.length > 1 ? 470 : 500} textAnchor="middle" fontFamily={FONT_HAND} fontSize={56} fill={AMBER} letterSpacing={8}>NO. {index}</text>
        {lines.map((l, i) => {
          const shown = l.slice(0, Math.max(0, left));
          left -= l.length;
          return (
            <text key={i} x={960} y={(lines.length > 1 ? 600 : 640) + i * 120} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={100} fill={C.white} letterSpacing={6}>{shown}</text>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the wall, the investigator tips the hat in the lamp light, the line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 24], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={520} y={905} s={1.1} expr="smug" arms="wave" />
        </Frame>
        <g transform="translate(1260,460)">
          <Wordmark size={84} />
        </g>
        <text x={1260} y={580} textAnchor="middle" fontFamily={FONT_HAND} fontSize={52} fill={C.white} letterSpacing={6}>{(line ?? T.brand.endLine).toUpperCase()}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame};
