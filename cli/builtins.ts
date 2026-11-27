// The commands the CLI implements itself: modules, doctor, init, new, skills sync, help.
import fs from 'node:fs';
import path from 'node:path';
import {CONFIG_FILE, isEnabled, type Resolved} from './config';
import {ALWAYS_ON, BUILTINS, enabledModules, isAlwaysOn, registryWarnings, STAGES, type Registry} from './modules';
import {resolveRun, voiceKeys, type Exec} from './run';
import {table} from './stages';

export type Io = {log: (line: string) => void; err: (line: string) => void; exec: Exec};

const TEMPLATE = ['kit', 'core', 'template'];

// ------------------------------------------------------------------ modules
export function cmdModules(r: Resolved, reg: Registry, io: Io): number {
  const rows = [...reg.values()].map((m) => [
    m.name,
    isAlwaysOn(m.name) ? 'on (always)' : isEnabled(r, m.name) ? 'on' : 'off',
    m.commands.map((c) => c.name).join(', ') || '-',
    m.gates.map((g) => `${g.stage}:${g.id}${g.when === 'before' ? ' (before)' : ''}${g.severity === 'warn' ? ' (warn)' : ''}`).join(', ') || '-',
  ]);
  for (const n of ALWAYS_ON) if (!reg.has(n)) rows.push([n, 'on (always)', '-', '-']);
  io.log(`${r.name}  (${r.project})\n`);
  io.log(table(['module', 'state', 'commands', 'gates'], rows));
  for (const w of registryWarnings(reg)) io.log(`\nWARN: ${w}`);
  for (const n of advisorNotes(r, reg)) io.log(`\nNOTE: ${n}`);
  return 0;
}

/**
 * An advisor (a module setting `advisors` or `shortAdvisors`: skill names) whose skill belongs to a
 * module that is off is not installed, so the review gate drops it (tools/review.py). Say so.
 */
export function advisorNotes(r: Resolved, reg: Registry): string[] {
  const owner = new Map<string, string>();
  for (const m of reg.values()) for (const sk of m.skills) if (!owner.has(sk)) owner.set(sk, m.name);
  const out: string[] = [];
  for (const m of enabledModules(reg, (n) => isEnabled(r, n))) {
    const settings = (r.modules[m.name] ?? {}) as Record<string, unknown>;
    for (const key of ['advisors', 'shortAdvisors']) {
      const list = settings[key];
      if (!Array.isArray(list)) continue;
      for (const a of list) {
        const mod = typeof a === 'string' ? owner.get(a) : undefined;
        if (mod && mod !== m.name && !isEnabled(r, mod)) out.push(`${m.name}: the advisor "${a}" (${key}) is dropped, its module "${mod}" is off (turn "${mod}" on to require it)`);
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ help
export function cmdHelp(r: Resolved | null, reg: Registry, io: Io): number {
  const lines = [
    'Usage: inkframe [--project <dir>] <command> [video] [args]',
    '',
    'A video is a path, or a folder name under the project\'s videos path.',
    '',
    'Built in:',
    '  all <video> [--from <stage>] [--to <stage>]   run the stages in order, each with its gates',
    `      stages: ${STAGES.join(', ')}`,
    '  modules                 what is on in this project, and what each module provides',
    '  doctor                  check node, the Python venv, ffmpeg, the theme, the config and the voice keys',
    '  init <dir>              scaffold a new project (config, videos/_template, theme note)',
    '  new <slug>              a new video folder from the project\'s videos/_template',
    '  skills sync [--force]   copy the skills of the engine and of the enabled modules into .claude/skills',
    '  help                    this text',
  ];
  const on = (n: string) => (r ? isEnabled(r, n) : isAlwaysOn(n));
  for (const m of reg.values()) {
    if (!m.commands.length) continue;
    lines.push('', `${m.name}${on(m.name) ? '' : ' (off: set "modules.' + m.name + '" to true in ' + CONFIG_FILE + ')'}:`);
    for (const c of m.commands) {
      const head = `  ${c.name} ${c.args}`.trimEnd();
      lines.push(c.help ? `${head.padEnd(26)}  ${c.help}` : head);
    }
  }
  io.log(lines.join('\n'));
  return 0;
}

// ------------------------------------------------------------------ doctor
export type DoctorInput = {home: string; cwd: string; resolved: Resolved | null; configError: string | null; registry: Registry; hasProject: boolean};

export async function cmdDoctor(d: DoctorInput, io: Io): Promise<number> {
  let failed = false;
  const ok = (m: string) => io.log(`OK    ${m}`);
  const warn = (m: string) => io.log(`WARN  ${m}`);
  const fail = (m: string) => {
    failed = true;
    io.log(`FAIL  ${m}`);
  };
  const quiet = {env: process.env, cwd: d.home, capture: true, quiet: true};
  const first = (s: string) => s.trim().split('\n')[0] ?? '';

  const major = Number(process.versions.node.split('.')[0]);
  (major >= 20 ? ok : fail)(`node ${process.version}${major >= 20 ? '' : ' (need 20 or newer)'}`);

  (fs.existsSync(path.join(d.home, 'node_modules', 'remotion')) ? ok : fail)(
    fs.existsSync(path.join(d.home, 'node_modules', 'remotion')) ? 'node_modules (remotion installed)' : 'node_modules missing. Run: inkframe setup');

  let py: string[] | null = null;
  try {
    py = resolveRun(d.home, ['python', '-V']);
    const v = await io.exec(py, quiet);
    (v.code === 0 ? ok : fail)(`python venv: ${first(v.output) || 'does not run'}`);
  } catch (e) {
    fail((e as Error).message);
  }
  const hasPy = async (mod: string): Promise<boolean> => py !== null && (await io.exec([py[0], '-c', `import ${mod}`], quiet)).code === 0;
  if (py) {
    // every package of requirements.txt, by its distribution name
    const req = path.join(d.home, 'requirements.txt');
    const wanted = fs.existsSync(req)
      ? fs.readFileSync(req, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim().split(/[<>=!~;\[ ]/)[0]).filter(Boolean)
      : [];
    if (!wanted.length) warn(`${req} is missing or empty: cannot check the Python packages`);
    for (const pkg of wanted) {
      const v = await io.exec([py[0], '-c', `import importlib.metadata as m; print(m.version(${JSON.stringify(pkg)}))`], quiet);
      (v.code === 0 ? ok : fail)(v.code === 0 ? `python package ${pkg} ${first(v.output)}` : `python package ${pkg} missing. Run: inkframe setup`);
    }
  }
  for (const bin of ['ffmpeg', 'ffprobe']) {
    const v = await io.exec([bin, '-version'], quiet);
    (v.code === 0 ? ok : fail)(v.code === 0 ? `${bin}: ${first(v.output).slice(0, 60)}` : `${bin} not found on PATH (for example: brew install ffmpeg)`);
  }

  if (!d.hasProject) warn(`no project: no ${CONFIG_FILE} from ${d.cwd} upward (inkframe init <dir> creates one)`);
  else if (d.configError) fail(`config: ${d.configError}`);
  const r = d.resolved;
  if (r) {
    if (d.hasProject) ok(`config: ${path.join(r.project, CONFIG_FILE)} (engine ${r.engine}, this engine is ${r.version})`);
    const isDefault = path.resolve(r.themeDir) === path.join(d.home, 'themes', 'default');
    if (!fs.existsSync(path.join(r.themeDir, 'index.tsx')) && !fs.existsSync(path.join(r.themeDir, 'index.ts'))) {
      // a project theme without index.tsx falls back to the default theme's (its Mascot, cards and wordmark)
      (isDefault ? fail : warn)(`theme ${r.themeDir}: no index.tsx${isDefault ? '' : ', so the default theme\'s Mascot, ChapterCard and EndCard are used (add index.tsx exporting Mascot for the project\'s own character)'}`);
    } else ok(`theme: ${r.themeDir}${isDefault ? ' (default)' : ''}`);
    if (!Object.keys(r.tokens).length) fail('theme tokens: themes/default/tokens.json is missing or empty');
    const on = enabledModules(d.registry, (n) => isEnabled(r, n)).map((m) => m.name);
    ok(`modules on: ${on.join(', ') || 'none'}`);
    for (const w of registryWarnings(d.registry)) warn(w);

    // voice: which provider is the default, and whether its key or model is there (never the key itself)
    const keys = voiceKeys(r);
    const wanted = new Set([r.voice.default, typeof r.voice.fallback === 'string' ? r.voice.fallback : '']);
    for (const [name, p] of Object.entries(r.voice.providers)) {
      const tag = name === r.voice.default ? ' (default)' : name === r.voice.fallback ? ' (fallback)' : '';
      // a provider the project uses and that is not set up is a warning (inkframe voice stops and says how
      // to fix it); the others are listed for information
      const say = wanted.has(name) ? warn : (m: string) => io.log(`      ${m}`);
      const head = `voice ${name}${tag}`;
      if (p.kind === 'elevenlabs') {
        const k = keys.find((x) => x.provider === name);
        if (k?.present) ok(`${head}: key ${k.env} present (${k.source})`);
        // the key file must be private to the user: a group or world readable key is a warning
        if (k?.file && fs.existsSync(k.file)) {
          const mode = fs.statSync(k.file).mode & 0o777;
          if (mode & 0o077) warn(`${head}: key file ${k.file} is readable by ${mode & 0o007 ? 'everyone' : 'the group'} (mode ${mode.toString(8)}): run chmod 600 ${k.file}`);
        }
        else say(`${head}: key ${k?.env ?? '?'} missing: set it in the environment${k?.file ? `, or as one line ${k.env}=<the key> in ${k.file}` : ''}`);
        if (!p.voice) say(`${head}: no voice id (set voice.providers.${name}.voice in ${CONFIG_FILE})`);
      } else if (p.kind === 'kokoro') {
        const dir = String(p.modelDir ?? '');
        const files = [String(p.model ?? ''), String(p.voices ?? '')].map((f) => path.resolve(dir.replace(/^~(?=\/|$)/, process.env.HOME ?? '~'), f));
        const missing = files.filter((f) => !fs.existsSync(f));
        const pkg = await hasPy('kokoro_onnx');
        if (missing.length || !pkg) say(`${head}: ${[...(pkg ? [] : ['python package kokoro_onnx is not installed (inkframe setup --with kokoro)']), ...missing.map((f) => `model file missing: ${f}`)].join('; ')}`);
        else ok(`${head}: model and package present`);
      } else if (p.kind === 'edge') {
        (await hasPy('edge_tts') ? ok : say)(`${head}: edge-tts ${(await hasPy('edge_tts')) ? 'installed (free, needs the network)' : 'is not installed'}`);
      } else if (p.kind === 'placeholder') {
        io.log(`      ${head}: always ready (a tone per word, not a voice)`);
      }
    }
  }
  io.log(failed ? '\ndoctor: FAIL' : '\ndoctor: OK');
  return failed ? 1 : 0;
}

// ------------------------------------------------------------------ init and new
function copyDir(src: string, dst: string): void {
  fs.mkdirSync(dst, {recursive: true});
  for (const e of fs.readdirSync(src, {withFileTypes: true})) {
    const a = path.join(src, e.name);
    const b = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

export function cmdInit(home: string, version: string, reg: Registry, args: string[], cwd: string, io: Io): number {
  if (!args[0] || args[0].startsWith('-')) {
    io.err('Usage: inkframe init <dir>');
    return 2;
  }
  const dir = path.resolve(cwd, args[0]);
  if (fs.existsSync(path.join(dir, CONFIG_FILE))) {
    io.err(`${dir} already has ${CONFIG_FILE}`);
    return 2;
  }
  const [maj, min] = version.split('.');
  const modules: Record<string, boolean> = {};
  for (const m of reg.values()) if (!isAlwaysOn(m.name)) modules[m.name] = false;
  const config = {
    engine: `^${maj}.${min}`,
    name: path.basename(dir),
    paths: {videos: 'videos', data: 'channel'},
    owner: {label: 'The owner'},
    profile: 'default',
    profiles: {default: {}},
    voice: {default: 'edge', providers: {}},
    sound: {music: 'library', sfx: 'library'},
    modules,
  };
  fs.mkdirSync(path.join(dir, 'theme'), {recursive: true});
  fs.writeFileSync(path.join(dir, CONFIG_FILE), JSON.stringify(config, null, 2) + '\n');
  copyDir(path.join(home, ...TEMPLATE), path.join(dir, 'videos', '_template'));
  fs.writeFileSync(
    path.join(dir, 'theme', 'README.md'),
    [
      '# Theme',
      '',
      'This project uses the default Inkframe theme. To give it its own look:',
      '',
      '1. Add `"theme": "./theme"` to `inkframe.config.json`.',
      '2. `tokens.json`: any key of the default tokens (palette, type, layout, timing), deep-merged over the default.',
      '3. `index.tsx`: export `Mascot` (the lead character, built on the engine rig), and optionally `ChapterCard`, `EndCard`, `Wordmark` and extra `props`.',
      '4. `chapter-card.json` and `fonts/` are optional.',
      '',
    ].join('\n'),
  );
  const ignore = path.join(dir, '.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, ['.inkframe/', 'inkframe.local.json', '**/build/', '**/audio/', '**/video.mp4', '*.env', ''].join('\n'));
  io.log(`created ${dir}\n  ${CONFIG_FILE}   every kit module is off: turn on what you need (inkframe modules)\n  videos/_template        the starting point of inkframe new <slug>\n  theme/README.md         how to add a project theme\nnext: cd ${dir} && inkframe doctor && inkframe new my-first-video`);
  return 0;
}

export function cmdNew(r: Resolved, args: string[], io: Io): number {
  const slug = args[0];
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    io.err('Usage: inkframe new <slug>   (lowercase letters, digits and dashes, for example 001-why-do-we-yawn)');
    return 2;
  }
  const dest = path.join(r.paths.videos, slug);
  if (fs.existsSync(dest)) {
    io.err(`${dest} already exists`);
    return 2;
  }
  const own = path.join(r.paths.videos, '_template');
  const src = fs.existsSync(own) ? own : path.join(r.home, ...TEMPLATE);
  copyDir(src, dest);
  fs.rmSync(path.join(dest, 'README.md'), {force: true});
  io.log(`created ${dest} (from ${src})\nnext: edit script.json, then inkframe voice ${slug} --dry-run`);
  return 0;
}

// ------------------------------------------------------------------ skills sync
function listFiles(dir: string, rel = ''): string[] {
  return fs.readdirSync(path.join(dir, rel), {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? listFiles(dir, path.join(rel, e.name)) : [path.join(rel, e.name)]));
}

export function cmdSkills(r: Resolved, reg: Registry, args: string[], io: Io): number {
  if (args[0] !== 'sync') {
    io.err('Usage: inkframe skills sync [--force]');
    return 2;
  }
  const force = args.includes('--force');
  const generic = path.join(r.home, 'skills');
  const listed = new Set([...reg.values()].flatMap((m) => m.skills));
  // name -> source folder (or file): skills no module lists are generic; a listed skill follows its module
  const sources = new Map<string, string>();
  if (fs.existsSync(generic)) {
    for (const e of fs.readdirSync(generic).sort()) {
      // skills/README.md documents the folder for the engine; it is not a skill
      if (e.startsWith('.') || /^readme(\.md)?$/i.test(e)) continue;
      if (!listed.has(e.replace(/\.md$/, ''))) sources.set(e, path.join(generic, e));
    }
  }
  const missing: string[] = [];
  for (const m of enabledModules(reg, (n) => isEnabled(r, n))) {
    for (const s of m.skills) {
      const found = [path.join(m.dir, 'skills', s), path.join(m.dir, 'skills', `${s}.md`), path.join(generic, s), path.join(generic, `${s}.md`)].find((p) => fs.existsSync(p));
      if (found) sources.set(path.basename(found), found);
      else missing.push(`${m.name}: ${s}`);
    }
  }
  const destRoot = path.join(r.project, '.claude', 'skills');
  let copied = 0;
  let same = 0;
  const kept: string[] = [];
  for (const [name, src] of sources) {
    const files = fs.statSync(src).isDirectory() ? listFiles(src).map((f) => [path.join(src, f), path.join(destRoot, name, f)]) : [[src, path.join(destRoot, name)]];
    for (const [a, b] of files) {
      if (fs.existsSync(b)) {
        if (fs.readFileSync(a).equals(fs.readFileSync(b))) {
          same++;
          continue;
        }
        if (!force) {
          kept.push(path.relative(r.project, b));
          continue;
        }
      }
      fs.mkdirSync(path.dirname(b), {recursive: true});
      fs.copyFileSync(a, b);
      copied++;
    }
  }
  io.log(`skills: ${sources.size} skill(s) -> ${destRoot}: ${copied} file(s) copied, ${same} unchanged, ${kept.length} kept`);
  for (const k of kept) io.log(`  kept (differs from the engine copy; --force overwrites): ${k}`);
  for (const m of missing) io.log(`WARN: skill not found in the engine: ${m}`);
  return 0;
}

export const isBuiltin = (name: string): boolean => (BUILTINS as readonly string[]).includes(name);
