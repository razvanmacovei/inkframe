// One SceneDef per scene id of script.json, one shot per beat, each preceded by a comment
// `// <beat index> <what we see>`. The mascot lives on the scene `stage`, so it is never cut between
// beats; every other element enters with motion and leaves at the end of its beat (Show, Title, Tag,
// Note). Everything sits in a zone of the layout grid (Z).
import React from 'react';
import {C} from 'inkframe/theme';
import {LiveMascot, Note, Tag, Title, Z, beatKeys} from 'inkframe/draw/stage';
import type {SceneDef, StageLayerProps} from 'inkframe/types';

const ColdStage: React.FC<StageLayerProps> = ({b}) => (
  <LiveMascot
    enter="walkL"
    keys={beatKeys(b, [
      [0, 0, {expr: 'curious'}],
      [1, 6, {expr: 'surprised', arms: 'up'}],
    ])}
  />
);

export const cold: SceneDef = {
  bg: 'paper',
  stage: ColdStage,
  shots: [
    // 0 the hook, drawn
    () => <Title text="THE HOOK" color={C.yellow} />,
    // 1 why it matters
    () => <Tag text="WHY IT MATTERS" at={10} />,
  ],
};

const AnswerStage: React.FC<StageLayerProps> = ({b}) => (
  <LiveMascot
    enter="rise"
    keys={beatKeys(b, [
      [0, 0, {expr: 'happy', arms: 'point'}],
      [1, 6, {expr: 'grin', arms: 'wave'}],
    ])}
  />
);

export const answer: SceneDef = {
  bg: 'paper',
  stage: AnswerStage,
  shots: [
    // 0 the answer
    () => <Title text="THE ANSWER" />,
    // 1 the send-off
    () => <Note text="see you next time" x={Z.diagram.cx} y={Z.diagram.cy} at={10} />,
  ],
};

export const SCENES: Record<string, SceneDef> = {cold, answer};
