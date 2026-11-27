// A base theme chosen per video: the themes demo beat with "theme": "survival-diorama" in its script.json
// and no project theme renders exactly what the same beat renders with that theme as the project theme,
// and differs from the default look. A project theme laid over the base reads the video's mascot props
// (script.json "mascot") in its Mascot and wraps the base theme's Mascot (@base-theme). Slow: one bundle
// per case.
//
//   npx vitest run --config tests/render/vitest.config.ts tests/render/base-theme.slow.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {PNG} from 'pngjs';
import {afterAll, describe, expect, it} from 'vitest';
import {webpackOverride} from '../../src/webpack-aliases.mjs';
import {diffFraction} from '../parity/compare.mjs';

const HOME = path.resolve(import.meta.dirname, '../..');
const BEAT = path.join(HOME, 'examples/themes-demo/videos/beat');
const SURV = path.join(HOME, 'themes/survival-diorama');
const FRAME = 110;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-base-theme-render-'));
afterAll(() => fs.rmSync(tmp, {recursive: true, force: true}));

/** A copy of the demo beat whose script.json carries `extra`; its shots import the shared beat by absolute path. */
const video = (name: string, extra: Record<string, unknown>): string => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, 'shots'), {recursive: true});
  const script = JSON.parse(fs.readFileSync(path.join(BEAT, 'script.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'script.json'), JSON.stringify({...script, ...extra}, null, 1));
  fs.copyFileSync(path.join(BEAT, 'timeline.json'), path.join(dir, 'timeline.json'));
  fs.writeFileSync(path.join(dir, 'shots', 'index.tsx'), `export {SCENES} from ${JSON.stringify(path.join(HOME, 'examples/themes-demo/shared/beat'))};\n`);
  return dir;
};

const still = async (name: string, videoDir: string, themeDir: string | null): Promise<PNG> => {
  const work = fs.mkdtempSync(path.join(tmp, `${name}-`));
  fs.mkdirSync(path.join(work, 'public'));
  const serveUrl = await bundle({
    entryPoint: path.join(HOME, 'src/index.ts'),
    outDir: path.join(work, 'bundle'),
    publicDir: path.join(work, 'public'),
    enableCaching: false,
    webpackOverride: webpackOverride({home: HOME, videoDir, themeDir}),
  });
  const composition = await selectComposition({serveUrl, id: 'Main', inputProps: {}, logLevel: 'error'});
  const out = path.join(work, 'still.png');
  await renderStill({serveUrl, composition, frame: FRAME, output: out, imageFormat: 'png', scale: 0.25, logLevel: 'error'});
  const png = PNG.sync.read(fs.readFileSync(out));
  fs.rmSync(path.join(work, 'bundle'), {recursive: true, force: true});
  return png;
};

const share = (png: PNG, rgb: [number, number, number]): number => {
  let n = 0;
  for (let i = 0; i < png.data.length; i += 4) if (png.data[i] === rgb[0] && png.data[i + 1] === rgb[1] && png.data[i + 2] === rgb[2]) n++;
  return n / (png.width * png.height);
};

describe('a base theme per video', () => {
  it('script.json "theme" renders the base theme as the project theme would', async () => {
    const viaScript = await still('script', video('script', {theme: 'survival-diorama'}), null);
    const viaTheme = await still('theme', video('plain', {}), SURV);
    const plain = await still('plain', video('plain2', {}), null);
    expect(diffFraction(viaTheme, viaScript, 8), 'the base theme from script.json differs from the same theme as project theme').toBeLessThanOrEqual(0.001);
    expect(diffFraction(plain, viaScript, 8), 'the base theme changed nothing').toBeGreaterThan(0.2);
  });

  it('a project theme\'s tokens lie over the base, and its bases.<id> section applies to that base only', async () => {
    const mk = (name: string, tokens: Record<string, unknown>) => {
      const dir = path.join(tmp, name);
      fs.mkdirSync(dir, {recursive: true});
      fs.writeFileSync(path.join(dir, 'tokens.json'), JSON.stringify(tokens));
      return dir;
    };
    const base = await still('base-only', video('base-only', {theme: 'survival-diorama'}), null);
    // a project tokens.json that changes nothing visible: the base palette must survive under it
    const thin = await still('thin', video('thin', {theme: 'survival-diorama'}), mk('thin-theme', {_note: 'nothing to change'}));
    expect(diffFraction(base, thin, 8), 'a project tokens.json hid the base theme tokens').toBeLessThanOrEqual(0.001);
    const magenta = {captions: {style: {fill: '#ff00ff', active: '#ff00ff', shadow: 'none'}}};
    const mine = await still('section', video('section', {theme: 'survival-diorama'}), mk('section-theme', {bases: {'survival-diorama': magenta}}));
    const other = await still('other', video('other', {theme: 'survival-diorama'}), mk('other-theme', {bases: {chalkboard: magenta}}));
    expect(share(mine, [255, 0, 255]), 'the bases.<id> section of the video\'s base did not apply').toBeGreaterThan(0.001);
    expect(share(other, [255, 0, 255]), 'another base\'s section applied').toBe(0);
  });

  it('a project theme over the base reads the video\'s mascot props and wraps the base Mascot', async () => {
    const theme = path.join(tmp, 'project-theme');
    fs.mkdirSync(theme, {recursive: true});
    // the badge covers the frame in the color of the video's mascot props; without them nothing is added
    fs.writeFileSync(
      path.join(theme, 'index.tsx'),
      [
        "import React from 'react';",
        "import {Mascot as BaseMascot} from '@base-theme';",
        "import {useMascotStyle} from 'inkframe/mascot';",
        'export const Mascot = (p: any) => {',
        '  const {badge} = useMascotStyle() as {badge?: string};',
        '  return <g><BaseMascot {...p} />{badge && p.badge === badge ? <rect x={-4000} y={-4000} width={8000} height={8000} fill={badge} /> : null}</g>;',
        '};',
      ].join('\n'),
    );
    const withProps = await still('mascot', video('mascot', {theme: 'survival-diorama', mascot: {badge: '#ff00ff'}}), theme);
    const without = await still('nomascot', video('nomascot', {theme: 'survival-diorama'}), theme);
    expect(share(withProps, [255, 0, 255]), 'the mascot props did not reach the theme Mascot').toBeGreaterThan(0.05);
    expect(share(without, [255, 0, 255])).toBe(0);
    const viaScript = await still('script2', video('script2', {theme: 'survival-diorama'}), null);
    expect(diffFraction(viaScript, without, 8), 'wrapping the base Mascot changed the picture').toBeLessThanOrEqual(0.001);
  });
});
