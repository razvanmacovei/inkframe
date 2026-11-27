// The shots of the minimal example: one SceneDef per scene id of script.json, one shot per beat.
// The mascot lives on the scene `stage`, so it is never cut between beats; every other element is a
// Show (or a Title / Tag / Note, which are Shows), so it enters with motion and leaves at the end of
// its beat. Everything sits in a zone of the layout grid (Z).
import React from 'react';
import {C} from 'inkframe/theme';
import {LiveMascot, Note, Show, Tag, Title, Z, beatKeys} from 'inkframe/draw/stage';
import {Arrow, Check, Clock, Heart, Question} from 'inkframe/draw/props';
import type {SceneDef, Sh, StageLayerProps} from 'inkframe/types';

// ------------------------------------------------------------ scene "intro"
const IntroStage: React.FC<StageLayerProps> = ({b}) => (
  <LiveMascot
    enter="walkL"
    keys={beatKeys(b, [
      [0, 0, {expr: 'happy'}],
      [1, 6, {expr: 'grin', arms: 'wave'}],
      [2, 6, {expr: 'curious', arms: 'point', look: 0.6}],
    ])}
  />
);

const DrawnInCode: Sh = () => (
  <>
    <Title text="DRAWN IN CODE" color={C.yellow} />
    <Tag text="EVERY FRAME" at={20} />
  </>
);

const Hello: Sh = () => <Note text="hello" x={Z.diagram.x0 + 60} y={Z.mascot.y0 + 120} size={96} at={10} anchor="start" rot={-4} />;

const PopAndLeave: Sh = () => (
  <>
    <Show x={1100} y={560} at={8} in="drop"><Question x={1100} y={560} s={1.3} /></Show>
    <Show x={1560} y={560} at={22} in="pop"><Heart x={1560} y={560} s={1.2} /></Show>
    <Show x={1330} y={540} at={36} in="fade"><Arrow x1={1210} y1={540} x2={1440} y2={540} /></Show>
  </>
);

// ------------------------------------------------------------ scene "how"
const HowStage: React.FC<StageLayerProps> = ({b}) => (
  <LiveMascot
    x={Z.mascotR.cx}
    y={Z.mascotR.y1}
    enter="rise"
    at={6}
    keys={beatKeys(b, [
      [0, 0, {expr: 'curious', flip: true}],
      [0, 24, {arms: 'point', flip: true}],
      [1, 6, {expr: 'surprised', arms: 'down', flip: true, look: 0.5}],
      [2, 6, {expr: 'grin', arms: 'up', flip: true, jump: true}],
    ])}
  />
);

const OneBeat: Sh = () => (
  <>
    <Title text="ONE BEAT" x={Z.diagramL.cx} />
    <Tag text="ONE PICTURE" x={Z.diagramL.cx} at={20} />
  </>
);

const KeepsTime: Sh = () => (
  <>
    <Show x={Z.diagramL.cx} y={Z.diagramL.cy} at={8} in="drop"><Clock x={Z.diagramL.cx} y={Z.diagramL.cy} s={1.5} h={3} spin={0.6} /></Show>
    <Note text="timeline.json" x={Z.diagramL.cx} y={Z.diagramL.y1 - 20} at={26} />
  </>
);

const WholeIdea: Sh = () => (
  <>
    <Title text="THAT IS ALL" x={Z.diagramL.cx} color={C.yellow} />
    <Show x={Z.diagramL.cx} y={Z.diagramL.cy + 40} at={18} in="pop" out={false}><Check x={Z.diagramL.cx} y={Z.diagramL.cy + 40} s={1.6} /></Show>
  </>
);

export const SCENES: Record<string, SceneDef> = {
  intro: {bg: 'meadow', stage: IntroStage, shots: [DrawnInCode, Hello, PopAndLeave]},
  how: {bg: 'bedroomDay', stage: HowStage, shots: [OneBeat, KeepsTime, WholeIdea]},
};
