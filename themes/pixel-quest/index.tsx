// Pixel quest: an original pixel-art world. Frame snaps everything drawn in the beat to a pixel grid
// with a mosaic filter (one sample per cell, grown back to a square) and steps the motion: its
// children see only every `look.stepFrames`-th frame (Remotion's Freeze), so the action moves on
// few drawings. The world is built from tiles: a stepped sky, block clouds, a hill and a ground of
// grass and soil blocks. Exports the theme slots and, in `props`, Backdrop, Frame, Overlay, Pixelate.
import React from 'react';
import {AbsoluteFill, Freeze, random, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import {GLYPHS} from './glyphs';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const LOOK = (T as unknown as {look?: {pixel?: number; stepFrames?: number}}).look ?? {};
const PX = LOOK.pixel ?? 8;
const STEP = LOOK.stepFrames ?? 3;

/** The mosaic: one sample at each cell's center, grown back to fill the cell, made crisp (no half-transparent cells) and outlined one art pixel wide in ink. */
const Pixelate: React.FC<{id: string; w: number; h: number; px?: number; children: React.ReactNode}> = ({id, w, h, px = PX, children}) => (
  <>
    <defs>
      <filter id={id} x={0} y={0} width={w} height={h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feFlood x={px / 2} y={px / 2} width={1} height={1} floodColor="#000" />
        <feComposite x={0} y={0} width={px} height={px} />
        <feTile result="cells" />
        <feComposite in="SourceGraphic" in2="cells" operator="in" />
        <feMorphology operator="dilate" radius={px / 2} result="grown" />
        {/* crisp cells: a cell is either drawn or empty, never half transparent */}
        <feComponentTransfer in="grown" result="crisp">
          <feFuncA type="discrete" tableValues="0 1" />
        </feComponentTransfer>
        {/* a clean dark outline, one art pixel wide, around every drawn shape */}
        <feMorphology in="crisp" operator="dilate" radius={px} result="fat" />
        <feFlood floodColor={C.ink} />
        <feComposite in2="fat" operator="in" result="edge" />
        <feMerge>
          <feMergeNode in="edge" />
          <feMergeNode in="crisp" />
        </feMerge>
      </filter>
    </defs>
    <g filter={`url(#${id})`}>{children}</g>
  </>
);

/** Frames advance in steps: children see frame floor(f / STEP) * STEP. */
const Stepped: React.FC<{children: React.ReactNode}> = ({children}) => {
  const f = useCurrentFrame();
  return <Freeze frame={Math.floor(f / STEP) * STEP}>{children}</Freeze>;
};

const snap = (v: number) => Math.round(v / PX) * PX;

/** A cloud of blocks. */
const BlockCloud: React.FC<{x: number; y: number; u: number}> = ({x, y, u}) => (
  <g transform={`translate(${snap(x)},${snap(y)})`}>
    <rect x={u} y={0} width={u * 4} height={u} fill={C.white} />
    <rect x={0} y={u} width={u * 7} height={u} fill={C.white} />
    <rect x={u * 2} y={-u} width={u * 2} height={u} fill={C.white} />
    <rect x={0} y={u * 2} width={u * 7} height={u * 0.6} fill={C.skyDayLow} />
  </g>
);

/** The tiled world: banded sky, block clouds, a stepped hill, a ground of grass and soil blocks. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = Math.floor(useCurrentFrame() / STEP) * STEP;
  const ground = short ? 1240 : 904;
  const t = PX * 8; // a tile
  const bands = [C.skyDay, '#7cbcf4', '#90c8f6', C.skyDayLow];
  const bandH = snap(ground / bands.length);
  const hill = Array.from({length: Math.ceil(w / t) + 1}).map((_, i) => Math.round(3 + 2 * Math.sin(i / 2.2) + Math.sin(i / 0.9)));
  return (
    <g shapeRendering="crispEdges">
      {bands.map((c, i) => (
        <rect key={i} x={0} y={i * bandH} width={w} height={bandH + 1} fill={c} />
      ))}
      <rect x={snap(w * 0.78)} y={snap(h * (short ? 0.04 : 0.1))} width={t * 1.5} height={t * 1.5} fill={C.yellow} />
      <rect x={snap(w * 0.78) + PX * 2} y={snap(h * (short ? 0.04 : 0.1)) + PX * 2} width={t * 1.5 - PX * 4} height={t * 1.5 - PX * 4} fill={C.cream} />
      {[0.12, 0.45, 0.7].map((k, i) => (
        <BlockCloud key={i} x={((w * k + f * (0.4 + i * 0.2)) % (w + 200)) - 100} y={h * (short ? 0.18 : 0.12) + i * PX * 7} u={PX * 3} />
      ))}
      {hill.map((n, i) => (
        <rect key={i} x={i * t} y={ground - n * PX * 4} width={t} height={n * PX * 4} fill={C.grassDark} opacity={0.55} />
      ))}
      {Array.from({length: Math.ceil(w / t) + 1}).map((_, i) => (
        <g key={i}>
          <rect x={i * t} y={ground} width={t} height={PX * 2} fill={C.grass} />
          <rect x={i * t} y={ground + PX * 2} width={t} height={PX} fill={C.grassDark} />
          {Array.from({length: Math.ceil((h - ground) / t)}).map((__, j) => (
            <g key={j}>
              <rect x={i * t} y={ground + PX * 3 + j * t} width={t} height={t} fill={(i + j) % 2 ? C.wood : '#9a5e34'} />
              <rect x={i * t + PX * (1 + (random(`d${i}-${j}`) * 5) | 0)} y={ground + PX * 5 + j * t} width={PX} height={PX} fill={C.woodDark} />
              <rect x={i * t} y={ground + PX * 3 + j * t} width={t} height={PX / 2} fill={C.woodDark} opacity={0.5} />
            </g>
          ))}
        </g>
      ))}
    </g>
  );
};

/** Everything drawn in the beat, on the pixel grid and on stepped frames. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({w, h, children}) => (
  <Stepped>
    <Pixelate id="pq-px" w={w} h={h}>
      {children}
    </Pixelate>
  </Stepped>
);

/** A faint pixel-row shading, like a handheld screen. */
export const Overlay: React.FC<Area> = ({w, h}) => (
  <g pointerEvents="none">
    <defs>
      <pattern id="pq-rows" width={PX} height={PX} patternUnits="userSpaceOnUse">
        <rect x={0} y={PX - 1} width={PX} height={1} fill="#000" opacity={0.07} />
        <rect x={PX - 1} y={0} width={1} height={PX} fill="#000" opacity={0.035} />
      </pattern>
    </defs>
    <rect x={0} y={0} width={w} height={h} fill="url(#pq-rows)" />
  </g>
);

/** A red bandana with two tails, over short dark hair. */
const Bandana: HairFC = ({color, seed}) => (
  <g>
    <RPoly pts={[[-92, -20], [-96, -72], [-60, -112], [0, -122], [60, -112], [96, -72], [92, -20], [70, -50], [0, -60], [-70, -50]]} fill={C.hairBrown} seed={seed + 'hair'} amp={1} />
    <RPoly pts={[[-96, -62], [-60, -108], [0, -120], [60, -108], [96, -62], [60, -74], [0, -80], [-60, -74]]} fill={color} seed={seed + 'cloth'} amp={1} />
    <RPoly pts={[[92, -70], [140, -86], [146, -56], [100, -50]]} fill={color} seed={seed + 'tail1'} amp={1} />
    <RPoly pts={[[96, -62], [130, -30], [110, -14], [88, -48]]} fill={color} seed={seed + 'tail2'} amp={1} />
  </g>
);

/** The hero: a red bandana, a blue tunic, brown trousers. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Bandana} hairColor={C.red} shirt={C.blue} pants={C.woodDark} seed="pq" {...p} />
);

/** The project name in block capitals with a hard drop shadow. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <PixelText x={0} y={size * 0.35} text={T.brand.name} u={Math.max(4, Math.round(size / 8))} color={C.yellow} />
);

/** The level card: a dark screen, stars, LEVEL n, the title, all on the pixel grid; a blink to start. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = Math.floor(useCurrentFrame() / STEP) * STEP;
  const inK = f < 6 ? 0 : 1;
  const outK = f > duration - 6 ? 0 : 1;
  const lines = titleLines(title.toUpperCase());
  const blink = Math.floor(f / 12) % 2 === 0;
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: C.ink}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Pixelate id="pq-card" w={1920} h={1080}>
          <rect width={1920} height={1080} fill={C.ink} />
          {Array.from({length: 40}).map((_, i) => (
            <rect key={i} x={snap(random('sx' + i) * 1920)} y={snap(random('sy' + i) * 1080)} width={PX} height={PX} fill={C.white} opacity={(Math.floor(f / 6) + i) % 4 === 0 ? 0.3 : 0.9} />
          ))}
          {first && (
            <g transform="translate(960,240)">
              <Wordmark size={70} />
            </g>
          )}
          <PixelText x={960} y={lines.length > 1 ? 440 : 480} text={`LEVEL ${index}`} u={PX * 2} color={C.yellow} />
          {lines.map((l, i) => (
            <PixelText key={i} x={960} y={(lines.length > 1 ? 600 : 640) + i * 130} text={l} u={Math.max(PX, Math.min(PX * 3, Math.floor(1700 / (l.length * 6) / PX) * PX))} color={C.white} />
          ))}
          {blink && <PixelText x={960} y={900} text="READY" u={PX * 2} color={C.teal} />}
        </Pixelate>
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the world, the hero waving, the name, the line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: f < 6 ? 0 : 1}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={440} y={904} s={1.1} expr="grin" arms="wave" />
          <g transform="translate(1200,420)">
            <Wordmark size={110} />
          </g>
          <PixelText x={1200} y={560} text={line ?? T.brand.endLine} u={PX * 2} color={C.white} />
        </Frame>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** A coin of blocks that spins on stepped frames (an extra prop). */
const Coin: React.FC<{x: number; y: number}> = ({x, y}) => {
  const f = Math.floor(useCurrentFrame() / STEP);
  const wd = [6, 4, 1, 4][f % 4] * PX;
  return <rect x={snap(x - wd / 2)} y={snap(y - PX * 4)} width={wd} height={PX * 8} fill={C.yellow} stroke={C.ink} strokeWidth={PX / 2} />;
};

/**
 * Text in the theme's bitmap font, each font pixel `u` px (a multiple of the grid, so the mosaic keeps
 * it whole), centered on x (anchor "middle") with its baseline at y, with a one-pixel drop shadow.
 */
export const PixelText: React.FC<{x: number; y: number; text: string; u?: number; color?: string; shadow?: string; anchor?: 'start' | 'middle'}> = ({x, y, text, u = PX, color = C.white, shadow = C.ink, anchor = 'middle'}) => {
  const chars = text.toUpperCase().split('');
  const adv = 6 * u;
  const x0 = snap(anchor === 'middle' ? x - (chars.length * adv - u) / 2 : x);
  const y0 = snap(y - 7 * u);
  const cells: React.ReactNode[] = [];
  chars.forEach((ch, i) => {
    const g = GLYPHS[ch];
    if (!g) return;
    g.split('|').forEach((row, r) =>
      row.split('').forEach((c, k) => {
        if (c !== '#') return;
        const px = x0 + i * adv + k * u;
        const py = y0 + r * u;
        cells.push(<rect key={`s${i}-${r}-${k}`} x={px + u} y={py + u} width={u} height={u} fill={shadow} />);
        cells.push(<rect key={`c${i}-${r}-${k}`} x={px} y={py} width={u} height={u} fill={color} />);
      }),
    );
  });
  return <g shapeRendering="crispEdges">{cells}</g>;
};

/** The label under a prop, in the bitmap font. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => (
  <PixelText x={x} y={y} text={text} u={PX} color={C.yellow} />
);

export const props = {Backdrop, Frame, Pixelate, Stepped, Coin, PixelText, Label};
