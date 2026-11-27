// Golden stills: renders examples/minimal (core only, default theme) and compares every still with
// the committed PNG in tests/golden/minimal/<video>/. The frame list is that folder's frames.json.
//
//   npx vitest run --config tests/render/vitest.config.ts
//   UPDATE_GOLDEN=1 npx vitest run --config tests/render/vitest.config.ts   rewrite the stills after an intended change
//
// A still fails when more than MAX_DIFF of its pixels differ by more than TOLERANCE levels (the
// defaults of tests/parity/compare.mjs). Stills need no audio, so make-audio.sh is not required.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {getCompositions, renderStill} from '@remotion/renderer';
import {PNG} from 'pngjs';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {webpackOverride} from '../../src/webpack-aliases.mjs';
import {diffFraction} from '../parity/compare.mjs';

const HOME = path.resolve(import.meta.dirname, '../..');
const GOLDEN = path.join(HOME, 'tests/golden/minimal');
const VIDEOS = path.join(HOME, 'examples/minimal/videos');
const TOLERANCE = 8;
const MAX_DIFF = 0.001;
const SCALE = 0.5;
const UPDATE = process.env.UPDATE_GOLDEN === '1';

type Still = {id: string; comp: string; frame: number};

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, () => {
      const {port} = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });

const videos = fs.readdirSync(GOLDEN).filter((v) => fs.existsSync(path.join(GOLDEN, v, 'frames.json')));

describe.each(videos)('golden stills: %s', (video) => {
  const stills: Still[] = JSON.parse(fs.readFileSync(path.join(GOLDEN, video, 'frames.json'), 'utf8'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-golden-'));
  let serveUrl = '';
  let port = 0;
  let comps: Record<string, Awaited<ReturnType<typeof getCompositions>>[number]> = {};

  beforeAll(async () => {
    const videoDir = path.join(VIDEOS, video);
    // enableCaching false: the persistent webpack cache is shared machine state and large; a test must not depend on it
    serveUrl = await bundle({entryPoint: path.join(HOME, 'src/index.ts'), webpackOverride: webpackOverride({home: HOME, videoDir}), enableCaching: false});
    port = await freePort();
    comps = Object.fromEntries((await getCompositions(serveUrl, {inputProps: {}, port})).map((c) => [c.id, c]));
  });

  afterAll(() => {
    // the bundle and the fresh stills are scratch: never leave them on disk
    if (path.basename(serveUrl).startsWith('remotion-webpack-bundle-')) fs.rmSync(serveUrl, {recursive: true, force: true});
    fs.rmSync(out, {recursive: true, force: true});
  });

  it.each(stills)('$id (frame $frame)', async ({id, comp, frame}) => {
    const fresh = path.join(out, id + '.png');
    await renderStill({composition: comps[comp], serveUrl, output: fresh, frame, imageFormat: 'png', scale: SCALE, inputProps: {}, port});
    const golden = path.join(GOLDEN, video, id + '.png');
    if (UPDATE) {
      fs.copyFileSync(fresh, golden);
      return;
    }
    expect(fs.existsSync(golden), `missing golden still ${golden}`).toBe(true);
    const d = diffFraction(PNG.sync.read(fs.readFileSync(golden)), PNG.sync.read(fs.readFileSync(fresh)), TOLERANCE);
    expect(d, `${(d * 100).toFixed(3)}% of the pixels of ${id} differ from the golden still`).toBeLessThanOrEqual(MAX_DIFF);
  });
});
