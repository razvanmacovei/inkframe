import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {ConfigError, findProject, readConfig, resolveConfig, resolvedPath, writeResolved} from '../../cli/config';
import {loadRegistry} from '../../cli/modules';
import {CORE, makeHome, makeProject} from './helpers';

const KIT = {
  ...CORE,
  script: {defaults: {maxWords: 1300, lint: {hype: true}}},
  hooks: {requires: ['script']},
  thumbnail: {defaults: {maxWords: 3}},
};

function resolve(raw: Record<string, unknown>, version?: string) {
  const home = makeHome(KIT, version);
  const project = makeProject(raw);
  const registry = loadRegistry(path.join(home, 'kit'));
  return {home, project, r: () => resolveConfig({home, project, raw: {engine: '^0.1', ...raw}, registry})};
}
const errorOf = (raw: Record<string, unknown>, version?: string): string => {
  try {
    resolve(raw, version).r();
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as Error).message;
  }
  throw new Error('expected a ConfigError');
};

describe('config validation', () => {
  it('deep-merges inkframe.local.json over the config, and only when it exists', () => {
    const project = makeProject({voice: {default: 'placeholder', providers: {elevenlabs: {model: 'm1'}}}, name: 'P'});
    expect((readConfig(project) as any).voice.default).toBe('placeholder');
    fs.writeFileSync(path.join(project, 'inkframe.local.json'), JSON.stringify({voice: {default: 'elevenlabs', providers: {elevenlabs: {voice: 'abc'}}}}));
    const merged = readConfig(project) as any;
    expect(merged.voice.default).toBe('elevenlabs');
    expect(merged.voice.providers.elevenlabs).toEqual({model: 'm1', voice: 'abc'});
    expect(merged.name).toBe('P');
    fs.writeFileSync(path.join(project, 'inkframe.local.json'), '[1]');
    expect(() => readConfig(project)).toThrow(/inkframe.local.json: must be a JSON object/);
  });

  it('names the key in every error', () => {
    expect(errorOf({engine: undefined})).toMatch(/"engine" is required/);
    expect(errorOf({engine: 'latest'})).toMatch(/"engine" is not a semver range/);
    expect(errorOf({paths: {videos: 7}})).toMatch(/"paths\.videos" must be a non-empty string \(got number\)/);
    expect(errorOf({owner: 'me'})).toMatch(/"owner" must be an object \(got string\)/);
    expect(errorOf({sound: {music: 'radio'}})).toMatch(/"sound\.music" must be "library", "synth" or false/);
    expect(errorOf({voice: {pronunciations: {GIF: 7}}})).toMatch(/"voice\.pronunciations\.GIF" must be a non-empty string/);
    expect(errorOf({modules: {script: 'yes'}})).toMatch(/"modules\.script" must be true, false or an object/);
    expect(errorOf({modules: {script: {enabled: 1}}})).toMatch(/"modules\.script\.enabled" must be true or false/);
    expect(errorOf({profile: 'tight'})).toMatch(/"profile" is "tight", which is not defined under "profiles"/);
    expect(errorOf({profiles: {tight: {nosuch: {}}}})).toMatch(/"profiles\.tight\.nosuch" is not a module/);
    expect(errorOf({theme: './nowhere'})).toMatch(/"theme" points at .*nowhere, which is not a folder/);
    expect(errorOf({voice: {providers: {mine: {kind: 'robot'}}}})).toMatch(/"voice\.providers\.mine\.kind" must be one of elevenlabs, edge, kokoro/);
    expect(errorOf({modulez: {}})).toMatch(/"modulez" is not a known key/);
  });

  it('refuses an engine that the range does not cover', () => {
    expect(errorOf({engine: '^0.2'})).toMatch(/"engine" wants Inkframe \^0\.2, but this engine is 0\.1\.0/);
    expect(errorOf({engine: '^0.1'}, '1.0.0')).toMatch(/this engine is 1\.0\.0/);
    expect(resolve({engine: '>=0.1 <2'}, '1.0.0').r().version).toBe('1.0.0');
  });
});

describe('defaults', () => {
  it('fills everything a minimal config leaves out', () => {
    const {home, project, r} = resolve({});
    const c = r();
    expect(c.name).toBe(path.basename(project));
    expect(c.home).toBe(home);
    expect(c.themeDir).toBe(path.join(home, 'themes', 'default'));
    expect(c.paths).toEqual({videos: path.join(project, 'videos'), data: path.join(project, 'channel')});
    expect(c.owner.label).toBe('The owner');
    // no inbox or feedback unless configured: the owner module's settings decide (tools/owner.py)
    expect(c.owner).toEqual({label: 'The owner'});
    expect(c.profile).toBe('default');
    expect(c.profiles).toEqual({default: {}});
    expect(c.sound).toEqual({music: 'library', sfx: 'library'});
    expect(c.voice.default).toBe('elevenlabs');
    expect(c.tokens).toMatchObject({palette: {ink: '#111111'}});
  });

  it('resolves configured paths against the project', () => {
    const c = resolve({paths: {videos: 'v', data: 'data/ch', notes: '/abs/notes'}, owner: {label: 'Sam', inbox: 'in/BOX.md'}}).r();
    expect(c.paths.videos).toBe(path.join(c.project, 'v'));
    expect(c.paths.data).toBe(path.join(c.project, 'data/ch'));
    expect(c.paths.notes).toBe('/abs/notes');
    expect(c.owner).toEqual({label: 'Sam', inbox: path.join(c.project, 'in/BOX.md')});
  });

  it('deep-merges the project theme tokens over the default', () => {
    const {project, r} = resolve({theme: './theme'});
    fs.mkdirSync(path.join(project, 'theme'));
    fs.writeFileSync(path.join(project, 'theme', 'tokens.json'), JSON.stringify({palette: {ink: '#000000', brand: '#ff0000'}}));
    const c = r();
    expect(c.themeDir).toBe(path.join(project, 'theme'));
    expect(c.tokens.palette).toEqual({ink: '#000000', paper: '#ffffff', brand: '#ff0000'});
    expect(c.tokens.mascot).toEqual({tags: ['Mascot', 'LiveMascot']});
  });
});

describe('modules', () => {
  it('core modules are always on, kit modules are off unless enabled', () => {
    const c = resolve({modules: {thumbnail: true}}).r();
    expect(c.modules.core.enabled).toBe(true);
    expect(c.modules.qa).toEqual({longMinS: 420, longWarnS: 570, enabled: true});
    expect(c.modules.thumbnail).toEqual({maxWords: 3, enabled: true});
    expect(c.modules.script).toEqual({maxWords: 1300, lint: {hype: true}, enabled: false});
  });

  it('merges module settings over the manifest defaults', () => {
    const c = resolve({modules: {script: {maxWords: 900, lint: {narrator: false}}, thumbnail: {enabled: false, maxWords: 2}}}).r();
    expect(c.modules.script).toEqual({maxWords: 900, lint: {hype: true, narrator: false}, enabled: true});
    expect(c.modules.thumbnail).toEqual({maxWords: 2, enabled: false});
  });

  it('checks requires', () => {
    expect(errorOf({modules: {hooks: true}})).toMatch(/"modules\.hooks" requires the module "script", which is off/);
    expect(resolve({modules: {hooks: true, script: true}}).r().modules.hooks.enabled).toBe(true);
  });

  it('refuses an unknown module that is on, ignores one that is off, keeps core on', () => {
    expect(errorOf({modules: {teleport: true}})).toMatch(/"modules\.teleport" is on, but there is no such module/);
    expect(resolve({modules: {teleport: false}}).r().modules.teleport).toBeUndefined();
    expect(errorOf({modules: {qa: false}})).toMatch(/"modules\.qa" cannot be turned off/);
  });
});

describe('profiles and resolved.json', () => {
  it('writes profile overrides to resolved.json without baking them into the module settings', () => {
    const {project, r} = resolve({profile: 'tight', profiles: {tight: {qa: {longMinS: 300}}, deep: {qa: {longMinS: 600}, script: {maxWords: 2400}}}});
    const file = writeResolved(r());
    expect(file).toBe(resolvedPath(project));
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(Object.keys(onDisk)).toEqual(expect.arrayContaining(['engine', 'home', 'project', 'name', 'themeDir', 'paths', 'owner', 'profile', 'profiles', 'voice', 'sound', 'modules', 'tokens']));
    expect(onDisk.profile).toBe('tight');
    expect(onDisk.profiles.tight.qa.longMinS).toBe(300);
    expect(onDisk.profiles.deep.script.maxWords).toBe(2400);
    expect(onDisk.profiles.default).toEqual({});
    // the video's own profile is applied by the tool (tools/_ctx.py), so the base stays the default
    expect(onDisk.modules.qa.longMinS).toBe(420);
  });
});

describe('project discovery', () => {
  it('walks up to the nearest inkframe.config.json', () => {
    const project = makeProject();
    const deep = path.join(project, 'videos', 'demo');
    expect(findProject(deep)).toBe(project);
    expect(findProject(path.parse(project).root)).toBeNull();
  });
});

describe('voice.configDir', () => {
  it('is resolved against the project, like every other path, and ~ is the home folder', () => {
    const {project, r} = resolve({voice: {configDir: 'keys'}});
    expect(r().voice.configDir).toBe(path.join(project, 'keys'));
    expect(resolve({voice: {configDir: '~/.config/x'}}).r().voice.configDir).toBe(path.join(os.homedir(), '.config/x'));
  });
});
