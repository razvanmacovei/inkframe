// `inkframe brand`: the options, where the stills go, the base theme, the check filters and the PNG
// size reader. The render itself is in the e2e suite (tests/e2e/brand.slow.ts).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {BANNER_SAFE, brandBase, brandOutDir, CHECKS, parseBrandArgs, pngSize, STILLS} from '../../cli/brand';

const HOME = path.resolve(import.meta.dirname, '../..');

describe('inkframe brand', () => {
  it('is a core command with the stills of the brand entry', () => {
    const core = JSON.parse(fs.readFileSync(path.join(HOME, 'kit/core/module.json'), 'utf8'));
    const cmd = core.commands.find((c: {name: string}) => c.name === 'brand');
    expect(cmd.run).toEqual(['tsx', 'cli/brand.ts']);
    expect(cmd.args).not.toMatch(/video/);
    const entry = fs.readFileSync(path.join(HOME, 'src/brand-index.tsx'), 'utf8');
    for (const s of STILLS) expect(entry).toContain(`${s.id}: {width: ${s.w}, height: ${s.h}`);
    expect(STILLS.map((s) => [s.file, s.w, s.h])).toEqual([['avatar.png', 800, 800], ['banner.png', 2560, 1440], ['watermark.png', 150, 150]]);
  });

  it('parses --theme and --out in both spellings and refuses anything else', () => {
    expect(parseBrandArgs([])).toEqual({theme: null, out: null});
    expect(parseBrandArgs(['--theme', 'chalkboard', '--out=x'])).toEqual({theme: 'chalkboard', out: 'x'});
    expect(() => parseBrandArgs(['--size', '3'])).toThrow(/unknown option --size/);
    expect(() => parseBrandArgs(['--out'])).toThrow(/--out needs a value/);
  });

  it('writes to <data>/brand, or --out relative to where inkframe ran; no project needs --out', () => {
    expect(brandOutDir({theme: null, out: null}, {paths: {data: '/p/channel'}}, '/cwd')).toBe('/p/channel/brand');
    expect(brandOutDir({theme: null, out: 'art'}, {paths: {data: '/p/channel'}}, '/cwd')).toBe('/cwd/art');
    expect(brandOutDir({theme: null, out: 'art'}, null, '/cwd')).toBe('/cwd/art');
    expect(() => brandOutDir({theme: null, out: null}, null, '/cwd')).toThrow(/no project here.*--out DIR/);
  });

  it('takes the base theme from --theme, else the project default profile, and names the valid ids', () => {
    const cfg = {profile: 'default', profiles: {default: {theme: 'chalkboard'}}};
    expect(brandBase({theme: null, out: null}, cfg, HOME)).toBe('chalkboard');
    expect(brandBase({theme: 'survival-diorama', out: null}, cfg, HOME)).toBe('survival-diorama');
    expect(brandBase({theme: null, out: null}, {profiles: {default: {}}}, HOME)).toBeNull();
    expect(() => brandBase({theme: 'nope', out: null}, null, HOME)).toThrow(/not an engine theme .*survival-diorama/);
  });

  it('outlines and crops the centered 1546x423 safe area and crops the avatar round', () => {
    expect(BANNER_SAFE).toEqual({w: 1546, h: 423});
    expect(CHECKS.safe()).toContain('drawbox=x=507:y=508:w=1546:h=423');
    expect(CHECKS.phone()).toMatch(/^crop=1546:423:507:508,scale=390:-2/);
    expect(CHECKS.round(24)).toMatch(/^scale=24:24.*hypot/);
  });

  it('reads a PNG size from its header', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-png-')), 'a.png');
    const b = Buffer.alloc(24);
    b.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
    b.writeUInt32BE(2560, 16);
    b.writeUInt32BE(1440, 20);
    fs.writeFileSync(f, b);
    expect(pngSize(f)).toEqual({w: 2560, h: 1440});
    fs.writeFileSync(f, 'nope');
    expect(() => pngSize(f)).toThrow(/not a PNG/);
  });
});
