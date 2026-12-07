// The launch shot helpers (src/launch.tsx, `inkframe/launch`) and the kit/launch template shots: the pure
// timing and layout functions, every helper drawn at 16:9 and 9:16 without an error, text tagged for the
// framing probe, and the same frame twice giving the same markup (no Math.random, no clock).
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';

let frame = 0;
let view = {width: 1920, height: 1080};
vi.mock('remotion', async (orig) => ({
  ...(await orig<typeof import('remotion')>()),
  useCurrentFrame: () => frame,
  useVideoConfig: () => ({fps: 30, durationInFrames: 900, id: 'Main', defaultProps: {}, props: {}, ...view}),
}));

import {
  BeforeAfter, BentoGrid, PricingTiers, StatCounter, Terminal, Versus,
  bentoCells, countAt, fitSize, formatCount, launchBox, progress, snap, typedLines,
} from '../../src/launch';
import {SCENES} from '../../kit/launch/template/shots';

const HOME = path.resolve(import.meta.dirname, '../..');
const HEADER = 'Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.';

const at = (f: number, el: React.ReactElement): string => {
  frame = f;
  return renderToStaticMarkup(<svg viewBox={`0 0 ${view.width} ${view.height}`}>{el}</svg>);
};

const helpers = (short: boolean): [string, React.ReactElement][] => [
  ['BentoGrid', <BentoGrid short={short} tiles={[{title: 'local', value: '0 ms', wide: true}, {title: 'setup', value: '1 line'}, {title: 'undo'}, {title: 'anywhere', note: 'new'}]} focus={1} />],
  ['Terminal', <Terminal short={short} lines={[{cmd: 'npx your-tool init'}, {out: 'ready'}, {cmd: 'your-tool run --all'}]} at={3} />],
  ['BeforeAfter', <BeforeAfter short={short} before={<rect x={0} y={0} width={50} height={50} />} after={<circle cx={9} cy={9} r={5} />} at={2} />],
  ['Versus', <Versus short={short} left={{name: 'old way', score: '4.1'}} right={{name: 'new way'}} rows={[{label: 'setup', a: 0.3, b: 0.9}, {label: 'cost', a: 0.6, b: 0.2}]} />],
  ['PricingTiers', <PricingTiers short={short} spotlight={1} badge="most teams" tiers={[{name: 'free', price: '$0'}, {name: 'team', price: '$8', period: '/ seat', features: ['dashboard', 'roles']}, {name: 'company', price: 'ask'}]} />],
  ['StatCounter', <StatCounter value={12400} suffix="+" label="weekly installs" at={5} />],
];

describe('launch timing and layout', () => {
  it('eases from 0 to 1 and snaps only after its start', () => {
    expect(progress(0, 10, 20)).toBe(0);
    expect(progress(20, 10, 20)).toBeCloseTo(0.5);
    expect(progress(40, 10, 20)).toBe(1);
    expect(snap(5, 10)).toBe(0);
    expect(snap(40, 10)).toBeCloseTo(1, 1);
  });

  it('lays out a bento grid row by row, a wide tile spanning two columns', () => {
    const cells = bentoCells([{wide: true}, {}, {}, {wide: true}], [0, 0, 940, 420], 3, 20);
    expect(cells[0]).toEqual({x: 0, y: 0, w: 620, h: 200});
    expect(cells[1]).toEqual({x: 640, y: 0, w: 300, h: 200});
    expect(cells[2]).toEqual({x: 0, y: 220, w: 300, h: 200});
    expect(cells[3]).toEqual({x: 320, y: 220, w: 620, h: 200});
  });

  it('types commands character by character and shows outputs whole', () => {
    const lines = [{cmd: 'abcd'}, {out: 'done'}];
    expect(typedLines(lines, 0, 10, 30).shown).toEqual([]);
    expect(typedLines(lines, 12, 10, 30).shown).toEqual([{kind: 'cmd', text: 'ab'}]);
    expect(typedLines(lines, 14, 10, 30)).toMatchObject({shown: [{kind: 'cmd', text: 'abcd'}], done: false});
    expect(typedLines(lines, 20, 10, 30)).toEqual({shown: [{kind: 'cmd', text: 'abcd'}, {kind: 'out', text: 'done'}], typing: -1, done: true});
  });

  it('counts with an ease out and formats with separators', () => {
    expect(countAt(0, 0, 30, 0, 100)).toBe(0);
    expect(countAt(30, 0, 30, 0, 100)).toBe(100);
    expect(countAt(15, 0, 30, 0, 100)).toBeGreaterThan(50);
    expect(formatCount(1240.5, 1)).toBe('1,240.5');
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatCount(-0.2)).toBe('0');
  });

  it('shrinks text that would not fit and keeps the boxes inside the frame', () => {
    expect(fitSize('short', 60, 1000)).toBe(60);
    expect(fitSize('a much longer line of text', 60, 300)).toBeLessThan(60);
    for (const [short, w, h] of [[false, 1920, 1080], [true, 1080, 1920]] as const) {
      const [x0, y0, x1, y1] = launchBox(short);
      expect(x0 >= 0 && y0 >= 0 && x1 <= w && y1 <= h).toBe(true);
    }
  });
});

describe.each([false, true])('the launch helpers (short=%s)', (short) => {
  it.each(helpers(short).map(([n, el]) => [n, el] as const))('%s draws, tags its text and is a pure function of the frame', (_n, el) => {
    view = short ? {width: 1080, height: 1920} : {width: 1920, height: 1080};
    for (const f of [0, 12, 45, 120]) {
      const a = at(f, el);
      expect(a).toBe(at(f, el));
      expect(a).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(at(120, el)).toContain('data-frame="label"');
  });
});

describe('the kit/launch template', () => {
  it('carries the adapted-from header in the helpers and the module README', () => {
    expect(fs.readFileSync(path.join(HOME, 'src/launch.tsx'), 'utf8')).toContain(HEADER);
    expect(fs.readFileSync(path.join(HOME, 'kit/launch/README.md'), 'utf8')).toContain(HEADER);
  });

  it('has one scene per script scene and one shot per beat, each drawn at both aspects', () => {
    const script = JSON.parse(fs.readFileSync(path.join(HOME, 'kit/launch/template/script.json'), 'utf8'));
    expect(Object.keys(SCENES)).toEqual(script.scenes.map((s: {id: string}) => s.id));
    for (const sc of script.scenes) {
      const shots = SCENES[sc.id].shots;
      expect(shots.length, sc.id).toBe(sc.beats.length);
      for (const v of [{width: 1920, height: 1080}, {width: 1080, height: 1920}]) {
        view = v;
        for (const s of shots) {
          const C = typeof s === 'function' ? s : s.C;
          const a = at(60, <C d={150} />);
          expect(a).toBe(at(60, <C d={150} />));
          expect(a).not.toMatch(/NaN/);
        }
      }
    }
  });
});
