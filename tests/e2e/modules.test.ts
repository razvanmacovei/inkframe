// The module matrix: the proof that the engine is modular. On a copy of examples/minimal, with every
// kit module off and then with each kit module on alone (plus what it requires), `inkframe modules`,
// `inkframe doctor` and the `check` stage run without a crash, no gate of a module that is off runs,
// and no command of a module that is off is reachable. Real kit manifests, real tools, no render.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll, describe, expect, it} from 'vitest';
import {main} from '../../cli/main';
import {ALWAYS_ON, loadRegistry, type Registry} from '../../cli/modules';
import {spawnExec, type Exec} from '../../cli/run';

const HOME = path.resolve(import.meta.dirname, '../..');
const REG: Registry = loadRegistry(path.join(HOME, 'kit'));
const KIT = [...REG.keys()].filter((n) => !(ALWAYS_ON as readonly string[]).includes(n));
const temps: string[] = [];
afterAll(() => {
  for (const t of temps) fs.rmSync(t, {recursive: true, force: true});
});

/** The module and everything it requires, transitively. */
function withRequires(name: string, acc = new Set<string>()): Set<string> {
  if (acc.has(name) || (ALWAYS_ON as readonly string[]).includes(name)) return acc;
  acc.add(name);
  for (const r of REG.get(name)?.requires ?? []) withRequires(r, acc);
  return acc;
}

function project(on: Set<string>): string {
  const proj = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-matrix-')));
  temps.push(proj);
  fs.cpSync(path.join(HOME, 'examples', 'minimal', 'videos', 'hello'), path.join(proj, 'videos', 'hello'), {
    recursive: true,
    filter: (src) => !/\/(audio|build|voice)$/.test(src),
  });
  const cfg = JSON.parse(fs.readFileSync(path.join(HOME, 'examples', 'minimal', 'inkframe.config.json'), 'utf8'));
  cfg.modules = Object.fromEntries(KIT.map((n) => [n, on.has(n)]));
  fs.writeFileSync(path.join(proj, 'inkframe.config.json'), JSON.stringify(cfg, null, 1));
  return proj;
}

type Call = string[];
async function run(proj: string, argv: string[], exec: Exec) {
  const out: string[] = [];
  const err: string[] = [];
  const env = {...process.env};
  for (const k of Object.keys(env)) if (k.startsWith('INKFRAME_') || k === 'VIDEO_DIR') delete process.env[k];
  try {
    const code = await main(argv, {home: HOME, cwd: proj, exec, log: (l) => out.push(l), err: (l) => err.push(l)});
    return {code, out: out.join('\n'), err: err.join('\n')};
  } finally {
    Object.assign(process.env, env);
  }
}

const cases: [string, Set<string>][] = [['every kit module off', new Set()], ...KIT.map((n): [string, Set<string>] => [n, withRequires(n)])];

describe.each(cases)('module matrix: %s', (_label, on) => {
  it('modules, doctor and the check stage run; nothing of a module that is off is reachable', async () => {
    const proj = project(on);
    const calls: Call[] = [];
    const exec: Exec = (argv, opts) => {
      calls.push(argv);
      return spawnExec(argv, {...opts, capture: true, quiet: true});
    };

    const mods = await run(proj, ['modules'], exec);
    expect(mods.code, mods.err).toBe(0);
    for (const n of KIT) expect(mods.out).toMatch(new RegExp(`^${n}\\s+${on.has(n) ? 'on' : 'off'}\\b`, 'm'));

    const doc = await run(proj, ['doctor'], exec);
    expect([0, 1], doc.out + doc.err).toContain(doc.code);
    expect(doc.out).toMatch(/doctor: (OK|FAIL)/);
    expect(doc.out).toContain(`modules on: ${[...REG.keys()].filter((n) => (ALWAYS_ON as readonly string[]).includes(n) || on.has(n)).join(', ')}`);

    calls.length = 0;
    const check = await run(proj, ['all', 'hello', '--to', 'check'], exec);
    expect([0, 1], check.out + check.err).toContain(check.code);
    expect(check.out).not.toMatch(/crashed/);
    expect(check.out).toMatch(/RESULT: (PASS|FAIL)/);
    // only the check gates of modules that are on ran
    const want = KIT.filter((n) => on.has(n)).flatMap((n) => REG.get(n)!.gates.filter((g) => g.stage === 'check'));
    const offGates = KIT.filter((n) => !on.has(n)).flatMap((n) => REG.get(n)!.gates);
    const ran = (run: string[]) => calls.some((c) => run.slice(1).every((a, i) => c[c.length - run.length + 1 + i] === a) && c.length >= run.length);
    for (const g of want) expect(ran(g.run), `gate ${g.id} should run`).toBe(true);
    for (const g of offGates) {
      // a gate of a module that is off never runs (unless an enabled module declares the very same run)
      if (want.some((w) => w.run.join(' ') === g.run.join(' '))) continue;
      expect(ran(g.run), `gate ${g.id} of an off module ran`).toBe(false);
    }

    // every command of a module that is off says which module to enable, exits 2, and runs nothing
    calls.length = 0;
    const enabledNames = new Set([...REG.values()].filter((m) => (ALWAYS_ON as readonly string[]).includes(m.name) || on.has(m.name)).flatMap((m) => m.commands.map((c) => c.name)));
    for (const n of KIT.filter((m) => !on.has(m))) {
      for (const c of REG.get(n)!.commands) {
        if (enabledNames.has(c.name)) continue; // the same name served by a module that is on
        const res = await run(proj, [c.name, 'hello'], exec);
        expect(res.code, `${n}:${c.name}`).toBe(2);
        expect(res.err).toContain(`belongs to the module "${n}", which is off`);
      }
    }
    expect(calls).toEqual([]);
  });
});
