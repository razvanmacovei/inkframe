// The opt-in themes of v2.2 (tests/themes/new-themes.ts): each one exists, carries the adapted-from
// header, draws every slot it exports at 16:9 and 9:16 without an error, and is a pure function of
// the frame (the same frame twice gives the same markup; no Math.random, no clock). The token half
// of the check is tests/themes/themes.test.ts and tests/tools-core/test_contrast.py (every theme
// folder); the golden stills are tests/render/themes-golden.slow.ts.
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';
import {baseThemeDir, baseThemeId, engineThemeIds} from '../../src/webpack-aliases.mjs';
import {ADAPTED_HEADER, NEW_THEME_IDS} from './new-themes';

let frame = 0;
vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => frame}));

const HOME = path.resolve(import.meta.dirname, '../..');
const THEMES = path.join(HOME, 'themes');

type FC = React.FC<Record<string, unknown>>;
type Theme = {
  Mascot: FC;
  Wordmark?: FC;
  ChapterCard?: FC;
  EndCard?: FC;
  Overlay?: FC;
  props?: Record<string, FC>;
};

const FRAMES = [0, 37, 110, 400];
const AREAS = [
  {w: 1920, h: 1080, short: false},
  {w: 1080, h: 1920, short: true},
];

/** The markup of one element drawn at frame `f`. */
const at = (f: number, el: React.ReactElement): string => {
  frame = f;
  return renderToStaticMarkup(el);
};

/** Every element a theme draws in a video: the slots, and the demo set of its `props`. */
const scenes = (t: Theme): [string, React.ReactElement][] => {
  const P = t.props ?? {};
  const out: [string, React.ReactElement][] = [];
  const svg = (el: React.ReactElement) => <svg viewBox="0 0 1920 1080">{el}</svg>;
  out.push(['Mascot', svg(<t.Mascot x={500} y={900} s={1.2} expr="happy" arms="wave" />)]);
  out.push(['Mascot head', svg(<t.Mascot x={960} y={400} s={1.2} headOnly bob={false} />)]);
  if (t.Wordmark) out.push(['Wordmark', svg(<t.Wordmark size={60} />)]);
  if (t.ChapterCard) {
    out.push(['ChapterCard first', <t.ChapterCard title="One small spark" index={1} duration={60} first />]);
    out.push(['ChapterCard long title', <t.ChapterCard title="Why every big idea starts very small" index={12} duration={60} first={false} />]);
  }
  if (t.EndCard) {
    out.push(['EndCard', <t.EndCard line="see you next time" />]);
    out.push(['EndCard default line', <t.EndCard />]);
  }
  for (const a of AREAS) {
    const tag = a.short ? '9:16' : '16:9';
    const box = (el: React.ReactElement) => <svg viewBox={`0 0 ${a.w} ${a.h}`}>{el}</svg>;
    if (t.Overlay) out.push([`Overlay ${tag}`, box(<t.Overlay {...a} />)]);
    if (P.Backdrop) out.push([`Backdrop ${tag}`, box(<P.Backdrop {...a} />)]);
    if (P.Frame) out.push([`Frame ${tag}`, box(<P.Frame {...a}><t.Mascot x={400} y={a.short ? 1240 : 900} /></P.Frame>)]);
  }
  if (P.Bulb) for (const on of [0, 1]) out.push([`Bulb on=${on}`, <svg><P.Bulb x={900} y={500} s={1.7} on={on} at={48} /></svg>]);
  if (P.Label) out.push(['Label', <svg><P.Label x={900} y={800} size={70} text="one small spark" /></svg>]);
  return out;
};

describe('the v2.2 themes', () => {
  it('are all folders of themes/, so the CLI accepts them as a base theme id', () => {
    const ids = engineThemeIds(HOME);
    for (const id of NEW_THEME_IDS) {
      expect(fs.existsSync(path.join(THEMES, id, 'index.tsx')), `themes/${id}/index.tsx`).toBe(true);
      expect(ids, `${id} is not an engine theme id`).toContain(id);
      expect(baseThemeDir(baseThemeId({script: {theme: id}, config: {}}) as string, HOME)).toBe(path.join(THEMES, id));
    }
  });

  describe.each(NEW_THEME_IDS)('%s', (id) => {
    const dir = path.join(THEMES, id);
    const sources = () => fs.readdirSync(dir).filter((f) => /\.(tsx?|mjs|js)$/.test(f));

    it('starts every source file with the adapted-from header', () => {
      for (const f of sources()) expect(fs.readFileSync(path.join(dir, f), 'utf8').split('\n')[0], `${id}/${f}`).toBe(ADAPTED_HEADER);
    });

    it('names nothing after a creator, a channel or a company', () => {
      for (const f of fs.readdirSync(dir)) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8');
        expect(src, `${id}/${f}`).not.toMatch(/kurzgesagt|bloomberg|coffeezilla|apple|nvidia|macos|sonoma|ghostty|warp terminal|product hunt/i);
      }
    });

    it('never asks for randomness or the clock (seeded noise only)', () => {
      for (const f of sources()) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8');
        expect(src, `${id}/${f}`).not.toMatch(/Math\.random|Date\.now|new Date\(|performance\.now/);
      }
    });

    it('draws every slot and prop, both formats, and the same frame twice gives the same markup', async () => {
      const t = (await import(path.join(dir, 'index.tsx'))) as Theme;
      expect(typeof t.Mascot).toBe('function');
      for (const [name, el] of scenes(t)) {
        for (const f of FRAMES) {
          const a = at(f, el);
          expect(a.length, `${id} ${name} @${f} drew nothing`).toBeGreaterThan(40);
          expect(at(f, el), `${id} ${name} @${f} is not a function of the frame`).toBe(a);
        }
      }
    });

    it('moves: its set or overlay changes over time', async () => {
      const t = (await import(path.join(dir, 'index.tsx'))) as Theme;
      const P = t.props ?? {};
      const el = (
        <svg viewBox="0 0 1920 1080">
          {P.Backdrop && <P.Backdrop w={1920} h={1080} short={false} />}
          {t.Overlay && <t.Overlay w={1920} h={1080} short={false} />}
        </svg>
      );
      expect(at(30, el), `${id}: the set is frozen`).not.toBe(at(90, el));
    });
  });
});
