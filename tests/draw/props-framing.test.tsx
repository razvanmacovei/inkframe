// The library props carry their framing role (src/framing.tsx): a bounded prop is `prop` (never shown cut
// by a picture edge), `bleed: true` opts one out for a shot that means it to run off the frame; symbols,
// waves and charts carry no role. Framed accepts the prop and bleed roles.
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';

vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => 0}));

const props = await import('../../src/draw/props');
const {Framed} = await import('../../src/motion/shot');

const svg = (el: React.ReactElement) => renderToStaticMarkup(<svg>{el}</svg>);

describe('library props and the framing check', () => {
  it('tags bounded props as prop with their name', () => {
    const html = svg(<props.Clock x={300} y={200} />);
    expect(html).toMatch(/^<svg><g transform="translate\(300,200\)[^"]*" data-frame="prop" data-frame-id="Clock">/);
    for (const [C, id] of [[props.AlarmClock, 'AlarmClock'], [props.Sun, 'Sun'], [props.Heart, 'Heart'], [props.Book, 'Book'], [props.Bed, 'Bed']] as const) {
      expect(svg(React.createElement(C as React.FC<object>, {}))).toContain(`data-frame="prop" data-frame-id="${id}"`);
    }
  });
  it('bleed: true marks the prop bleed (not judged) and keeps its drawing', () => {
    const a = svg(<props.Clock x={300} y={200} />);
    const b = svg(<props.Clock x={300} y={200} bleed />);
    expect(b).toContain('data-frame="bleed" data-frame-id="Clock"');
    expect(b.replace('data-frame="bleed"', 'data-frame="prop"')).toBe(a);
  });
  it('leaves symbols and waves untagged', () => {
    expect(svg(<props.Zzz />)).not.toContain('data-frame');
    expect(svg(<props.Arrow x1={0} y1={0} x2={100} y2={0} />)).not.toContain('data-frame');
  });
  it('Framed gives any drawing the prop or bleed role', () => {
    expect(svg(<Framed role="prop" id="clock"><circle r={10} /></Framed>)).toContain('<g data-frame="prop" data-frame-id="clock">');
    expect(svg(<Framed role="bleed"><rect width={10} height={10} /></Framed>)).toContain('<g data-frame="bleed">');
  });
});
