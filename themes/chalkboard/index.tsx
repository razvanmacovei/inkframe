// Chalkboard: chalk on a dark green board. Light chalk lines over board-dark fills, a dusty line (the
// grain filter below), an eraser wipe across the board when a beat opens and on every chapter card.
// Exports the theme slots and, in `props`, the set a shot can use: Backdrop, Frame (the chalk grain)
// and Overlay (the board's vignette).
import React from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RCurve, RPoly, useBoil} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/** The chalk grain: the line is pushed about by a fine noise and broken where the noise is thin. */
const ChalkDefs: React.FC<{id: string}> = ({id}) => {
  const b = useBoil();
  return (
    <defs>
      <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={2} seed={3 + b} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={4} xChannelSelector="R" yChannelSelector="G" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves={1} seed={11 + b} result="g" />
        <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.2 0 0 0 0.1" result="mask" />
        <feComposite in="d" in2="mask" operator="in" />
      </filter>
    </defs>
  );
};

/** Chalk-written text (the grain filter on SVG text). */
const ChalkText: React.FC<React.SVGProps<SVGTextElement> & {fid: string}> = ({fid, children, ...p}) => (
  <g filter={`url(#${fid})`}>
    <text fill={C.ink} {...p}>{children}</text>
  </g>
);

/** The eraser: a felt block on a wooden back, drawn around (0, 0). */
const Eraser: React.FC<{x: number; y: number; rot?: number}> = ({x, y, rot = 0}) => (
  <g transform={`translate(${x},${y}) rotate(${rot})`}>
    <rect x={-120} y={-40} width={240} height={46} rx={10} fill={C.wood} stroke={C.shadow} strokeWidth={5} />
    <rect x={-116} y={4} width={232} height={30} rx={6} fill="#5b5e66" stroke={C.shadow} strokeWidth={5} />
    <line x1={-100} y1={-18} x2={100} y2={-18} stroke={C.woodDark} strokeWidth={5} strokeLinecap="round" />
  </g>
);

/**
 * An eraser pass over a w x h board between frames `from` and `from + dur`: the eraser sweeps left to
 * right in three rows, leaving smeared arcs, and `children` (old writing) vanishes behind it.
 */
const EraserWipe: React.FC<Area & {from: number; dur: number; id: string; children?: React.ReactNode}> = ({w, h, from, dur, id, children}) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [from, from + dur], [0, 1], clamp);
  const rows = 3;
  const row = Math.min(rows - 1, Math.floor(t * rows));
  const u = Easing.inOut(Easing.sin)(t * rows - row);
  const rowY = (r: number) => h * (0.2 + 0.28 * r);
  const dir = row % 2 === 0 ? 1 : -1;
  const ex = dir > 0 ? -160 + (w + 320) * u : w + 160 - (w + 320) * u;
  const band = h * 0.3;
  return (
    <g>
      <defs>
        <mask id={id}>
          <rect width={w} height={h} fill="white" />
          {Array.from({length: rows}).map((_, r) => {
            if (r > row && t < 1) return null;
            const done = r < row || t >= 1;
            const d = r % 2 === 0 ? 1 : -1;
            const x0 = d > 0 ? 0 : done ? 0 : ex;
            const x1 = d > 0 ? (done ? w : ex) : w;
            return <rect key={r} x={x0} y={rowY(r) - band / 2} width={Math.max(0, x1 - x0)} height={band} fill="black" />;
          })}
        </mask>
      </defs>
      {children && <g mask={`url(#${id})`}>{children}</g>}
      {/* the smear: soft arcs of chalk dust where the eraser passed */}
      {Array.from({length: rows}).map((_, r) => {
        if (r > row && t < 1) return null;
        const done = r < row || t >= 1;
        const d = r % 2 === 0 ? 1 : -1;
        const reach = done ? w : d > 0 ? ex : w - ex;
        return (
          <g key={r} opacity={0.06}>
            {Array.from({length: 4}).map((__, k) => {
              const y = rowY(r) - band * 0.35 + k * band * 0.22;
              const xs = d > 0 ? 0 : w - reach;
              return <path key={k} d={`M${xs},${y} q${reach / 4},${-24} ${reach / 2},0 t${reach / 2},0`} fill="none" stroke={C.ink} strokeWidth={34} strokeLinecap="round" />;
            })}
          </g>
        );
      })}
      {t > 0 && t < 1 && <Eraser x={ex} y={rowY(row)} rot={dir * 4 * Math.sin(f / 2)} />}
    </g>
  );
};

/** Faint leftovers of an earlier lesson: a formula, a few strokes, a boxed word. */
const OldWriting: React.FC<Area> = ({w, h}) => (
  <g opacity={0.5} fill="none" stroke={C.ink} strokeWidth={5} strokeLinecap="round">
    <text x={w * 0.08} y={h * 0.2} fontFamily={FONT_HAND} fontSize={Math.min(w, h) * 0.07} fill={C.ink} stroke="none">a + b = ?</text>
    <path d={`M${w * 0.55},${h * 0.16} l${w * 0.12},${h * 0.05} l${w * 0.1},${-h * 0.06}`} />
    <circle cx={w * 0.8} cy={h * 0.45} r={Math.min(w, h) * 0.07} />
    <path d={`M${w * 0.12},${h * 0.5} q${w * 0.1},${-h * 0.1} ${w * 0.2},0 t${w * 0.2},0`} />
  </g>
);

/** The board: the green slate with uneven old dust, the wooden ledge with chalk and the wipe. */
const Backdrop: React.FC<Area> = ({w, h}) => {
  const ledge = h - 46;
  return (
    <g>
      <defs>
        <filter id="cb-dust" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.0025 0.006" numOctaves={4} seed={5} />
          <feColorMatrix type="matrix" values="0 0 0 0 0.93  0 0 0 0 0.93  0 0 0 0 0.89  0 0 0 0.45 -0.14" />
        </filter>
      </defs>
      <rect width={w} height={h} fill={C.paper} />
      <rect width={w} height={h} filter="url(#cb-dust)" opacity={0.6} />
      <EraserWipe w={w} h={ledge} from={0} dur={26} id="cb-wipe">
        <OldWriting w={w} h={ledge} />
      </EraserWipe>
      <rect x={0} y={ledge} width={w} height={46} fill={C.wood} />
      <rect x={0} y={ledge} width={w} height={8} fill={C.woodDark} />
      <rect x={w * 0.68} y={ledge - 10} width={70} height={14} rx={7} fill="#f4f2ea" />
      <rect x={w * 0.73} y={ledge - 10} width={44} height={14} rx={7} fill={C.yellow} />
      <rect x={w * 0.77} y={ledge - 10} width={52} height={14} rx={7} fill={C.pink} />
    </g>
  );
};

/** The chalk grain over everything drawn in the beat. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <ChalkDefs id="cb-chalk" />
    <g filter="url(#cb-chalk)">{children}</g>
  </>
);

/** The board's darker corners. */
export const Overlay: React.FC<Area> = ({w, h}) => (
  <g pointerEvents="none">
    <defs>
      <radialGradient id="cb-vig" cx="50%" cy="50%" r="75%">
        <stop offset="0.6" stopColor="#000" stopOpacity={0} />
        <stop offset="1" stopColor="#000" stopOpacity={0.45} />
      </radialGradient>
    </defs>
    <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#cb-vig)" />
  </g>
);

/** Scribbled curls, drawn in chalk. */
const Curls: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.6},0,-80)` : undefined}>
    <RPoly pts={[[-86, -40], [-92, -84], [-60, -112], [-14, -124], [36, -118], [78, -96], [92, -50], [70, -74], [30, -90], [-20, -92], [-60, -74]]} fill={C.white} stroke={color} seed={seed + 'curl'} sw={6} amp={3} />
    {[-60, -24, 12, 48].map((x, i) => (
      <RCurve key={i} pts={[[x, -96], [x + 14, -112], [x + 26, -100], [x + 16, -88]]} stroke={color} sw={5} seed={seed + 'c' + i} amp={2} />
    ))}
  </g>
);

/** The face: a solid pale chalk head, features drawn in the dark of the board. */
const FACE = {skin: '#ebe5d2', ink: '#1f3328', light: '#fbfaf4'};

/** The chalkboard mascot: a heavy chalk outline, a pale chalk head, pink cardigan, blue trousers, round glasses, curls. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Curls} hairColor={C.ink} shirt={C.pink} pants={C.blue} skin={FACE.skin} faceInk={FACE.ink} faceLight={FACE.light} glasses seed="chalk" {...p} />
);

/** The project name in chalk. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <>
    <ChalkDefs id="cb-wm" />
    <ChalkText fid="cb-wm" x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size}>
      {T.brand.name}
    </ChalkText>
  </>
);

/**
 * The chapter card: the board is wiped with the eraser (three passes), then the title is written in
 * chalk from left to right, underlined, and the card fades back to the lesson.
 */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 8], [0, 1], clamp);
  const outK = interpolate(f, [duration - 10, duration - 1], [1, 0], clamp);
  const wipe = Math.round(duration * 0.32);
  const write = interpolate(f, [wipe, wipe + 22], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  const lines = titleLines(title);
  return (
    <AbsoluteFill style={{opacity: inK * outK}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <ChalkDefs id="cb-card" />
        <rect width={1920} height={1080} fill={C.paper} />
        <defs>
          <clipPath id="cb-write">
            <rect x={0} y={0} width={1920 * write} height={1080} />
          </clipPath>
        </defs>
        <EraserWipe w={1920} h={1080} from={2} dur={wipe - 2} id="cb-card-wipe" />
        <g clipPath="url(#cb-write)" filter="url(#cb-card)">
          <text x={960} y={lines.length > 1 ? 380 : 440} textAnchor="middle" fontFamily={FONT_HAND} fontSize={T.type.chapterPart} fill={C.yellow}>
            {first ? T.brand.name + ', ' : ''}lesson {index}
          </text>
          {lines.map((l, i) => (
            <text key={i} x={960} y={(lines.length > 1 ? 520 : 590) + i * 130} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={T.type.chapterTitle} fill={C.ink}>
              {l}
            </text>
          ))}
          <path d={`M560,${lines.length > 1 ? 700 : 640} q200,22 400,0 t400,4`} fill="none" stroke={C.ink} strokeWidth={8} strokeLinecap="round" />
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: a clean board, the mascot waving, the name and the closing line in chalk. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  const k = interpolate(f, [0, 14], [0, 1], clamp);
  return (
    <AbsoluteFill style={{opacity: k}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <ChalkDefs id="cb-end" />
        <g filter="url(#cb-end)">
          <Mascot x={420} y={940} s={1.1} expr="happy" arms="wave" />
          <text x={1150} y={420} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={110} fill={C.ink}>{T.brand.name}</text>
          <text x={1150} y={540} textAnchor="middle" fontFamily={FONT_HAND} fontSize={64} fill={C.yellow}>{line ?? T.brand.endLine}</text>
        </g>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** Chalk dust motes drifting down (an extra prop). */
const Dust: React.FC<Area & {n?: number}> = ({w, h, n = 24}) => {
  const f = useCurrentFrame();
  return (
    <g opacity={0.35}>
      {Array.from({length: n}).map((_, i) => (
        <circle key={i} cx={random('dx' + i) * w + Math.sin(f / 20 + i) * 10} cy={(random('dy' + i) * h + f * (0.4 + random('ds' + i))) % h} r={1.5 + random('dr' + i) * 2.5} fill={C.ink} />
      ))}
    </g>
  );
};

export const props = {Backdrop, Frame, Dust, Eraser};
