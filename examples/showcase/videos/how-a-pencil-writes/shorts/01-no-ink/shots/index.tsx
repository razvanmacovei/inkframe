// Vertical Short (1080x1920), drawn natively for the tall frame: the portrait zones of inkframe/portrait
// (the safe area sits off center, wider margin on the right where the player's buttons are).
// Frame 0 already shows the premise: a giant upright pencil and the mascot, no pop-in. Each beat
// adds one lead on the right (a Relay hands over from one to the next), and the last one leaves before
// the end, so the last frame is the frame-0 composition and the replay is seamless.
// It reuses the long video's drawings (../../shots/kit.tsx): the Short is its own cut, not a crop.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C} from 'inkframe/theme';
import {ZP} from 'inkframe/portrait';
import {LiveMascot, Show} from 'inkframe/draw/stage';
import type {MascotKey} from 'inkframe/draw/stage';
import {BoilFreeze, RRect} from 'inkframe/draw/rough';
import {Act, Lead, Relay, Stagger, track} from 'inkframe/motion';
import type {SceneDef, Sh, StageLayerProps} from 'inkframe/types';
import {Callout, Fibres, Pencil, Sheet, inOrder, word} from '../../../shots/kit';

// every position comes from the portrait zones, so the layout follows the theme's zones
// the pencil stands fully inside the opening's focal box (x from 20 % of the frame)
const PENCIL_X = ZP.subject.x0 + ZP.subject.w * 0.3;
const COL_X0 = ZP.subject.x0 + ZP.subject.w * 0.47; // the right column, beside the pencil
const COL_X1 = ZP.subject.x1 - ZP.subject.w * 0.07;
const RIGHT = (COL_X0 + COL_X1) / 2;
const ROW_Y = ZP.diagram.cy; // the row the leads sit on, above the mascot
const MASCOT_S = (ZP.mascot.h - 20) / 450;

/** The opening composition: the upright pencil and the mascot looking up at it. Never pops in. */
const PENCIL_K = (ZP.subject.h - 80) / 520; // the pencil fills the subject zone's height
const TIP_Y = ZP.subject.y1 - 40;

/**
 * The premise pencil. Frame 0 and the last frame: upright and tall (the loop). After the hook it steps
 * back for the diagrams (smaller, tilted, ready to write), tilts further to "write" the trail in the
 * last beat, and stands up again before the end. Its lines do not boil: at this size a boil step reads
 * as a flicker on a phone.
 */
const Premise: React.FC<{b: (i: number, off?: number) => number; d: number}> = ({b, d}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = track([
    [b(1, 0) / fps, 0], [b(1, 0) / fps + 0.45, 1, 'inOut'],
    [b(4, 0) / fps, 1], [b(4, 0) / fps + 0.4, 2, 'inOut'],
    [(d - 34) / fps, 2], [(d - 12) / fps, 0, 'inOut'],
  ])(f / fps);
  const scale = PENCIL_K * (1 - 0.45 * Math.min(1, k) + 0.08 * Math.max(0, k - 1));
  // it leans right, towards the diagrams (never out of the frame on the left); writing leans further
  const rot = k <= 1 ? 6 * k : 6 + 8 * (k - 1);
  // the hook: on "pencil" it hops once (up 0.12 s, down 0.18 s, a small squash on landing)
  const hopAt = word('short', 0, 'pencil') / fps;
  const hop = track([[hopAt - 0.05, 0], [hopAt + 0.07, 1, 'out'], [hopAt + 0.25, 0, 'in']])(f / fps);
  const land = track([[hopAt + 0.25, 0], [hopAt + 0.3, 1, 'out'], [hopAt + 0.45, 0, 'inOut']])(f / fps);
  return (
    // while the diagrams lead it also steps back in tone (the relay's demote), full again to write
    <BoilFreeze>
      <g opacity={1 - 0.65 * Math.min(1, k) + 0.65 * Math.max(0, k - 1)} transform={`translate(${PENCIL_X},${TIP_Y - 90 * hop}) rotate(${rot}) scale(${scale * (1 + 0.06 * land)},${scale * (1 - 0.08 * land)}) translate(${-PENCIL_X},${-TIP_Y})`}>
        <Pencil x={PENCIL_X} y={TIP_Y} rot={-90} len={520} />
      </g>
    </BoilFreeze>
  );
};

/** A pencil dragged across a strip, flakes falling behind it (none on glass). */
const Drag: React.FC<{from: number; back: number; y: number; flakes: number}> = ({from, back, y, flakes}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const x0 = COL_X0;
  const x1 = COL_X1 - 220; // the whole pencil stays inside the content zone
  // two strokes: across, then back again on a later word (each a decisive move, a rest between)
  const there = track([[0, 0], [0.15, 0], [0.6, 1, 'inOut']])((f - from) / fps);
  const again = track([[0, 0], [0.45, 1, 'inOut']])((f - back) / fps);
  const x = x0 + (x1 - x0) * (there - again);
  return (
    <g>
      {Array.from({length: flakes}, (_, i) => {
        const fx = x0 + ((x1 - x0) * (i + 0.5)) / flakes;
        // a flake grows in as the tip moves on past it, never a pop
        const g = Math.max(0, Math.min(1, (Math.max(x, there >= 1 ? x1 : x) - fx) / 80));
        return g > 0 ? <g key={i} transform={`translate(${fx},${y + 16}) scale(${g}) translate(${-fx},${-(y + 16)})`}><Sheet x={fx} y={y + 16} w={40} seed={'sf' + i} /></g> : null;
      })}
      <Pencil x={x} y={y} rot={-25} len={300} />
    </g>
  );
};

/** One sheet of the stack: on "cards" the stack fans out like a deck, each sheet a little further. */
const FanSheet: React.FC<{i: number; x: number; y: number; w: number; at: number}> = ({i, x, y, w, at}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = track([[0, 0], [0.25, 1, 'out']])((f - at - i * 3) / fps);
  return <Sheet x={x + (i - 1.5) * 34 * k} y={y} w={w} seed={'ss' + i} />;
};

const ShortStage: React.FC<StageLayerProps> = ({b, d}) => {
  // The host is a third of the frame: a pose change on its own reads as a jump. Each change rides on
  // the entrance of that beat's lead (the eye is already moving), and the arms hold to the next one.
  const keys: [number, MascotKey][] = [
    [0, {expr: 'curious', look: -0.8}],
    // the opening: the host points up at the pencil on "ink", inside the focal box of the first 3 s
    [word('short', 0, 'ink'), {arms: 'point', expr: 'surprised', jump: true, look: -0.8}],
    [b(1, 2), {arms: 'reach', expr: 'curious', look: -0.4}],
    [b(2, 0), {arms: 'think', expr: 'curious', look: -0.4}],
    // "at a time": it nods it through, hands on hips
    [word('short', 2, 'time'), {arms: 'hips', expr: 'happy', look: -0.4}],
    [word('short', 3, 'glass'), {arms: 'up', expr: 'surprised', jump: true, look: -0.3}],
    // the trail: it turns to point left, at the sheets (not out of the frame)
    [b(4, 2), {arms: 'point', expr: 'happy', flip: true, look: 0.6}],
    // the loop: back to the frame-0 pose as the last lead leaves
    [d - 24, {expr: 'curious', arms: 'down', flip: false, look: -0.8}],
  ];
  const sheetX = RIGHT;
  return (
    <>
      <Act motion={{id: 's-pencil', role: 'prop', reason: 'the premise, then it steps back for the diagrams and leans in to write the trail'}}>
        <Premise b={b} d={d} />
      </Act>
      <LiveMascot x={ZP.mascot.cx + ZP.mascot.w * 0.24} y={ZP.mascot.y1} s={MASCOT_S} keys={inOrder(keys)} motion={{id: 's-hero', role: 'actor', reason: 'the host points at the premise, then reacts to each lead'}} />
      <Relay overlap={0.3} end={d - 24}>
        <Lead id="s-sheets" at={b(1, 2)} x={sheetX} y={ROW_Y} in="fade" role="information" reason="graphite is stacked sheets">
          <Stagger at={b(1, 4)} offset={0.45}>
            {[0, 1, 2, 3].map((i) => (
              <Show key={i} x={sheetX} y={ROW_Y + 80 - i * 50} in="drop" inS={0.3}>
                <FanSheet i={i} x={sheetX} y={ROW_Y + 80 - i * 50} w={(COL_X1 - COL_X0) * 0.6} at={word('short', 1, 'cards')} />
              </Show>
            ))}
          </Stagger>
        </Lead>
        <Lead id="s-scrape" at={b(2, 0)} x={sheetX} y={ROW_Y} in="fade" inS={0.11} role="prop" reason="the fibres scrape the sheets off">
          <Fibres x={COL_X0} y={ROW_Y} w={COL_X1 - COL_X0} h={160} n={10} />
          <Drag from={b(2, 0)} back={word('short', 2, 'sheets')} y={ROW_Y - 20} flakes={6} />
        </Lead>
        <Lead id="s-glass" at={b(3, 2)} x={sheetX} y={ROW_Y} in="rise" role="prop" reason="the wrong tool: glass gives nothing to scrape">
          <RRect x={COL_X0} y={ROW_Y - 40} w={COL_X1 - COL_X0} h={150} r={12} fill={C.skyDay} opacity={0.9} seed="sg" />
          <Drag from={b(3, 6)} back={word('short', 3, 'scrape')} y={ROW_Y - 20} flakes={0} />
        </Lead>
        <Lead id="s-trail" at={b(4, 2)} x={sheetX} y={ROW_Y + 80} in="fade" role="information" reason="the line is torn sheets">
          <Stagger at={b(4, 4)} offset={0.35}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Show key={i} x={COL_X0 + 40 + i * ((COL_X1 - COL_X0 - 80) / 4)} y={ROW_Y + 80} in="drop" inS={0.15}>
                <Sheet x={COL_X0 + 40 + i * ((COL_X1 - COL_X0 - 80) / 4)} y={ROW_Y + 80} w={80} seed={'tr' + i} />
              </Show>
            ))}
          </Stagger>
        </Lead>
      </Relay>
      <Callout text="SHEETS" x={RIGHT} y={ZP.title.cy} to={[RIGHT, ROW_Y - 90]} at={b(1, 6)} out={b(2, 0)} color={C.navy} enter="fade" />
      <Callout text="FIBRES" x={RIGHT} y={ZP.title.cy} to={[RIGHT, ROW_Y + 20]} at={word('short', 2, 'fibres')} out={b(3, 0)} color={C.orange} enter="fade" />
      <Callout text="NO MARK" x={RIGHT} y={ZP.title.cy} to={[RIGHT, ROW_Y - 40]} at={word('short', 3, 'nothing')} out={b(4, 0)} color={C.navy} enter="fade" />
      <Callout text="TORN SHEETS" x={ZP.content.cx + 40} y={ZP.title.cy} to={[RIGHT, ROW_Y + 60]} at={b(4, 4)} out={d - 24} enter="fade" />
    </>
  );
};

const blank: Sh = () => null;

// the engine's windowless day room (bg 'study'): nothing stands behind the pencil on the left
export const short: SceneDef = {bg: 'study', stage: ShortStage, shots: [blank, blank, blank, blank, blank]};

export const SCENES: Record<string, SceneDef> = {short};
