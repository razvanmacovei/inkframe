// Running a module command or gate: the runner (python, node, tsx), the environment and the video argument.
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {expandHome, resolvedPath, type Resolved} from './config';
import type {Command} from './modules';

export class RunError extends Error {}

export type ExecResult = {code: number; output: string};
export type ExecOptions = {env: NodeJS.ProcessEnv; cwd: string; capture?: boolean; quiet?: boolean};
/** Runs one process. Injectable so the stage runner can be tested without spawning. */
export type Exec = (argv: string[], opts: ExecOptions) => Promise<ExecResult>;

/** ["python", "tools/x.py"] -> the real program and its arguments, relative to the engine root. */
export function resolveRun(home: string, run: string[]): string[] {
  const [runner, ...rest] = run;
  if (runner === 'python') {
    const py = path.join(home, '.venv', 'bin', 'python');
    if (!fs.existsSync(py)) throw new RunError(`Python venv missing (${py}). Run: inkframe setup`);
    return [py, ...rest];
  }
  if (runner === 'node') return [process.execPath, ...rest];
  if (runner === 'tsx') {
    const tsx = path.join(home, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    if (!fs.existsSync(tsx)) throw new RunError('node_modules missing. Run: inkframe setup');
    return [process.execPath, tsx, ...rest];
  }
  throw new RunError(`unknown runner "${runner}" (python, node or tsx)`);
}

/** The environment every command and gate runs with (docs/CONTRACT.md, section 4). */
export function buildEnv(r: Resolved, video: string | null, base: NodeJS.ProcessEnv = process.env, hasConfig = true): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {...base, INKFRAME_HOME: r.home, INKFRAME_PROJECT: r.project, INKFRAME_THEME: r.themeDir, INKFRAME_CWD: base.INKFRAME_CWD ?? process.cwd()};
  if (hasConfig) env.INKFRAME_CONFIG = resolvedPath(r.project);
  else delete env.INKFRAME_CONFIG;
  if (video) env.VIDEO_DIR = video;
  else delete env.VIDEO_DIR;
  return env;
}

/** Read one variable from a KEY=value file. The value is never logged. */
export function readKeyFile(file: string, name: string): string | null {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || m[1] !== name) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (v) return v;
  }
  return null;
}

export type VoiceKey = {provider: string; env: string; file: string | null; present: boolean; source: 'environment' | 'key file' | 'missing'};

/** Where each voice provider's key would come from. Never returns the key itself. */
export function voiceKeys(r: Resolved, base: NodeJS.ProcessEnv = process.env): VoiceKey[] {
  const dir = typeof r.voice.configDir === 'string' ? r.voice.configDir : expandHome('~/.config/inkframe');
  const out: VoiceKey[] = [];
  for (const [provider, p] of Object.entries(r.voice.providers)) {
    if (typeof p.env !== 'string' || !p.env) continue;
    const file = typeof p.keyFile === 'string' && p.keyFile ? path.resolve(dir, expandHome(p.keyFile)) : null;
    const inEnv = Boolean(base[p.env]?.trim());
    const inFile = !inEnv && file !== null && readKeyFile(file, p.env) !== null;
    out.push({provider, env: p.env, file, present: inEnv || inFile, source: inEnv ? 'environment' : inFile ? 'key file' : 'missing'});
  }
  return out;
}

/** Put the provider keys found in key files into `env` (variables already set win). */
export function loadVoiceKeys(r: Resolved, env: NodeJS.ProcessEnv): void {
  for (const k of voiceKeys(r, env)) {
    if (k.source !== 'key file' || !k.file) continue;
    const v = readKeyFile(k.file, k.env);
    if (v) env[k.env] = v;
  }
}

/** The environment variable names of the configured voice providers' keys. */
export const voiceKeyNames = (r: Resolved): string[] =>
  [...new Set(Object.values(r.voice.providers).map((p) => p.env).filter((e): e is string => typeof e === 'string' && e.length > 0))];

/** Remove every voice provider key from `env`: only a command declared with "voiceKeys" gets them. */
export function dropVoiceKeys(r: Resolved, env: NodeJS.ProcessEnv): void {
  for (const name of voiceKeyNames(r)) delete env[name];
}

/** Where a command takes its video: first argument (required or optional), somewhere in the line, or not at all. */
export const takesVideo = (c: Command): 'required' | 'optional' | 'anywhere' | 'none' =>
  c.args.startsWith('<video>') ? 'required' : c.args.startsWith('[video]') ? 'optional' : /[<[]video[>\]]/.test(c.args) ? 'anywhere' : 'none';

export function findVideo(r: Resolved, arg: string, cwd: string): string | null {
  const candidates = [path.resolve(cwd, arg), path.resolve(r.paths.videos, arg)];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'script.json'))) return fs.realpathSync(c);
  }
  return null;
}

export function requireVideo(r: Resolved, arg: string | undefined, cwd: string, usage: string): string {
  if (!arg || arg.startsWith('-')) throw new RunError(`a video is required: ${usage}`);
  const v = findVideo(r, arg, cwd);
  if (v) return v;
  throw new RunError(`no video "${arg}": looked for a folder with script.json at ${path.resolve(cwd, arg)} and ${path.resolve(r.paths.videos, arg)}`);
}

/**
 * Split the command line of a module command into its video (if it takes one) and the arguments to pass.
 * The video argument is replaced by its absolute folder; everything else is passed through untouched.
 */
export function splitVideoArg(r: Resolved, c: Command, args: string[], cwd: string): {video: string | null; rest: string[]} {
  const mode = takesVideo(c);
  if (mode === 'none') return {video: null, rest: args};
  if (mode === 'required') return {video: requireVideo(r, args[0], cwd, `inkframe ${c.name} ${c.args}`), rest: args.slice(1)};
  if (mode === 'optional') {
    const v = args[0] && !args[0].startsWith('-') ? findVideo(r, args[0], cwd) : null;
    if (v) return {video: v, rest: args.slice(1)};
    // a first word that is neither a flag nor a literal word of the usage ("voice check") was meant
    // as a video: a typo is reported, never passed on as if no video had been given
    const literal = new Set(c.args.split(/[\s|]+/).filter((w) => /^[A-Za-z][\w-]*$/.test(w)));
    if (args[0] && !args[0].startsWith('-') && !literal.has(args[0])) {
      throw new RunError(`no video "${args[0]}": looked for a folder with script.json at ${path.resolve(cwd, args[0])} and ${path.resolve(r.paths.videos, args[0])} (usage: inkframe ${c.name} ${c.args})`);
    }
    return {video: null, rest: args};
  }
  // "anywhere" (for example `owner approve <video> <what>`): the first argument that names a video
  for (const [i, a] of args.entries()) {
    const v = a.startsWith('-') ? null : findVideo(r, a, cwd);
    if (v) return {video: v, rest: [...args.slice(0, i), v, ...args.slice(i + 1)]};
  }
  return {video: null, rest: args};
}

/** The real spawner: inherits the terminal, or captures the output while still showing it. */
export const spawnExec: Exec = (argv, opts) =>
  new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), {cwd: opts.cwd, env: opts.env, stdio: opts.capture ? ['inherit', 'pipe', 'pipe'] : 'inherit'});
    let output = '';
    if (opts.capture) {
      child.stdout!.on('data', (d: Buffer) => {
        output += d.toString();
        if (!opts.quiet) process.stdout.write(d);
      });
      child.stderr!.on('data', (d: Buffer) => {
        output += d.toString();
        if (!opts.quiet) process.stderr.write(d);
      });
    }
    child.on('error', (e) => resolve({code: 127, output: output + String(e)}));
    child.on('close', (code, signal) => resolve({code: code ?? (signal ? 130 : 1), output}));
  });
