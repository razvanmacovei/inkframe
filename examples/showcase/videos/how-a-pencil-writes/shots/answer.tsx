// Scene "answer": back at the desk with the host. The line is redrawn as tiny sheets (the mascot
// points on "trail"), a magnifier shows the sheets inside one letter, the eraser rolls them into
// crumbs (arms up on "lift"), and a pen sets up the next question (the mascot turns, curious, on
// "ink"). One lead per beat, handed over by a Relay; the labels point at what they name.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C, FONT_HAND} from 'inkframe/theme';
import {SetCam} from 'inkframe/draw/set';
import {LiveMascot, Show} from 'inkframe/draw/stage';
import type {MascotKey} from 'inkframe/draw/stage';
import {Magnifier} from 'inkframe/draw/props';
import {RCircle} from 'inkframe/draw/rough';
import {Lead, Relay, Stagger, track} from 'inkframe/motion';
import type {SceneDef, StageLayerProps} from 'inkframe/types';
import {Callout, DeskSet, Eraser, Pen, Sheet, blanks, gestureOn, word, inOrder} from './kit';

const LINE = [420, 510, 600, 690, 780, 870, 960];
const HOST_X = 1720; // the host walks in from the right edge of the desk

/** The eraser rubs across once; the sheets it passes roll up into crumbs. */
const Rub: React.FC<{from: number}> = ({from}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = track([[0, 0], [0.25, 0], [1.0, 1, 'inOut']])((f - from) / fps);
  const x = 360 + 680 * k;
  return (
    <g>
      {LINE.map((lx, i) => (x > lx ? <RCircle key={i} cx={lx} cy={712} r={12} fill={C.pink} seed={'cr' + i} /> : <Sheet key={i} x={lx} y={730} w={70} seed={'ln' + i} />))}
      <Eraser x={x} y={660} />
    </g>
  );
};

const AnswerStage: React.FC<StageLayerProps> = ({b}) => {
  const keys: [number, MascotKey][] = [
    [0, {expr: 'happy', look: -0.5}],
    [b(0, 4), {x: 1320, walk: true}],
    ...gestureOn(word('answer', 0, 'trail'), {arms: 'point', expr: 'happy', look: -0.6}),
    // the eraser: the host steps right up to the rub
    [b(2, 0), {x: 1320, walk: true}],
    ...gestureOn(word('answer', 1, 'write'), {arms: 'point', expr: 'happy', look: -0.6}),
    [word('answer', 1, 'thousands'), {arms: 'up', expr: 'surprised', jump: true, look: -0.5}],
    ...gestureOn(word('answer', 1, 'tiny'), {arms: 'think', expr: 'curious', look: -0.5}),
    ...gestureOn(word('answer', 2, 'lift'), {arms: 'up', expr: 'grin', jump: true, look: -0.4}),
    // the pen: the host backs off and leans in, curious
    [b(3, 0), {x: 1240}],
    ...gestureOn(word('answer', 3, 'ink'), {arms: 'reach', expr: 'curious', look: -0.7}, {arms: 'down', expr: 'curious'}),
    // the tease: a rest after the reach, then a head tilt on "like" (the question stays open)
    [word('answer', 3, 'like'), {arms: 'think', expr: 'curious', tilt: 10, look: -0.7}],
  ];
  return (
    <SetCam
      keys={[
        [0, {x: 960, y: 540, z: 1}],
        // the letter: move in on the word and the magnifier
        [b(1, 0), {x: 900, y: 520, z: 1.12}],
        // the eraser: open up so the rub and the host's joy share the frame
        [b(2, 0), {x: 1000, y: 580, z: 1.06}],
        // the tease: settle on the pen and the curious host
        [b(3, 0), {x: 1080, y: 560, z: 1.1}],
      ]}
    >
      <DeskSet />
      <LiveMascot x={HOST_X} y={900} s={1.1} enter="rise" at={b(0, 4)} keys={inOrder(keys)} motion={{id: 'host-answer', role: 'actor', reason: 'the host walks in, cheers the eraser, turns to the pen'}} />
      <Relay overlap={0.3}>
        <Lead id="trail" at={b(0, 2)} x={690} y={730} in="fade" role="information" reason="the line is a trail of torn sheets">
          <Stagger at={b(0, 6)} offset={0.12}>
            {LINE.map((lx, i) => (
              <Show key={i} x={lx} y={730} in="drop" inS={0.15}><Sheet x={lx} y={730} w={70} seed={'ln' + i} /></Show>
            ))}
          </Stagger>
        </Lead>
        <Lead id="word" at={b(1, 2)} x={680} y={520} in="pop" role="information" reason="one letter holds thousands of sheets">
          <text x={460} y={580} fontFamily={FONT_HAND} fontSize={170} fill={C.greyDark}>grey</text>
          <Magnifier x={820} y={490} s={1.2} />
        </Lead>
        <Lead id="eraser" at={b(2, 0)} x={690} y={690} in="fade" inS={0.11} role="prop" reason="the eraser lifts the sheets off">
          <Rub from={b(2, 0)} />
        </Lead>
        <Lead id="pen" at={b(3, 2)} x={820} y={560} in="swing" hold="the tease holds on the pen to the last frame" role="prop" reason="the next question: ink">
          <Pen x={620} y={600} />
        </Lead>
      </Relay>
      <Callout text="TORN SHEETS" x={560} y={420} to={[620, 700]} at={word('answer', 0, 'trail')} out={b(1, 0)} color={C.navy} />
      <Callout text="THOUSANDS" x={900} y={250} to={[830, 400]} at={word('answer', 1, 'thousands')} out={b(2, 0)} />
      <Callout text="INK?" x={820} y={360} to={[800, 540]} at={word('answer', 3, 'ink')} color={C.navy} />
    </SetCam>
  );
};

export const ANSWER: SceneDef = {stage: AnswerStage, shots: blanks(4)};
