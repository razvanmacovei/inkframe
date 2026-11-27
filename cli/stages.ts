// The stage runner: `inkframe all <video>` and the before gates of a single command.
import type {Resolved} from './config';
import {isEnabled} from './config';
import {coreStep, gatesFor, stageSteps, STAGES, type Command, type Gate, type Registry, type Stage} from './modules';
import {buildEnv, dropVoiceKeys, loadVoiceKeys, resolveRun, takesVideo, type Exec} from './run';

export type Status = 'pass' | 'warn' | 'fail' | 'skip';
export type Row = {stage: Stage; kind: 'step' | 'gate'; name: string; status: Status; seconds: number; note: string};
export type RunContext = {
  resolved: Resolved;
  registry: Registry;
  exec: Exec;
  log: (line: string) => void;
  /** False when the command runs outside a project: no resolved.json is passed. */
  hasConfig?: boolean;
};

export class StageError extends Error {}

const enabledIn = (ctx: RunContext) => (name: string) => isEnabled(ctx.resolved, name);

export function envFor(ctx: RunContext, video: string | null, command?: Command, dryRun = false): NodeJS.ProcessEnv {
  const env = buildEnv(ctx.resolved, video, process.env, ctx.hasConfig !== false);
  // a provider key reaches only a command declared with "voiceKeys": never a gate, never another command
  if (command?.voiceKeys) loadVoiceKeys(ctx.resolved, env);
  else dropVoiceKeys(ctx.resolved, env);
  if (dryRun) env.INKFRAME_DRY_RUN = '1';
  return env;
}

/** Run one gate. A gate never gets arguments beyond its own "run": the video is in VIDEO_DIR. */
export async function runGate(ctx: RunContext, gate: Gate, video: string, softened = false): Promise<Row> {
  const t0 = Date.now();
  const soft = softened || gate.severity === 'warn';
  let code: number;
  let output = '';
  try {
    ({code, output} = await ctx.exec(resolveRun(ctx.resolved.home, gate.run), {env: envFor(ctx, video, undefined, softened), cwd: ctx.resolved.home, capture: true}));
  } catch (e) {
    code = 127;
    output = (e as Error).message;
    ctx.log(output);
  }
  const lines = output.split(/\r?\n/);
  const warned = lines.some((l) => /^\s*WARN\b/.test(l));
  let status: Status;
  let note = '';
  if (code === 0) status = warned ? 'warn' : 'pass';
  else {
    status = soft ? 'warn' : 'fail';
    const fails = lines.filter((l) => /^\s*FAIL\b/.test(l)).length;
    note = code === 1 ? `${fails || 'a'} FAIL line${fails === 1 ? '' : 's'}` : `crashed (exit ${code})`;
    if (soft) note += softened && gate.severity !== 'warn' ? ', not blocking (dry run)' : ', not blocking (severity warn)';
  }
  return {stage: gate.stage, kind: 'gate', name: gate.id, status, seconds: (Date.now() - t0) / 1000, note};
}

/** Run a module command with its environment. Returns the exit code. */
export async function runCommand(ctx: RunContext, command: Command, video: string | null, rest: string[]): Promise<number> {
  const first = video && takesVideo(command) !== 'anywhere' ? [video] : [];
  const argv = [...resolveRun(ctx.resolved.home, command.run), ...first, ...rest];
  const {code} = await ctx.exec(argv, {env: envFor(ctx, video, command, rest.includes('--dry-run')), cwd: ctx.resolved.home});
  return code;
}

/** The before gates of `stage`. Returns the rows and whether the step may run. */
export async function runBeforeGates(ctx: RunContext, stage: Stage, video: string, dryRun: boolean): Promise<{rows: Row[]; ok: boolean}> {
  const rows: Row[] = [];
  for (const g of gatesFor(ctx.registry, enabledIn(ctx), stage, 'before')) {
    ctx.log(`-- gate ${g.id} (before ${stage})`);
    const row = await runGate(ctx, g, video, dryRun);
    rows.push(row);
    if (row.status === 'fail') return {rows, ok: false};
  }
  return {rows, ok: true};
}

export type AllOptions = {from?: string; to?: string};

export function stageRange({from, to}: AllOptions): Stage[] {
  const idx = (flag: string, v: string | undefined, dflt: number): number => {
    if (v === undefined) return dflt;
    const i = (STAGES as readonly string[]).indexOf(v);
    if (i < 0) throw new StageError(`${flag} ${v}: not a stage (stages, in order: ${STAGES.join(', ')})`);
    return i;
  };
  const a = idx('--from', from, 0);
  const b = idx('--to', to, STAGES.length - 1);
  if (a > b) throw new StageError(`--from ${from} comes after --to ${to} (stages, in order: ${STAGES.join(', ')})`);
  return STAGES.slice(a, b + 1);
}

/** `inkframe all`: per stage, the before gates, the core step(s), the after gates. Stops at the first failure. */
export async function runAll(ctx: RunContext, video: string, opts: AllOptions = {}): Promise<{rows: Row[]; ok: boolean}> {
  const rows: Row[] = [];
  const enabled = enabledIn(ctx);
  for (const stage of stageRange(opts)) {
    ctx.log(`\n== ${stage} ==`);
    const before = await runBeforeGates(ctx, stage, video, false);
    rows.push(...before.rows);
    if (!before.ok) return {rows, ok: false};
    let ranSomething = before.rows.length > 0;
    for (const name of stageSteps(stage)) {
      const cmd = coreStep(ctx.registry, name);
      if (!cmd) {
        if (name === stage) rows.push({stage, kind: 'step', name, status: 'skip', seconds: 0, note: 'no core step'});
        continue;
      }
      ranSomething = true;
      const t0 = Date.now();
      let code: number;
      let note = '';
      try {
        code = await runCommand(ctx, cmd, video, []);
      } catch (e) {
        code = 127;
        note = (e as Error).message;
        ctx.log(note);
      }
      rows.push({stage, kind: 'step', name, status: code === 0 ? 'pass' : 'fail', seconds: (Date.now() - t0) / 1000, note: code === 0 ? '' : note || `exit ${code}`});
      if (code !== 0) return {rows, ok: false};
    }
    for (const g of gatesFor(ctx.registry, enabled, stage, 'after')) {
      ctx.log(`-- gate ${g.id} (${stage})`);
      ranSomething = true;
      const row = await runGate(ctx, g, video);
      rows.push(row);
      if (row.status === 'fail') return {rows, ok: false};
    }
    if (!ranSomething) ctx.log('nothing to run');
  }
  return {rows, ok: true};
}

export function table(headers: string[], rows: string[][]): string {
  const w = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (r: string[]) => r.map((c, i) => (c ?? '').padEnd(w[i])).join('  ').trimEnd();
  return [line(headers), line(w.map((n) => '-'.repeat(n))), ...rows.map(line)].join('\n');
}

export function summary(rows: Row[], ok: boolean): string {
  const body = rows.map((r) => [r.stage, r.kind === 'gate' ? `gate ${r.name}` : r.name, r.status.toUpperCase(), r.status === 'skip' ? '' : `${r.seconds.toFixed(1)}s`, r.note]);
  const warns = rows.filter((r) => r.status === 'warn').length;
  const last = rows.at(-1);
  const verdict = ok ? (warns ? `PASS with ${warns} warning${warns === 1 ? '' : 's'}` : 'PASS') : `FAIL at ${last?.stage}: ${last?.kind === 'gate' ? 'gate ' : ''}${last?.name}`;
  return `${table(['stage', 'what', 'result', 'time', 'note'], body)}\n\nRESULT: ${verdict}`;
}
