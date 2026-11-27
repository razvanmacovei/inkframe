// The Inkframe command line. Usage: inkframe [--project <dir>] <command> [video] [args]   (cli/README.md)
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cmdDoctor, cmdHelp, cmdInit, cmdModules, cmdNew, cmdSkills, isBuiltin, type Io} from './builtins';
import {CONFIG_FILE, ConfigError, defaultResolved, engineVersion, findProject, isEnabled, readConfig, resolveConfig, videoBaseTheme, writeResolved, type Resolved} from './config';
import {findCommand, isAlwaysOn, loadRegistry, ManifestError, stageOf, type Registry} from './modules';
import {requireVideo, RunError, spawnExec, splitVideoArg, takesVideo, type Exec} from './run';
import {runAll, runBeforeGates, runCommand, StageError, summary, type RunContext} from './stages';

export type MainOptions = {
  /** Engine root. Default: the folder above cli/. */
  home?: string;
  /** Where the modules live. Default: <home>/kit. Injectable for tests. */
  kitDir?: string;
  cwd?: string;
  exec?: Exec;
  log?: (line: string) => void;
  err?: (line: string) => void;
};

const flagValue = (args: string[], name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i >= 0) return args[i + 1];
  return args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
};

export async function main(argv: string[], opts: MainOptions = {}): Promise<number> {
  const home = opts.home ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cwd = opts.cwd ?? process.cwd();
  const io: Io = {log: opts.log ?? ((l) => console.log(l)), err: opts.err ?? ((l) => console.error(l)), exec: opts.exec ?? spawnExec};

  // global flags come before the command
  const args = [...argv];
  let projectFlag: string | undefined;
  while (args[0]?.startsWith('-')) {
    const a = args.shift()!;
    if (a === '--project') projectFlag = args.shift();
    else if (a.startsWith('--project=')) projectFlag = a.slice('--project='.length);
    else if (a === '-h' || a === '--help') args.unshift('help');
    else if (a === '--version' || a === '-v') {
      io.log(engineVersion(home));
      return 0;
    } else {
      io.err(`unknown option ${a} (inkframe help)`);
      return 2;
    }
    if (a.startsWith('--project') && !projectFlag) {
      io.err('--project needs a folder');
      return 2;
    }
  }
  const name = args.shift() ?? 'help';

  let registry: Registry;
  try {
    registry = loadRegistry(opts.kitDir ?? path.join(home, 'kit'));
  } catch (e) {
    if (!(e instanceof ManifestError)) throw e;
    io.err(`inkframe: ${e.message}`);
    return 2;
  }

  // the project and its resolved config
  const project = findProject(projectFlag ? path.resolve(cwd, projectFlag) : cwd);
  let resolved: Resolved | null = null;
  let configError: string | null = null;
  if (projectFlag && !project) configError = `no ${CONFIG_FILE} in ${path.resolve(cwd, projectFlag)} or above it`;
  if (project) {
    try {
      resolved = resolveConfig({home, project, raw: readConfig(project), registry});
      writeResolved(resolved);
    } catch (e) {
      if (!(e instanceof ConfigError)) throw e;
      configError = e.message;
    }
  }
  const fallback = (): Resolved => defaultResolved(home, cwd, registry);

  try {
    if (name === 'help') return cmdHelp(resolved, registry, io);
    if (name === 'init') return cmdInit(home, engineVersion(home), registry, args, cwd, io);
    if (name === 'doctor') {
      return await cmdDoctor({home, cwd, resolved: resolved ?? (configError ? null : fallback()), configError, registry, hasProject: Boolean(project) || Boolean(projectFlag)}, io);
    }
    if (configError) {
      io.err(`inkframe: ${configError}`);
      return 2;
    }
    const needProject = (): Resolved | null => {
      if (!resolved) io.err(`inkframe: no ${CONFIG_FILE} found from ${cwd} upward. Use --project <dir>, or create a project with: inkframe init <dir>`);
      return resolved;
    };

    if (isBuiltin(name)) {
      const r = needProject();
      if (!r) return 2;
      const ctx: RunContext = {resolved: r, registry, exec: io.exec, log: io.log};
      if (name === 'modules') return cmdModules(r, registry, io);
      if (name === 'new') return cmdNew(r, args, io);
      if (name === 'skills') return cmdSkills(r, registry, args, io);
      // all
      const from = flagValue(args, '--from');
      const to = flagValue(args, '--to');
      const video = requireVideo(r, args[0], cwd, 'inkframe all <video> [--from <stage>] [--to <stage>]');
      // an unknown base theme ("theme" in script.json or the profile) is a config error, before anything runs
      videoBaseTheme(r, video);
      const {rows, ok} = await runAll(ctx, video, {from, to});
      io.log('\n' + summary(rows, ok));
      return ok ? 0 : 1;
    }

    // a module command
    const r = resolved ?? fallback();
    const found = findCommand(registry, (n) => isEnabled(r, n), name);
    if (found.kind === 'unknown') {
      io.err(`inkframe: unknown command "${name}" (inkframe help lists every command)`);
      return 2;
    }
    if (found.kind === 'disabled') {
      const m = found.command.module;
      io.err(`inkframe: "${name}" belongs to the module "${m}", which is off in this project. Turn it on: set "modules.${m}" to true in ${CONFIG_FILE}`);
      return 2;
    }
    const command = found.command;
    if (!resolved && (!isAlwaysOn(command.module) || takesVideo(command) === 'required')) {
      needProject();
      return 2;
    }
    const ctx: RunContext = {resolved: r, registry, exec: io.exec, log: io.log, hasConfig: Boolean(resolved)};
    const {video, rest} = splitVideoArg(r, command, args, cwd);
    if (video) videoBaseTheme(r, video);
    const stage = stageOf(registry, command);
    if (stage && video) {
      const guard = await runBeforeGates(ctx, stage, video, rest.includes('--dry-run'));
      if (!guard.ok) {
        io.err(`inkframe: ${name} blocked by the gate ${guard.rows.at(-1)?.name}. Nothing was run.`);
        return 1;
      }
    }
    return await runCommand(ctx, command, video, rest);
  } catch (e) {
    if (e instanceof RunError || e instanceof StageError || e instanceof ConfigError) {
      io.err(`inkframe: ${e.message}`);
      return 2;
    }
    throw e;
  }
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
}
