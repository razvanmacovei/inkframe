// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Zine: a two-ink print-shop collage. Warm newsprint with fibers, torn paper strips with jagged
// edges, tilted pieces of masking tape and halftone dot plates in faded blue and tomato red. The
// drawing is printed twice: a blue plate a few pixels off register under the dry black impression,
// the offset pulsing on a 128 BPM beat. Chapter cards are cut-out letters pasted on torn strips.
// Exports the theme slots and, in `props`, Backdrop, Frame and Label.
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
const FPS = 30;
/** One beat at 128 BPM, in frames. */
const BEAT = (60 / 128) * FPS;
const INK = C.ink;
const BLUE = C.blue;
const RED = C.red;

/** 0..1, a hit on every beat that decays. */
const pulse = (f: number) => Math.exp(-((f % BEAT) / BEAT) * 4);

/** A torn strip: a rectangle whose long edges are jagged, seeded. */
const tornPts = (x: number, y: number, w: number, h: number, seed: string, tooth = 9): [number, number][] => {
  const n = Math.max(4, Math.round(w / 22));
  const top: [number, number][] = [];
  const bot: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const u = x + (w * i) / n;
    top.push([u, y + (random(seed + 't' + i) - 0.5) * tooth]);
    bot.push([u, y + h + (random(seed + 'b' + i) - 0.5) * tooth]);
  }
  return [...top, ...bot.reverse()];
};
const ptsD = (pts: [number, number][]) => 'M' + pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' L') + ' Z';

const Strip: React.FC<{x: number; y: number; w: number; h: number; rot: number; fill: string; seed: string; opacity?: number}> = ({x, y, w, h, rot, fill, seed, opacity = 1}) => (
  <g transform={`rotate(${rot},${x + w / 2},${y + h / 2})`} opacity={opacity}>
    <path d={ptsD(tornPts(x + 4, y + 6, w, h, seed))} fill="#000" opacity={0.12} />
    <path d={ptsD(tornPts(x, y, w, h, seed))} fill={fill} />
  </g>
);

/** A piece of masking tape: translucent, slightly ragged ends. */
const Tape: React.FC<{x: number; y: number; w?: number; rot: number}> = ({x, y, w = 150, rot}) => (
  <g transform={`rotate(${rot},${x},${y})`}>
    <path d={`M${x - w / 2},${y - 20} L${x + w / 2},${y - 22} L${x + w / 2 - 6},${y - 8} L${x + w / 2 + 2},${y + 6} L${x + w / 2},${y + 20} L${x - w / 2},${y + 22} L${x - w / 2 + 5},${y + 6} L${x - w / 2 - 3},${y - 8} Z`} fill="#efe3c0" opacity={0.78} />
  </g>
);

/** The stock: newsprint, fibers, halftone plates, torn strips and tape. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1290 : 900;
  // the plates shift by whole steps on the beat (stepped, print-shop motion)
  const step = Math.floor(f / BEAT);
  const jig = (s: string) => (random(s + step) - 0.5) * 6;
  const p = pulse(f);
  return (
    <g>
      <defs>
        <pattern id="zn-dot-b" width={18} height={18} patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
          <circle cx={9} cy={9} r={5} fill={BLUE} />
        </pattern>
        <pattern id="zn-dot-r" width={16} height={16} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <circle cx={8} cy={8} r={4.2} fill={RED} />
        </pattern>
        <radialGradient id="zn-fade" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff" stopOpacity={1} />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </radialGradient>
        <mask id="zn-soft">
          <rect x={-200} y={-200} width={w + 400} height={h + 400} fill="url(#zn-fade)" />
        </mask>
        <filter id="zn-fiber" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.6" numOctaves={2} seed={11} />
          <feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.16  0 0 0 0.8 -0.3" />
        </filter>
      </defs>
      <rect width={w} height={h} fill={C.paper} />
      <rect width={w} height={h} filter="url(#zn-fiber)" opacity={0.5} />
      {/* the two halftone plates, big soft blobs off register */}
      <g opacity={0.3 + 0.08 * p}>
        <circle cx={(short ? w * 0.78 : w * 0.8) + jig('bx')} cy={(short ? h * 0.2 : h * 0.3) + jig('by')} r={short ? 330 : 360} fill="url(#zn-dot-b)" />
        <circle cx={(short ? w * 0.18 : w * 0.16) + jig('rx')} cy={(short ? h * 0.48 : h * 0.24) + jig('ry')} r={short ? 260 : 250} fill="url(#zn-dot-r)" />
      </g>
      {/* torn strips pasted around the edges, leaving the middle clear */}
      {short ? (
        <>
          <Strip x={-40} y={150} w={620} h={120} rot={-4} fill={C.cream} seed="s1" />
          <Strip x={560} y={1390} w={600} h={110} rot={5} fill={RED} seed="s2" opacity={0.85} />
          <Strip x={-30} y={1500} w={520} h={90} rot={-3} fill={BLUE} seed="s3" opacity={0.75} />
          <Tape x={130} y={160} rot={-18} />
          <Tape x={980} y={1400} rot={22} />
        </>
      ) : (
        <>
          <Strip x={-30} y={60} w={560} h={110} rot={-3} fill={C.cream} seed="s1" />
          <Strip x={1340} y={70} w={620} h={96} rot={4} fill={RED} seed="s2" opacity={0.85} />
          <Strip x={1420} y={920} w={540} h={86} rot={-5} fill={BLUE} seed="s3" opacity={0.75} />
          <Tape x={120} y={74} rot={-16} />
          <Tape x={1820} y={86} rot={18} />
          <Tape x={1480} y={930} rot={-24} w={120} />
        </>
      )}
      {/* the floor: a rough black rule with a red offset */}
      <path d={`M${40},${ground + 8} L${w - 40},${ground + 2}`} stroke={RED} strokeWidth={10} opacity={0.6} />
      <path d={`M${40},${ground + 2} L${w - 40},${ground - 4}`} stroke={INK} strokeWidth={6} />
    </g>
  );
};

/** Two impressions: the blue plate off register under the black, the offset pulsing on the beat. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => {
  const f = useCurrentFrame();
  const off = 8 + 5 * pulse(f);
  return (
    <>
      <defs>
        <filter id="zn-plate" x="-10%" y="-10%" width="120%" height="120%">
          <feColorMatrix type="matrix" values="0 0 0 0 0.216  0 0 0 0 0.475  0 0 0 0 0.682  0 0 0 0.75 0" />
        </filter>
      </defs>
      <g filter="url(#zn-plate)" transform={`translate(${-off},${off * 0.7})`}>
        {children}
      </g>
      <g>{children}</g>
    </>
  );
};

/** Newsprint tooth and a ring of red dots at the corners. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <filter id="zn-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={1} seed={Math.floor(f / BEAT) % 9} />
          <feColorMatrix type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.13  0 0 0 0 0.12  0 0 0 1.4 -0.7" />
        </filter>
        <radialGradient id="zn-vig" cx="50%" cy="50%" r="72%">
          <stop offset="0.7" stopColor="#5a3a1c" stopOpacity={0} />
          <stop offset="1" stopColor="#5a3a1c" stopOpacity={0.22} />
        </radialGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#zn-vig)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#zn-grain)" opacity={0.18} />
    </g>
  );
};

/** A choppy crop and a bandana knot: cut with scissors. */
const Crop: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.6},0,-90)` : undefined}>
    <RPoly pts={[[-84, -62], [-92, -100], [-64, -110], [-60, -136], [-28, -122], [-14, -146], [10, -124], [34, -144], [44, -118], [76, -126], [72, -98], [92, -88], [84, -60]]} fill={color} seed={seed + 'crop'} sw={6} amp={1.6} />
    <RPoly pts={[[-86, -76], [86, -76], [88, -60], [-88, -60]]} fill={C.red} seed={seed + 'band'} sw={5} amp={1} />
    <RPoly pts={[[84, -72], [118, -90], [112, -60], [84, -64]]} fill={C.red} seed={seed + 'knot'} sw={5} amp={1} />
  </g>
);

/** The paste-up artist: a blue work shirt, black trousers, a cropped cut and a red bandana. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Crop} hairColor={C.ink} shirt={C.blue} pants={C.ink} seed="zine" {...p} />
);

/** The project name as a cut-out strip with a red offset under it. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.66 + size;
  return (
    <g transform="rotate(-3)">
      <path d={ptsD(tornPts(-wd / 2, -size * 1.05, wd, size * 1.4, 'wm' + T.brand.name, 8))} fill={C.cream} />
      <text x={4} y={4} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={RED} opacity={0.85}>{T.brand.name.toUpperCase()}</text>
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={INK}>{T.brand.name.toUpperCase()}</text>
    </g>
  );
};

/** The label pasted on a torn cream strip with a piece of tape. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.5 + size * 1.2;
  return (
    <g transform={`rotate(-2,${x},${y})`}>
      <path d={ptsD(tornPts(x - wd / 2, y - size * 0.95, wd, size * 1.35, 'lab' + text, 8))} fill={C.cream} />
      <Tape x={x - wd / 2 + 20} y={y - size * 0.9} rot={-30} w={110} />
      <text x={x} y={y} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size * 0.82} fill={INK}>{text}</text>
    </g>
  );
};

/** The chapter card: the title as cut-out letters, each on its own scrap, pasted on beat by beat. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const outK = interpolate(f, [duration - 12, duration - 1], [1, 0], clamp);
  const lines = titleLines(title.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const cell = Math.min(110, 1560 / Math.max(1, longest));
  const scraps = [C.cream, C.white, '#f6dc9a', C.cream, '#d9e5ef'];
  let n = 0;
  return (
    <AbsoluteFill style={{opacity: outK}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Strip x={260} y={280} w={1400} h={lines.length > 1 ? 470 : 340} rot={-1.5} fill={INK} seed="card" opacity={interpolate(f, [0, 6], [0, 0.92], clamp)} />
        {first && (
          <g transform="translate(960,190)" opacity={interpolate(f, [4, 10], [0, 1], clamp)}>
            <Wordmark size={46} />
          </g>
        )}
        <g transform="translate(400,370) rotate(-4)" opacity={interpolate(f, [3, 8], [0, 1], clamp)}>
          <rect x={-10} y={-50} width={180} height={66} fill={RED} />
          <text x={80} y={2} textAnchor="middle" fontFamily={FONT_HAND} fontSize={50} fill={C.white}>{`NO. ${index}`}</text>
        </g>
        {lines.map((l, li) =>
          l.split('').map((ch, ci) => {
            const i = n++;
            if (ch === ' ') return null;
            const at = 6 + i * 1.5;
            const k = interpolate(f, [at, at + 4], [0, 1], {...clamp, easing: Easing.out(Easing.back(2))});
            const x = 960 + (ci - (l.length - 1) / 2) * cell;
            const y = (lines.length > 1 ? 480 : 530) + li * cell * 1.35;
            const rot = (random('cr' + i) - 0.5) * 16;
            const marker = random('cf' + i) > 0.45;
            return (
              <g key={`${li}-${ci}`} transform={`translate(${x},${y}) rotate(${rot}) scale(${0.6 + 0.4 * k})`} opacity={k}>
                <rect x={-cell * 0.46} y={-cell * 0.82} width={cell * 0.92} height={cell * 1.04} fill={scraps[i % scraps.length]} />
                <text x={0} y={0} textAnchor="middle" fontFamily={marker ? FONT_MARKER : FONT_HAND} fontSize={cell * (marker ? 0.8 : 0.95)} fill={i % 4 === 1 ? RED : INK}>{ch}</text>
              </g>
            );
          }),
        )}
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the paste-up, the artist waves, the name and the closing line on a strip. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 10], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={460} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1200,460)">
          <Wordmark size={88} />
        </g>
        <Label x={1200} y={610} size={56} text={line ?? T.brand.endLine} />
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Label};
