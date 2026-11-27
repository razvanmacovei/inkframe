// Scene "core": inside the tip, with the mascot as the guide on the right. A short camera push with a
// stated purpose opens on the cutaway, the labels point at what they name, the graphite sheets build
// in a Stagger, the top sheet slides off on a track (the mascot shrugs on "weakly"), the mascot leans
// in on "harder", and two pencil grades compare their lines. One lead per beat, handed over by a Relay.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C} from 'inkframe/theme';
import {Draw} from 'inkframe/draw/anim';
import {Camera} from 'inkframe/draw/motion';
import {SetCam} from 'inkframe/draw/set';
import {LiveMascot, Show} from 'inkframe/draw/stage';
import type {MascotKey} from 'inkframe/draw/stage';
import {Lead, Relay, Stagger, track} from 'inkframe/motion';
import {RRect} from 'inkframe/draw/rough';
import type {SceneDef, StageLayerProps} from 'inkframe/types';
import {Callout, Pencil, Sheet, TipSet, blanks, gestureOn, word, inOrder} from './kit';

const STACK_X = 1040;
const STACK_Y = 700;
const STACK = [0, 1, 2, 3, 4];
const GUIDE_X = 330; // the guide stands on the left in this scene, looking right

/** The stack of graphite sheets, built one by one. */
const Stack: React.FC<{at: number; skipTop?: boolean}> = ({at, skipTop}) => (
  <Stagger at={at} offset={0.25}>
    {STACK.filter((i) => !(skipTop && i === STACK.length - 1)).map((i) => (
      <Show key={i} x={STACK_X} y={STACK_Y - i * 44} in="drop" inS={0.2}>
        <Sheet x={STACK_X} y={STACK_Y - i * 44} w={420} seed={'k' + i} />
      </Show>
    ))}
  </Stagger>
);

/** The top sheet: rests, then slides off to the right with a quick start and a slow stop. */
const SlidingSheet: React.FC<{from: number}> = ({from}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = track([[0, 0], [0.4, 0], [0.75, 1, 'out']])((f - from) / fps);
  const y = STACK_Y - (STACK.length - 1) * 44;
  return <Sheet x={STACK_X + 420 * k} y={y + 40 * k} w={420} seed="top" />;
};

const CoreStage: React.FC<StageLayerProps> = ({b}) => {
  const keys: [number, MascotKey][] = [
    [0, {expr: 'curious', look: 0.6, flip: true}],
    ...gestureOn(word('core', 0, 'graphite'), {arms: 'point', expr: 'happy', look: 0.6}),
    ...gestureOn(word('core', 1, 'cards'), {arms: 'reach', expr: 'curious', look: 0.5}),
    ...gestureOn(word('core', 2, 'weakly'), {arms: 'shrug', expr: 'smug', look: 0.3}),
    // pressing harder: the guide steps in and leans on the pencil's end
    [b(3, 0), {x: 460, walk: true}],
    ...gestureOn(word('core', 3, 'harder'), {arms: 'hold', expr: 'worried', look: 0.6}),
    [word('core', 3, 'tear'), {arms: 'up', expr: 'surprised', jump: true}],
    ...gestureOn(word('core', 3, 'darker'), {arms: 'point', expr: 'happy', look: 0.6}),
    [b(4, 0), {x: 330, walk: true}],
    ...gestureOn(word('core', 4, 'paler'), {arms: 'point', expr: 'grin', look: 0.6}, {arms: 'hips'}),
  ];
  return (
    <SetCam
      keys={[
        [0, {x: 960, y: 540, z: 1}],
        // the stack: move in on the sheets as they build
        [b(1, 0), {x: 1000, y: 560, z: 1.1}],
        // the slide: follow the sheet to the right, the guide in frame
        [b(2, 0), {x: 1060, y: 560, z: 1.08}],
        // pressing harder: settle on the pencil and its line
        [b(3, 0), {x: 900, y: 600, z: 1.1}],
        // two grades side by side: open up to see both lines
        [b(4, 0), {x: 960, y: 540, z: 1.02}],
      ]}
    >
      <Camera from={{z: 1}} to={{x: 960, y: 540, z: 1.05}} d={0} dur={24} purpose="enter the tip: the cutaway settles into the frame" landsOn="cutaway">
        <TipSet />
      </Camera>
      <LiveMascot x={GUIDE_X} y={1000} s={1.1} enter="rise" at={b(0, 6)} keys={inOrder(keys)} motion={{id: 'guide-core', role: 'actor', reason: 'the guide points out each part of the core'}} />
      <Relay overlap={0.3}>
        <Lead id="cutaway" at={b(0, 2)} x={960} y={540} in="fade" role="information" reason="what the core is made of">
          {/* the cutaway's frame is on screen at once: the core between the two halves of the wood */}
          <RRect x={160} y={250} w={1600} h={580} r={18} fill="none" stroke={C.navy} sw={10} seed="cut" />
          <Stagger at={word('core', 0, 'graphite')} offset={0.3}>
            <Callout text="GRAPHITE" x={760} y={380} to={[840, 560]} at={word('core', 0, 'graphite')} color={C.navy} />
            <Callout text="CLAY" x={1420} y={560} to={[1112, 770]} at={word('core', 0, 'clay')} color={C.orange} />
          </Stagger>
        </Lead>
        <Lead id="sheets" at={b(1, 2)} x={STACK_X} y={STACK_Y} in="fade" role="information" reason="graphite is stacked sheets">
          <Stack at={b(1, 6)} />
        </Lead>
        <Lead id="slide" at={b(2, 0)} x={STACK_X} y={STACK_Y} in="fade" inS={0.11} role="prop" reason="the weak bond: the top sheet slides off">
          <Stack at={b(2, 0)} skipTop />
          <SlidingSheet from={b(2, 0)} />
        </Lead>
        <Lead id="press" at={b(3, 2)} x={860} y={640} in="pop" role="prop" reason="pressing harder tears off more">
          <Pencil x={900} y={640} rot={-150} />
          <Draw d="M 900 760 C 1040 740, 1160 790, 1340 760" start={word('core', 3, 'harder')} dur={20} stroke={C.ink} sw={26} />
        </Lead>
        <Lead id="grades" at={b(4, 2)} x={860} y={560} in="rise" role="information" reason="clay makes a harder, paler line">
          <Pencil x={800} y={440} rot={-12} label="H" body={C.teal} />
          <Pencil x={800} y={720} rot={-12} label="B" />
          <Draw d="M 640 540 L 1180 520" start={b(4, 12)} dur={16} stroke={C.grey} sw={10} />
          <Draw d="M 640 840 L 1180 820" start={b(4, 18)} dur={16} stroke={C.ink} sw={18} />
        </Lead>
      </Relay>
      <Callout text="WEAK BONDS" x={1420} y={360} to={[1360, 500]} at={word('core', 2, 'weakly')} out={b(3, 0)} />
      <Callout text="DARKER" x={1500} y={520} to={[1340, 745]} at={word('core', 3, 'darker')} out={b(4, 0)} color={C.navy} />
    </SetCam>
  );
};

export const CORE: SceneDef = {stage: CoreStage, shots: blanks(5)};
