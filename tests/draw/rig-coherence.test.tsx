// Rig coherence: every engine theme's Mascot draws only its Character, or things marked Static, at two
// idle frames whose bob and breathing differ. Anything else beside the Character would drift against
// the body (tools/rig/check.tsx).
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import {describe, expect, it, vi} from 'vitest';

let frame = 0;
vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => frame}));

const {checkMascotRig, scanRig} = await import('../../tools/rig/check');
const {Static} = await import('../../src/draw/rig');
const {Character} = await import('../../src/draw/Character');
type MP = import('../../src/types').MascotProps;

const THEMES = path.resolve(import.meta.dirname, '../../themes');
const ids = fs.readdirSync(THEMES).filter((d) => fs.existsSync(path.join(THEMES, d, 'index.tsx')));
const setFrame = (f: number) => {
  frame = f;
};

describe('rig coherence of the engine themes', () => {
  it.each(ids)('%s: the Mascot draws nothing loose beside its Character', async (id) => {
    const {Mascot} = (await import(path.join(THEMES, id, 'index.tsx'))) as {Mascot: React.FC<MP>};
    const rep = checkMascotRig(Mascot, {setFrame});
    expect(rep.issues).toEqual([]);
    // the two frames really differ in bob (and the body moves): a static drawing would show
    for (const [a, b] of rep.bobs) expect(a).not.toBe(b);
  });

  it('knows the intentional static drawing of blueprint and paper-cut', async () => {
    for (const [id, why] of [['blueprint', 'height dimension'], ['paper-cut', 'puppet rod']]) {
      const {Mascot} = (await import(path.join(THEMES, id, 'index.tsx'))) as {Mascot: React.FC<MP>};
      expect(checkMascotRig(Mascot, {setFrame}).statics).toEqual([why]);
    }
  });

  it('reports a sibling group beside the Character (the drifting tie)', () => {
    const Tied: React.FC<MP> = (p) => (
      <g>
        <Character seed="t" {...p} />
        <g transform={`translate(${p.x},${p.y}) scale(${p.s})`}>
          <rect x={-8} y={-188} width={16} height={60} />
        </g>
      </g>
    );
    const rep = checkMascotRig(Tied, {setFrame, props: [{x: 960, y: 900, s: 1}]});
    expect(rep.issues).toHaveLength(2);
    expect(rep.issues[0].what).toMatch(/^<rect> in <g transform="translate\(960,900\) scale\(1\)"> is drawn beside the Character/);
    // the same tie as bodyOverlay, or marked Static, passes
    const Worn: React.FC<MP> = (p) => <Character seed="t" bodyOverlay={<rect x={-8} y={-188} width={16} height={60} />} {...p} />;
    expect(checkMascotRig(Worn, {setFrame}).issues).toEqual([]);
    const Marked: React.FC<MP> = (p) => (
      <g>
        <Static why="sign">
          <rect width={4} height={4} />
        </Static>
        <Character {...p} />
      </g>
    );
    expect(checkMascotRig(Marked, {setFrame}).issues).toEqual([]);
  });

  it('reports a Mascot without a Character', () => {
    const rep = checkMascotRig(() => <circle r={4} />, {setFrame, props: [{}], frames: [0]});
    expect(rep.issues.map((i) => i.what)).toEqual([expect.stringMatching(/^no Character/), expect.stringMatching(/^<circle> in <svg>/)]);
  });

  it('skips definitions (a filter beside the Character draws nothing)', () => {
    expect(scanRig('<svg><g filter="url(#f)"><defs><filter id="f"><feFlood/></filter></defs><g data-rig="character"><path d=""/></g></g></svg>').loose).toEqual([]);
  });
});
