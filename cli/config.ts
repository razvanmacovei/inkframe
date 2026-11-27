// Project discovery and the config loader: inkframe.config.json -> <project>/.inkframe/resolved.json
// (docs/CONTRACT.md, section 3). The resolved file is what tools/_ctx.py reads.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isAlwaysOn, type Registry} from './modules';
import {satisfies, validRange} from './semver';

export const CONFIG_FILE = 'inkframe.config.json';
export const VOICE_KINDS = ['elevenlabs', 'edge', 'kokoro', 'placeholder'] as const;
const TOP_KEYS = ['engine', 'name', 'theme', 'paths', 'owner', 'profile', 'profiles', 'voice', 'sound', 'modules'];
const SOUND_MODES = ['library', 'synth'];

export class ConfigError extends Error {}

type Obj = Record<string, unknown>;
export type ModuleSettings = {enabled: boolean} & Obj;
export type Resolved = {
  engine: string;
  version: string;
  home: string;
  project: string;
  name: string;
  themeDir: string;
  paths: Record<string, string>;
  owner: {label: string; inbox?: string; feedback?: string} & Obj;
  profile: string;
  profiles: Record<string, Record<string, Obj>>;
  voice: {default: string; providers: Record<string, Obj>} & Obj;
  sound: {music: string | false; sfx: string | false} & Obj;
  modules: Record<string, ModuleSettings>;
  tokens: Obj;
};

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const kind = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

export function deepMerge<T extends Obj>(base: T, over: Obj | undefined): T {
  const out: Obj = {...base};
  for (const [k, v] of Object.entries(over ?? {})) {
    out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k] as Obj, v) : v;
  }
  return out as T;
}

export const expandHome = (p: string): string => (p === '~' || p.startsWith('~/') ? path.join(os.homedir(), p.slice(1)) : p);

/** Walk up from `start` to the nearest folder that holds inkframe.config.json. */
export function findProject(start: string): string | null {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, CONFIG_FILE))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export function readJson(file: string, label = file): unknown {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    throw new ConfigError(`${label}: cannot read the file`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new ConfigError(`${label}: not valid JSON (${(e as Error).message})`);
  }
}

/** A machine-local override, never committed: deep-merged over inkframe.config.json (a voice id, a
 *  provider's settings, a one-off profile). Objects merge, arrays and scalars replace. */
export const LOCAL_FILE = 'inkframe.local.json';

export const readConfig = (project: string): unknown => {
  const base = readJson(path.join(project, CONFIG_FILE), CONFIG_FILE);
  const local = path.join(project, LOCAL_FILE);
  if (!fs.existsSync(local)) return base;
  const over = readJson(local, LOCAL_FILE);
  if (!isObj(base) || !isObj(over)) throw new ConfigError(`${LOCAL_FILE}: must be a JSON object, like ${CONFIG_FILE}`);
  return deepMerge(base, over);
};

export function engineVersion(home: string): string {
  const pkg = readJson(path.join(home, 'package.json')) as Obj;
  if (typeof pkg.version !== 'string') throw new ConfigError(`${path.join(home, 'package.json')}: "version" is missing`);
  return pkg.version;
}

function loadTokens(home: string, themeDir: string): Obj {
  const base = path.join(home, 'themes', 'default', 'tokens.json');
  let tokens: Obj = fs.existsSync(base) ? (readJson(base) as Obj) : {};
  const own = path.join(themeDir, 'tokens.json');
  if (fs.existsSync(own) && path.resolve(own) !== path.resolve(base)) {
    const t = readJson(own, 'theme tokens.json');
    if (!isObj(t)) throw new ConfigError(`${own}: must be a JSON object`);
    tokens = deepMerge(tokens, t);
  }
  return tokens;
}

export type ResolveInput = {home: string; project: string; raw: unknown; registry: Registry; version?: string};

/** Validate the raw config, apply defaults and resolve every path. Throws ConfigError naming the key. */
export function resolveConfig({home, project, raw, registry, version}: ResolveInput): Resolved {
  const fail = (key: string, msg: string): never => {
    throw new ConfigError(`${CONFIG_FILE}: "${key}" ${msg}`);
  };
  if (!isObj(raw)) throw new ConfigError(`${CONFIG_FILE}: must be a JSON object (got ${kind(raw)})`);
  const cfg = raw;
  for (const k of Object.keys(cfg)) {
    if (!TOP_KEYS.includes(k) && !k.startsWith('_') && !k.startsWith('$')) fail(k, `is not a known key (known: ${TOP_KEYS.join(', ')})`);
  }
  const str = (key: string, v: unknown): string => (typeof v === 'string' && v.length > 0 ? v : fail(key, `must be a non-empty string (got ${kind(v)})`));
  const obj = (key: string, v: unknown): Obj => (isObj(v) ? v : fail(key, `must be an object (got ${kind(v)})`));
  const abs = (p: string): string => path.resolve(project, expandHome(p));

  // engine
  if (cfg.engine === undefined) fail('engine', 'is required: a semver range such as "^0.1"');
  const engine = str('engine', cfg.engine);
  if (!validRange(engine)) fail('engine', `is not a semver range (got "${engine}"; use something like "^0.1")`);
  const ver = version ?? engineVersion(home);
  if (!satisfies(ver, engine)) {
    fail('engine', `wants Inkframe ${engine}, but this engine is ${ver}. Update the engine, or change the range after checking the changelog`);
  }

  const name = cfg.name === undefined ? path.basename(project) : str('name', cfg.name);

  // theme
  let themeDir = path.join(home, 'themes', 'default');
  if (cfg.theme !== undefined) {
    themeDir = abs(str('theme', cfg.theme));
    if (!fs.existsSync(themeDir) || !fs.statSync(themeDir).isDirectory()) fail('theme', `points at ${themeDir}, which is not a folder (omit the key to use the default theme)`);
  }

  // paths
  const paths: Record<string, string> = {videos: abs('videos'), data: abs('channel')};
  if (cfg.paths !== undefined) {
    for (const [k, v] of Object.entries(obj('paths', cfg.paths))) paths[k] = abs(str(`paths.${k}`, v));
  }

  // owner
  const ownerRaw = cfg.owner === undefined ? {} : obj('owner', cfg.owner);
  for (const k of ['label', 'inbox', 'feedback']) if (ownerRaw[k] !== undefined) str(`owner.${k}`, ownerRaw[k]);
  // inbox and feedback only when the config gives them: otherwise the owner module's own settings
  // (under the data path, after the profile) decide, in tools/owner.py
  const owner: Resolved['owner'] = {...ownerRaw, label: (ownerRaw.label as string) ?? 'The owner'};
  for (const k of ['inbox', 'feedback'] as const) {
    if (ownerRaw[k]) owner[k] = abs(ownerRaw[k] as string);
    else delete owner[k];
  }

  // modules: true / false, or an object with "enabled" plus settings
  const modulesRaw = cfg.modules === undefined ? {} : obj('modules', cfg.modules);
  const modules: Record<string, ModuleSettings> = {};
  for (const [k, v] of Object.entries(modulesRaw)) {
    if (typeof v !== 'boolean' && !isObj(v)) fail(`modules.${k}`, `must be true, false or an object with "enabled" plus settings (got ${kind(v)})`);
    if (isObj(v) && v.enabled !== undefined && typeof v.enabled !== 'boolean') fail(`modules.${k}.enabled`, `must be true or false (got ${kind(v.enabled)})`);
    const on = isObj(v) ? v.enabled !== false : v;
    if (isAlwaysOn(k) && !on) fail(`modules.${k}`, 'cannot be turned off: core, draw, motion, sound and qa are always on');
    if (on && !registry.has(k) && !isAlwaysOn(k)) {
      fail(`modules.${k}`, `is on, but there is no such module (no kit/${k}/module.json). Known modules: ${[...registry.keys()].join(', ') || 'none'}`);
    }
  }
  const names = new Set<string>([...registry.keys(), ...Object.keys(modulesRaw).filter(isAlwaysOn)]);
  for (const n of names) {
    const v = modulesRaw[n];
    const settings = isObj(v) ? v : {};
    const enabled = isAlwaysOn(n) ? true : isObj(v) ? v.enabled !== false : v === true;
    modules[n] = {...deepMerge(registry.get(n)?.defaults ?? {}, settings), enabled};
  }
  for (const m of registry.values()) {
    if (!modules[m.name].enabled) continue;
    for (const need of m.requires) {
      if (!registry.has(need) && !isAlwaysOn(need)) fail(`modules.${m.name}`, `requires the module "${need}", which does not exist (no kit/${need}/module.json)`);
      if (!isAlwaysOn(need) && !modules[need]?.enabled) fail(`modules.${m.name}`, `requires the module "${need}", which is off: set "modules.${need}" to true, or turn "${m.name}" off`);
    }
  }

  // profiles: per-profile overrides of module settings (and of voice and sound)
  const profilesRaw = cfg.profiles === undefined ? {} : obj('profiles', cfg.profiles);
  const profiles: Record<string, Record<string, Obj>> = {default: {}};
  for (const [pn, pv] of Object.entries(profilesRaw)) {
    const p = obj(`profiles.${pn}`, pv);
    for (const [mk, mv] of Object.entries(p)) {
      if (mk.startsWith('_')) continue;
      if (!registry.has(mk) && !isAlwaysOn(mk) && mk !== 'voice') {
        fail(`profiles.${pn}.${mk}`, `is not a module (a profile overrides module settings: ${[...registry.keys()].join(', ') || 'none'}, and "voice")`);
      }
      obj(`profiles.${pn}.${mk}`, mv);
    }
    profiles[pn] = p as Record<string, Obj>;
  }
  const profile = cfg.profile === undefined ? 'default' : str('profile', cfg.profile);
  if (!profiles[profile]) fail('profile', `is "${profile}", which is not defined under "profiles" (defined: ${Object.keys(profiles).join(', ')})`);

  // voice: the built-in providers are defaults of the core module
  const voiceRaw = cfg.voice === undefined ? {} : obj('voice', cfg.voice);
  if (voiceRaw.default !== undefined) str('voice.default', voiceRaw.default);
  if (voiceRaw.providers !== undefined) {
    for (const [pn, pv] of Object.entries(obj('voice.providers', voiceRaw.providers))) obj(`voice.providers.${pn}`, pv);
  }
  if (voiceRaw.pronunciations !== undefined) {
    for (const [w, say] of Object.entries(obj('voice.pronunciations', voiceRaw.pronunciations))) str(`voice.pronunciations.${w}`, say);
  }
  const voiceBase = (registry.get('core')?.defaults.voice as Obj | undefined) ?? {};
  const voice = deepMerge({default: 'elevenlabs', providers: {}, ...voiceBase} as Obj, voiceRaw) as Resolved['voice'];
  for (const [pn, pv] of Object.entries(voice.providers)) {
    if (!(VOICE_KINDS as readonly string[]).includes(pv.kind as string)) {
      fail(`voice.providers.${pn}.kind`, `must be one of ${VOICE_KINDS.join(', ')} (got ${JSON.stringify(pv.kind)})`);
    }
  }
  const known = Object.keys(voice.providers);
  if (known.length && !known.includes(voice.default)) fail('voice.default', `is "${voice.default}", which is not a provider (providers: ${known.join(', ')})`);
  if (typeof voice.fallback === 'string' && known.length && !known.includes(voice.fallback)) {
    fail('voice.fallback', `is "${voice.fallback}", which is not a provider (providers: ${known.join(', ')}; use false for no fallback)`);
  }
  // like every other path of the config: relative to the project, ~ for the home folder
  if (typeof voice.configDir === 'string') voice.configDir = abs(voice.configDir);

  // sound
  const soundRaw = cfg.sound === undefined ? {} : obj('sound', cfg.sound);
  for (const k of ['music', 'sfx']) {
    if (soundRaw[k] !== undefined && soundRaw[k] !== false && !SOUND_MODES.includes(soundRaw[k] as string)) {
      fail(`sound.${k}`, `must be "library", "synth" or false (got ${JSON.stringify(soundRaw[k])})`);
    }
  }
  const sound = {music: 'library', sfx: 'library', ...soundRaw} as Resolved['sound'];

  return {engine, version: ver, home, project, name, themeDir, paths, owner, profile, profiles, voice, sound, modules, tokens: loadTokens(home, themeDir)};
}

/** The config used when a command runs outside any project (setup, doctor): engine defaults only. */
export function defaultResolved(home: string, cwd: string, registry: Registry): Resolved {
  return resolveConfig({home, project: cwd, raw: {engine: '*'}, registry});
}

export const resolvedPath = (project: string): string => path.join(project, '.inkframe', 'resolved.json');

/** Write <project>/.inkframe/resolved.json (atomically: several commands may run at once). */
export function writeResolved(r: Resolved): string {
  const file = resolvedPath(r.project);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(r, null, 1) + '\n');
  fs.renameSync(tmp, file);
  return file;
}

export const isEnabled = (r: Resolved, name: string): boolean => isAlwaysOn(name) || r.modules[name]?.enabled === true;
