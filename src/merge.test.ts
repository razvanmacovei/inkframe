import {describe, expect, it} from 'vitest';
import {deepMerge} from './merge';

describe('deepMerge (theme tokens over the defaults)', () => {
  const base = {palette: {ink: '#111', paper: '#eee'}, timing: {popStagger: [6, 12], fps: 30}, brand: {name: 'Default'}};

  it('merges objects key by key and keeps what the theme does not set', () => {
    const t = deepMerge(base, {palette: {ink: '#000'}, brand: {name: 'Mine'}});
    expect(t.palette).toEqual({ink: '#000', paper: '#eee'});
    expect(t.brand.name).toBe('Mine');
    expect(t.timing).toEqual(base.timing);
  });

  it('replaces arrays as a whole', () => {
    expect(deepMerge(base, {timing: {popStagger: [4]}}).timing).toEqual({popStagger: [4], fps: 30});
  });

  it('adds keys the defaults do not have', () => {
    expect((deepMerge(base, {mascot: {tags: ['A']}}) as Record<string, unknown>).mascot).toEqual({tags: ['A']});
  });

  it('does not change its inputs', () => {
    const before = JSON.stringify(base);
    deepMerge(base, {palette: {ink: '#000'}, timing: {popStagger: [1]}});
    expect(JSON.stringify(base)).toBe(before);
  });

  it('returns the defaults when there is nothing to lay over them', () => {
    expect(deepMerge(base, undefined)).toBe(base);
    expect(deepMerge(base, base)).toBe(base);
  });
});
