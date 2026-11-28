// Paper cut: layered cut paper on a small puppet stage. Each layer is a flat paper shape with a thin
// cut edge and a soft drop shadow on the layer behind it; the background layers drift at different
// depths (parallax); curtains frame the stage. The mascot is a rod puppet (a rod runs down from its
// body below the stage) and the demo bulb is lowered on a thread. Exports the theme slots and, in
// `props`, Backdrop, Frame, Overlay, Bulb and Layer.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {Static} from 'inkframe/draw/rig';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

const ShadowDefs: React.FC = () => (
  <defs>
    <filter id="pc-drop" x="-10%" y="-10%" width="125%" height="130%">
      <feDropShadow dx={5} dy={8} stdDeviation={5} floodColor="#2a2233" floodOpacity={0.38} />
    </filter>
    <filter id="pc-fiber" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.04 0.9" numOctaves={2} seed={8} />
      <feColorMatrix type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.2  0 0 0 0 0.15  0 0 0 0.9 -0.35" />
    </filter>
  </defs>
);

/** One paper layer: drifts `depth` times the stage sway and casts its shadow on what is behind. */
const Layer: React.FC<{depth: number; children: React.ReactNode}> = ({depth, children}) => {
  const f = useCurrentFrame();
  const dx = Math.sin(f / 45) * 18 * depth + f * 0.35 * depth;
  return (
    <g transform={`translate(${dx},0)`} filter="url(#pc-drop)">
      {children}
    </g>
  );
};

/** A row of rolling hills as one cut shape. */
const hills = (w: number, y: number, amp: number, n: number, phase: number): string => {
  let d = `M${-400},${y + 400} L${-400},${y}`;
  const step = (w + 800) / n;
  for (let i = 0; i <= n; i++) {
    const x = -400 + i * step;
    d += ` Q${x + step / 2},${y - amp * (1 + 0.4 * Math.sin(i * 1.7 + phase))} ${x + step},${y}`;
  }
  return d + ` L${w + 400},${y + 400} Z`;
};

/** The stage: a paper sky, sun and clouds, three hill layers, the stage floor and the curtains. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const ground = short ? 1240 : 905;
  const edge = {stroke: C.ink, strokeWidth: 2.5, strokeLinejoin: 'round' as const};
  return (
    <g>
      <ShadowDefs />
      <rect width={w} height={h} fill={C.skyDay} />
      <Layer depth={0.1}>
        <circle cx={w * 0.8} cy={short ? h * 0.15 : h * 0.2} r={short ? 90 : 78} fill={C.sun} {...edge} />
      </Layer>
      <Layer depth={0.25}>
        {[[0.18, 0.16], [0.55, 0.1], [0.95, 0.24]].map(([x, y], i) => (
          <path key={i} d={`M${w * x - 110},${h * y + 30} q0,-50 50,-46 q20,-46 70,-30 q40,-30 70,10 q40,0 30,66 z`} fill={C.white} {...edge} />
        ))}
      </Layer>
      <Layer depth={0.4}>
        <path d={hills(w, ground - (short ? 330 : 240), 90, 4, 0)} fill={C.teal} {...edge} />
      </Layer>
      <Layer depth={0.7}>
        <path d={hills(w, ground - (short ? 190 : 130), 70, 6, 2)} fill={C.grassDark} {...edge} />
      </Layer>
      <Layer depth={1}>
        <path d={hills(w, ground - 30, 46, 8, 4)} fill={C.grass} {...edge} />
      </Layer>
      <g filter="url(#pc-drop)">
        <rect x={-40} y={ground + 10} width={w + 80} height={h - ground} fill={C.wood} {...edge} />
        <rect x={-40} y={ground + 10} width={w + 80} height={16} fill={C.woodDark} {...edge} />
      </g>
    </g>
  );
};

/** Every drawn element is a paper piece: it casts a soft shadow. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <ShadowDefs />
    <g filter="url(#pc-drop)">{children}</g>
  </>
);

/** The curtains, the valance and the fiber of the paper over everything. */
export const Overlay: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const open = interpolate(f, [0, 22], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const cw = (short ? 120 : 240) + (1 - open) * w * 0.4;
  const folds = 5;
  const curtain = (side: 1 | -1) => {
    const x0 = side < 0 ? -40 : w + 40;
    const x1 = side < 0 ? cw : w - cw;
    let d = `M${x0},-40 L${x1},-40`;
    for (let i = 0; i < folds; i++) {
      const y0 = -40 + ((h + 80) * i) / folds;
      const y1 = -40 + ((h + 80) * (i + 1)) / folds;
      d += ` Q${x1 + side * 26},${(y0 + y1) / 2} ${x1 - side * (i % 2 ? 0 : 10)},${y1}`;
    }
    return d + ` L${x0},${h + 40} Z`;
  };
  return (
    <g pointerEvents="none">
      <ShadowDefs />
      <g filter="url(#pc-drop)">
        <path d={curtain(-1)} fill={C.red} stroke={C.ink} strokeWidth={3} />
        <path d={curtain(1)} fill={C.red} stroke={C.ink} strokeWidth={3} />
        <path d={`M-40,-40 L${w + 40},-40 L${w + 40},70 ` + Array.from({length: 12}).map((_, i) => `Q${w + 40 - ((i + 0.5) * (w + 80)) / 12},120 ${w + 40 - ((i + 1) * (w + 80)) / 12},70`).join(' ') + ' Z'} fill={C.mustard} stroke={C.ink} strokeWidth={3} />
      </g>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#pc-fiber)" opacity={0.25} />
    </g>
  );
};

/** A bob with a fringe, cut from one piece of paper. */
const Bob: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.4},0,-80)` : undefined}>
    <RPoly pts={[[-104, 30], [-108, -60], [-70, -112], [0, -126], [70, -112], [108, -60], [104, 30], [80, 30], [84, -36], [40, -46], [20, -30], [0, -46], [-30, -34], [-60, -48], [-84, -36], [-80, 30]]} fill={color} seed={seed + 'bob'} amp={0.4} />
  </g>
);

/** The rod puppet: a bob, a mustard jumper, teal trousers, and the rod that works it from below. */
export const Mascot: React.FC<MascotProps> = (p) => {
  const s = p.s ?? 1;
  const x = p.x ?? 0;
  const y = p.y ?? 0;
  return (
    <g>
      {/* the rod goes behind the body and down out of frame: the 4-unit bob opens no gap */}
      {!p.headOnly && <Static why="puppet rod"><rect x={x - 6 * s} y={y - 140 * s} width={12 * s} height={600} fill={C.woodDark} stroke={C.ink} strokeWidth={2} /></Static>}
      <Character hair={Bob} hairColor={C.hairBrown} shirt={C.mustard} pants={C.teal} seed="pc" {...p} />
    </g>
  );
};

/** The filament: two lead wires and a small coil between them (bulb units, glass centered at 0, -20). */
const coilPts = (y0 = 4, x0 = 14, lead = 42): [number, number][] => {
  const pts: [number, number][] = [[-x0, lead], [-x0, y0 + 4]];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const a = t * Math.PI * 2 * 4;
    pts.push([-x0 + 2 * x0 * t + 3 * Math.sin(a), y0 - 7 * Math.cos(a) + 7]);
  }
  pts.push([x0, y0 + 4], [x0, lead]);
  return pts;
};

/** The demo's bulb, lowered on a thread from above the stage. */
const Bulb: React.FC<{x: number; y: number; s?: number; on: number; at?: number}> = ({x, y, s = 1, on}) => {
  const f = useCurrentFrame();
  const sway = Math.sin(f / 18) * 3;
  return (
    <g transform={`rotate(${sway},${x},-40)`}>
      <line x1={x} y1={-40} x2={x} y2={y - 98 * s} stroke={C.ink} strokeWidth={2.5} />
      <g transform={`translate(${x},${y}) scale(${s})`}>
        {on > 0 &&
          Array.from({length: 10}).map((_, i) => {
            const a = (i / 10) * Math.PI * 2;
            const r0 = 70;
            const r1 = 70 + 70 * on;
            const da = 0.13;
            return <path key={i} d={`M${Math.cos(a - da) * r0},${Math.sin(a - da) * r0 - 20} L${Math.cos(a) * r1},${Math.sin(a) * r1 - 20} L${Math.cos(a + da) * r0},${Math.sin(a + da) * r0 - 20} Z`} fill={i % 2 ? C.orange : C.yellow} stroke={C.ink} strokeWidth={2} />;
          })}
        <circle cx={0} cy={-20} r={78} fill={on > 0.5 ? C.yellow : C.cream} stroke={C.ink} strokeWidth={2.5} />
        <path d={'M' + coilPts().map(([px, py]) => `${px},${py}`).join(' L')} fill="none" stroke={on > 0.5 ? C.orange : C.greyDark} strokeWidth={4} strokeLinejoin="round" />
        <rect x={-36} y={50} width={72} height={22} rx={6} fill={C.grey} stroke={C.ink} strokeWidth={2.5} />
        <rect x={-32} y={72} width={64} height={20} rx={6} fill={C.greyDark} stroke={C.ink} strokeWidth={2.5} />
        <rect x={-18} y={92} width={36} height={14} rx={5} fill={C.ink} />
      </g>
    </g>
  );
};

/** The project name cut from red paper, on a cream tag. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const wd = T.brand.name.length * size * 0.68 + size;
  return (
    <g filter="url(#pc-drop)">
      <ShadowDefs />
      <rect x={-wd / 2} y={-size * 1.05} width={wd} height={size * 1.45} rx={size * 0.2} fill={C.white} stroke={C.ink} strokeWidth={2.5} transform="rotate(-2)" />
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.red}>{T.brand.name}</text>
    </g>
  );
};

/** The chapter card: the curtains close, a paper sign is lowered on two threads, the curtains open. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const close = interpolate(f, [0, 12], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)}) * interpolate(f, [duration - 12, duration - 1], [1, 0], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const sign = interpolate(f, [8, 22], [-700, 0], {...clamp, easing: Easing.out(Easing.back(1.4))}) + interpolate(f, [duration - 18, duration - 8], [0, -800], {...clamp, easing: Easing.in(Easing.cubic)});
  const sway = Math.sin(f / 9) * 2 * Math.exp(-Math.max(0, f - 22) / 30);
  const lines = titleLines(title);
  const half = 980 * close;
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <ShadowDefs />
        <g filter="url(#pc-drop)">
          <rect x={-20} y={-20} width={half + 20} height={1120} fill={C.red} stroke={C.ink} strokeWidth={3} />
          <rect x={1920 - half} y={-20} width={half + 20} height={1120} fill={C.red} stroke={C.ink} strokeWidth={3} />
          {Array.from({length: 8}).map((_, i) => (
            <g key={i} opacity={0.18}>
              <rect x={half - 40 - i * 120} y={-20} width={14} height={1120} fill={C.ink} />
              <rect x={1920 - half + 26 + i * 120} y={-20} width={14} height={1120} fill={C.ink} />
            </g>
          ))}
        </g>
        <g transform={`translate(0,${sign}) rotate(${sway},960,0)`}>
          <line x1={560} y1={-20} x2={560} y2={340} stroke={C.ink} strokeWidth={3} />
          <line x1={1360} y1={-20} x2={1360} y2={340} stroke={C.ink} strokeWidth={3} />
          <g filter="url(#pc-drop)">
            <rect x={260} y={320} width={1400} height={lines.length > 1 ? 440 : 340} rx={14} fill={C.white} stroke={C.ink} strokeWidth={3} />
            <text x={960} y={410} textAnchor="middle" fontFamily={FONT_HAND} fontSize={T.type.chapterPart} fill={C.red}>{first ? T.brand.name + ' presents, ' : ''}act {index}</text>
            {lines.map((l, i) => (
              <text key={i} x={960} y={540 + i * 120} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={Math.min(T.type.chapterTitleTwoLines, 1300 / (Math.max(...lines.map((x) => x.length)) * 0.6))} fill={C.ink}>{l}</text>
            ))}
          </g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the stage, the puppet bows and waves, the name on its tag, the line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 14], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={520} y={905} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1200,430)">
          <Wordmark size={100} />
        </g>
        <text x={1200} y={570} textAnchor="middle" fontFamily={FONT_HAND} fontSize={58} fill={C.ink}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The label under a prop: hand lettering on a cut paper tag with its shadow. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.46 + size;
  return (
    <g filter="url(#pc-drop)">
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={6} fill={C.white} stroke={C.ink} strokeWidth={2.5} transform={`rotate(-2,${x},${y})`} />
      <text x={x} y={y} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={C.ink} transform={`rotate(-2,${x},${y})`}>
        {text}
      </text>
    </g>
  );
};

export const props = {Backdrop, Frame, Bulb, Layer, Label};
