// A throwaway engine root with tiny fake modules, plus a project that uses it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll} from 'vitest';
import {main} from '../../cli/main';

// every temp folder made here is removed when the test file is done
const temps: string[] = [];
export const tempDir = (prefix: string): string => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  temps.push(d);
  return d;
};
afterAll(() => {
  for (const d of temps.splice(0)) fs.rmSync(d, {recursive: true, force: true});
});

export type FakeModule = {
  requires?: string[];
  defaults?: Record<string, unknown>;
  commands?: {name: string; run?: string[]; args?: string; help?: string}[];
  gates?: {stage: string; id: string; result?: 'pass' | 'warn' | 'fail' | 'crash'; severity?: string; when?: string}[];
  skills?: string[];
};

const STEP = `import fs from 'node:fs';
import path from 'node:path';
const [label, ...rest] = process.argv.slice(2);
const dir = process.env.VIDEO_DIR ?? process.env.INKFRAME_PROJECT;
fs.appendFileSync(path.join(dir, 'log.txt'), label + '\\n');
fs.writeFileSync(path.join(dir, 'last.json'), JSON.stringify({label, rest, cwd: process.cwd(), env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('INKFRAME_') || k === 'VIDEO_DIR'))}));
process.exit(rest.includes('--boom') ? 3 : 0);
`;
const GATE = `import fs from 'node:fs';
import path from 'node:path';
const [id, result, ...extra] = process.argv.slice(2);
fs.appendFileSync(path.join(process.env.VIDEO_DIR, 'log.txt'), 'gate:' + id + (extra.length ? ' +' + extra.length : '') + '\\n');
if (result === 'crash') process.exit(7);
console.log(result === 'fail' ? 'FAIL: ' + id + ' says no' : result === 'warn' ? 'WARN: ' + id + ' is unsure' : 'PASS: ' + id);
process.exit(result === 'fail' ? 1 : 0);
`;

export function makeHome(modules: Record<string, FakeModule>, version = '0.1.0'): string {
  const home = tempDir('inkframe-home-');
  fs.writeFileSync(path.join(home, 'package.json'), JSON.stringify({name: 'inkframe', version}));
  fs.mkdirSync(path.join(home, 'tools'));
  fs.writeFileSync(path.join(home, 'tools', 'step.mjs'), STEP);
  fs.writeFileSync(path.join(home, 'tools', 'gate.mjs'), GATE);
  fs.mkdirSync(path.join(home, 'themes', 'default'), {recursive: true});
  fs.writeFileSync(path.join(home, 'themes', 'default', 'tokens.json'), JSON.stringify({palette: {ink: '#111111', paper: '#ffffff'}, mascot: {tags: ['Mascot', 'LiveMascot']}}));
  fs.writeFileSync(path.join(home, 'themes', 'default', 'index.tsx'), 'export const Mascot = () => null;\n');
  for (const [name, m] of Object.entries(modules)) {
    const dir = path.join(home, 'kit', name);
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(
      path.join(dir, 'module.json'),
      JSON.stringify({
        name,
        description: `fake ${name}`,
        requires: m.requires ?? [],
        defaults: m.defaults ?? {},
        commands: (m.commands ?? []).map((c) => ({name: c.name, run: c.run ?? ['node', 'tools/step.mjs', c.name], args: c.args ?? '<video>', help: c.help ?? ''})),
        gates: (m.gates ?? []).map((g) => ({stage: g.stage, id: g.id, run: ['node', 'tools/gate.mjs', g.id, g.result ?? 'pass'], ...(g.severity ? {severity: g.severity} : {}), ...(g.when ? {when: g.when} : {})})),
        skills: m.skills ?? [],
      }),
    );
  }
  return home;
}

export function makeProject(config: Record<string, unknown> = {}, videos: string[] = ['demo']): string {
  const project = tempDir('inkframe-proj-');
  fs.writeFileSync(path.join(project, 'inkframe.config.json'), JSON.stringify({engine: '^0.1', ...config}));
  for (const v of videos) {
    fs.mkdirSync(path.join(project, 'videos', v), {recursive: true});
    fs.writeFileSync(path.join(project, 'videos', v, 'script.json'), JSON.stringify({title: v, scenes: []}));
  }
  return project;
}

export async function run(home: string, project: string, argv: string[]): Promise<{code: number; out: string; err: string}> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, {home, cwd: project, log: (l) => out.push(l), err: (l) => err.push(l)});
  return {code, out: out.join('\n'), err: err.join('\n')};
}

export const logOf = (project: string, video = 'demo'): string[] => {
  const f = path.join(project, 'videos', video, 'log.txt');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n') : [];
};
export const lastOf = (project: string, video = 'demo') => JSON.parse(fs.readFileSync(path.join(project, 'videos', video, 'last.json'), 'utf8'));

/** The always-on modules of a fake engine: one command per stage that has a core step. */
export const CORE: Record<string, FakeModule> = {
  core: {commands: [{name: 'voice'}, {name: 'typecheck'}, {name: 'render'}, {name: 'stills'}, {name: 'docs'}, {name: 'setup', args: ''}]},
  qa: {defaults: {longMinS: 420, longWarnS: 570}, commands: [{name: 'design'}, {name: 'qa'}]},
};
