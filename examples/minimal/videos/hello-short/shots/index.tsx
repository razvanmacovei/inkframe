// A vertical Short (script.json "format": "short"): 1080x1920, laid out natively for portrait, not a
// crop of 16:9. Every layer stays in the zones of the video's format (FZ from inkframe/format): in a
// Short the portrait zones (ZP), above the caption band and centered on the safe area (wider margin on
// the right, where the player's buttons are), with the diagram stacked above the character. The same
// shots render as a long video too (examples/minimal/videos/hello-wide reuses this file): there FZ is
// the landscape grid and the character stands beside the diagram.
// Each beat has its own background, drawn in its composition for the format (tokens short.backgrounds
// "native"). It loops: frame 0 already shows the premise large and finished (no pop-in), and the last
// beat, back on the first background, cross-fades into the opening with LoopSeam, so the last frame
// equals the first.
import React from 'react';
import {C} from 'inkframe/theme';
import {LoopSeam} from 'inkframe/draw/anim';
import {LiveMascot, Show, Tag, Title} from 'inkframe/draw/stage';
import {Clock} from 'inkframe/draw/props';
import {FZ} from 'inkframe/format';
import {PortraitFit, zoneUnion} from 'inkframe/portrait';
import type {SceneDef, Sh} from 'inkframe/types';

// The character stands on the ground line (FZ.mascot.y1). On the opening it is the subject: as large
// as the space under the title allows. Beside (long) or under (Short) a diagram it fits FZ.mascot, so
// the two never overlap.
const MASCOT_H = 450; // the character's height at scale 1, feet to hair
const HERO_S = Math.min(1.8, (FZ.mascot.y1 - FZ.title.y1 - 40) / MASCOT_H);
const SIDE_S = (FZ.mascot.h - 20) / MASCOT_H;
/** Where the character stands next to a diagram: left in a Short, the mascot column in a long video. */
const SIDE_X = FZ.stacked ? FZ.mascot.x0 + 190 : FZ.mascot.cx;
/** The same, on the right of a Short's frame (variety between beats). */
const SIDE_XR = FZ.stacked ? FZ.safe.cx + 150 : FZ.mascot.cx;
const TAG_W = FZ.diagram.w - 60;
/** Text sizes: a Short is seen on a phone, so its words are larger than in the wide frame. */
const TITLE = FZ.stacked ? 170 : 150;
const TAG = FZ.stacked ? 124 : 96;

/**
 * The opening picture: the premise, settled before frame 0 (`at={-60}`). With `wave` the character
 * waves once the beat runs (frame 0 is unchanged, so the loop seam still lands on it).
 */
const Opening: React.FC<{out?: number | false; wave?: boolean}> = ({out = false, wave = false}) => (
  <>
    <Title text="IT LOOPS" x={FZ.title.cx} y={FZ.title.cy + (FZ.stacked ? 20 : 0)} size={TITLE} color={C.yellow} at={-60} out={out} />
    <LiveMascot
      x={FZ.subject.cx}
      y={FZ.mascot.y1}
      s={HERO_S}
      keys={wave ? [[0, {expr: 'happy', arms: 'down'}], [14, {expr: 'grin', arms: 'wave'}]] : [[0, {expr: 'happy', arms: 'down'}]]}
    />
  </>
);

const Vertical: Sh = ({d}) => <Opening out={d} wave />;

/** This beat has no title: in a Short the clock takes the title band too, so it fills the top of the frame. */
const CLOCK_Z = FZ.stacked ? zoneUnion(FZ.title, FZ.diagram) : FZ.diagram;

const ClockDrops: Sh = () => (
  <>
    <Show x={CLOCK_Z.cx} y={CLOCK_Z.cy} at={8} in="drop">
      <PortraitFit z={CLOCK_Z} w={226} h={226} pad={24} max={FZ.stacked ? 1.8 : 2.2}><Clock s={1} h={9} spin={0.8} /></PortraitFit>
    </Show>
    <LiveMascot x={SIDE_X} y={FZ.mascot.y1} s={SIDE_S} keys={[[0, {expr: 'surprised', arms: 'up', look: 0.4}]]} />
  </>
);

const NotACrop: Sh = () => (
  <>
    <Tag text="NOT A CROP" x={FZ.diagram.cx} y={FZ.diagram.cy} size={TAG} maxW={TAG_W} at={8} />
    <LiveMascot x={SIDE_XR} y={FZ.mascot.y1} s={SIDE_S} keys={[[0, {expr: 'grin', arms: 'hips'}]]} />
  </>
);

const TagSwings: Sh = () => (
  <>
    <Tag text="NO END CARD" x={FZ.diagram.cx} y={FZ.diagram.cy} size={TAG} maxW={TAG_W} at={8} color={C.teal} />
    <LiveMascot x={SIDE_X} y={FZ.mascot.y1} s={SIDE_S} keys={[[0, {expr: 'happy', arms: 'point', look: 0.5}]]} />
  </>
);

const BackToStart: Sh = ({d}) => (
  <LoopSeam d={d} to={<Opening />}>
    <Tag text="AGAIN" x={FZ.title.cx} y={FZ.title.cy} size={TAG} maxW={TAG_W} at={6} out={d - 24} />
    <LiveMascot x={FZ.subject.cx} y={FZ.mascot.y1} s={HERO_S} keys={[[0, {expr: 'surprised', arms: 'up'}], [30, {expr: 'happy', arms: 'down'}]]} />
  </LoopSeam>
);

export const SCENES: Record<string, SceneDef> = {
  short: {
    shots: [
      {bg: 'night', C: Vertical},
      {bg: 'meadow', C: ClockDrops},
      {bg: 'bedroom', C: NotACrop},
      {bg: 'lab', C: TagSwings},
      {bg: 'night', C: BackToStart},
    ],
  },
};
