// A base theme per video (script.json "theme" or profiles.<p>.theme), with the project theme on top:
// the config checks, the token layering, the bundle aliases, the render cache key, the typecheck paths,
// and the video's mascot props reaching every Mascot drawn through the theme slot.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterAll, describe, expect, it, vi} from 'vitest';
import {ConfigError, loadTokens, resolveConfig, videoBaseTheme} from '../../cli/config';
import {videoTsconfig} from '../../cli/core';
import {loadRegistry} from '../../cli/modules';
import {themeDigest} from '../../cli/render';
import {applyLetterboxToLayout, fitLayoutToLetterbox, layerTokens} from '../../src/merge';
import {aliases, baseThemeDir, baseThemeId, engineThemeIds, themeLayers, webpackOverride} from '../../src/webpack-aliases.mjs';
import {CORE, makeHome, makeProject, run} from '../cli/helpers';

const HOME = path.resolve(import.meta.dirname, '../..');
const DFLT = path.join(HOME, 'themes', 'default');
const SURV = path.join(HOME, 'themes', 'survival-diorama');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-base-theme-'));
afterAll(() => fs.rmSync(tmp, {recursive: true, force: true}));

const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));

// the theme slot's lookup with a stand-in Mascot that prints the props it gets
vi.mock('@project-theme', () => ({Mascot: (p: Record<string, unknown>) => React.createElement('i', {'data-p': JSON.stringify(p)})}));

describe('layerTokens', () => {
  const dflt = {palette: {ink: '#000', paper: '#fff', red: '#f00'}, type: {size: 10}};
  const base = {palette: {paper: '#222', red: '#a00'}};
  const project = {palette: {ink: '#111'}, bases: {night: {palette: {red: '#0f0'}}, day: {palette: {red: '#00f'}}}};

  it('lays the base, the project, then the project section of that base, later wins', () => {
    expect(layerTokens(dflt, base, project, 'night')).toEqual({palette: {ink: '#111', paper: '#222', red: '#0f0'}, type: {size: 10}});
    expect(layerTokens(dflt, base, project, 'other')).toEqual({palette: {ink: '#111', paper: '#222', red: '#a00'}, type: {size: 10}});
  });

  it('without a base it is the project over the defaults, as before', () => {
    expect(layerTokens(dflt, base, {palette: {ink: '#111'}}, null)).toEqual({palette: {ink: '#111', paper: '#fff', red: '#f00'}, type: {size: 10}});
    expect(layerTokens(dflt, dflt, dflt, null)).toEqual(dflt);
  });

  it('merging a layer twice changes nothing (no project theme: @theme/tokens.json is the base file)', () => {
    expect(layerTokens(dflt, base, base, 'night')).toEqual(layerTokens(dflt, base, null, 'night'));
  });
});

describe('layout.long respects letterbox bars', () => {
  const long = {
    _doc: 'grid',
    safe: [60, 50, 1860, 900],
    title: [140, 50, 1780, 280],
    mascot: [90, 300, 760, 900],
    diagram: [800, 270, 1830, 870],
    center: [360, 260, 1560, 870],
  };
  const dflt = {layout: {long, short: {safe: [140, 120, 940, 1250]}}, framing: {letterbox: 0, titleSafe: 0.05}};

  it('applyLetterboxToLayout is a no-op at 0, and raises y0 under a 92 px bar', () => {
    expect(applyLetterboxToLayout(long, 0)).toBe(long);
    const fitted = applyLetterboxToLayout(long, 92) as typeof long;
    expect(fitted.safe).toEqual([60, 92, 1860, 900]);
    expect(fitted.title).toEqual([140, 92, 1780, 280]);
    expect(fitted.mascot).toEqual([90, 300, 760, 900]); // already below the bar
    expect(fitted.center).toEqual([360, 260, 1560, 870]);
    expect(fitted._doc).toBe('grid');
    // a box that ran into the bottom bar is clamped; default boxes already sit above 988
    expect(applyLetterboxToLayout({safe: [60, 50, 1860, 1040]}, 92).safe).toEqual([60, 92, 1860, 988]);
  });

  it('layerTokens with no bars leaves the default grid alone', () => {
    expect(layerTokens(dflt, null, null, null)).toEqual(dflt);
    expect((layerTokens(dflt, {palette: {ink: '#111'}}, null, 'x') as typeof dflt).layout.long.safe).toEqual([60, 50, 1860, 900]);
  });

  it('a theme with framing.letterbox 92 (survival-diorama) insets safe and title from the bars', () => {
    const merged = layerTokens(dflt, {framing: {letterbox: 92}}, null, 'survival-diorama') as typeof dflt;
    expect(merged.framing.letterbox).toBe(92);
    expect(merged.layout.long.safe).toEqual([60, 92, 1860, 900]);
    expect(merged.layout.long.title).toEqual([140, 92, 1780, 280]);
    expect(merged.layout.short.safe).toEqual([140, 120, 940, 1250]); // shorts have no letterbox
    // default tokens themselves are not mutated
    expect(dflt.layout.long.safe).toEqual([60, 50, 1860, 900]);
  });

  it('fitLayoutToLetterbox is idempotent and a no-op without bars', () => {
    expect(fitLayoutToLetterbox(dflt)).toBe(dflt);
    const once = fitLayoutToLetterbox({...dflt, framing: {letterbox: 92, titleSafe: 0.05}});
    expect(fitLayoutToLetterbox(once)).toEqual(once);
  });
});

describe('base theme resolution', () => {
  it('lists the engine themes, the default included', () => {
    const ids = engineThemeIds(HOME);
    expect(ids).toContain('default');
    expect(ids).toContain('survival-diorama');
    expect(ids.length).toBeGreaterThanOrEqual(11);
  });

  it('reads script.json "theme", else the profile\'s, and the script wins', () => {
    const config = {profile: 'night', profiles: {default: {}, night: {theme: 'midnight-noir'}}};
    expect(baseThemeId({script: {}, config})).toBe('midnight-noir');
    expect(baseThemeId({script: {theme: 'chalkboard'}, config})).toBe('chalkboard');
    expect(baseThemeId({script: {profile: 'default'}, config})).toBeNull();
    expect(baseThemeId({script: null, config: null})).toBeNull();
    const video = path.join(tmp, 'v1');
    fs.mkdirSync(video, {recursive: true});
    fs.writeFileSync(path.join(video, 'script.json'), JSON.stringify({theme: 'survival-diorama'}));
    expect(baseThemeId({videoDir: video, config: null})).toBe('survival-diorama');
  });

  it('refuses an id that is not an engine theme, naming the valid ones', () => {
    expect(baseThemeDir('survival-diorama', HOME)).toBe(SURV);
    expect(() => baseThemeDir('nope', HOME)).toThrow(/theme "nope" is not an engine theme .*valid ids: .*survival-diorama/);
    expect(() => baseThemeDir('../default', HOME)).toThrow(/not an engine theme/);
  });

  it('orders the layers project, base, default, and never puts the default first', () => {
    expect(themeLayers({home: HOME, themeDir: '/p/theme', baseDir: SURV})).toEqual(['/p/theme', SURV, DFLT]);
    expect(themeLayers({home: HOME, themeDir: DFLT, baseDir: SURV})).toEqual([SURV, DFLT]);
    expect(themeLayers({home: HOME, themeDir: SURV, baseDir: SURV})).toEqual([SURV, DFLT]);
    expect(themeLayers({home: HOME, themeDir: DFLT})).toEqual([DFLT]);
  });
});

describe('bundle aliases with a base theme', () => {
  it('puts the base under the project theme and makes it reachable as @base-theme', () => {
    const a = aliases({home: HOME, themeDir: '/p/theme', baseTheme: 'survival-diorama'});
    expect(a['@theme']).toEqual(['/p/theme', SURV, DFLT]);
    expect(a['@project-theme']).toEqual(['/p/theme', SURV, DFLT]);
    expect(a['@base-theme']).toEqual([SURV, DFLT]);
    expect(a['@theme$']).toBe(path.join(HOME, 'src', 'theme-entry.tsx'));
    const keys = Object.keys(a);
    expect(keys.indexOf('@theme$')).toBeLessThan(keys.indexOf('@theme'));
  });

  it('without one, @theme and @base-theme are what they were (the base is the default)', () => {
    const a = aliases({home: HOME, themeDir: '/p/theme', baseTheme: null});
    expect(a['@theme']).toEqual(['/p/theme', DFLT]);
    expect(a['@base-theme']).toBe(DFLT);
  });

  it('reads the base from the video, and an explicit option wins', () => {
    const video = path.join(tmp, 'v2');
    fs.mkdirSync(path.join(video, 'shots'), {recursive: true});
    fs.writeFileSync(path.join(video, 'script.json'), JSON.stringify({theme: 'survival-diorama'}));
    expect(aliases({home: HOME, videoDir: video})['@theme']).toEqual([SURV, DFLT]);
    expect(aliases({home: HOME, videoDir: video, baseTheme: null})['@theme']).toBe(DFLT);
  });

  it('defines the base id for the tokens only when there is one', () => {
    const cfg = {mode: 'production', plugins: [] as unknown[], resolve: {alias: {}}};
    const withBase = webpackOverride({home: HOME, baseTheme: 'survival-diorama'})(cfg);
    expect(withBase.plugins).toHaveLength(1);
    expect((withBase.plugins[0] as {definitions: Record<string, string>}).definitions.__INKFRAME_BASE_THEME__).toBe('"survival-diorama"');
    expect(webpackOverride({home: HOME, baseTheme: null})(cfg).plugins).toHaveLength(0);
  });
});

describe('render cache key and typecheck', () => {
  it('keeps the theme digest of a video without a base, and changes it with one', () => {
    const plain = themeDigest(HOME, DFLT);
    expect(themeDigest(HOME, DFLT, null)).toBe(plain);
    const night = themeDigest(HOME, DFLT, {id: 'survival-diorama', dir: SURV});
    expect(night).not.toBe(plain);
    expect(themeDigest(HOME, DFLT, {id: 'chalkboard', dir: path.join(HOME, 'themes', 'chalkboard')})).not.toBe(night);
  });

  it('typechecks against the same layers', () => {
    const t = videoTsconfig(HOME, '/v', '/p/theme', SURV) as {compilerOptions: {paths: Record<string, string[]>}; include: string[]};
    expect(t.compilerOptions.paths['@theme/*']).toEqual(['/p/theme/*', `${SURV}/*`, `${DFLT}/*`]);
    expect(t.compilerOptions.paths['@base-theme']).toEqual([`${SURV}/index`, `${DFLT}/index`]);
    expect(t.include).toContain(SURV);
    const plain = videoTsconfig(HOME, '/v', DFLT) as {compilerOptions: {paths: Record<string, string[]>}};
    expect(plain.compilerOptions.paths['@theme']).toEqual([`${DFLT}/index`]);
  });
});

describe('config: profiles.<p>.theme and script.json "theme"', () => {
  const kitHome = () => {
    const home = makeHome(CORE);
    fs.mkdirSync(path.join(home, 'themes', 'night'));
    fs.writeFileSync(path.join(home, 'themes', 'night', 'tokens.json'), JSON.stringify({palette: {paper: '#000000'}}));
    return home;
  };
  const resolve = (home: string, raw: Record<string, unknown>) =>
    resolveConfig({home, project: makeProject(raw), raw: {engine: '^0.1', ...raw}, registry: loadRegistry(path.join(home, 'kit'))});

  it('accepts an engine theme id in a profile and refuses any other, naming the valid ids', () => {
    const home = kitHome();
    expect(resolve(home, {profiles: {dark: {theme: 'night'}}}).profiles.dark.theme).toBe('night');
    expect(() => resolve(home, {profiles: {dark: {theme: 'day'}}})).toThrow(ConfigError);
    expect(() => resolve(home, {profiles: {dark: {theme: 'day'}}})).toThrow(/profiles\.dark: "theme" is "day", which is not an engine theme\. Valid ids: default, night/);
    expect(() => resolve(home, {profiles: {dark: {theme: 3}}})).toThrow(/"profiles\.dark\.theme" must be a non-empty string/);
  });

  it('resolves a video\'s base (script first, then the profile) and refuses an unknown id', () => {
    const home = kitHome();
    const r = resolve(home, {profile: 'dark', profiles: {dark: {theme: 'night'}}});
    const video = path.join(r.project, 'videos', 'demo');
    expect(videoBaseTheme(r, video)).toEqual({id: 'night', dir: path.join(home, 'themes', 'night')});
    fs.writeFileSync(path.join(video, 'script.json'), JSON.stringify({theme: 'default'}));
    expect(videoBaseTheme(r, video)?.id).toBe('default');
    fs.writeFileSync(path.join(video, 'script.json'), JSON.stringify({theme: 'sunrise'}));
    expect(() => videoBaseTheme(r, video)).toThrow(/demo\/script\.json: "theme" is "sunrise", which is not an engine theme\. Valid ids: default, night/);
  });

  it('a command on a video with an unknown base theme is a config error (exit 2) and nothing runs', async () => {
    const home = kitHome();
    const project = makeProject();
    fs.writeFileSync(path.join(project, 'videos', 'demo', 'script.json'), JSON.stringify({title: 'd', theme: 'sunrise', scenes: []}));
    const res = await run(home, project, ['render', 'demo']);
    expect(res.code).toBe(2);
    expect(res.err).toMatch(/"theme" is "sunrise", which is not an engine theme\. Valid ids: default, night/);
    expect(fs.existsSync(path.join(project, 'videos', 'demo', 'log.txt'))).toBe(false);
    expect((await run(home, project, ['all', 'demo'])).code).toBe(2);
  });

  it('loadTokens layers the base and the project section, and is unchanged without a base', () => {
    const theme = path.join(tmp, 'theme');
    fs.mkdirSync(theme, {recursive: true});
    fs.writeFileSync(path.join(theme, 'tokens.json'), JSON.stringify({palette: {ink: '#123456'}, bases: {'survival-diorama': {palette: {red: '#00ff00'}}}}));
    const surv = read(path.join(SURV, 'tokens.json'));
    const t = loadTokens(HOME, theme, {id: 'survival-diorama', dir: SURV}) as {palette: Record<string, string>};
    expect(t.palette.ink).toBe('#123456');
    expect(t.palette.red).toBe('#00ff00');
    expect(t.palette.paper).toBe(surv.palette.paper);
    expect('bases' in t).toBe(false);
    const plain = loadTokens(HOME, theme) as {palette: Record<string, string>};
    expect(plain.palette.paper).toBe(read(path.join(DFLT, 'tokens.json')).palette.paper);
    expect(loadTokens(HOME, DFLT)).toEqual(read(path.join(DFLT, 'tokens.json')));
  });
});

describe('mascot props per video', () => {
  it('reach the theme Mascot through the slot and through @theme, and the shot\'s own props win', async () => {
    const {Mascot} = await import('../../src/slots');
    const entry = await import('../../src/theme-entry');
    const {MascotStyleProvider, useMascotStyle, mascotStyleOf} = await import('../../src/mascot');
    const html = (el: React.ReactElement) => renderToStaticMarkup(React.createElement(MascotStyleProvider, {value: {outfit: 'parka', expr: 'calm'}}, el));
    const props = (s: string) => JSON.parse(s.match(/data-p="([^"]*)"/)![1].replace(/&quot;/g, '"'));
    expect(props(html(React.createElement(Mascot, {x: 1, expr: 'happy'} as never)))).toEqual({outfit: 'parka', expr: 'happy', x: 1});
    expect(props(html(React.createElement(entry.Mascot, {x: 2} as never)))).toEqual({outfit: 'parka', expr: 'calm', x: 2});
    expect(props(renderToStaticMarkup(React.createElement(Mascot, {x: 3} as never)))).toEqual({x: 3});
    const Probe = () => React.createElement('b', null, JSON.stringify(useMascotStyle()));
    expect(renderToStaticMarkup(React.createElement(MascotStyleProvider, {value: {a: 1}}, React.createElement(Probe)))).toContain('{&quot;a&quot;:1}');
    expect(mascotStyleOf(['x'])).toEqual({});
    expect(mascotStyleOf(null)).toEqual({});
  });
});
