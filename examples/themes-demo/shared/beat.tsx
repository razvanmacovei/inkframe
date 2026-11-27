// The one beat of the themes demo, shared by the 16:9 video (videos/beat) and the 9:16 one
// (videos/beat-short). The same content renders under every theme: the theme decides the look
// (palette, line, mascot, captions) through the engine, and, when it exports them in `props`, the
// set around the beat (an overlay, if the theme has one, is the engine's Overlay slot):
//
//   props.Backdrop  {w, h, short}            the background, drawn first (default: the paper background)
//   props.Frame     {w, h, short, children}  wraps the drawn content (filters, frame stepping)
//   props.Bulb      the demo prop in the theme's own drawing (default: Bulb below)
//   props.Label     {x, y, size, text}       the theme's lettering for the label under the prop
//
// The motion personality comes from the theme tokens: `look.mascotEnter`, `look.propEnter`,
// `look.propInS` (a decisive entrance in seconds, or null for the spring preset) and the engine's
// enterExit and timing blocks.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C, FONT_HAND} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import {Background} from 'inkframe/draw/backgrounds';
import {RCircle, RCurve, RLine, RRect} from 'inkframe/draw/rough';
import {LiveMascot, Show, Z, type Enter} from 'inkframe/draw/stage';
import {ZP} from 'inkframe/portrait';
import {themeProps} from 'inkframe/slots';
import type {SceneDef, Sh} from 'inkframe/types';

type Look = {mascotEnter?: Enter | 'walkL' | 'walkR' | 'none'; mascotAt?: number; scale?: number; propEnter?: Enter; propInS?: number | null; label?: string};
const LOOK: Look = (T as unknown as {look?: Look}).look ?? {};

type Area = {w: number; h: number; short: boolean};
const Pass: React.FC<Area & {children: React.ReactNode}> = ({children}) => <>{children}</>;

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

/** The light bulb: drawn with the engine's rough primitives, so it takes the theme's palette and line. */
export const Bulb: React.FC<{x: number; y: number; s?: number; on: number; at?: number}> = ({x, y, s = 1, on}) => {
  const f = useCurrentFrame();
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      {on > 0 &&
        Array.from({length: 8}).map((_, i) => {
          const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
          const r0 = 98 + 4 * Math.sin(f / 5 + i);
          const r1 = r0 + 44 * on;
          return <RLine key={i} x1={Math.cos(a) * r0} y1={Math.sin(a) * r0 - 20} x2={Math.cos(a) * r1} y2={Math.sin(a) * r1 - 20} stroke={C.orange} sw={8} seed={'ray' + i} />;
        })}
      <RCircle cx={0} cy={-20} r={78} fill={on > 0.5 ? C.yellow : C.cream} seed="bulb" />
      <RCurve pts={coilPts()} stroke={on > 0.5 ? C.orange : C.greyDark} sw={5} seed="fil" amp={0.6} />
      <RRect x={-36} y={50} w={72} h={22} fill={C.grey} seed="cap1" />
      <RRect x={-32} y={72} w={64} h={20} fill={C.greyDark} seed="cap2" />
      <RRect x={-18} y={92} w={36} h={14} fill={C.ink} seed="cap3" />
    </g>
  );
};

const Beat: Sh = () => {
  const f = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const short = height > width;
  const area: Area = {w: width, h: height, short};
  const P = themeProps();
  const Frame = (P.Frame ?? Pass) as React.FC<Area & {children: React.ReactNode}>;
  const Backdrop = P.Backdrop as React.FC<Area> | undefined;
  const BulbFC = (P.Bulb ?? Bulb) as typeof Bulb;
  const Label = P.Label as React.FC<{x: number; y: number; size: number; text: string}> | undefined;

  // 16:9: the mascot on the left, the bulb in the diagram zone, the label under it.
  // 9:16: the mascot low on the left, the bulb above it to the right, the label in the title zone.
  // look.scale < 1 makes the figures small in a wide set (a cinematic framing).
  const k = LOOK.scale ?? 1;
  const mascot = short ? {x: ZP.safe.x0 + 200 + (1 - k) * 160, y: ZP.mascot.y1, s: 1.35 * k} : {x: Z.mascot.cx + (1 - k) * 260, y: Z.mascot.y1, s: 1.3 * k};
  const prop = short ? {x: ZP.safe.cx + 110, y: 650 + (1 - k) * 260, s: 1.7 * k} : {x: Z.diagram.cx - (1 - k) * 200, y: Z.diagram.cy - 20 + (1 - k) * 160, s: 1.7 * k};
  const labelAt = short ? {x: ZP.title.cx, y: ZP.title.cy + 30} : {x: prop.x, y: prop.y + 185 * prop.s};
  const propAt = 48;
  const lightAt = 72;
  const on = Math.max(0, Math.min(1, (f - lightAt) / 8));
  const inS = LOOK.propInS ?? undefined;

  return (
    <>
      {Backdrop ? <Backdrop {...area} /> : <Background name="paper" portrait={short} />}
      <Frame {...area}>
        <LiveMascot
          x={mascot.x}
          y={mascot.y}
          s={mascot.s}
          enter={LOOK.mascotEnter ?? 'walkL'}
          motion={{id: 'mascot', role: 'actor', reason: 'enters, then reacts when the bulb lights'}}
          at={LOOK.mascotAt ?? 4}
          keys={[
            [0, {expr: 'happy', arms: 'down'}],
            [propAt + 6, {expr: 'curious', look: 0.7}],
            [lightAt + 2, {expr: 'surprised', arms: 'up', look: 0.7}],
            [lightAt + 26, {expr: 'grin', arms: 'point', look: 0.6}],
          ]}
        />
        <Show x={prop.x} y={prop.y} at={propAt} in={LOOK.propEnter ?? 'drop'} inS={inS} out={false} motion={{id: 'bulb', role: 'prop', reason: 'arrives, then lights up'}}>
          <BulbFC x={prop.x} y={prop.y} s={prop.s} on={on} at={propAt} />
        </Show>
        <Show x={labelAt.x} y={labelAt.y - 20} at={lightAt + 14} in="rise" out={false} motion={{id: 'label', role: 'information', reason: 'names the idea once it lights'}}>
          {Label ? (
            <Label x={labelAt.x} y={labelAt.y} size={short ? 76 : 70} text={LOOK.label ?? 'one small spark'} />
          ) : (
            <text x={labelAt.x} y={labelAt.y} textAnchor="middle" fontFamily={FONT_HAND} fontSize={short ? 76 : 70} fill={C.ink}>
              {LOOK.label ?? 'one small spark'}
            </text>
          )}
        </Show>
      </Frame>
    </>
  );
};

export const SCENES: Record<string, SceneDef> = {spark: {shots: [Beat]}};
