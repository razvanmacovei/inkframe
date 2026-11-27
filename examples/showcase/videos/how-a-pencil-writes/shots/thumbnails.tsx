// The three thumbnail concepts (1920x1080 canvas, rendered at 1280x720 by `inkframe stills`). Each
// shows one big subject, the mascot's face with a strong emotion, and at most three words that add to
// the title instead of repeating it. The concepts table is in upload-kit.md.
import React from 'react';
import {Mascot} from '@theme';
import {C} from 'inkframe/theme';
import {Big, PillS, ThumbFrame} from 'inkframe/draw/thumb';
import {Eraser, Pencil, Sheet} from './kit';

export const Thumb1: React.FC = () => (
  <ThumbFrame>
    <rect x={0} y={0} width={1920} height={1080} fill={C.yellow} />
    <Pencil x={1100} y={820} rot={-8} len={760} />
    <Mascot x={580} y={540} s={4.6} headOnly expr="surprised" />
    <Big text="NO INK" x={1480} y={300} size={200} color={C.ink} />
  </ThumbFrame>
);

export const Thumb2: React.FC = () => (
  <ThumbFrame>
    <rect x={0} y={0} width={1920} height={1080} fill={C.navy} />
    <Sheet x={1450} y={700} w={520} seed="t1" tone={C.grey} />
    <Sheet x={1450} y={800} w={520} seed="t2" tone={C.grey} />
    <Sheet x={1450} y={900} w={520} seed="t3" tone={C.grey} />
    <Mascot x={1340} y={540} s={4.6} headOnly expr="worried" />
    <PillS text="TORN" x={500} y={330} size={170} />
  </ThumbFrame>
);

export const Thumb3: React.FC = () => (
  <ThumbFrame>
    <rect x={0} y={0} width={1920} height={1080} fill={C.teal} />
    <Eraser x={1420} y={820} rot={-12} />
    <Mascot x={580} y={540} s={4.6} headOnly expr="grin" />
    <Big text="GONE" x={1560} y={300} size={240} color={C.white} />
  </ThumbFrame>
);
