// `inkframe setup --with <extra>`: the option parser and the step list (no process is spawned).
import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {SETUP_EXTRAS, setupExtras, setupSteps} from '../../cli/core';

const HOME = path.resolve(import.meta.dirname, '../..');

describe('setup extras', () => {
  it('parses --with in both spellings, comma lists and repeats', () => {
    expect(setupExtras([])).toEqual([]);
    expect(setupExtras(['--with', 'kokoro'])).toEqual(['kokoro']);
    expect(setupExtras(['--with=kokoro', '--with', 'kokoro'])).toEqual(['kokoro']);
  });

  it('names the known extras on a bad option', () => {
    expect(() => setupExtras(['--with', 'nope'])).toThrow(/no such extra \(known: kokoro\)/);
    expect(() => setupExtras(['--with'])).toThrow(/needs a name/);
    expect(() => setupExtras(['--fast'])).toThrow(/unknown option --fast/);
  });

  it('installs the base pins first and each extra after them, into the engine venv', () => {
    const py = path.join(HOME, '.venv', 'bin', 'python');
    const plain = setupSteps(HOME, [], true);
    expect(plain[0]).toEqual([py, ['-m', 'pip', 'install', '-q', '--upgrade', 'pip']]);
    expect(plain.at(-1)).toEqual([py, ['-m', 'pip', 'install', '-q', '-r', path.join(HOME, 'requirements.txt')]]);
    const withK = setupSteps(HOME, ['kokoro'], true);
    expect(withK.slice(0, plain.length)).toEqual(plain);
    expect(withK.at(-1)).toEqual([py, ['-m', 'pip', 'install', '-q', '-r', path.join(HOME, 'requirements-kokoro.txt')]]);
    expect(setupSteps(HOME, [], false).some(([c, a]) => c === 'python3' && a.includes('venv'))).toBe(true);
  });

  it('every extra file exists, is pinned and keeps requirements.txt as its constraints', () => {
    for (const file of Object.values(SETUP_EXTRAS)) {
      const lines = fs.readFileSync(path.join(HOME, file), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      expect(lines[0]).toBe('-c requirements.txt');
      for (const l of lines.slice(1)) expect(l).toMatch(/^[A-Za-z0-9_.-]+==[0-9][\w.]*$/);
    }
    const k = fs.readFileSync(path.join(HOME, 'requirements-kokoro.txt'), 'utf8');
    expect(k).toMatch(/^kokoro-onnx==0\.6\.1$/m);
    expect(k).toMatch(/^onnxruntime==\d/m);
  });
});
