// Scene "example": the primitives that the old and new scenes do not show, and the worked beat of
// src/motion/README.md as a rendered shot (LocksTheLoop, quoted there as is).
//   beat 0  a talking mascot: mouth from voice levels (wordLevels stands in for speech-levels.json in
//           this silent demo), a mood, the natural blink, a Gesture on "explains" with a head dip, a
//           Jolt with a delayed tail and a reaction dip on "idea", and the arms on fixed bones (ik).
//   beat 1  the Flatten gag: a book falls (its action card as a track) on a gremlin, which flattens
//           (entry, extreme, recovery); the book squashes on contact and holds the squash (tailDelay).
//   beat 2  LocksTheLoop.
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {Squash, Jolt} from 'inkframe/draw/motion';
import {Show} from 'inkframe/draw/stage';
import {Book, Check, Gremlin} from 'inkframe/draw/props';
import {Mascot} from '@theme';
import {
  Connector, Flatten, Gesture, Lead, Relay, Stagger, actionTrack, atWord, beatStartFrame, flattenScale, headDip, squashScale, track, wordLevels,
} from 'inkframe/motion';
import type {PhaseTimes} from 'inkframe/motion';
import type {Sh, Timeline} from 'inkframe/types';
import timeline from '@video/timeline.json';

const TL = timeline as unknown as Timeline;

// ------------------------------------------------------------ beat 0: a talking mascot
export const Talks: Sh = ({d}) => {
  const f = useCurrentFrame();
  const beat = TL.scenes[2].beats[0];
  const from = beatStartFrame(TL, 'example', 0);
  const levels = wordLevels(beat.words, TL.fps, from, d + 30);
  const explains = atWord(TL, 'example', 0, 'explains');
  const idea = atWord(TL, 'example', 0, 'idea');
  const X = 820;
  return (
    <Show x={X} y={900} at={2} in="rise" inS={0.2} motion={{id: 'talker', role: 'actor', reason: 'it explains: a point on "explains", a jolt on "idea"'}}>
      <Jolt x={X} y={760} d={idea + 4} dur={12} amp={0.06} tailDelay={4}>
        <Gesture
          at={explains}
          pose="point"
          render={(arms) => (
            <Mascot x={X} y={900} s={1.25} mood="curious" speechLevels={levels} ik tilt={headDip(f, [explains], [idea + 4])} {...arms} />
          )}
        />
      </Jolt>
    </Show>
  );
};

// ------------------------------------------------------------ beat 1: the Flatten gag
const GAG: PhaseTimes = {anticipation: 0.85, contact: 1.25, consequence: 1.4, delayed_response: 1.75, recovery: 2.2};
const fall = track(actionTrack(GAG, {consequence: 1, delayed_response: 1}));
const GX = 1380;
const BASE = 890; // the gremlin's feet
const GS = 1.4; // the gremlin's scale
const TOP = BASE - 95 * GS - 150 * GS; // the top of its horns at rest

const FallingBook: React.FC = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const contact = Math.round(GAG.contact * fps);
  const a = fall(f / fps);
  const rest = TOP - 55; // the book's center when it rests between the horns
  // before contact the book falls on the card's track; after it, it rides the gremlin's flattened top
  const {sy} = flattenScale(f - contact, {entry: 4, extreme: 10, recovery: 9});
  const y = f < contact ? 120 + (rest - 120) * Math.min(1, a) : BASE - (BASE - rest) * sy;
  return (
    <Squash x={GX} y={y + 70} d={contact} dur={10} amp={0.12} tailDelay={4}>
      <Book x={GX} y={y} s={0.7} rot={-4} />
    </Squash>
  );
};

export const Flattens: Sh = ({d}) => {
  const {fps} = useVideoConfig();
  const contact = Math.round(GAG.contact * fps);
  return (
    <>
      <Show x={GX} y={BASE} at={2} in="grow" inS={0.22} motion={{id: 'gremlin', role: 'actor', reason: 'it takes the hit: flattens, then pops back'}}>
        <Flatten x={GX} y={BASE} at={contact} phases={{entry: 4, extreme: 10, recovery: 9}}>
          <Gremlin x={GX} y={BASE - 95 * GS} s={GS} />
        </Flatten>
      </Show>
      {/* the book leaves first, on its own tail: the exits do not share one pulse */}
      <Show x={GX} y={300} at={Math.round(GAG.anticipation * fps) - 6} out={d - 8} outS={0.3} in="fade" exit="up" inS={0.15} motion={{id: 'book', role: 'prop', reason: 'the weight that falls'}}>
        <FallingBook />
      </Show>
    </>
  );
};

// ------------------------------------------------------------ beat 2: the worked beat of src/motion/README.md
const PHASES = {anticipation: 0.55, contact: 0.85, consequence: 0.95, delayed_response: 1.25, recovery: 1.7};
const drop = track(actionTrack(PHASES)); // the action card, as a track

const Reward: React.FC = () => {
  const f = useCurrentFrame();
  const a = drop(f / 30); // 0 rest, -0.12 windup, 1 contact, 1.08 overshoot
  const y = 260 + (500 - 260) * Math.min(1, a);
  const {sx, sy} = squashScale(Math.max(0, a - 1) * 1.5, 0.5); // capped at 0.18, pivot on the contact point
  return (
    <g transform={`translate(1470,${y + 80}) scale(${sx},${sy}) translate(-1470,${-y - 80})`}>
      <Check x={1470} y={y} />
    </g>
  );
};

export const LocksTheLoop: Sh = () => {
  const {fps} = useVideoConfig();
  const word = atWord(TL, 'example', 2, 'reward'); // the frame of the word in this shot
  const lands = Math.round(PHASES.contact * fps);
  return (
    <>
      <Relay overlap={0.35}>
        <Lead id="guide" at={0} x={1000} y={900} in="rise" role="actor" reason="the routine">
          {/* points on "reward", rests otherwise */}
          <Gesture at={word} pose="point" char={{x: 1000, y: 900}} />
        </Lead>
        <Lead id="prize" at={word - 4} x={1470} y={500} demote role="information" reason="the reward lands on its word">
          <Reward />
        </Lead>
      </Relay>
      {/* each arrow starts as its target lands, 0.25 s apart: no shared pulse */}
      <Stagger at={lands} offset={0.25}>
        <Connector from={[1110, 600]} to={[1360, 520]} seed="a1" />
        <Connector from={[1430, 610]} to={[1060, 800]} bend={-0.25} seed="a2" />
      </Stagger>
    </>
  );
};
