// Scene "mark": the hook, at the desk. One lead per beat, handed over by a Relay: the pencil drops (a
// physical action card driven through a track, squash on contact) and the mascot recoils as it lands,
// then points at the grey line on "line" (a gesture on its word), then the torn layers peel off in a
// Stagger with arrows down to the line. The camera pushes in gently, each move with a reason.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C} from 'inkframe/theme';
import {Draw} from 'inkframe/draw/anim';
import {SetCam} from 'inkframe/draw/set';
import {LiveMascot, Show} from 'inkframe/draw/stage';
import type {MascotKey} from 'inkframe/draw/stage';
import {Question} from 'inkframe/draw/props';
import {Act, Connector, Lead, Relay, Stagger, actionTrack, squashScale, track} from 'inkframe/motion';
import type {PhaseTimes} from 'inkframe/motion';
import type {SceneDef, StageLayerProps} from 'inkframe/types';
import {Callout, DeskSet, Pencil, Sheet, TL, blanks, gestureOn, word, inOrder} from './kit';

// the whole pencil (tip to eraser, 1110 to 410) lies inside the opening's focal box (x 20 % to 80 %)
const TIP: [number, number] = [1110, 700];
const HERO_X = 1340; // inside the opening's focal box: its recoil is part of the hook
// beat 0: the action card of script.json, in seconds from the beat start
// the landing falls in the lead-in (0.6 s), before the first word, so its sound (cue at -0.28 s) sits in a pause
const PHASES: PhaseTimes = {anticipation: 0.06, contact: 0.32, consequence: 0.42, delayed_response: 0.75, recovery: 1.2};
const drop = track(actionTrack(PHASES));

/** The pencil hangs high, winds up, drops onto the desk and squashes on contact. From `wear` on it
 *  wears down to a stub, tip fixed (writing tears it away: the answer of the scene in one picture). */
const DroppingPencil: React.FC<{from: number; wear: number}> = ({from, wear}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const a = drop((f - from) / fps);
  const len = 700 - 400 * track([[0, 0], [0.45, 1, 'inOut']])((f - wear) / fps);
  const y = 200 + (TIP[1] - 200) * Math.min(1, a);
  const {sx, sy} = squashScale(Math.max(0, a - 1) * 1.5, 0.5);
  const base = y + 46;
  return (
    <g transform={`translate(${TIP[0]},${base}) scale(${sx},${sy}) translate(${-TIP[0]},${-base})`}>
      <Pencil x={TIP[0]} y={y} rot={180} len={len} />
    </g>
  );
};

/** An arrow that fades in as it grows, so its first frames are not a jump. */
const Arrow: React.FC<{at?: number; from: [number, number]; to: [number, number]; bend?: number; seed: string}> = ({at = 0, from, to, bend, seed}) => (
  <Show x={to[0]} y={to[1]} at={at} in="fade" inS={0.3}>
    <Connector from={from} to={to} at={at} growS={0.45} bend={bend} seed={seed} />
  </Show>
);

const MarkStage: React.FC<StageLayerProps> = ({b, d}) => {
  const {fps} = useVideoConfig();
  // the opening holds the camera still for its first 3.5 s: the change belongs to the pencil and the host
  const firstMove = Math.max(b(1, 0), Math.round(3.5 * fps));
  // the scene's last frame (its Sequence ends where the next scene starts): the exits stagger before it
  const end = Math.round(TL.scenes[1].start * fps);
  const contact = b(0, 0) + Math.round(PHASES.contact * fps);
  const keys: [number, MascotKey][] = [
    [0, {expr: 'happy', look: -0.6}],
    // the recoil: 2 frames after the pencil lands
    [contact + 2, {expr: 'surprised', jump: true, arms: 'up', look: -0.7}],
    [contact + 24, {arms: 'down'}],
    ...gestureOn(word('mark', 1, 'line'), {arms: 'point', expr: 'curious', look: -0.7}),
    // the layers: the host walks over to point across at them
    [b(2, 0), {x: 1330, walk: true, expr: 'curious', arms: 'think', look: -0.5}],
    ...gestureOn(word('mark', 2, 'layer'), {arms: 'point', expr: 'happy', look: -0.6}, {arms: 'hips'}),
  ];
  return (
    <SetCam
      keys={[
        [0, {x: 960, y: 540, z: 1}],
        // the question: frame the line and the host pointing at it
        [firstMove, {x: 1100, y: 600, z: 1.12}],
        // the layers: open up again so the tip, the layers and the line are all in view
        [b(2, 0), {x: 1060, y: 520, z: 1.08}],
      ]}
    >
      <DeskSet />
      {/* the grey line stays on the desk from the moment it is drawn */}
      <Draw d="M 1140 735 C 1210 715, 1290 755, 1430 730" start={b(1, 4)} dur={14} stroke={C.greyDark} sw={14} />
      {/* the pencil and the host stay at full strength all scene: the pencil enters by its drop (the
          action card), the host is on stage from frame 0 and walks over in the last beat */}
      {/* each layer leaves at its own moment before the scene ends (no shared pulse under the card) */}
      <Show x={TIP[0]} y={TIP[1]} at={-60} out={end - 14} in="fade" exit="fade">
        <Act motion={{id: 'pencil', role: 'prop', reason: 'the subject arrives: it drops, lands, then wears down to a stub'}}>
          <DroppingPencil from={b(0, 0)} wear={b(1, 2)} />
        </Act>
      </Show>
      <LiveMascot x={HERO_X} y={900} keys={inOrder(keys)} exitAt={end - 34} motion={{id: 'hero', role: 'actor', reason: 'the host recoils, then asks where the line comes from'}} />
      <Relay overlap={0.35} end={end - 24}>
        <Lead id="layers" at={b(2, 4)} x={TIP[0]} y={480} in="rise" inS={0.2} hold="the three layers stay while the arrows land on the line" role="information" reason="the layers that make the line">
          <Stagger at={b(2, 4)} offset={0.25}>
            <Show x={TIP[0] - 80} y={560} in="rise"><Sheet x={TIP[0] - 80} y={560} seed="m1" /></Show>
            <Show x={TIP[0] - 80} y={480} in="rise"><Sheet x={TIP[0] - 80} y={480} seed="m2" /></Show>
            <Show x={TIP[0] - 80} y={400} in="rise"><Sheet x={TIP[0] - 80} y={400} seed="m3" /></Show>
          </Stagger>
        </Lead>
      </Relay>
      <Callout text="NO INK" x={700} y={420} to={[780, 650]} at={contact + 12} out={b(1, 0)} />
      <Show x={1310} y={480} at={b(1, 6)} out={b(2, 0)} in="pop" inS={0.2} motion={{id: 'question', role: 'information', reason: 'where does the line come from'}}>
        <Question x={1310} y={480} s={1.3} />
      </Show>
      {/* each torn layer gets an arrow down to the line, one after the other */}
      <Stagger at={b(2, 22)} offset={0.25}>
        <Arrow from={[TIP[0] + 90, 560]} to={[1210, 722]} seed="c1" />
        <Arrow from={[TIP[0] + 90, 480]} to={[1310, 728]} bend={0.2} seed="c2" />
        <Arrow from={[TIP[0] + 90, 400]} to={[1410, 722]} bend={0.3} seed="c3" />
      </Stagger>
      <Callout text="TORN LAYERS" x={640} y={300} to={[TIP[0] - 200, 410]} at={b(2, 10)} color={C.navy} />
    </SetCam>
  );
};

export const MARK: SceneDef = {stage: MarkStage, shots: blanks(3)};
