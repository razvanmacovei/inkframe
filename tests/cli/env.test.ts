// The environment of commands and gates: provider keys reach only a command declared with "voiceKeys".
import fs from 'node:fs';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {resolveConfig} from '../../cli/config';
import {loadRegistry, type Command} from '../../cli/modules';
import {envFor} from '../../cli/stages';
import {CORE, makeHome, makeProject, tempDir} from './helpers';

const saved = {...process.env};
afterEach(() => {
  process.env = {...saved};
});

function ctx(keyFile?: string) {
  const home = makeHome(CORE);
  const voice = {default: 'el', providers: {el: {kind: 'elevenlabs', env: 'FAKE_VOICE_KEY', ...(keyFile ? {keyFile} : {})}, ed: {kind: 'edge'}}};
  const project = makeProject({voice});
  const registry = loadRegistry(path.join(home, 'kit'));
  const resolved = resolveConfig({home, project, raw: {engine: '^0.1', voice}, registry});
  return {resolved, registry, exec: async () => ({code: 0, output: ''}), log: () => {}};
}
const cmd = (voiceKeys: boolean): Command => ({name: 'x', run: ['python', 'x.py'], args: '', help: '', voiceKeys}) as Command;

describe('provider keys in the environment', () => {
  it('are dropped for gates and ordinary commands, kept for a voiceKeys command', () => {
    process.env.FAKE_VOICE_KEY = 'not-a-real-key';
    process.env.UNRELATED = 'kept';
    const c = ctx();
    expect(envFor(c, null).FAKE_VOICE_KEY).toBeUndefined();
    expect(envFor(c, null, cmd(false)).FAKE_VOICE_KEY).toBeUndefined();
    expect(envFor(c, null, cmd(false)).UNRELATED).toBe('kept');
    expect(envFor(c, null, cmd(true)).FAKE_VOICE_KEY).toBe('not-a-real-key');
  });

  it('a voiceKeys command gets the key from its key file; nothing else does', () => {
    delete process.env.FAKE_VOICE_KEY;
    const dir = tempDir('inkframe-keys-');
    const file = path.join(dir, 'voice.env');
    fs.writeFileSync(file, 'FAKE_VOICE_KEY=from-the-file\n', {mode: 0o600});
    const c = ctx(file);
    expect(envFor(c, null, cmd(true)).FAKE_VOICE_KEY).toBe('from-the-file');
    expect(envFor(c, null, cmd(false)).FAKE_VOICE_KEY).toBeUndefined();
  });
});

describe('doctor and the key file', () => {
  it('warns when the key file is readable by the group or everyone, never prints the key', async () => {
    const {cmdDoctor} = await import('../../cli/builtins');
    const dir = tempDir('inkframe-keys-');
    const file = path.join(dir, 'voice.env');
    fs.writeFileSync(file, 'FAKE_VOICE_KEY=secret-value-here\n');
    delete process.env.FAKE_VOICE_KEY;
    const run = async (mode: number) => {
      fs.chmodSync(file, mode);
      const c = ctx(file);
      const lines: string[] = [];
      const io = {log: (l: string) => lines.push(l), err: (l: string) => lines.push(l), exec: async () => ({code: 0, output: 'x'})};
      await cmdDoctor({home: c.resolved.home, cwd: c.resolved.project, resolved: c.resolved, configError: null, registry: c.registry, hasProject: true}, io);
      return lines.join('\n');
    };
    const open = await run(0o644);
    expect(open).toMatch(/WARN .*key file .* readable by everyone \(mode 644\): run chmod 600/);
    expect(open).not.toContain('secret-value-here');
    expect(await run(0o640)).toMatch(/readable by the group/);
    expect(await run(0o600)).not.toMatch(/readable by/);
  });
});

describe('an optional video argument', () => {
  it('a mistyped video is reported; a flag or a literal word of the usage passes through', async () => {
    const {splitVideoArg} = await import('../../cli/run');
    const c = ctx();
    const voice = {name: 'voice', run: ['python', 'x.py'], args: '[video] [--force] | check [--live]', help: '', voiceKeys: true} as Command;
    const cwd = c.resolved.project;
    expect(splitVideoArg(c.resolved, voice, ['demo', '--force'], cwd).video).toBe(fs.realpathSync(path.join(c.resolved.paths.videos, 'demo')));
    expect(splitVideoArg(c.resolved, voice, ['check', '--live'], cwd)).toEqual({video: null, rest: ['check', '--live']});
    expect(splitVideoArg(c.resolved, voice, ['--force'], cwd)).toEqual({video: null, rest: ['--force']});
    expect(() => splitVideoArg(c.resolved, voice, ['dmeo'], cwd)).toThrow(/no video "dmeo"/);
  });
});
