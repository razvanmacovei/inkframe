import {describe, expect, it} from 'vitest';
import {satisfies, validRange} from '../../cli/semver';

describe('semver ranges', () => {
  it.each([
    ['0.1.0', '^0.1', true],
    ['0.1.9', '^0.1', true],
    ['0.2.0', '^0.1', false],
    ['1.4.2', '^1.2.3', true],
    ['2.0.0', '^1.2.3', false],
    ['0.0.4', '^0.0.3', false],
    ['1.2.9', '~1.2', true],
    ['1.3.0', '~1.2.0', false],
    ['0.1.0', '>=0.1.0 <0.3.0', true],
    ['0.3.0', '>=0.1.0 <0.3.0', false],
    ['0.5.0', '^0.1 || ^0.5', true],
    ['3.1.4', '*', true],
    ['0.1.3', '0.1.x', true],
    ['0.1.3', '0.1.2', false],
  ])('%s satisfies %s: %s', (v, range, want) => {
    expect(satisfies(v, range)).toBe(want);
  });
  it('rejects garbage ranges', () => {
    expect(validRange('latest')).toBe(false);
    expect(validRange('^0.1')).toBe(true);
    expect(validRange('>=0.1 <1')).toBe(true);
  });
});
