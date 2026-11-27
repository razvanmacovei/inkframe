// Scene "paper": a short camera move with a stated purpose opens on the fibres, the tip scrapes
// flakes off on a track, skates across glass (the mascot is surprised on "glass"), and the hard
// pencil leaves only a few flakes before the check (the mascot points at them). One lead per beat,
// handed over by a Relay; the labels point at what they name.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C} from 'inkframe/theme';
import {Camera} from 'inkframe/draw/motion';
import {SetCam} from 'inkframe/draw/set';
import {LiveMascot, Show} from 'inkframe/draw/stage';
import type {MascotKey} from 'inkframe/draw/stage';
import {Check} from 'inkframe/draw/props';
import {RCircle, RRect} from 'inkframe/draw/rough';
import {Lead, Relay, track} from 'inkframe/motion';
import type {SceneDef, StageLayerProps} from 'inkframe/types';
import {Callout, PaperSet, Pencil, Sheet, blanks, gestureOn, word, inOrder} from './kit';

const GUIDE_X = 310; // on the left in this scene, the tip runs away from the guide

/** A pencil dragged from x0 to x1 along y, decisive start, soft stop; flakes fall behind it. */
const Drag: React.FC<{from: number; x0: number; x1: number; y: number; flakes: number; body?: string; label?: string}> = ({from, x0, x1, y, flakes, body, label}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = track([[0, 0], [0.2, 0], [1.1, 1, 'inOut']])((f - from) / fps);
  const x = x0 + (x1 - x0) * k;
  return (
    <g>
      {Array.from({length: flakes}, (_, i) => {
        const fx = x0 + ((x1 - x0) * (i + 0.5)) / flakes;
        return (x1 > x0 ? x > fx : x < fx) ? <Sheet key={i} x={fx} y={y + 18} w={46} seed={'fl' + i} /> : null;
      })}
      <Pencil x={x} y={y} rot={-35} len={520} body={body} label={label} />
    </g>
  );
};

const PaperStage: React.FC<StageLayerProps> = ({b}) => {
  const keys: [number, MascotKey][] = [
    [0, {expr: 'curious', look: 0.6, flip: true}],
    ...gestureOn(word('paper', 0, 'fibres'), {arms: 'point', expr: 'happy', look: 0.6}),
    ...gestureOn(word('paper', 1, 'scrape'), {arms: 'think', expr: 'curious', look: 0.5}),
    ...gestureOn(word('paper', 2, 'glass'), {arms: 'up', expr: 'surprised', jump: true, look: 0.4}),
    [word('paper', 2, 'nothing'), {arms: 'shrug', expr: 'worried'}],
    ...gestureOn(word('paper', 2, 'slides'), {arms: 'point', expr: 'curious', look: 0.5}),
    ...gestureOn(word('paper', 3, 'less'), {arms: 'point', expr: 'grin', look: 0.6}, {arms: 'hips', expr: 'happy'}),
  ];
  return (
    <SetCam
      keys={[
        [0, {x: 960, y: 540, z: 1}],
        // the scrape: move down to the fibres the tip runs over
        [b(1, 0), {x: 1000, y: 600, z: 1.1}],
        // the glass: back up to the pane and the guide's reaction
        [b(2, 0), {x: 1000, y: 540, z: 1.06}],
        // the hard pencil: settle on its few flakes
        [b(3, 0), {x: 960, y: 600, z: 1.1}],
      ]}
    >
      <Camera from={{z: 1}} to={{x: 940, y: 540, z: 1.05}} d={0} dur={30} purpose="slide along the sheet to the fibres the tip will meet" landsOn="fibres">
        <PaperSet />
      </Camera>
      <LiveMascot x={GUIDE_X} y={1000} s={1.05} enter="rise" at={b(0, 6)} keys={inOrder(keys)} motion={{id: 'guide-paper', role: 'actor', reason: 'the guide reacts to the scrape and to the glass'}} />
      <Relay overlap={0.3}>
        <Lead id="fibres" at={b(0, 2)} x={900} y={420} in="fade" role="information" reason="paper is a field of fibres">
          {/* a ring on the fibres from the start, then the label names them */}
          <RCircle cx={980} cy={760} r={190} ry={130} fill="none" stroke={C.orange} sw={10} seed="ring" />
          <Callout text="FIBRES" x={900} y={360} to={[980, 620]} at={b(0, 6)} color={C.orange} />
        </Lead>
        <Lead id="scrape" at={b(1, 0)} x={800} y={560} in="fade" inS={0.11} role="prop" reason="the fibres file the sheets off">
          <Drag from={b(1, 0)} x0={560} x1={1520} y={560} flakes={9} />
        </Lead>
        <Lead id="glass" at={b(2, 2)} x={800} y={520} in="rise" role="prop" reason="no grip, no mark">
          <RRect x={480} y={480} w={1180} h={160} r={12} fill={C.skyDay} opacity={0.85} seed="glass" />
          <Drag from={b(2, 6)} x0={560} x1={1520} y={500} flakes={0} />
        </Lead>
        <Lead id="hard-tip" at={b(3, 2)} x={800} y={560} in="fade" role="prop" reason="a hard pencil leaves less">
          <Drag from={b(3, 2)} x0={560} x1={1320} y={560} flakes={3} body={C.teal} label="H" />
        </Lead>
      </Relay>
      <Callout text="NO MARK" x={1000} y={330} to={[1040, 470]} at={word('paper', 2, 'slides')} out={b(3, 0)} color={C.navy} />
      <Show x={1520} y={360} at={word('paper', 3, 'less') + 6} in="pop" inS={0.2} out={false}>
        <Check x={1520} y={360} s={1.4} />
      </Show>
    </SetCam>
  );
};

export const PAPER: SceneDef = {stage: PaperStage, shots: blanks(4)};
