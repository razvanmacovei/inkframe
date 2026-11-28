// Run by `inkframe rigcheck` (tools/rigcheck.mjs) with tools/rig/vitest.config.mjs: the rig check of the
// Mascot a project's videos draw (the theme slot: project theme, base theme, default), with the video's
// mascot props (INKFRAME_RIG_STYLE). Writes the report to INKFRAME_RIG_OUT; the launcher prints it.
import fs from 'node:fs';
import {it, vi} from 'vitest';

let frame = 0;
vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => frame}));

const {checkMascotRig} = await import('./check');
const {Mascot} = await import('../../src/slots');

it('rig check of the project Mascot', () => {
  const style = JSON.parse(process.env.INKFRAME_RIG_STYLE || '{}') as Record<string, unknown>;
  const rep = checkMascotRig(Mascot, {setFrame: (f) => (frame = f), style});
  fs.writeFileSync(process.env.INKFRAME_RIG_OUT!, JSON.stringify(rep));
});
