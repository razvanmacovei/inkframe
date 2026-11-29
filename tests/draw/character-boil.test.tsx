// Character strokes use the calmer character boil: a 5-frame step does not change the path seeds.
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';

let frame = 0;
vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => frame}));

const {Character} = await import('../../src/draw/Character');
const {RRect, CHARACTER_BOIL_FRAMES, CHARACTER_BOIL_AMP} = await import('../../src/draw/rough');

const paths = (html: string) => [...html.matchAll(/ d="([^"]*)"/g)].map((m) => m[1]);

const charAt = (f: number) => {
  frame = f;
  return renderToStaticMarkup(<svg><Character x={0} y={0} s={1} seed="ch" bob={false} expr="neutral" /></svg>);
};

const rectAt = (f: number) => {
  frame = f;
  return renderToStaticMarkup(<svg><RRect x={0} y={0} w={80} h={40} seed="box" /></svg>);
};

describe('character line boil', () => {
  it('uses the calmer character tokens', () => {
    expect(CHARACTER_BOIL_FRAMES).toBe(30);
    expect(CHARACTER_BOIL_AMP).toBe(0.5);
  });

  it('does not change character path seeds across a 5-frame step, but does after a full character cycle', () => {
    const a = paths(charAt(0));
    const b = paths(charAt(5));
    const c = paths(charAt(CHARACTER_BOIL_FRAMES));
    expect(a.length).toBeGreaterThan(5);
    expect(b).toEqual(a);
    expect(c).not.toEqual(a);
  });

  it('leaves prop and diagram strokes on the default boil (a 5-frame step still changes them)', () => {
    expect(paths(rectAt(0))).not.toEqual(paths(rectAt(5)));
  });
});
