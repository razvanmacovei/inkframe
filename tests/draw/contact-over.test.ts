// tools/contact.mjs says what it checks (the bike rig) and lists a video's LiveMascot `over` props: a WARN
// for one placed from x, y, s only, a note for one that follows the hands or the head. Never a failure.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll, describe, expect, it} from 'vitest';

const HOME = path.resolve(import.meta.dirname, '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-contact-'));
afterAll(() => fs.rmSync(tmp, {recursive: true, force: true}));

const run = (...args: string[]) =>
  execFileSync(process.execPath, [path.join(HOME, 'node_modules/tsx/dist/cli.mjs'), path.join(HOME, 'tools/contact.mjs'), ...args], {cwd: HOME, encoding: 'utf8'});

const SHOT = `import React from 'react';
export const A = () => {
  // support: held in both hands (a comment does not count as using the hands)
  const card = (st: {x: number; y: number; s: number}) => {
    return <g transform={\`translate(\${st.x},\${st.y - 128 * st.s}) scale(\${st.s})\`}><rect /></g>;
  };
  return (
    <>
      <LiveMascot keys={[[0, {arms: 'hold'}]]} over={card}
        motion={{id: 'a', reason: 'x > y'}} />
      <LiveMascot keys={[]} over={({hands, s}) => <circle cx={hands[1][0]} cy={hands[1][1]} r={8 * s} />} />
      <LiveMascot keys={[]} over={(st) => <g transform={\`translate(\${st.head.x},\${st.head.y})\`} />} />
      <LiveMascot keys={[]} />
    </>
  );
};
`;

describe('contact check', () => {
  it('names the bike rig and says held props are not checked', () => {
    expect(run().trim().split('\n').pop()).toBe('contact: bike rig PASS (held props not checked)');
  });

  it("lists a video's over props: static ones warn, rig-following ones are noted", () => {
    fs.mkdirSync(path.join(tmp, 'v', 'shots'), {recursive: true});
    fs.writeFileSync(path.join(tmp, 'v', 'shots', 'a.tsx'), SHOT);
    const out = run(path.join(tmp, 'v')).trim().split('\n');
    expect(out.filter((l) => l.startsWith('WARN: '))).toEqual([expect.stringMatching(/^WARN: shots\/a\.tsx:9: LiveMascot over=\{card\} is placed from x, y, s only/)]);
    expect(out.filter((l) => /follows the body/.test(l)).map((l) => l.split(':')[2])).toEqual(['11', '12']);
    expect(out.pop()).toBe('contact: bike rig PASS (3 held or worn prop(s) via LiveMascot over listed above, not measured)');
  });
});
