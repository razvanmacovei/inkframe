// Pop burst: saturated color, thick outlines, a fast jittery boil. The background is a ray burst that
// turns slowly behind halftone dots and cuts hard to a new color pair every 20 frames; everything
// drawn in the beat gets a hard offset print shadow (Frame); a thick black border and corner dots
// frame the picture (Overlay). Exports the theme slots and, in `props`, Backdrop, Frame, Overlay, Burst.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const PAIRS: [string, string, string][] = [
  [C.yellow, C.orange, C.red],
  [C.pink, C.red, C.yellow],
  [C.teal, C.blue, C.yellow],
  [C.purple, C.pink, C.teal],
];
const CUT = 20;

/** Rays from (cx, cy), alternating two colors, turning slowly. */
const Burst: React.FC<{cx: number; cy: number; r: number; a: string; b: string; n?: number; turn?: number}> = ({cx, cy, r, a, b, n = 18, turn = 0}) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill={a} />
    {Array.from({length: n}).map((_, i) => {
      const t0 = ((i * 2) / (n * 2)) * Math.PI * 2 + turn;
      const t1 = (((i * 2 + 1) / (n * 2)) * Math.PI * 2) + turn;
      return <path key={i} d={`M${cx},${cy} L${cx + Math.cos(t0) * r},${cy + Math.sin(t0) * r} L${cx + Math.cos(t1) * r},${cy + Math.sin(t1) * r} Z`} fill={b} />;
    })}
  </g>
);

/** The burst, a halftone dot field that grows toward the corners, and a hard cut every CUT frames. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const [a, b, dot] = PAIRS[Math.floor(f / CUT) % PAIRS.length];
  const cx = short ? w * 0.5 : w * 0.62;
  const cy = short ? h * 0.36 : h * 0.42;
  const R = Math.hypot(w, h);
  const step = 34;
  const cols = Math.ceil(w / step) + 1;
  const rows = Math.ceil(h / step) + 1;
  return (
    <g>
      <Burst cx={cx} cy={cy} r={R} a={a} b={b} turn={f / 90} />
      <g fill={dot} opacity={0.55}>
        {Array.from({length: cols * rows}).map((_, i) => {
          const x = (i % cols) * step + (Math.floor(i / cols) % 2 ? step / 2 : 0);
          const y = Math.floor(i / cols) * step;
          const d = Math.hypot(x - cx, y - cy) / (R * 0.55);
          const r = Math.max(0, (d - 0.45) * 13);
          return r > 0.6 ? <circle key={i} cx={x} cy={y} r={Math.min(r, 15)} /> : null;
        })}
      </g>
    </g>
  );
};

/** The print shadow: a solid black copy of the drawing, offset down and right. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="pb-print" x="-10%" y="-10%" width="125%" height="125%">
        <feFlood floodColor="#121212" result="k" />
        <feComposite in="k" in2="SourceAlpha" operator="in" result="sil" />
        <feOffset in="sil" dx={9} dy={9} result="off" />
        <feMerge>
          <feMergeNode in="off" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <g filter="url(#pb-print)">{children}</g>
  </>
);

/** A thick border with a white keyline and a punch of zoom on every cut. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  const k = f % CUT;
  const flash = k < 2 ? 0.35 * (1 - k / 2) : 0;
  return (
    <g pointerEvents="none">
      {flash > 0 && <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="#fff" opacity={flash} />}
      <rect x={-20} y={-20} width={w + 40} height={h + 40} fill="none" stroke="#121212" strokeWidth={64} />
      <rect x={14} y={14} width={w - 28} height={h - 28} fill="none" stroke="#fff" strokeWidth={6} />
    </g>
  );
};

/** Big spiky hair. */
const Spikes: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway},0,-90)` : undefined}>
    <RPoly pts={[[-96, -20], [-130, -70], [-90, -86], [-110, -150], [-50, -118], [-30, -186], [10, -124], [60, -180], [62, -114], [126, -140], [96, -76], [134, -56], [94, -20], [40, -64], [-40, -64]]} fill={color} seed={seed + 'spk'} amp={3} />
  </g>
);

/** The pop mascot: hot pink spikes, a red tee, electric blue trousers. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Spikes} hairColor={C.pink} shirt={C.red} pants={C.blue} seed="pop" {...p} />
);

/** The project name: fat letters, white fill, thick black stroke, a print shadow. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <g transform="rotate(-4)">
    <text x={size / 8} y={size / 8} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill="#121212" stroke="#121212" strokeWidth={size / 5}>{T.brand.name.toUpperCase()}</text>
    <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white} stroke="#121212" strokeWidth={size / 5} paintOrder="stroke">{T.brand.name.toUpperCase()}</text>
  </g>
);

/** The chapter card: a burst slams in, the number and title punch in with a big overshoot, a hard cut out. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  if (f >= duration - 2) return null;
  const [a, b] = PAIRS[index % PAIRS.length];
  const pop = (d: number) => spring({frame: f - d, fps: 30, config: {damping: 7, stiffness: 260, mass: 0.6}});
  const lines = titleLines(title.toUpperCase());
  const bg = interpolate(f, [0, 5], [0.2, 1], {...clamp, easing: Easing.out(Easing.back(2.5))});
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g transform={`translate(960,540) scale(${bg}) translate(-960,-540)`}>
          <Burst cx={960} cy={540} r={1300} a={a} b={b} turn={f / 40} n={14} />
        </g>
        {first && (
          <g transform={`translate(960,200) scale(${pop(4)})`}>
            <Wordmark size={70} />
          </g>
        )}
        <g transform={`translate(960,${lines.length > 1 ? 380 : 420}) scale(${pop(3)}) rotate(-6)`}>
          <circle r={70} fill={C.white} stroke="#121212" strokeWidth={10} />
          <text y={30} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={84} fill="#121212">{index}</text>
        </g>
        {lines.map((l, i) => (
          <g key={i} transform={`translate(960,${(lines.length > 1 ? 600 : 640) + i * 130}) scale(${pop(7 + i * 3)}) rotate(-3)`}>
            <text textAnchor="middle" fontFamily={FONT_MARKER} fontSize={T.type.chapterTitle} fill={C.white} stroke="#121212" strokeWidth={18} paintOrder="stroke">{l}</text>
          </g>
        ))}
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the burst, the mascot jumping and waving, the name slammed on. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  const k = spring({frame: f - 4, fps: 30, config: {damping: 8, stiffness: 220, mass: 0.6}});
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={460} y={920} s={1.15} expr="grin" arms="up" />
          <g transform={`translate(1220,440) scale(${k})`}>
            <Wordmark size={120} />
          </g>
          <text x={1220} y={580} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={60} fill={C.white} stroke="#121212" strokeWidth={12} paintOrder="stroke">{(line ?? T.brand.endLine).toUpperCase()}</text>
        </Frame>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** Sticker lettering: fat capitals, white with a thick black stroke, tilted. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y: y0, size, text}) => {
  const y = y0 - size * 0.6;
  return (
  <text x={x} y={y} transform={`rotate(-4,${x},${y})`} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white} stroke="#121212" strokeWidth={size / 5} paintOrder="stroke">
    {text}
  </text>
  );
};

export const props = {Backdrop, Frame, Burst, Label};
