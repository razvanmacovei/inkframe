import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {CORE, lastOf, logOf, makeHome, makeProject, run, type FakeModule} from './helpers';

const kit = (extra: Record<string, FakeModule> = {}) => ({...CORE, ...extra});

describe('module commands', () => {
  it('runs a command with the contract environment and the resolved video', async () => {
    const home = makeHome(kit());
    const project = makeProject({name: 'Demo'});
    const {code} = await run(home, project, ['voice', 'demo', '--only', 'cold']);
    expect(code).toBe(0);
    const last = lastOf(project);
    const video = path.join(project, 'videos', 'demo');
    expect(last.rest).toEqual([video, '--only', 'cold']);
    expect(last.cwd).toBe(home);
    expect(last.env).toMatchObject({
      INKFRAME_HOME: home,
      INKFRAME_PROJECT: project,
      INKFRAME_CONFIG: path.join(project, '.inkframe', 'resolved.json'),
      INKFRAME_THEME: path.join(home, 'themes', 'default'),
      VIDEO_DIR: video,
    });
    expect(JSON.parse(fs.readFileSync(last.env.INKFRAME_CONFIG, 'utf8')).name).toBe('Demo');
  });

  it('accepts a video path and --project from another folder', async () => {
    const home = makeHome(kit());
    const project = makeProject();
    const video = path.join(project, 'videos', 'demo');
    expect((await run(home, home, ['--project', project, 'docs', video])).code).toBe(0);
    expect(lastOf(project).rest).toEqual([video]);
    const missing = await run(home, project, ['docs', 'nope']);
    expect(missing.code).toBe(2);
    expect(missing.err).toMatch(/no video "nope"/);
  });

  it('finds a video named later in the line, and leaves other commands untouched', async () => {
    const home = makeHome(kit({owner: {commands: [{name: 'owner', args: 'approve <video> <what>'}, {name: 'topic', args: 'score <slug>'}]}}));
    const project = makeProject({modules: {owner: true}});
    const video = path.join(project, 'videos', 'demo');
    expect((await run(home, project, ['owner', 'approve', 'demo', 'preview'])).code).toBe(0);
    expect(lastOf(project)).toMatchObject({rest: ['approve', video, 'preview'], env: {VIDEO_DIR: video}});
    expect((await run(home, project, ['topic', 'score', 'demo'])).code).toBe(0);
    const last = JSON.parse(fs.readFileSync(path.join(project, 'last.json'), 'utf8'));
    expect(last.rest).toEqual(['score', 'demo']);
    expect(last.env.VIDEO_DIR).toBeUndefined();
  });

  it('passes the exit code of the command through', async () => {
    const home = makeHome(kit());
    const project = makeProject();
    expect((await run(home, project, ['docs', 'demo', '--boom'])).code).toBe(3);
  });

  it('a command of a module that is off says which module to enable and exits 2', async () => {
    const home = makeHome(kit({thumbnail: {commands: [{name: 'thumbcheck'}]}}));
    const off = makeProject();
    const res = await run(home, off, ['thumbcheck', 'demo']);
    expect(res.code).toBe(2);
    expect(res.err).toMatch(/"thumbcheck" belongs to the module "thumbnail", which is off/);
    expect(res.err).toMatch(/"modules\.thumbnail" to true/);
    expect(logOf(off)).toEqual([]);
    const on = makeProject({modules: {thumbnail: true}});
    expect((await run(home, on, ['thumbcheck', 'demo'])).code).toBe(0);
    expect(logOf(on)).toEqual(['thumbcheck']);
  });

  it('reports an unknown command and a broken config with exit 2', async () => {
    const home = makeHome(kit());
    expect((await run(home, makeProject(), ['teleport'])).err).toMatch(/unknown command "teleport"/);
    const bad = await run(home, makeProject({sound: {music: 'radio'}}), ['voice', 'demo']);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/"sound\.music"/);
  });

  it('lists modules with their state', async () => {
    const home = makeHome(kit({thumbnail: {commands: [{name: 'thumbcheck'}], gates: [{stage: 'qa', id: 'thumbnail.phone', severity: 'warn'}]}}));
    const {out} = await run(home, makeProject(), ['modules']);
    expect(out).toMatch(/core\s+on \(always\)\s+voice, typecheck, render, stills, docs, setup/);
    expect(out).toMatch(/thumbnail\s+off\s+thumbcheck\s+qa:thumbnail\.phone \(warn\)/);
  });
});

describe('inkframe all', () => {
  const gated = (result: 'pass' | 'warn' | 'fail' | 'crash', severity?: string): Record<string, FakeModule> =>
    kit({
      script: {gates: [{stage: 'check', id: 'script.lint'}, {stage: 'typecheck', id: 'script.shots', result, severity}]},
      thumbnail: {gates: [{stage: 'qa', id: 'thumbnail.phone', result: 'warn'}]},
    });
  const on = {modules: {script: true, thumbnail: true}};

  it('runs the stages in the contract order, each core step followed by its gates', async () => {
    const home = makeHome(gated('pass'));
    const project = makeProject(on);
    const {code, out} = await run(home, project, ['all', 'demo']);
    expect(code).toBe(0);
    expect(logOf(project)).toEqual(['gate:script.lint', 'voice', 'typecheck', 'gate:script.shots', 'design', 'render', 'stills', 'docs', 'qa', 'gate:thumbnail.phone']);
    expect(out).toMatch(/sound\s+sound\s+SKIP\s+no core step/);
    expect(out).toMatch(/qa\s+gate thumbnail\.phone\s+WARN/);
    expect(out).toMatch(/RESULT: PASS with 1 warning/);
  });

  it('runs motionqa right after render and reviewer after qa, and a failing motionqa stops the run', async () => {
    const withReview = (motionqa: string[] = ['node', 'tools/step.mjs', 'motionqa']) =>
      kit({
        qa: {commands: [{name: 'design'}, {name: 'qa'}, {name: 'motionqa', run: motionqa}, {name: 'reviewer'}]},
        thumbnail: {gates: [{stage: 'qa', id: 'thumbnail.phone'}, {stage: 'publish', id: 'thumbnail.final'}]},
      });
    const project = makeProject({modules: {thumbnail: true}});
    const ok = await run(makeHome(withReview()), project, ['all', 'demo']);
    expect(ok.code).toBe(0);
    expect(logOf(project)).toEqual(['voice', 'typecheck', 'design', 'render', 'stills', 'motionqa', 'docs', 'qa', 'gate:thumbnail.phone', 'reviewer', 'gate:thumbnail.final']);
    expect(ok.out).toMatch(/motionqa\s+motionqa\s+PASS/);
    expect(ok.out).toMatch(/reviewer\s+reviewer\s+PASS/);

    const failing = makeProject({modules: {thumbnail: true}});
    const bad = await run(makeHome(withReview(['node', 'tools/step.mjs', 'motionqa', '--boom'])), failing, ['all', 'demo']);
    expect(bad.code).toBe(1);
    expect(logOf(failing)).toEqual(['voice', 'typecheck', 'design', 'render', 'stills', 'motionqa']);
    expect(bad.out).toMatch(/RESULT: FAIL at motionqa: motionqa/);

    const checkOnly = makeProject({modules: {thumbnail: true}});
    expect((await run(makeHome(withReview()), checkOnly, ['all', 'demo', '--to', 'check'])).code).toBe(0);
    expect(logOf(checkOnly)).toEqual([]);
  });

  it('gates of a module that is off do not run', async () => {
    const home = makeHome(gated('fail'));
    const project = makeProject();
    expect((await run(home, project, ['all', 'demo'])).code).toBe(0);
    expect(logOf(project).filter((l) => l.startsWith('gate:'))).toEqual([]);
  });

  it('a failing gate stops the run', async () => {
    const home = makeHome(gated('fail'));
    const project = makeProject(on);
    const {code, out} = await run(home, project, ['all', 'demo']);
    expect(code).toBe(1);
    expect(logOf(project)).toEqual(['gate:script.lint', 'voice', 'typecheck', 'gate:script.shots']);
    expect(out).toMatch(/typecheck\s+gate script\.shots\s+FAIL\s+\S+\s+1 FAIL line/);
    expect(out).toMatch(/RESULT: FAIL at typecheck: gate script\.shots/);
  });

  it('a failing gate with severity warn is reported and does not block', async () => {
    const home = makeHome(gated('fail', 'warn'));
    const project = makeProject(on);
    const {code, out} = await run(home, project, ['all', 'demo']);
    expect(code).toBe(0);
    expect(logOf(project).at(-1)).toBe('gate:thumbnail.phone');
    expect(out).toMatch(/gate script\.shots\s+WARN\s+\S+\s+1 FAIL line, not blocking \(severity warn\)/);
  });

  it('a crashing gate fails the run', async () => {
    const home = makeHome(gated('crash'));
    const {code, out} = await run(home, makeProject(on), ['all', 'demo']);
    expect(code).toBe(1);
    expect(out).toMatch(/crashed \(exit 7\)/);
  });

  it('a failing core step stops the run', async () => {
    const home = makeHome(kit({core: {commands: [{name: 'voice'}, {name: 'typecheck', run: ['node', 'tools/step.mjs', 'typecheck', '--boom']}, {name: 'render'}]}}));
    const project = makeProject();
    const {code, out} = await run(home, project, ['all', 'demo']);
    expect(code).toBe(1);
    expect(logOf(project)).toEqual(['voice', 'typecheck']);
    expect(out).toMatch(/RESULT: FAIL at typecheck: typecheck/);
  });

  it('--from and --to limit the range', async () => {
    const home = makeHome(gated('pass'));
    const project = makeProject(on);
    expect((await run(home, project, ['all', 'demo', '--from', 'typecheck', '--to', 'render'])).code).toBe(0);
    expect(logOf(project)).toEqual(['typecheck', 'gate:script.shots', 'design', 'render', 'stills']);
    const bad = await run(home, project, ['all', 'demo', '--from', 'lunch']);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/--from lunch: not a stage/);
  });

  it('gates get the video in VIDEO_DIR and no arguments', async () => {
    const home = makeHome(gated('pass'));
    const project = makeProject(on);
    await run(home, project, ['all', 'demo', '--to', 'check']);
    expect(logOf(project)).toEqual(['gate:script.lint']);
  });
});

describe('before gates', () => {
  const guarded = (result: 'pass' | 'fail') => kit({script: {gates: [{stage: 'voice', id: 'script.review', result, when: 'before'}, {stage: 'voice', id: 'script.after'}]}});
  const on = {modules: {script: true}};

  it('run before the core step inside all', async () => {
    const project = makeProject(on);
    await run(makeHome(guarded('pass')), project, ['all', 'demo', '--from', 'voice', '--to', 'voice']);
    expect(logOf(project)).toEqual(['gate:script.review', 'voice', 'gate:script.after']);
  });

  it('block the stage inside all', async () => {
    const project = makeProject(on);
    const {code} = await run(makeHome(guarded('fail')), project, ['all', 'demo', '--from', 'voice']);
    expect(code).toBe(1);
    expect(logOf(project)).toEqual(['gate:script.review']);
  });

  it('guard the command when it is run on its own', async () => {
    const home = makeHome(guarded('fail'));
    const project = makeProject(on);
    const res = await run(home, project, ['voice', 'demo']);
    expect(res.code).toBe(1);
    expect(res.err).toMatch(/voice blocked by the gate script\.review/);
    expect(logOf(project)).toEqual(['gate:script.review']);
  });

  it('are reported but do not block a dry run; after gates stay out of a single command', async () => {
    const home = makeHome(guarded('fail'));
    const project = makeProject(on);
    expect((await run(home, project, ['voice', 'demo', '--dry-run'])).code).toBe(0);
    expect(logOf(project)).toEqual(['gate:script.review', 'voice']);
  });
});

describe('scaffolding', () => {
  it('init creates a project that resolves, and new copies the template', async () => {
    const home = makeHome(kit({thumbnail: {}}));
    fs.mkdirSync(path.join(home, 'kit', 'core', 'template', 'shots'), {recursive: true});
    fs.writeFileSync(path.join(home, 'kit', 'core', 'template', 'script.json'), JSON.stringify({title: 'TODO', scenes: []}));
    fs.writeFileSync(path.join(home, 'kit', 'core', 'template', 'README.md'), 'template notes');
    const parent = makeProject();
    const dir = path.join(parent, 'fresh');
    expect((await run(home, parent, ['init', 'fresh'])).code).toBe(0);
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'inkframe.config.json'), 'utf8'));
    expect(cfg).toMatchObject({engine: '^0.1', name: 'fresh', modules: {thumbnail: false}});
    expect(fs.existsSync(path.join(dir, 'videos', '_template', 'script.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'theme', 'README.md'))).toBe(true);
    expect((await run(home, parent, ['init', 'fresh'])).code).toBe(2);

    expect((await run(home, dir, ['new', '001-first'])).code).toBe(0);
    expect(fs.existsSync(path.join(dir, 'videos', '001-first', 'script.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'videos', '001-first', 'README.md'))).toBe(false);
    expect((await run(home, dir, ['new', '001-first'])).code).toBe(2);
    expect((await run(home, dir, ['new', 'Bad Name'])).code).toBe(2);
    expect((await run(home, dir, ['typecheck', '001-first'])).code).toBe(0);
  });

  it('skills sync copies generic skills and those of enabled modules, and keeps edited files', async () => {
    const home = makeHome(kit({thumbnail: {skills: ['thumbs']}, script: {skills: ['writing']}}));
    const put = (rel: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(home, rel)), {recursive: true});
      fs.writeFileSync(path.join(home, rel), text);
    };
    put('skills/make-video/SKILL.md', 'generic v1');
    put('skills/README.md', 'about the skills folder');
    put('skills/writing/SKILL.md', 'writing v1');
    put('kit/thumbnail/skills/thumbs/SKILL.md', 'thumbs v1');
    const project = makeProject({modules: {thumbnail: true}});
    const dest = (rel: string) => path.join(project, '.claude', 'skills', rel);
    expect((await run(home, project, ['skills', 'sync'])).out).toMatch(/2 file\(s\) copied/);
    expect(fs.readFileSync(dest('make-video/SKILL.md'), 'utf8')).toBe('generic v1');
    expect(fs.readFileSync(dest('thumbs/SKILL.md'), 'utf8')).toBe('thumbs v1');
    expect(fs.existsSync(dest('writing'))).toBe(false);
    expect(fs.existsSync(dest('README.md'))).toBe(false);

    fs.writeFileSync(dest('make-video/SKILL.md'), 'edited by the project');
    put('skills/make-video/SKILL.md', 'generic v2');
    const kept = await run(home, project, ['skills', 'sync']);
    expect(kept.out).toMatch(/1 kept/);
    expect(fs.readFileSync(dest('make-video/SKILL.md'), 'utf8')).toBe('edited by the project');
    await run(home, project, ['skills', 'sync', '--force']);
    expect(fs.readFileSync(dest('make-video/SKILL.md'), 'utf8')).toBe('generic v2');
  });

  it('modules notes an advisor whose module is off', async () => {
    const home = makeHome(kit({script: {defaults: {advisors: ['hook-advisor', 'script-advisor']}, skills: ['script-advisor']}, hooks: {skills: ['hook-advisor']}}));
    const off = await run(home, makeProject({modules: {script: true}}), ['modules']);
    expect(off.out).toMatch(/NOTE: script: the advisor "hook-advisor" \(advisors\) is dropped, its module "hooks" is off/);
    expect(off.out).not.toMatch(/"script-advisor"/);
    const on = await run(home, makeProject({modules: {script: true, hooks: true}}), ['modules']);
    expect(on.out).not.toMatch(/NOTE/);
  });

  it('a command that needs a project says so outside one', async () => {
    const home = makeHome(kit());
    const res = await run(home, home, ['voice', 'demo']);
    expect(res.code).toBe(2);
    expect(res.err).toMatch(/no inkframe\.config\.json found/);
    // a core command without a video (setup) runs anywhere
    expect((await run(home, home, ['setup'])).code).toBe(0);
  });
});
