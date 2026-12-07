// A product or open-source launch (kit/launch): hook, problem, reveal, three features, the proof number,
// the offer (pricing tiers, or a versus split: set OFFER), the call to action. One SceneDef per scene id
// of script.json, one shot per beat, each preceded by a comment `// <beat index> <what we see>`.
// Every helper of inkframe/launch composes for 16:9 and 9:16 (pass `short`), reads the theme palette and
// is a pure function of the frame. Replace every placeholder (your-tool, the numbers, the plans).
import React from 'react';
import {useVideoConfig} from 'remotion';
import {BeforeAfter, BentoGrid, PricingTiers, StatCounter, Terminal, Versus, type BentoTile} from 'inkframe/launch';
import {Title} from 'inkframe/draw/stage';
import {frameZones} from 'inkframe/portrait';
import {C} from 'inkframe/theme';
import type {SceneDef} from 'inkframe/types';

/** "pricing" or "versus": the picture of the offer beat (inkframe launch new --versus picks versus). */
const OFFER = 'pricing' as 'pricing' | 'versus';

/** The frame is tall (a Short): the helpers switch to their portrait layout. */
const useShort = () => {
  const {width, height} = useVideoConfig();
  return height > width;
};
/** Where the title sits: the portrait title zone of the theme in a Short, the top band in a long video. */
const titleAt = (short: boolean) => (short ? {x: frameZones(true).title.cx, y: frameZones(true).title.cy} : {x: 960, y: 150});

const TILES: BentoTile[] = [
  {title: 'runs locally', value: '0 uploads', wide: true},
  {title: 'setup', value: '1 line'},
  {title: 'undo', value: '1 line'},
  {title: 'laptop or server', value: 'same', wide: true},
];

const Messy: React.FC<{short: boolean}> = ({short}) => (
  <g>
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <rect key={i} x={(short ? 140 : 220) + (i % 3) * (short ? 260 : 480)} y={(short ? 420 : 320) + Math.floor(i / 3) * (short ? 420 : 240)}
        width={short ? 220 : 400} height={short ? 300 : 180} rx={14} fill={C.grey} stroke={C.red} strokeWidth={5}
        transform={`rotate(${(i % 2 ? 1 : -1) * (3 + i)},${(short ? 250 : 420) + (i % 3) * (short ? 260 : 480)},${(short ? 570 : 410) + Math.floor(i / 3) * (short ? 420 : 240)})`} />
    ))}
  </g>
);
const Clean: React.FC<{short: boolean}> = ({short}) => (
  <g>
    <rect x={short ? 190 : 560} y={short ? 700 : 420} width={short ? 700 : 800} height={short ? 300 : 220} rx={30} fill={C.white} stroke={C.blue} strokeWidth={8} />
    <circle cx={short ? 540 : 960} cy={short ? 850 : 530} r={50} fill={C.grass} />
  </g>
);

export const hook: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 the one command types itself and the result lands
    () => {
      const short = useShort();
      return (
        <>
          <Title text="ONE LINE" {...titleAt(short)} color={C.orange} />
          <Terminal short={short} title="your-tool" lines={[{cmd: 'npx your-tool run'}, {out: 'done in 0.8 s'}]} at={6} />
        </>
      );
    },
  ],
};

export const problem: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 the cluttered before picture piles up
    () => {
      const short = useShort();
      return (
        <>
          <Title text="SIX TOOLS" {...titleAt(short)} color={C.red} />
          <Messy short={short} />
        </>
      );
    },
  ],
};

export const reveal: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 the wipe slides from before to after
    () => {
      const short = useShort();
      return (
        <>
          <Title text="ONE STEP" {...titleAt(short)} color={C.blue} />
          <BeforeAfter short={short} before={<Messy short={short} />} after={<Clean short={short} />} at={6} dur={45} />
        </>
      );
    },
  ],
};

export const features: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 the bento wall, the local tile in the spotlight
    () => <BentoGrid short={useShort()} tiles={TILES} focus={0} />,
    // 1 the terminal types install, then undo
    () => <Terminal short={useShort()} lines={[{cmd: 'your-tool install'}, {out: 'installed'}, {cmd: 'your-tool undo'}, {out: 'back as it was'}]} />,
    // 2 the bento wall, the everywhere tile in the spotlight
    () => <BentoGrid short={useShort()} tiles={TILES} focus={3} stagger={0} />,
  ],
};

export const proof: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 the counter runs from forty minutes down to one
    () => {
      const short = useShort();
      return <StatCounter from={40} value={1} suffix=" min" label="the same job, measured" x={short ? frameZones(true).subject.cx : 960} y={short ? 800 : 560} maxW={short ? 800 : 1500} at={8} dur={45} />;
    },
  ],
};

export const offer: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 three plans, the middle one in the spotlight (or the versus split)
    () => {
      const short = useShort();
      return OFFER === 'versus' ? (
        <Versus short={short} left={{name: 'the old way'}} right={{name: 'your-tool'}}
          rows={[{label: 'setup time', a: 0.9, b: 0.1}, {label: 'steps', a: 0.8, b: 0.15}, {label: 'runs offline', a: 0.2, b: 1}]} />
      ) : (
        <PricingTiers short={short} spotlight={1} badge="most teams"
          tiers={[{name: 'open source', price: 'free'}, {name: 'team', price: '$8', period: '/ seat', features: ['shared dashboard']}, {name: 'company', price: 'ask'}]} />
      );
    },
  ],
};

export const cta: SceneDef = {
  bg: 'paper',
  shots: [
    // 0 the install line, typed and held
    () => {
      const short = useShort();
      return (
        <>
          <Title text="TRY IT" {...titleAt(short)} color={C.orange} />
          <Terminal short={short} title="your-tool" lines={[{cmd: 'npx your-tool init'}]} at={4} cps={18} />
        </>
      );
    },
  ],
};

export const SCENES: Record<string, SceneDef> = {hook, problem, reveal, features, proof, offer, cta};
