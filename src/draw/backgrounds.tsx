import React from 'react';
import {random, useCurrentFrame} from 'remotion';
import {C} from '../theme';
import {T} from '../tokens';
import {RCircle, RCurve, RPoly, RRect} from './rough';

export type BgName =
  | 'meadow' | 'sunrise' | 'sunset' | 'night' | 'bedroom' | 'bedroomDay' | 'lab' | 'brainroom' | 'paper'
  | 'deep' | 'hotel' | 'sepia' | 'dream' | 'red' | 'blue' | 'teal' | 'purple' | 'yellow' | 'cliff' | 'ocean' | 'study';

const Stars: React.FC<{n?: number; h?: number; w?: number}> = ({n = 40, h = 700, w = 1920}) => {
  const f = useCurrentFrame();
  return (
    <g>
      {Array.from({length: n}).map((_, i) => {
        const x = random('sx' + i) * w;
        const y = random('sy' + i) * h;
        const tw = 0.55 + 0.45 * Math.sin(f / 12 + i * 1.7);
        const r = 2.5 + random('sr' + i) * 3.5;
        return <circle key={i} cx={x} cy={y} r={r} fill={C.paper} opacity={tw} />;
      })}
    </g>
  );
};

/** A drifting cloud. It wraps around a strip `span` px wide that starts 300 px left of the frame. */
const Cloud: React.FC<{x: number; y: number; s?: number; seed: string; fill?: string; span?: number}> = ({x, y, s = 1, seed, fill = C.white, span = 2400}) => {
  const f = useCurrentFrame();
  const dx = (f * 0.25 * s) % span;
  const X = ((x + dx + 300) % span) - 300;
  return (
    <g transform={`translate(${X},${y}) scale(${s})`}>
      <RCircle cx={-60} cy={10} r={50} fill={fill} sw={6} seed={seed + 'a'} />
      <RCircle cx={60} cy={10} r={50} fill={fill} sw={6} seed={seed + 'b'} />
      <RCircle cx={0} cy={-20} r={66} fill={fill} sw={6} seed={seed + 'c'} />
      <rect x={-70} y={-6} width={140} height={54} fill={fill} />
      <RCurve pts={[[-110, 58], [0, 60], [110, 58]]} sw={6} seed={seed + 'd'} />
    </g>
  );
};

/** Two rows of hills with their crest around y. `w` scales the row across the frame width, `bottom` is where the fill ends. */
const Hills: React.FC<{color: string; dark: string; y?: number; w?: number; bottom?: number}> = ({color, dark, y = 790, w = 1920, bottom = 1120}) => {
  const k = w / 1920;
  return (
    <g>
      <RPoly pts={[[-40 * k, y + 30], [300 * k, y - 60], [700 * k, y + 10], [1100 * k, y - 70], [1500 * k, y - 10], [1960 * k, y - 60], [1960 * k, bottom], [-40 * k, bottom]]} fill={dark} seed="hill1" amp={4} step={120} />
      <RPoly pts={[[-40 * k, y + 60], [500 * k, y + 20], [1000 * k, y + 50], [1500 * k, y + 10], [1960 * k, y + 50], [1960 * k, bottom], [-40 * k, bottom]]} fill={color} seed="hill2" amp={4} step={120} />
    </g>
  );
};

const Window: React.FC<{x: number; y: number; night: boolean}> = ({x, y, night}) => (
  <g>
    <RRect x={x} y={y} w={300} h={260} fill={night ? C.skyNight : C.skyDay} sw={8} seed="win" />
    {night ? (
      <>
        <circle cx={x + 70} cy={y + 70} r={4} fill={C.paper} />
        <circle cx={x + 230} cy={y + 50} r={3} fill={C.paper} />
        <circle cx={x + 180} cy={y + 190} r={3} fill={C.paper} />
        <RCircle cx={x + 200} cy={y + 110} r={42} fill={C.yellow} sw={6} seed="winmoon" />
        <circle cx={x + 222} cy={y + 96} r={38} fill={C.skyNight} />
      </>
    ) : (
      <RCircle cx={x + 200} cy={y + 90} r={40} fill={C.sun} sw={6} seed="winsun" />
    )}
    <RPoly pts={[[x + 150, y], [x + 150, y + 260]]} closed={false} sw={8} seed="winbar" />
    <RPoly pts={[[x, y + 130], [x + 300, y + 130]]} closed={false} sw={8} seed="winbar2" />
  </g>
);

/** Rising bubbles over a frame `w` wide; they rise from `bottom` and wrap every `period` px. */
const Bubbles: React.FC<{w?: number; bottom?: number; period?: number; spread?: number}> = ({w = 1920, bottom = 1100, period = 1250, spread = 1200}) => {
  const f = useCurrentFrame();
  return (
    <g>
      {Array.from({length: 18}).map((_, i) => {
        const x = random('bx' + i) * w;
        const sp = 0.6 + random('bs' + i) * 1.2;
        const y = bottom - ((f * sp + random('by' + i) * spread) % period);
        return <circle key={i} cx={x + Math.sin(f / 15 + i) * 10} cy={y} r={6 + random('br' + i) * 12} fill="none" stroke={C.paper} strokeWidth={4} opacity={0.35} />;
      })}
    </g>
  );
};

/** A flat color with an offset grid of dots (200 px apart, rows 190 px apart) over a w x h frame. */
const Flat: React.FC<{color: string; dots?: string; w?: number; h?: number}> = ({color, dots, w = 1920, h = 1080}) => {
  const cols = Math.ceil(w / 200);
  const rows = Math.ceil(h / 190);
  return (
    <g>
      <rect width={w} height={h} fill={color} />
      {dots &&
        Array.from({length: cols * rows}).map((_, i) => (
          <circle key={i} cx={(i % cols) * 200 + ((Math.floor(i / cols) % 2) * 100) + 50} cy={Math.floor(i / cols) * 190 + 60} r={6} fill={dots} opacity={0.35} />
        ))}
    </g>
  );
};

/**
 * A full-frame background by name: 1920x1080, or with `portrait` its composition for a 1080x1920
 * Short (horizon, floor line, wall features and props placed for the tall frame, the ground on the
 * Short's ground line). An unknown name draws the plain paper background.
 */
export const Background: React.FC<{name: BgName | (string & {}); portrait?: boolean}> = ({name, portrait}) =>
  portrait ? <Portrait name={name} /> : <Landscape name={name} />;

/** The 1920x1080 compositions. */
const Landscape: React.FC<{name: string}> = ({name}) => {
  switch (name as BgName) {
    case 'meadow':
      return (
        <g>
          <rect width={1920} height={1080} fill={C.skyDay} />
          <RCircle cx={1650} cy={170} r={80} fill={C.sun} seed="sun" />
          <Cloud x={300} y={180} seed="cl1" />
          <Cloud x={1100} y={120} s={0.8} seed="cl2" />
          <Hills color={C.grass} dark={C.grassDark} />
        </g>
      );
    case 'cliff':
      return (
        <g>
          <rect width={1920} height={1080} fill={C.skyDay} />
          <Cloud x={500} y={200} seed="cl3" />
          <Cloud x={1400} y={300} s={0.7} seed="cl4" />
          <RPoly pts={[[-40, 620], [900, 600], [960, 640], [920, 1120], [-40, 1120]]} fill={C.grass} seed="cliff" amp={4} step={100} />
          <RPoly pts={[[880, 700], [960, 640], [920, 1120], [860, 1120]]} fill={C.grassDark} seed="cliff2" amp={3} />
        </g>
      );
    case 'sunrise':
      return (
        <g>
          <defs>
            <linearGradient id="gSunrise" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffb36b" />
              <stop offset="1" stopColor="#ffe3a3" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#gSunrise)" />
          <RCircle cx={960} cy={760} r={150} fill={C.sun} seed="sunr" />
          <Cloud x={300} y={220} seed="cl5" fill="#fff1dc" />
          <Hills color={C.grass} dark={C.grassDark} />
        </g>
      );
    case 'sunset':
      return (
        <g>
          <defs>
            <linearGradient id="gSunset" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#6c5bb5" />
              <stop offset="0.6" stopColor="#f08a6c" />
              <stop offset="1" stopColor="#ffcf86" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#gSunset)" />
          <RCircle cx={1500} cy={720} r={120} fill="#ffb347" seed="suns" />
          <Hills color="#6aa35c" dark="#4f8a48" />
        </g>
      );
    case 'night':
      return (
        <g>
          <defs>
            <linearGradient id="gNight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={C.skyNight} />
              <stop offset="1" stopColor={C.skyNightLow} />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#gNight)" />
          <Stars />
          <RCircle cx={1600} cy={180} r={70} fill={C.yellow} seed="moon" />
          <circle cx={1632} cy={158} r={64} fill={C.skyNight} />
          <Hills color="#2f5a4a" dark="#24463c" />
        </g>
      );
    case 'study':
      // a quiet day room without a window: a wall, a small picture high on the left, the floor
      return (
        <g>
          <rect width={1920} height={1080} fill={C.wallDay} />
          <rect y={800} width={1920} height={280} fill="#d9b98a" />
          <RPoly pts={[[-20, 800], [1940, 800]]} closed={false} sw={8} seed="floor" />
          <RRect x={160} y={160} w={240} h={170} fill="#f6e3b4" sw={7} seed="frame" />
          <RRect x={180} y={180} w={200} h={130} fill={C.skyDay} sw={5} seed="framein" />
        </g>
      );
    case 'bedroom':
    case 'bedroomDay':
    case 'hotel': {
      const night = name !== 'bedroomDay';
      const wall = name === 'hotel' ? '#6d4f7a' : night ? C.wall : C.wallDay;
      return (
        <g>
          <rect width={1920} height={1080} fill={wall} />
          {name === 'hotel' &&
            Array.from({length: 12}).map((_, i) => <rect key={i} x={i * 170 + 40} y={0} width={60} height={800} fill="#7a5a88" opacity={0.6} />)}
          <rect y={800} width={1920} height={280} fill={night ? '#2a2f52' : '#d9b98a'} />
          <RPoly pts={[[-20, 800], [1940, 800]]} closed={false} sw={8} seed="floor" />
          <Window x={1450} y={170} night={night} />
          {name === 'hotel' && (
            <g>
              <RRect x={160} y={160} w={260} h={180} fill="#f6e3b4" sw={7} seed="frame" />
              <RPoly pts={[[190, 310], [260, 220], [320, 290], [360, 250], [400, 310]]} fill={C.grass} sw={5} seed="art" />
            </g>
          )}
        </g>
      );
    }
    case 'lab':
      return (
        <g>
          <rect width={1920} height={1080} fill="#d8eef0" />
          {Array.from({length: 9}).map((_, i) => (
            <line key={i} x1={i * 240} y1={0} x2={i * 240} y2={800} stroke="#c3e1e4" strokeWidth={6} />
          ))}
          <rect y={800} width={1920} height={280} fill="#9fb7c4" />
          <RPoly pts={[[-20, 800], [1940, 800]]} closed={false} sw={8} seed="labfloor" />
        </g>
      );
    case 'brainroom':
      return <Flat color="#2d2a4a" dots="#5a5590" />;
    case 'paper':
      return <Flat color={C.paper} dots="#e9d6ad" />;
    case 'deep':
      return (
        <g>
          <defs>
            <linearGradient id="gDeep" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2a5d9f" />
              <stop offset="1" stopColor="#101a3d" />
            </linearGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#gDeep)" />
          <Bubbles />
        </g>
      );
    case 'ocean':
      return (
        <g>
          <rect width={1920} height={1080} fill={C.skyDay} />
          <rect y={560} width={1920} height={520} fill="#3e86c9" />
          <Cloud x={400} y={180} seed="cl6" />
          <Cloud x={1300} y={240} s={0.7} seed="cl7" />
        </g>
      );
    case 'sepia':
      return <Flat color="#e8d3a8" dots="#c9ad7a" />;
    case 'dream':
      return (
        <g>
          <defs>
            <radialGradient id="gDream" cx="0.5" cy="0.45" r="0.75">
              <stop offset="0" stopColor="#c7a8ff" />
              <stop offset="1" stopColor="#5b3fa8" />
            </radialGradient>
          </defs>
          <rect width={1920} height={1080} fill="url(#gDream)" />
          <Stars n={30} h={1080} />
        </g>
      );
    case 'red':
      return <Flat color="#f26b5b" dots="#ffffff" />;
    case 'blue':
      return <Flat color="#5aa7e8" dots="#ffffff" />;
    case 'teal':
      return <Flat color="#45bfae" dots="#ffffff" />;
    case 'purple':
      return <Flat color="#7d63c9" dots="#ffffff" />;
    case 'yellow':
      return <Flat color="#ffd45c" dots="#ffffff" />;
    default:
      return <Flat color={C.paper} />;
  }
};

// ------------------------------------------------------------ portrait compositions (1080x1920)
// The ground sits on the Short's ground line (the bottom of tokens short.zones.mascot): a character
// drawn with its feet on it stands on the grass or the floor. Skies, walls and props fill the tall
// upper part, where a cropped landscape background would show only its middle third; wall props sit
// beside the character's zone, not behind the title.
const PW = 1080;
const PH = 1920;
const G: number = (T as {short?: {zones?: {mascot?: number[]}}}).short?.zones?.mascot?.[3] ?? T.space.shortGroundY;
/** Hill crest above the ground line, as in the landscape set (crest 790, ground 900). */
const HILL_Y = G - 110;

/**
 * Set dressing for the floor band under a Short's captions (most of it sits under the platform UI):
 * floorboards and a rug indoors, tufts and flowers on grass. Kept low in contrast so the captions above
 * stay readable.
 */
const Floorboards: React.FC<{color: string; rug?: string}> = ({color, rug}) => (
  <g>
    {Array.from({length: 6}).map((_, i) => {
      const y = G + 70 + i * (i + 3) * 14;
      return <RPoly key={i} pts={[[-20, y], [PW + 20, y]]} closed={false} sw={4} stroke={color} seed={'plank' + i} />;
    })}
    {rug && (
      <g>
        <RCircle cx={PW / 2} cy={G + 470} r={360} ry={120} fill={rug} sw={6} seed="rugO" />
        <RCircle cx={PW / 2} cy={G + 470} r={270} ry={80} fill="none" sw={4} stroke={color} seed="rugI" />
      </g>
    )}
  </g>
);

const Meadowband: React.FC<{dark: string; flowers?: boolean}> = ({dark, flowers = true}) => (
  <g>
    {Array.from({length: 14}).map((_, i) => {
      const x = 40 + ((i * 397) % 1000);
      const y = G + 90 + ((i * 131) % 480);
      return (
        <g key={i}>
          <RPoly pts={[[x - 18, y], [x - 6, y - 30], [x, y], [x + 8, y - 36], [x + 18, y]]} closed={false} sw={4} stroke={dark} seed={'tuft' + i} />
          {flowers && i % 3 === 0 && <RCircle cx={x + 30} cy={y - 12} r={11} fill={i % 2 ? C.yellow : C.pink} sw={4} seed={'fl' + i} />}
        </g>
      );
    })}
  </g>
);

/** A wall shelf with three flasks, for the tall wall of the portrait lab. (x, y) is the shelf's left end. */
const LabShelf: React.FC<{x: number; y: number}> = ({x, y}) => (
  <g>
    {[
      [40, C.teal, 'f1'],
      [150, C.purple, 'f2'],
      [260, C.yellow, 'f3'],
    ].map(([dx, color, seed]) => {
      const cx = x + (dx as number);
      return (
        <g key={seed as string}>
          <RPoly pts={[[cx - 18, y - 120], [cx + 18, y - 120], [cx + 18, y - 70], [cx + 45, y], [cx - 45, y], [cx - 18, y - 70]]} fill={C.white} sw={6} seed={seed as string} />
          <RPoly pts={[[cx - 30, y - 36], [cx + 30, y - 36], [cx + 43, y - 3], [cx - 43, y - 3]]} fill={color as string} sw={0} seed={(seed as string) + 'l'} />
        </g>
      );
    })}
    <RRect x={x - 20} y={y} w={360} h={22} fill={C.wood} sw={6} seed="shelf" />
  </g>
);

const Portrait: React.FC<{name: string}> = ({name}) => {
  switch (name as BgName) {
    case 'meadow':
      return (
        <g>
          <rect width={PW} height={PH} fill={C.skyDay} />
          <RCircle cx={840} cy={320} r={92} fill={C.sun} seed="sun" />
          <Cloud x={160} y={300} seed="cl1" span={1500} />
          <Cloud x={620} y={560} s={0.8} seed="cl2" span={1500} />
          <Cloud x={880} y={880} s={0.6} seed="cl2b" span={1500} />
          <Hills color={C.grass} dark={C.grassDark} y={HILL_Y} w={PW} bottom={PH + 40} />
          <Meadowband dark={C.grassDark} />
        </g>
      );
    case 'cliff':
      return (
        <g>
          <rect width={PW} height={PH} fill={C.skyDay} />
          <Cloud x={220} y={330} seed="cl3" span={1500} />
          <Cloud x={760} y={600} s={0.7} seed="cl4" span={1500} />
          <RPoly pts={[[-40, G - 15], [740, G - 30], [800, G + 10], [770, PH + 40], [-40, PH + 40]]} fill={C.grass} seed="cliff" amp={4} step={100} />
          <RPoly pts={[[720, G + 70], [800, G + 10], [770, PH + 40], [700, PH + 40]]} fill={C.grassDark} seed="cliff2" amp={3} />
          <Meadowband dark={C.grassDark} />
        </g>
      );
    case 'sunrise':
      return (
        <g>
          <defs>
            <linearGradient id="gSunrise" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffb36b" />
              <stop offset="1" stopColor="#ffe3a3" />
            </linearGradient>
          </defs>
          <rect width={PW} height={PH} fill="url(#gSunrise)" />
          <RCircle cx={540} cy={HILL_Y - 10} r={170} fill={C.sun} seed="sunr" />
          <Cloud x={180} y={380} seed="cl5" fill="#fff1dc" span={1500} />
          <Cloud x={700} y={640} s={0.7} seed="cl5b" fill="#fff1dc" span={1500} />
          <Hills color={C.grass} dark={C.grassDark} y={HILL_Y} w={PW} bottom={PH + 40} />
          <Meadowband dark={C.grassDark} />
        </g>
      );
    case 'sunset':
      return (
        <g>
          <defs>
            <linearGradient id="gSunset" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#6c5bb5" />
              <stop offset="0.6" stopColor="#f08a6c" />
              <stop offset="1" stopColor="#ffcf86" />
            </linearGradient>
          </defs>
          <rect width={PW} height={PH} fill="url(#gSunset)" />
          <RCircle cx={800} cy={HILL_Y - 70} r={130} fill="#ffb347" seed="suns" />
          <Hills color="#6aa35c" dark="#4f8a48" y={HILL_Y} w={PW} bottom={PH + 40} />
          <Meadowband dark="#4f8a48" />
        </g>
      );
    case 'night':
      return (
        <g>
          <defs>
            <linearGradient id="gNight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={C.skyNight} />
              <stop offset="1" stopColor={C.skyNightLow} />
            </linearGradient>
          </defs>
          <rect width={PW} height={PH} fill="url(#gNight)" />
          <Stars n={46} h={HILL_Y - 40} w={PW} />
          <RCircle cx={850} cy={560} r={64} fill={C.yellow} seed="moon" />
          <circle cx={879} cy={540} r={59} fill={C.skyNight} />
          <Hills color="#2f5a4a" dark="#24463c" y={HILL_Y} w={PW} bottom={PH + 40} />
          <Meadowband dark="#24463c" flowers={false} />
        </g>
      );
    case 'study':
      // the tall version: the picture high on the left, skirting, floorboards and a rug under the captions
      return (
        <g>
          <rect width={PW} height={PH} fill={C.wallDay} />
          <RRect x={75} y={170} w={210} h={150} fill="#f6e3b4" sw={7} seed="frame" />
          <RRect x={93} y={188} w={174} h={114} fill={C.skyDay} sw={5} seed="framein" />
          <rect y={G} width={PW} height={PH - G} fill="#d9b98a" />
          <RPoly pts={[[-20, G], [PW + 20, G]]} closed={false} sw={8} seed="floor" />
          <RRect x={-20} y={G - 34} w={PW + 40} h={34} fill="#c9a273" sw={6} seed="skirting" />
          <Floorboards color="#c4a173" rug="#e3c79a" />
        </g>
      );
    case 'bedroom':
    case 'bedroomDay':
    case 'hotel': {
      const night = name !== 'bedroomDay';
      const wall = name === 'hotel' ? '#6d4f7a' : night ? C.wall : C.wallDay;
      return (
        <g>
          <rect width={PW} height={PH} fill={wall} />
          {name === 'hotel' &&
            Array.from({length: 7}).map((_, i) => <rect key={i} x={i * 170 + 40} y={0} width={60} height={G} fill="#7a5a88" opacity={0.6} />)}
          <rect y={G} width={PW} height={PH - G} fill={night ? '#2a2f52' : '#d9b98a'} />
          <RPoly pts={[[-20, G], [PW + 20, G]]} closed={false} sw={8} seed="floor" />
          <g transform={`translate(95,${G - 560}) scale(1.15)`}>
            <Window x={0} y={0} night={night} />
          </g>
          <RRect x={-20} y={G - 34} w={PW + 40} h={34} fill={night ? '#252a4a' : '#c9a273'} sw={6} seed="skirting" />
          <Floorboards color={night ? '#22264a' : '#c4a173'} rug={night ? '#343a68' : '#e3c79a'} />
          {name === 'hotel' && (
            <g>
              <RRect x={110} y={300} w={260} h={180} fill="#f6e3b4" sw={7} seed="frame" />
              <RPoly pts={[[140, 450], [210, 360], [270, 430], [310, 390], [350, 450]]} fill={C.grass} sw={5} seed="art" />
            </g>
          )}
        </g>
      );
    }
    case 'lab':
      return (
        <g>
          <rect width={PW} height={PH} fill="#d8eef0" />
          {Array.from({length: 5}).map((_, i) => (
            <line key={i} x1={i * 240 + 60} y1={0} x2={i * 240 + 60} y2={G} stroke="#c3e1e4" strokeWidth={6} />
          ))}
          <rect y={G} width={PW} height={PH - G} fill="#9fb7c4" />
          <RPoly pts={[[-20, G], [PW + 20, G]]} closed={false} sw={8} seed="labfloor" />
          <Floorboards color="#8ea6b3" />
          <LabShelf x={620} y={G - 200} />
          <LabShelf x={620} y={G - 400} />
        </g>
      );
    case 'brainroom':
      return <Flat color="#2d2a4a" dots="#5a5590" w={PW} h={PH} />;
    case 'paper':
      return <Flat color={C.paper} dots="#e9d6ad" w={PW} h={PH} />;
    case 'deep':
      return (
        <g>
          <defs>
            <linearGradient id="gDeep" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2a5d9f" />
              <stop offset="1" stopColor="#101a3d" />
            </linearGradient>
          </defs>
          <rect width={PW} height={PH} fill="url(#gDeep)" />
          <Bubbles w={PW} bottom={PH + 40} period={2100} spread={2000} />
        </g>
      );
    case 'ocean':
      return (
        <g>
          <rect width={PW} height={PH} fill={C.skyDay} />
          <rect y={G - 280} width={PW} height={PH - G + 280} fill="#3e86c9" />
          <Cloud x={200} y={330} seed="cl6" span={1500} />
          <Cloud x={720} y={560} s={0.7} seed="cl7" span={1500} />
        </g>
      );
    case 'sepia':
      return <Flat color="#e8d3a8" dots="#c9ad7a" w={PW} h={PH} />;
    case 'dream':
      return (
        <g>
          <defs>
            <radialGradient id="gDream" cx="0.5" cy="0.45" r="0.75">
              <stop offset="0" stopColor="#c7a8ff" />
              <stop offset="1" stopColor="#5b3fa8" />
            </radialGradient>
          </defs>
          <rect width={PW} height={PH} fill="url(#gDream)" />
          <Stars n={40} h={PH} w={PW} />
        </g>
      );
    case 'red':
      return <Flat color="#f26b5b" dots="#ffffff" w={PW} h={PH} />;
    case 'blue':
      return <Flat color="#5aa7e8" dots="#ffffff" w={PW} h={PH} />;
    case 'teal':
      return <Flat color="#45bfae" dots="#ffffff" w={PW} h={PH} />;
    case 'purple':
      return <Flat color="#7d63c9" dots="#ffffff" w={PW} h={PH} />;
    case 'yellow':
      return <Flat color="#ffd45c" dots="#ffffff" w={PW} h={PH} />;
    default:
      return <Flat color={C.paper} w={PW} h={PH} />;
  }
};
