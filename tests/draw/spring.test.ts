// Theme springs (tokens motion.spring, src/spring.ts): the defaults are the numbers the engine used
// before they were tokens, so the look is unchanged frame for frame; a theme tunes them with numbers;
// bad numbers are a config error.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spring} from 'remotion';
import {describe, expect, it} from 'vitest';
import {ConfigError, loadTokens} from '../../cli/config';
import {springAt, springConfig} from '../../src/draw/anim';
import {enterPose} from '../../src/draw/stage';
import {resolveSpring, springErrors, type SpringGroup} from '../../src/spring';

const HOME = path.resolve(import.meta.dirname, '../..');
const DEFAULT = JSON.parse(fs.readFileSync(path.join(HOME, 'themes', 'default', 'tokens.json'), 'utf8'));
const GROUP = DEFAULT.motion.spring as SpringGroup;

// the literal configs of src/draw/anim.tsx (usePop, Slide, Word, Pill) and stage.tsx (enterPose) before v2.1
const LEGACY: Record<string, {damping: number; stiffness: number; mass: number}> = {
  pop: {damping: 11, stiffness: 170, mass: 0.7},
  slide: {damping: 14, stiffness: 170, mass: 0.7},
  word: {damping: 9, stiffness: 170, mass: 0.7},
  pill: {damping: 10, stiffness: 170, mass: 0.7},
  enterPop: {damping: 12, stiffness: 120, mass: 0.7},
  enterGrow: {damping: 10, stiffness: 100, mass: 0.7},
  enterRise: {damping: 14, stiffness: 120, mass: 0.7},
  enterSlide: {damping: 15, stiffness: 120, mass: 0.7},
  enterSwing: {damping: 9, stiffness: 110, mass: 0.7},
};

describe('motion.spring defaults', () => {
  it('every preset resolves to exactly the pre-token numbers', () => {
    for (const [name, cfg] of Object.entries(LEGACY)) expect(resolveSpring(GROUP, name), name).toEqual(cfg);
    expect(resolveSpring(GROUP)).toEqual(LEGACY.pop);
    expect(springConfig('slide')).toEqual(LEGACY.slide);
  });

  it('springAt gives the same value as the old literal spring() on every frame', () => {
    for (const [name, cfg] of Object.entries(LEGACY)) {
      for (let f = -2; f <= 90; f++) expect(springAt(f, 30, name), `${name} @${f}`).toBe(spring({frame: f, fps: 30, config: cfg}));
    }
  });

  it('enterPose of every spring kind matches the old formula', () => {
    const old = (damping: number, stiffness: number, t: number) => spring({frame: t, fps: 30, config: {damping, stiffness, mass: 0.7}});
    for (let t = 0; t < 40; t++) {
      expect(enterPose('pop', t, 30).sx).toBe(old(12, 120, t));
      expect(enterPose('grow', t, 30).sy).toBe(old(10, 100, t));
      expect(enterPose('rise', t, 30).dy).toBe(70 * (1 - old(14, 120, t)));
      expect(enterPose('slideR', t, 30).dx).toBe(340 * (1 - old(15, 120, t)));
      expect(enterPose('swing', t, 30).rot).toBe(-18 * (1 - old(9, 110, t)));
    }
  });

  it('the old usePop(d, damping) call form is the base with that damping', () => {
    expect(springConfig('pop', {damping: 14})).toEqual(LEGACY.slide);
  });
});

describe('resolveSpring', () => {
  it('lays a preset over the base, then explicit numbers, and falls back to the base for an unknown preset', () => {
    const g: SpringGroup = {damping: 20, stiffness: 200, mass: 1, presets: {soft: {damping: 30}}};
    expect(resolveSpring(g, 'soft')).toEqual({damping: 30, stiffness: 200, mass: 1});
    expect(resolveSpring(g, 'soft', {mass: 2})).toEqual({damping: 30, stiffness: 200, mass: 2});
    expect(resolveSpring(g, 'nope')).toEqual({damping: 20, stiffness: 200, mass: 1});
    expect(resolveSpring(undefined)).toEqual({damping: 10, stiffness: 100, mass: 1});
  });

  it('a calmer theme spring settles with less overshoot', () => {
    const peak = (cfg: {damping: number; stiffness: number; mass: number}) => Math.max(...Array.from({length: 60}, (_, f) => spring({frame: f, fps: 30, config: cfg})));
    const snappy = resolveSpring({...GROUP, damping: 6}, 'pop');
    const calm = resolveSpring({...GROUP, damping: 26}, 'pop');
    expect(peak(snappy)).toBeGreaterThan(peak(LEGACY.pop));
    expect(peak(calm)).toBeLessThan(peak(LEGACY.pop));
  });
});

describe('springErrors', () => {
  it('accepts the default group, an absent group and partial presets', () => {
    expect(springErrors(GROUP)).toEqual([]);
    expect(springErrors(undefined)).toEqual([]);
    expect(springErrors({presets: {pop: {mass: 1.2}}})).toEqual([]);
  });

  it('names every bad value with its path', () => {
    const errs = springErrors({damping: 0, stiffness: -5, mass: 'heavy', bounce: 3, presets: {slide: {damping: 999}, x: 4}});
    expect(errs).toEqual(expect.arrayContaining([
      'motion.spring.damping must be greater than 0 (got 0)',
      'motion.spring.stiffness must be greater than 0 (got -5)',
      'motion.spring.mass must be a number (got "heavy")',
      'motion.spring.bounce is not a spring key (use damping, stiffness, mass or presets)',
      'motion.spring.presets.slide.damping is 999, over the sane maximum 200',
      'motion.spring.presets.x must be an object like {"damping": 14}',
    ]));
    expect(springErrors(7)[0]).toMatch(/must be an object/);
  });

  it('every engine theme has a valid group after the merge', () => {
    for (const id of fs.readdirSync(path.join(HOME, 'themes'))) {
      const f = path.join(HOME, 'themes', id, 'tokens.json');
      if (!fs.existsSync(f)) continue;
      const own = JSON.parse(fs.readFileSync(f, 'utf8'));
      expect(springErrors(own.motion?.spring), id).toEqual([]);
    }
  });
});

describe('the CLI refuses a theme with a bad spring', () => {
  it('throws a ConfigError naming the key', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkframe-spring-'));
    try {
      fs.writeFileSync(path.join(dir, 'tokens.json'), JSON.stringify({motion: {spring: {damping: -1}}}));
      expect(() => loadTokens(HOME, dir)).toThrow(ConfigError);
      expect(() => loadTokens(HOME, dir)).toThrow(/motion\.spring\.damping must be greater than 0/);
      fs.writeFileSync(path.join(dir, 'tokens.json'), JSON.stringify({motion: {spring: {damping: 20, presets: {slide: {stiffness: 90}}}}}));
      const t = loadTokens(HOME, dir) as {motion: {spring: SpringGroup}};
      expect(resolveSpring(t.motion.spring, 'slide')).toEqual({damping: 14, stiffness: 90, mass: 0.7});
      expect(resolveSpring(t.motion.spring, 'pop')).toEqual({damping: 20, stiffness: 170, mass: 0.7});
    } finally {
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });
});
