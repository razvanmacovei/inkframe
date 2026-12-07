// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Flat cosmos: a joyful flat-vector space. A deep violet sky, four-point diamond stars that twinkle,
// rounded pill nebulae drifting across, a ringed coral giant with clipped cloud bands and a crescent
// night side (its ring split into a back half behind the planet and a front half over it), and the
// curve of a small mint planet as the ground. Every shape ends in round caps; motion is springy.
// Exports the theme slots and, in `props`, Backdrop, Planet and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RCircle, RLine} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const FPS = 30;
const SPACE = '#1b0b3b';
const SPACE_HI = '#3b1064';
const CORAL = '#fb7185';
const SKY = '#38bdf8';
const GOLD = '#fbbf24';
const MINT = '#34d399';

/** A four-point diamond star centered on (x, y). */
const Diamond: React.FC<{x: number; y: number; r: number; fill: string; opacity?: number}> = ({x, y, r, fill, opacity = 1}) => (
  <path d={`M${x},${y - r} Q${x + r * 0.18},${y - r * 0.18} ${x + r},${y} Q${x + r * 0.18},${y + r * 0.18} ${x},${y + r} Q${x - r * 0.18},${y + r * 0.18} ${x - r},${y} Q${x - r * 0.18},${y - r * 0.18} ${x},${y - r} Z`} fill={fill} opacity={opacity} />
);

/** The seeded starfield: small dots and a few diamond stars that twinkle. */
const Stars: React.FC<Area & {f: number}> = ({w, h, f}) => (
  <g>
    {Array.from({length: 90}).map((_, i) => {
      const x = random('fc-sx' + i) * w;
      const y = random('fc-sy' + i) * h * 0.85;
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(f / (9 + random('fc-st' + i) * 14) + i));
      const big = random('fc-sb' + i) > 0.86;
      return big ? <Diamond key={i} x={x} y={y} r={(9 + random('fc-sr' + i) * 9) * (0.7 + 0.3 * tw)} fill={i % 3 ? '#fff6d8' : GOLD} opacity={tw} /> : <circle key={i} cx={x} cy={y} r={1.6 + random('fc-sr' + i) * 2.4} fill="#e9ddff" opacity={tw * 0.8} />;
    })}
  </g>
);

/** Rounded pill nebulae: soft horizontal capsules drifting slowly, in two depths. */
const Nebula: React.FC<Area & {f: number}> = ({w, h, f}) => (
  <g>
    {Array.from({length: 9}).map((_, i) => {
      const len = 220 + random('fc-nl' + i) * 380;
      const th = 34 + random('fc-nt' + i) * 40;
      const speed = 0.25 + random('fc-ns' + i) * 0.5;
      const x = ((random('fc-nx' + i) * (w + len) + f * speed) % (w + len)) - len;
      const y = h * (0.08 + random('fc-ny' + i) * 0.55);
      const c = [CORAL, '#a855f7', SKY, '#7c3aed'][i % 4];
      return <rect key={i} x={x} y={y} width={len} height={th} rx={th / 2} fill={c} opacity={0.12 + 0.1 * random('fc-no' + i)} />;
    })}
  </g>
);

/** A ringed gas giant: clipped cloud bands, a crescent shadow, a ring split behind and in front. */
const Planet: React.FC<{x: number; y: number; r: number; f?: number; id?: string}> = ({x, y, r, f = 0, id = 'fc-pl'}) => {
  const tilt = -16;
  const ringBack = `M${-r * 1.75},0 A${r * 1.75},${r * 0.42} 0 0 1 ${r * 1.75},0`;
  const ringFront = `M${r * 1.75},0 A${r * 1.75},${r * 0.42} 0 0 1 ${-r * 1.75},0`;
  const drift = (f * 0.4) % (r * 0.5);
  return (
    <g transform={`translate(${x},${y})`}>
      <defs>
        <clipPath id={`${id}-clip`}>
          <circle cx={0} cy={0} r={r} />
        </clipPath>
      </defs>
      <g transform={`rotate(${tilt})`}>
        <path d={ringBack} fill="none" stroke={GOLD} strokeWidth={r * 0.16} strokeLinecap="round" opacity={0.75} />
        <path d={ringBack} fill="none" stroke="#fde68a" strokeWidth={r * 0.05} strokeLinecap="round" opacity={0.7} />
      </g>
      <circle cx={0} cy={0} r={r} fill={CORAL} />
      <g clipPath={`url(#${id}-clip)`}>
        {[-0.62, -0.28, 0.08, 0.42, 0.74].map((k, i) => (
          <rect key={i} x={-r * 1.6 + (i % 2 ? drift : -drift)} y={r * k} width={r * 3.2} height={r * (0.12 + (i % 3) * 0.05)} rx={r * 0.08} fill={i % 2 ? '#fda4af' : '#e11d48'} opacity={0.55} transform={`rotate(${tilt})`} />
        ))}
        {/* the night side: a crescent of deep violet */}
        <circle cx={r * 0.55} cy={r * 0.35} r={r * 1.05} fill={SPACE} opacity={0.55} transform={`translate(${r * 0.35},${r * 0.1})`} />
        <circle cx={-r * 0.38} cy={-r * 0.42} r={r * 0.22} fill="#ffffff" opacity={0.18} />
      </g>
      <g transform={`rotate(${tilt})`}>
        <path d={ringFront} fill="none" stroke={GOLD} strokeWidth={r * 0.16} strokeLinecap="round" />
        <path d={ringFront} fill="none" stroke="#fde68a" strokeWidth={r * 0.05} strokeLinecap="round" />
      </g>
    </g>
  );
};

/** Deep space: the violet gradient, nebula pills, stars, a ringed giant, the curve of a mint planet as ground. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1290 : 900;
  const bob = Math.sin(f / 40) * 6;
  const giant = short ? {x: w * 0.8, y: 1030, r: 105} : {x: w * 0.83, y: 170, r: 105};
  const R = short ? 2400 : 3600;
  return (
    <g>
      <defs>
        <linearGradient id="fc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SPACE} />
          <stop offset="1" stopColor={SPACE_HI} />
        </linearGradient>
        <radialGradient id="fc-glow" cx="50%" cy="100%" r="60%">
          <stop offset="0" stopColor={SKY} stopOpacity={0.35} />
          <stop offset="1" stopColor={SKY} stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill="url(#fc-sky)" />
      <Nebula w={w} h={h} f={f} />
      <Stars w={w} h={h} f={f} />
      <Planet x={giant.x} y={giant.y + bob} r={giant.r} f={f} />
      <circle cx={short ? w * 0.16 : w * 0.06} cy={short ? 120 : 130} r={short ? 34 : 40} fill={SKY} />
      <circle cx={(short ? w * 0.16 : w * 0.06) + 12} cy={(short ? 120 : 130) - 8} r={short ? 30 : 36} fill={SPACE} opacity={0.5} />
      {/* the little planet underfoot: an atmosphere glow, a mint crust, rounded craters */}
      <rect x={0} y={ground - 260} width={w} height={300} fill="url(#fc-glow)" />
      <circle cx={w / 2} cy={ground + R - 30} r={R} fill={MINT} />
      <circle cx={w / 2} cy={ground + R - 30} r={R - 18} fill="#10b981" />
      {Array.from({length: 7}).map((_, i) => (
        <rect key={i} x={w * (0.06 + i * 0.14)} y={ground + 28 + (i % 2) * 44} width={70 + (i % 3) * 30} height={22} rx={11} fill="#059669" />
      ))}
      <rect x={0} y={ground + 140} width={w} height={h} fill="#047857" opacity={0.6} />
    </g>
  );
};

/** A soft vignette in the deep violet, so the edges fall into space. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="fc-vig" cx="50%" cy="50%" r="72%">
          <stop offset="0.68" stopColor={SPACE} stopOpacity={0} />
          <stop offset="1" stopColor={SPACE} stopOpacity={0.45 + 0.03 * Math.sin(f / 30)} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#fc-vig)" />
    </g>
  );
};

/** A short antenna with a gold bead on the crown. */
const Antenna: HairFC = ({seed, sway}) => (
  <g transform={`rotate(${(sway ?? 0) * 0.8},0,-120)`}>
    <RLine x1={0} y1={-124} x2={10} y2={-178} sw={6} seed={seed + 'ant'} amp={0.3} />
    <RCircle cx={11} cy={-186} r={13} fill={GOLD} seed={seed + 'bead'} />
  </g>
);

/** The glossy bubble helmet, in head units: clear glass with a sky rim and two highlights. */
const Helmet: React.FC = () => (
  <g>
    <circle cx={0} cy={0} r={124} fill={SKY} opacity={0.14} stroke={SKY} strokeWidth={7} />
    <path d="M-86,-62 A104,104 0 0 1 -18,-108" fill="none" stroke="#ffffff" strokeWidth={12} strokeLinecap="round" opacity={0.75} />
    <circle cx={-96} cy={-22} r={7} fill="#ffffff" opacity={0.7} />
  </g>
);

/** The explorer: a white suit with a coral chest panel, a bubble helmet, a gold antenna. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character
    hair={Antenna}
    hairColor={C.ink}
    shirt={C.white}
    pants={C.grey}
    seed="cosmos"
    headOverlay={<Helmet />}
    bodyOverlay={
      <g>
        <rect x={-36} y={-178} width={72} height={46} rx={14} fill={CORAL} stroke={C.ink} strokeWidth={4} />
        <circle cx={-14} cy={-155} r={7} fill={GOLD} />
        <circle cx={12} cy={-155} r={7} fill={SKY} />
      </g>
    }
    {...p}
  />
);

/** The project name in round gold capitals with a diamond star. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const half = (T.brand.name.length * size * 0.62) / 2;
  return (
    <g>
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={GOLD} stroke={SPACE} strokeWidth={size / 8} paintOrder="stroke">{T.brand.name.toUpperCase()}</text>
      <Diamond x={half + size * 0.4} y={-size * 0.55} r={size * 0.28} fill="#ffffff" />
    </g>
  );
};

/** The label as a rounded telemetry pill: gold capsule, violet lettering. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const f = useCurrentFrame();
  const wd = text.length * size * 0.52 + size * 1.2;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={size * 0.67} fill={GOLD} />
      <Diamond x={x - wd / 2 + size * 0.6} y={y - size * 0.28} r={size * (0.22 + 0.04 * Math.sin(f / 5))} fill={SPACE} />
      <text x={x + size * 0.25} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.8} fill={SPACE}>{text}</text>
    </g>
  );
};

/** The chapter card: a telescope iris opens on deep space, the giant bounces in, the title pops. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const open = interpolate(f, [0, 16], [0, 1300], {...clamp, easing: Easing.out(Easing.cubic)});
  const close = interpolate(f, [duration - 14, duration - 1], [1300, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  const iris = Math.min(open, close);
  const k = spring({frame: f - 8, fps: FPS, config: {damping: 10, stiffness: 150, mass: 0.7}});
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(120, 1500 / (longest * 0.66));
  return (
    <AbsoluteFill style={{background: '#120629'}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <defs>
          <clipPath id="fc-iris">
            <circle cx={960} cy={540} r={Math.max(0, iris)} />
          </clipPath>
        </defs>
        <g clipPath="url(#fc-iris)">
          <rect width={1920} height={1080} fill="url(#fc-card)" />
          <defs>
            <linearGradient id="fc-card" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={SPACE} />
              <stop offset="1" stopColor={SPACE_HI} />
            </linearGradient>
          </defs>
          <Nebula w={1920} h={1080} f={f} />
          <Stars w={1920} h={1080} f={f} />
          <g transform={`translate(0,${(1 - k) * 200})`}>
            <Planet x={1560} y={260} r={110} f={f} id="fc-card-pl" />
          </g>
          {first && (
            <g transform="translate(960,230)">
              <Wordmark size={50} />
            </g>
          )}
          <g transform={`translate(960,${lines.length > 1 ? 560 : 600}) scale(${0.6 + 0.4 * k})`} opacity={Math.min(1, k * 1.5)}>
            <rect x={-150} y={-120} width={300} height={66} rx={33} fill={GOLD} />
            <text x={0} y={-74} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={36} fill={SPACE}>{`PART ${index}`}</text>
            {lines.map((l, i) => (
              <text key={i} x={0} y={60 + i * size * 1.08} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill="#ffffff" stroke={SPACE} strokeWidth={10} paintOrder="stroke">{l}</text>
            ))}
          </g>
        </g>
        <circle cx={960} cy={540} r={Math.max(0, iris)} fill="none" stroke={GOLD} strokeWidth={10} opacity={iris > 1200 || iris <= 0 ? 0 : 1} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: space, the explorer waves on the little planet, the name and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 14], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Mascot x={430} y={900} s={1.1} expr="happy" arms="wave" />
        <g transform="translate(1180,470)">
          <Wordmark size={92} />
        </g>
        <text x={1180} y={580} textAnchor="middle" fontFamily={FONT_HAND} fontSize={56} fill="#ffffff">{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Planet, Label};
