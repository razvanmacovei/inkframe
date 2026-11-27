// Every theme in themes/ loads and merges over the default theme: the fast half of the theme check.
// The slow half (tests/render/themes.slow.ts) bundles each theme and renders one still.
import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {deepMerge} from '../../src/merge';

const HOME = path.resolve(import.meta.dirname, '../..');
const THEMES = path.join(HOME, 'themes');
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const DEFAULT = read(path.join(THEMES, 'default', 'tokens.json'));
const HEX = /^#[0-9a-f]{6}$/i;
const ids = fs.readdirSync(THEMES).filter((d) => fs.statSync(path.join(THEMES, d)).isDirectory());

/** The leaves of an object as [dotted path, value]. */
const leaves = (o: unknown, at = ''): [string, unknown][] =>
  o && typeof o === 'object' && !Array.isArray(o)
    ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, at ? `${at}.${k}` : k))
    : [[at, o]];

describe('themes', () => {
  it('there is the default theme and at least nine more', () => {
    expect(ids).toContain('default');
    expect(ids.length).toBeGreaterThanOrEqual(10);
  });

  describe.each(ids)('%s', (id) => {
    const dir = path.join(THEMES, id);
    const own = id === 'default' ? {} : read(path.join(dir, 'tokens.json'));
    const merged = deepMerge(DEFAULT, own) as typeof DEFAULT;
    const files = fs.readdirSync(dir).filter((f) => /\.(tsx?|json|md)$/.test(f));

    it('has index.tsx exporting Mascot and a tokens.json', () => {
      const src = fs.readFileSync(path.join(dir, 'index.tsx'), 'utf8');
      expect(src).toMatch(/export const Mascot\b/);
      expect(fs.existsSync(path.join(dir, 'tokens.json'))).toBe(true);
    });

    it('overrides only keys the default theme has, with values of the same kind', () => {
      // the theme's own blocks ("look") and documented engine extensions ("captions.style") are free
      const free = (p: string) => p.startsWith('look.') || p === 'look' || p.startsWith('captions.style') || p.endsWith('_doc');
      const base = new Map(leaves(DEFAULT));
      for (const [p, v] of leaves(own)) {
        if (free(p)) continue;
        expect(base.has(p), `${id}: ${p} is not a default token`).toBe(true);
        const b = base.get(p);
        expect(Array.isArray(v) ? 'array' : typeof v, `${id}: ${p}`).toBe(Array.isArray(b) ? 'array' : typeof b);
      }
    });

    it('keeps the full palette, every color a hex', () => {
      expect(Object.keys(merged.palette).sort()).toEqual(Object.keys(DEFAULT.palette).sort());
      for (const [k, v] of Object.entries(merged.palette)) expect(v, `${id} palette.${k}`).toMatch(HEX);
    });

    it('declares its caption style with hex colors', () => {
      const style = (merged.captions as Record<string, unknown>).style as Record<string, unknown> | undefined;
      if (!style) return;
      for (const k of ['fill', 'active', 'stroke']) if (style[k] !== undefined) expect(style[k], `${id} captions.style.${k}`).toMatch(HEX);
    });

    it('has a chapter-card.json that parses, if any', () => {
      const p = path.join(dir, 'chapter-card.json');
      if (fs.existsSync(p)) expect(typeof read(p).minSeconds).toBe('number');
    });

    it('has no em dash in its files', () => {
      for (const f of files) expect(fs.readFileSync(path.join(dir, f), 'utf8').includes(String.fromCharCode(0x2014)), `${id}/${f}`).toBe(false);
    });
  });
});
