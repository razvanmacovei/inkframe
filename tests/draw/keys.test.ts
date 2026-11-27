// LiveMascot's pose keys are folded in frame order: an out-of-order list must not drop keys.
import {describe, expect, it} from 'vitest';
import {orderedKeys} from '../../src/draw/stage';

describe('orderedKeys', () => {
  it('returns an already ordered list unchanged (the same array: default output unchanged)', () => {
    const keys: [number, string][] = [[0, 'a'], [10, 'b'], [10, 'c'], [30, 'd']];
    expect(orderedKeys(keys)).toBe(keys);
  });

  it('sorts a list written out of order, keeping same-frame keys in their written order', () => {
    // a walk key for beat 2 written before the gestures of beat 1: before the fix the gestures were never reached
    const keys: [number, string][] = [[0, 'rest'], [90, 'walk'], [40, 'point'], [55, 'down'], [90, 'look'], [20, 'jump']];
    expect(orderedKeys(keys).map(([f, k]) => `${f}:${k}`)).toEqual(['0:rest', '20:jump', '40:point', '55:down', '90:walk', '90:look']);
    expect(keys[1][1]).toBe('walk'); // the caller's list is not mutated
  });
});
