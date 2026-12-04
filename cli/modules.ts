// The module registry: every kit/<name>/module.json (docs/CONTRACT.md, section 4).
import fs from 'node:fs';
import path from 'node:path';

export const ALWAYS_ON = ['core', 'draw', 'motion', 'sound', 'qa'] as const;
export const STAGES = ['check', 'voice', 'sound', 'assets', 'typecheck', 'design', 'render', 'motionqa', 'docs', 'qa', 'reviewer', 'publish'] as const;
export type Stage = (typeof STAGES)[number];
export const RUNNERS = ['python', 'node', 'tsx'] as const;
/** Commands the CLI implements itself. A module command of the same name is never reached. */
export const BUILTINS = ['all', 'modules', 'doctor', 'init', 'new', 'skills', 'help'] as const;

export type Command = {
  module: string;
  name: string;
  run: string[];
  args: string;
  help: string;
  /** Load the voice provider keys (key files of config.voice) into the environment of this command. */
  voiceKeys: boolean;
};
export type Gate = {
  module: string;
  stage: Stage;
  id: string;
  run: string[];
  severity: 'fail' | 'warn';
  when: 'before' | 'after';
};
export type Manifest = {
  name: string;
  dir: string;
  description: string;
  requires: string[];
  defaults: Record<string, unknown>;
  commands: Command[];
  gates: Gate[];
  skills: string[];
};
export type Registry = Map<string, Manifest>;

export class ManifestError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function checkRun(where: string, run: unknown): string[] {
  if (!isStrArr(run) || run.length < 2) throw new ManifestError(`${where}: "run" must be an array like ["python", "tools/x.py"]`);
  if (!(RUNNERS as readonly string[]).includes(run[0])) {
    throw new ManifestError(`${where}: "run" must start with one of ${RUNNERS.join(', ')} (got "${run[0]}")`);
  }
  return run;
}

export function parseManifest(file: string): Manifest {
  const where = file;
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new ManifestError(`${where}: not valid JSON (${(e as Error).message})`);
  }
  if (!isObj(raw)) throw new ManifestError(`${where}: must be a JSON object`);
  const dir = path.dirname(file);
  const name = raw.name;
  if (typeof name !== 'string' || !name) throw new ManifestError(`${where}: "name" is missing`);
  if (name !== path.basename(dir)) throw new ManifestError(`${where}: "name" is "${name}" but the folder is "${path.basename(dir)}"`);
  if (raw.requires !== undefined && !isStrArr(raw.requires)) throw new ManifestError(`${where}: "requires" must be an array of module names`);
  if (raw.defaults !== undefined && !isObj(raw.defaults)) throw new ManifestError(`${where}: "defaults" must be an object`);
  if (raw.skills !== undefined && !isStrArr(raw.skills)) throw new ManifestError(`${where}: "skills" must be an array of skill names`);
  const commands: Command[] = [];
  for (const [i, c] of ((raw.commands as unknown[]) ?? []).entries()) {
    const w = `${where}: commands[${i}]`;
    if (!isObj(c) || typeof c.name !== 'string' || !c.name) throw new ManifestError(`${w}: "name" is missing`);
    commands.push({
      module: name,
      name: c.name,
      run: checkRun(`${w} (${c.name})`, c.run),
      args: typeof c.args === 'string' ? c.args : '',
      help: typeof c.help === 'string' ? c.help : '',
      voiceKeys: c.voiceKeys === true,
    });
  }
  const gates: Gate[] = [];
  for (const [i, g] of ((raw.gates as unknown[]) ?? []).entries()) {
    const w = `${where}: gates[${i}]`;
    if (!isObj(g) || typeof g.id !== 'string' || !g.id) throw new ManifestError(`${w}: "id" is missing`);
    if (!(STAGES as readonly string[]).includes(g.stage as string)) {
      throw new ManifestError(`${w} (${g.id}): "stage" must be one of ${STAGES.join(', ')} (got ${JSON.stringify(g.stage)})`);
    }
    const severity = g.severity ?? 'fail';
    if (severity !== 'fail' && severity !== 'warn') throw new ManifestError(`${w} (${g.id}): "severity" must be "fail" or "warn"`);
    const when = g.when ?? 'after';
    if (when !== 'before' && when !== 'after') throw new ManifestError(`${w} (${g.id}): "when" must be "before" or "after"`);
    gates.push({module: name, stage: g.stage as Stage, id: g.id, run: checkRun(`${w} (${g.id})`, g.run), severity, when});
  }
  return {
    name,
    dir,
    description: typeof raw.description === 'string' ? raw.description : '',
    requires: (raw.requires as string[]) ?? [],
    defaults: (raw.defaults as Record<string, unknown>) ?? {},
    commands,
    gates,
    skills: (raw.skills as string[]) ?? [],
  };
}

/** Every module under `kitDir`, by name, in alphabetical order. */
export function loadRegistry(kitDir: string): Registry {
  const reg: Registry = new Map();
  if (!fs.existsSync(kitDir)) return reg;
  for (const d of fs.readdirSync(kitDir).sort()) {
    const f = path.join(kitDir, d, 'module.json');
    if (fs.existsSync(f)) reg.set(d, parseManifest(f));
  }
  return reg;
}

export const isAlwaysOn = (name: string): boolean => (ALWAYS_ON as readonly string[]).includes(name);

/** Enabled modules, in registry order. `enabled` comes from the resolved config. */
export function enabledModules(reg: Registry, enabled: (name: string) => boolean): Manifest[] {
  return [...reg.values()].filter((m) => enabled(m.name));
}

export type CommandLookup =
  | {kind: 'found'; command: Command}
  | {kind: 'disabled'; command: Command}
  | {kind: 'unknown'};

/** A command by name: from an enabled module first, else from a module that is off. */
export function findCommand(reg: Registry, enabled: (name: string) => boolean, name: string): CommandLookup {
  let off: Command | null = null;
  for (const m of reg.values()) {
    const c = m.commands.find((x) => x.name === name);
    if (!c) continue;
    if (enabled(m.name)) return {kind: 'found', command: c};
    off ??= c;
  }
  return off ? {kind: 'disabled', command: off} : {kind: 'unknown'};
}

/** The core step of a stage: the command of that name declared by an always-on module. */
export function coreStep(reg: Registry, name: string): Command | null {
  for (const m of reg.values()) {
    if (!isAlwaysOn(m.name)) continue;
    const c = m.commands.find((x) => x.name === name);
    if (c) return c;
  }
  return null;
}

/** The names a stage runs as core steps, in order. */
export const stageSteps = (stage: Stage): string[] => (stage === 'render' ? ['render', 'stills'] : [stage]);

/** The stage a command is the core step of, or null. */
export function stageOf(reg: Registry, command: Command): Stage | null {
  if (!isAlwaysOn(command.module)) return null;
  const stage = STAGES.find((s) => s === command.name);
  return stage && coreStep(reg, stage) === command ? stage : null;
}

export function gatesFor(reg: Registry, enabled: (name: string) => boolean, stage: Stage, when: 'before' | 'after'): Gate[] {
  return enabledModules(reg, enabled).flatMap((m) => m.gates.filter((g) => g.stage === stage && g.when === when));
}

/** Problems worth showing in `inkframe doctor`: shadowed and duplicate command names. */
export function registryWarnings(reg: Registry): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const m of reg.values()) {
    for (const c of m.commands) {
      if ((BUILTINS as readonly string[]).includes(c.name)) out.push(`module "${m.name}" declares the command "${c.name}", which is a built-in and is never reached`);
      const first = seen.get(c.name);
      if (first) out.push(`command "${c.name}" is declared by both "${first}" and "${m.name}": "${first}" wins when both are on`);
      else seen.set(c.name, m.name);
    }
  }
  return out;
}
