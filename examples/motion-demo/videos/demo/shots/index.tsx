// The same three beats authored twice.
//   scene "old": the way that reads as chaotic. Every shot is a Title plus Tag build, everything enters
//                on the same frame with the same spring, a camera drifts over the whole beat (dur={d})
//                and one move eases across the whole sentence. No lead, no relay.
//   scene "new": the directing primitives of inkframe/motion. One lead per beat handed over by a Relay
//                (the clock exits under the mascot's entrance, the mascot dims under the reward), a
//                physical action card driven through a track, decisive entrances and exits, a Stagger,
//                connectors that start as their target lands, a recoil 2 frames after the mascot lands,
//                a gesture on the word "reward", no camera move.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {C} from 'inkframe/theme';
import {Camera} from 'inkframe/draw/motion';
import {Move} from 'inkframe/draw/anim';
import {LiveMascot, MascotKey, Note, Show, Tag, Title} from 'inkframe/draw/stage';
import {Arrow, Check, Clock, Heart, Question} from 'inkframe/draw/props';
import {Act, Connector, Lead, Relay, Stagger, actionTrack, atWord, atWordInScene, gestureTimes, squashScale, track} from 'inkframe/motion';
import type {PhaseTimes} from 'inkframe/motion';
import type {SceneDef, Sh, StageLayerProps, Timeline} from 'inkframe/types';
import timeline from '@video/timeline.json';
import {Flattens, LocksTheLoop, Talks} from './example';

const TL = timeline as unknown as Timeline;
const FPS = TL.fps;

// ============================================================ scene "old"
const OldStage: React.FC<StageLayerProps> = ({b}) => (
  <LiveMascot
    x={600}
    motion={{id: 'old-hero', role: 'actor', reason: 'the mascot of the old version'}}
    keys={[
      [b(0, 0), {expr: 'neutral'}],
      [b(1, 0), {expr: 'happy', arms: 'up'}],
      [b(2, 0), {expr: 'grin', arms: 'point'}],
    ]}
  />
);

// the camera drifts across the whole beat: "something moves", for no reason
const Drift: React.FC<{d: number; children: React.ReactNode}> = ({d, children}) => (
  <Camera from={{z: 1}} to={{x: 1000, y: 520, z: 1.12}} dur={d}>{children}</Camera>
);

const OldCue: Sh = ({d}) => (
  <Drift d={d}>
    <Title text="THE CUE" x={1300} />
    <Tag text="STEP ONE" x={1300} at={8} />
    <Show x={1300} y={520} at={8} motion={{id: 'old-clock', role: 'prop', reason: 'the cue'}}><Clock x={1300} y={520} s={1.2} /></Show>
    <Note text="tiny" x={1300} y={720} at={8} />
  </Drift>
);

const OldRoutine: Sh = ({d}) => (
  <Drift d={d}>
    <Title text="THE ROUTINE" x={1300} />
    <Tag text="STEP TWO" x={1300} at={8} />
    <Show x={1300} y={560} at={8} motion={{id: 'old-routine', role: 'information', reason: 'the routine'}}>
      {/* one long ease stretched across the whole sentence */}
      <Move from={[-160, 120]} to={[160, -60]} dur={d}><Question x={1300} y={560} s={1.2} /></Move>
    </Show>
  </Drift>
);

const OldReward: Sh = ({d}) => (
  <Drift d={d}>
    <Title text="THE REWARD" x={1300} />
    <Tag text="STEP THREE" x={1300} at={8} />
    <Show x={1150} y={540} at={8} motion={{id: 'old-reward', role: 'information', reason: 'the reward'}}><Heart x={1150} y={540} s={1.1} /></Show>
    <Show x={1460} y={540} at={8} motion={{id: 'old-check', role: 'information', reason: 'the reward is good'}}><Check x={1460} y={540} s={1.1} /></Show>
    <Show x={1300} y={700} at={8} motion={{id: 'old-arrow', role: 'information', reason: 'the loop'}}><Arrow x1={1180} y1={700} x2={1420} y2={700} /></Show>
  </Drift>
);

// ============================================================ scene "new"
const CLOCK: [number, number] = [520, 560];
const HERO_X = 1010;
const REWARD: [number, number] = [1470, 500];

// beat 0: the action card of script.json, as phases in seconds from the beat start
const PHASES: PhaseTimes = {anticipation: 0.45, contact: 0.95, consequence: 1.1, delayed_response: 1.45, recovery: 2.0};
const drop = track(actionTrack(PHASES));

/** The clock: hangs high, winds up, drops (cubic in) to the floor, squashes on contact, then rests. */
const CueClock: React.FC<{from: number}> = ({from}) => {
  const f = useCurrentFrame();
  const a = drop((f - from) / FPS);
  const top = 250;
  const y = top + (CLOCK[1] - top) * Math.min(1, a);
  const {sx, sy} = squashScale(Math.max(0, a - 1) * 1.5, 0.5);
  const base = y + 130;
  // the ring: a short accent right after contact (0.2 s), then still
  const tc = (f - from) / FPS - PHASES.contact;
  const ring = tc > 0 && tc < 0.2 ? Math.sin(tc * 90) * 6 * (1 - tc / 0.2) : 0;
  return (
    <g transform={`translate(${CLOCK[0]},${base}) scale(${sx},${sy}) translate(${-CLOCK[0]},${-base})`}>
      <Clock x={CLOCK[0]} y={y} s={1.15} rot={ring} />
    </g>
  );
};

const NewStage: React.FC<StageLayerProps> = ({b}) => {
  const {fps} = useVideoConfig();
  const w = (beat: number, word: string) => atWordInScene(TL, 'new', beat, word);
  const heroIn = b(1, 4);
  const heroLands = heroIn + Math.round(0.2 * fps);
  const rewardIn = w(2, 'reward') - 4;
  const rewardLands = rewardIn + Math.round(0.2 * fps);
  const g = gestureTimes(w(2, 'reward') / fps);
  const heroKeys: [number, MascotKey][] = [
    [0, {expr: 'curious', look: -0.6}],
    // the recoil: 2 frames (0.07 s) after it lands, as the clock leaves
    [heroLands + 2, {expr: 'surprised', jump: true, look: -0.6}],
    [w(1, 'routine'), {expr: 'happy', x: HERO_X + 60, look: 0}],
    // the gesture on "reward": starts 0.13 s before the word, rests again after the release
    [Math.round(g.start * fps), {arms: 'point', look: 0.6}],
    [Math.round(g.holdEnd * fps), {arms: 'down', expr: 'grin'}],
  ];
  return (
    <>
      <Relay overlap={0.35}>
        <Lead id="clock" at={b(0, 4)} x={CLOCK[0]} y={CLOCK[1]} in="fade" exit="slideL" inS={0.12} role="prop" reason="the cue: it drops and rings">
          <CueClock from={b(0, 0)} />
        </Lead>
        <Lead id="hero" at={heroIn} x={HERO_X} y={900} in="rise" role="actor" reason="the routine: the mascot answers the cue">
          <LiveMascot x={HERO_X} keys={heroKeys} />
        </Lead>
        <Lead id="reward" at={rewardIn} x={REWARD[0]} y={REWARD[1]} in="pop" demote role="information" reason="the reward lands on its word">
          <Check x={REWARD[0]} y={REWARD[1]} s={1.15} />
        </Lead>
      </Relay>
      {/* the loop closes: two arrows, each starting as the previous one lands */}
      <Act motion={{id: 'link-loop', role: 'information', reason: 'the reward feeds back to the routine'}}>
        <Stagger at={rewardLands} offset={0.25}>
          <Connector from={[HERO_X + 110, 600]} to={[REWARD[0] - 110, REWARD[1] + 20]} seed="l2" />
          <Connector from={[REWARD[0] - 20, REWARD[1] + 110]} to={[HERO_X + 90, 820]} bend={-0.3} seed="l3" />
        </Stagger>
      </Act>
    </>
  );
};

// the shots carry only the small labels, each after its lead has landed
const NewCue: Sh = () => <Note text="cue" x={CLOCK[0]} y={CLOCK[1] + 200} at={atWord(TL, 'new', 0, 'cue')} />;
const NewRoutine: Sh = () => <Note text="routine" x={HERO_X + 60} y={300} at={atWord(TL, 'new', 1, 'routine') + 6} />;
const NewReward: Sh = () => <Tag text="LOOP" x={REWARD[0]} y={REWARD[1] - 190} at={atWord(TL, 'new', 2, 'loop')} color={C.teal} />;

export const SCENES: Record<string, SceneDef> = {
  old: {bg: 'paper', stage: OldStage, shots: [OldCue, OldRoutine, OldReward]},
  new: {bg: 'paper', stage: NewStage, shots: [NewCue, NewRoutine, NewReward]},
  example: {bg: 'paper', shots: [Talks, Flattens, LocksTheLoop]},
};
