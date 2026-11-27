// `inkframe brand` end to end: a project with a base theme in its default profile renders the avatar,
// the banner and the transparent watermark at their sizes, and the round check crops. Slow (one bundle).
//
//   npm run test:e2e
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {PNG} from 'pngjs';
import {afterAll, describe, expect, it} from 'vitest';

const HOME = path.resolve(import.meta.dirname, '../..');
const CLI = path.join(HOME, 'bin', 'inkframe');
const proj = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-e2e-brand-')));
afterAll(() => fs.rmSync(proj, {recursive: true, force: true}));

const png = (f: string) => PNG.sync.read(fs.readFileSync(f));
const alphaAt = (p: PNG, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3];

describe('inkframe brand', () => {
  it('renders the brand stills and the check images into <data>/brand', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(HOME, 'examples/minimal/inkframe.config.json'), 'utf8'));
    cfg.profiles = {...(cfg.profiles ?? {}), default: {...(cfg.profiles?.default ?? {}), theme: 'survival-diorama'}};
    fs.writeFileSync(path.join(proj, 'inkframe.config.json'), JSON.stringify(cfg, null, 1));
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('INKFRAME_') && k !== 'VIDEO_DIR'));
    const out = execFileSync(CLI, ['--project', proj, 'brand'], {cwd: proj, env, encoding: 'utf8'});
    expect(out).toMatch(/over the base theme survival-diorama/);
    const dir = path.join(proj, cfg.paths?.data ?? 'channel', 'brand');
    const size = (f: string) => {
      const p = png(path.join(dir, f));
      return [p.width, p.height];
    };
    expect(size('avatar.png')).toEqual([800, 800]);
    expect(size('banner.png')).toEqual([2560, 1440]);
    expect(size('watermark.png')).toEqual([150, 150]);
    expect(size('check/avatar-98.png')).toEqual([98, 98]);
    expect(size('check/avatar-24.png')).toEqual([24, 24]);
    expect(size('check/banner-safe-area.png')).toEqual([2560, 1440]);
    expect(size('check/banner-phone.png')).toEqual([390, 106]);
    const wm = png(path.join(dir, 'watermark.png'));
    expect(alphaAt(wm, 0, 0), 'the watermark background is transparent').toBe(0);
    expect(alphaAt(wm, 75, 75)).toBe(255);
    const round = png(path.join(dir, 'check/avatar-98.png'));
    expect(alphaAt(round, 0, 0)).toBe(0);
    expect(alphaAt(round, 49, 49)).toBe(255);
    expect(alphaAt(png(path.join(dir, 'avatar.png')), 0, 0)).toBe(255);
  });
});
