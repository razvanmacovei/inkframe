// The reusable drawings of this video (the assets module's kit file): the pencil, the graphite sheets,
// the paper fibres, the eraser, the pen, and the three sets. Everything is drawn in code.
import React from 'react';
import type {Sh, Timeline} from 'inkframe/types';
import {C, FONT_HAND} from 'inkframe/theme';
import {BoilFreeze, RCircle, RLine, RPoly, RRect} from 'inkframe/draw/rough';
import {Book, Clock, Coffee, Leaf, Magnifier} from 'inkframe/draw/props';
import {Show, Tag} from 'inkframe/draw/stage';
import type {MascotKey} from 'inkframe/draw/stage';
import {Connector, atWordInScene, gestureTimes} from 'inkframe/motion';
import timeline from '@video/timeline.json';

export const TL = timeline as unknown as Timeline;
/** The frame of a word on its scene's stage (scene-stage frames, like b()). */
export const word = (scene: string, beat: number, w: number | string): number => atWordInScene(TL, scene, beat, w);

/** Mascot keys for a gesture on a word: the pose starts just before the word, holds, then rests. */
export const gestureOn = (frame: number, pose: MascotKey, rest: MascotKey = {arms: 'down'}): [number, MascotKey][] => {
  const g = gestureTimes(frame / TL.fps);
  return [[Math.max(0, Math.round(g.start * TL.fps)), pose], [Math.round(g.end * TL.fps), rest]];
};

/** Mascot keys in frame order (LiveMascot folds them in array order and stops at the first one ahead). */
export const inOrder = (keys: [number, MascotKey][]): [number, MascotKey][] => [...keys].sort((a, b) => a[0] - b[0]);

/** A label that names an object: a pill at (x, y) and an arrow that lands on the object at `to`.
 *  Pill text is 72 px, readable at phone size; the arrow grows in after the pill. */
export const Callout: React.FC<{text: string; x: number; y: number; to: [number, number]; at: number; out?: number; color?: string; enter?: 'rise' | 'fade'}> = ({
  text, x, y, to, at, out, color = C.red, enter = 'rise',
}) => {
  const below = to[1] > y;
  return (
    <>
      <Show x={to[0]} y={to[1]} at={at + 8} out={out} in="fade" inS={0.2}>
        <Connector from={[x, y + (below ? 56 : -56)]} to={to} at={at + 8} seed={'co' + text} />
      </Show>
      <Tag text={text} x={x} y={y} size={72} color={color} at={at} out={out} in={enter} />
    </>
  );
};

/** A pencil lying at `rot` degrees; (x, y) is the point of the tip; `len` its length. */
export const Pencil: React.FC<{x: number; y: number; rot?: number; len?: number; body?: string; label?: string}> = ({
  x, y, rot = 0, len = 620, body = C.yellow, label,
}) => (
  <g transform={`translate(${x},${y}) rotate(${rot})`}>
    {/* tip: graphite, then the sharpened wood cone, then the body and the eraser end */}
    <RPoly pts={[[0, 0], [70, -20], [70, 20]]} fill={C.greyDark} seed="pt" />
    <RPoly pts={[[70, -20], [150, -46], [150, 46], [70, 20]]} fill={C.wood} seed="pw" />
    <RRect x={150} y={-46} w={len - 230} h={92} r={6} fill={body} seed="pb" />
    <RLine x1={160} y1={-14} x2={len - 90} y2={-14} sw={4} stroke={C.mustard} seed="pl" />
    <RRect x={len - 80} y={-48} w={36} h={96} fill={C.grey} seed="pf" />
    <RRect x={len - 44} y={-44} w={60} h={88} r={18} fill={C.pink} seed="pe" />
    {label && (
      <text x={len / 2} y={14} textAnchor="middle" fontFamily={FONT_HAND} fontSize={44} fill={C.ink}>{label}</text>
    )}
  </g>
);

/** One graphite sheet: a flat, slightly tilted slab. */
export const Sheet: React.FC<{x: number; y: number; w?: number; seed?: string; tone?: string}> = ({x, y, w = 260, seed = 's', tone = C.greyDark}) => (
  <RPoly pts={[[x - w / 2, y], [x - w / 2 + 40, y - 26], [x + w / 2 + 40, y - 26], [x + w / 2, y]]} fill={tone} sw={6} seed={seed} />
);

/** Crossing paper fibres in a box. */
export const Fibres: React.FC<{x: number; y: number; w: number; h: number; n?: number}> = ({x, y, w, h, n = 14}) => (
  <g>
    <RRect x={x} y={y} w={w} h={h} r={10} fill={C.cream} seed="fbox" />
    {Array.from({length: n}, (_, i) => {
      const t = (i + 0.5) / n;
      const y1 = y + h * ((i * 37) % 100) / 100;
      const y2 = y + h * ((i * 61 + 30) % 100) / 100;
      return <RLine key={i} x1={x + 10} y1={y1} x2={x + w - 10} y2={y2 * (1 - t * 0.1) + y * t * 0.1} sw={5} stroke={C.wood} seed={'f' + i} />;
    })}
  </g>
);

export const Eraser: React.FC<{x: number; y: number; rot?: number}> = ({x, y, rot = -8}) => (
  <g transform={`translate(${x},${y}) rotate(${rot})`}>
    <RRect x={-110} y={-50} w={220} h={100} r={20} fill={C.pink} seed="er" />
    <RRect x={-110} y={-50} w={80} h={100} r={14} fill={C.blue} seed="es" />
  </g>
);

export const Pen: React.FC<{x: number; y: number; rot?: number}> = ({x, y, rot = -20}) => (
  <g transform={`translate(${x},${y}) rotate(${rot})`}>
    <RPoly pts={[[0, 0], [60, -16], [60, 16]]} fill={C.grey} seed="pn" />
    <RRect x={60} y={-30} w={420} h={60} r={20} fill={C.navy} seed="pb2" />
    <RRect x={340} y={-40} w={26} h={80} r={6} fill={C.grey} seed="pc" />
  </g>
);

// ------------------------------------------------------------------ sets
/** A desk by a window: wall, window, desk, floor; a mug, a book, a plant and a clock. */
export const DeskSet: React.FC = () => (
  // the set's lines do not boil: a busy set must not flicker behind the action
  <BoilFreeze>
  <g>
    <rect x={-200} y={-100} width={2320} height={1300} fill={C.wallDay} />
    <RRect x={1180} y={110} w={420} h={330} r={8} fill={C.skyDay} seed="win" />
    <RLine x1={1390} y1={110} x2={1390} y2={440} seed="wx" />
    <RLine x1={1180} y1={275} x2={1600} y2={275} seed="wy" />
    <rect x={-200} y={930} width={2320} height={300} fill={C.woodDark} />
    <RRect x={-60} y={760} w={2040} h={60} r={8} fill={C.wood} seed="desk" />
    <RRect x={40} y={820} w={50} h={160} fill={C.woodDark} seed="dl" />
    <RRect x={1830} y={820} w={50} h={160} fill={C.woodDark} seed="dr" />
    <Coffee x={1660} y={690} s={0.8} />
    <Book x={150} y={715} s={0.8} />
    <Leaf x={1810} y={640} s={0.9} />
    <Clock x={430} y={260} s={0.7} />
  </g>
  </BoilFreeze>
);

/** Inside the pencil tip: the wood casing above and below, the graphite core between, a magnifier ring. */
export const TipSet: React.FC = () => (
  // the set's lines do not boil: a busy set must not flicker behind the action
  <BoilFreeze>
  <g>
    <rect x={-200} y={-100} width={2320} height={1300} fill={C.wood} />
    <rect x={-200} y={240} width={2320} height={600} fill={C.grey} />
    <RLine x1={-200} y1={240} x2={2120} y2={240} sw={8} seed="tw1" />
    <RLine x1={-200} y1={840} x2={2120} y2={840} sw={8} seed="tw2" />
    {[90, 150, 940, 1000].map((y, i) => <RLine key={y} x1={-200} y1={y} x2={2120} y2={y + 20} sw={4} stroke={C.woodDark} seed={'grain' + i} />)}
    {Array.from({length: 6}, (_, i) => <RCircle key={i} cx={200 + i * 300} cy={300 + (i % 2) * 480} r={14} fill={C.cream} seed={'clay' + i} />)}
    <Magnifier x={1580} y={280} s={0.6} />
  </g>
  </BoilFreeze>
);

/** A close look at paper: the fibre field, a pencil shadow, scale marks and a dust speck. */
export const PaperSet: React.FC = () => (
  // the set's lines do not boil: a busy set must not flicker behind the action
  <BoilFreeze>
  <g>
    <rect x={-200} y={-100} width={2320} height={1300} fill={C.cream} />
    <Fibres x={60} y={560} w={1800} h={420} n={22} />
    <RRect x={60} y={1000} w={1800} h={30} fill={C.woodDark} seed="ps" />
    {[200, 600, 1000, 1400].map((x, i) => <RLine key={x} x1={x} y1={1040} x2={x} y2={1070} sw={5} seed={'tick' + i} />)}
    <RCircle cx={1700} cy={180} r={20} fill={C.grey} seed="dust" />
  </g>
  </BoilFreeze>
);

/** Shots that draw nothing of their own: in this video every beat's drawing lives on the scene stage,
 *  inside the camera that moves through the set. */
export const blanks = (n: number): Sh[] => Array.from({length: n}, () => (() => null) as Sh);
