import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll, describe, expect, it} from 'vitest';
import {aliases, hasThumbnails, webpackOverride} from './webpack-aliases.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-alias-'));
const video = path.join(tmp, 'video');
fs.mkdirSync(path.join(video, 'shots'), {recursive: true});
afterAll(() => fs.rmSync(tmp, {recursive: true, force: true}));

describe('bundle aliases', () => {
  const home = '/engine';

  it('points @engine and inkframe at src and @theme at the default theme', () => {
    const a = aliases({home});
    expect(a['@engine']).toBe('/engine/src');
    expect(a.inkframe).toBe('/engine/src');
    expect(a['@theme']).toBe('/engine/themes/default');
    expect(a['@video']).toBeUndefined();
  });

  it('tries a project theme first and falls back to the default theme', () => {
    expect(aliases({home, themeDir: '/project/theme'})['@theme']).toEqual(['/project/theme', '/engine/themes/default']);
    expect(aliases({home, themeDir: '/engine/themes/default'})['@theme']).toBe('/engine/themes/default');
  });

  it('gives a video without thumbnails the empty stand-in, listed before @video', () => {
    expect(hasThumbnails(video)).toBe(false);
    const keys = Object.keys(aliases({home, videoDir: video}));
    expect(aliases({home, videoDir: video})['@video/shots/thumbnails']).toBe('/engine/src/noThumbnails.tsx');
    expect(keys.indexOf('@video/shots/thumbnails')).toBeLessThan(keys.indexOf('@video'));
    fs.writeFileSync(path.join(video, 'shots', 'thumbnails.tsx'), '');
    expect(hasThumbnails(video)).toBe(true);
    expect(aliases({home, videoDir: video})['@video/shots/thumbnails']).toBeUndefined();
  });

  it('lists extra aliases first, so they win', () => {
    expect(Object.keys(aliases({home, extra: {'@engine/draw/stage': '/shim.tsx'}}))[0]).toBe('@engine/draw/stage');
  });

  it('keeps the config it overrides and adds the engine node_modules', () => {
    const c: {mode: string; resolve: {alias: Record<string, unknown>; extensions: string[]; modules?: string[]}} = webpackOverride({home})({
      mode: 'production',
      resolve: {alias: {keep: '/x'}, extensions: ['.ts']},
    });
    expect(c.mode).toBe('production');
    expect(c.resolve.extensions).toEqual(['.ts']);
    expect(c.resolve.alias.keep).toBe('/x');
    expect(c.resolve.alias['@engine']).toBe('/engine/src');
    expect(c.resolve.modules).toEqual(['/engine/node_modules', 'node_modules']);
  });
});
