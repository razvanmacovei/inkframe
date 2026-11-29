// CharProps.bodyOverlay: clothing drawn on the body moves with the idle bob and the breathing torso,
// and a Character without it draws exactly as before.
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';

let frame = 0;
vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => frame}));

const {Character} = await import('../../src/draw/Character');
const {T} = await import('../../src/tokens');
type P = React.ComponentProps<typeof Character>;

const at = (f: number, p: P) => {
  frame = f;
  return renderToStaticMarkup(<svg>{React.createElement(Character, p)}</svg>);
};

// the same motion Character computes (seed 'ch', breathe true), from theme tokens
const timing = T.timing as {bobAmp?: number; bobPeriodFrames?: number; breathFrames?: number};
const bobAmp = typeof timing.bobAmp === 'number' ? timing.bobAmp : 1;
const bobPeriod = typeof timing.bobPeriodFrames === 'number' && timing.bobPeriodFrames > 0 ? timing.bobPeriodFrames : 56;
const breathFrames = typeof timing.breathFrames === 'number' && timing.breathFrames > 0 ? timing.breathFrames : 105;
const bobAt = (f: number) => Math.sin((f / bobPeriod) * Math.PI * 2 + 2) * bobAmp;
const inhaleAt = (f: number) => (1 - Math.cos((f / breathFrames) * Math.PI * 2 + 2)) / 2;
const breathAt = (f: number) => `translate(0,-70) scale(${1 + 0.012 * inhaleAt(f)},${1 + 0.026 * inhaleAt(f)}) translate(0,70)`;

const TIE = <rect data-tie="" x={-8} y={-188} width={16} height={60} />;

/** The transforms of the open <g> elements around the first match of `marker`, outermost first. */
const chain = (html: string, marker: string): string[] => {
  const end = html.indexOf(marker);
  expect(end).toBeGreaterThan(-1);
  const open: string[] = [];
  for (const m of html.slice(0, end).matchAll(/<g(?: transform="([^"]*)")?[^>]*>|<\/g>/g)) {
    if (m[0] === '</g>') open.pop();
    else open.push(m[1] ?? '');
  }
  return open;
};

describe('Character bodyOverlay', () => {
  // two frames of one breath about 50 frames apart: the bob and the inhale differ most
  const F = [10, 60];

  it('draws the overlay inside the bob and the torso breathing transform', () => {
    for (const f of F) {
      const html = at(f, {breathe: true, bodyOverlay: TIE});
      const tie = chain(html, '<rect data-tie');
      expect(tie).toEqual(['translate(0,0) scale(1,1) rotate(0)', `translate(0,${bobAt(f)})`, breathAt(f)]);
      // the same transforms as the torso: the tie cannot drift against it
      const torsoBreath = html.match(/<g transform="(translate\(0,-70\) scale[^"]*)">/)![1];
      expect(torsoBreath).toBe(breathAt(f));
    }
    expect(bobAt(F[0])).not.toBeCloseTo(bobAt(F[1]), 1);
    expect(inhaleAt(F[0])).not.toBeCloseTo(inhaleAt(F[1]), 1);
  });

  it('draws the overlay last, in front of the torso and the head', () => {
    const html = at(10, {breathe: true, bodyOverlay: TIE});
    expect(html.indexOf('<rect data-tie')).toBeGreaterThan(html.lastIndexOf('<path'));
    expect(html.indexOf('<rect data-tie')).toBeGreaterThan(html.lastIndexOf('<ellipse'));
  });

  it('follows the bob without breathing (no breathing transform)', () => {
    const html = at(10, {bodyOverlay: TIE});
    expect(chain(html, '<rect data-tie')).toEqual(['translate(0,0) scale(1,1) rotate(0)', `translate(0,${bobAt(10)})`, '']);
  });

  it('is not drawn with headOnly', () => {
    expect(at(10, {headOnly: true, bodyOverlay: TIE})).not.toContain('data-tie');
  });

  it('changes nothing when unused', () => {
    for (const p of [{}, {breathe: true}, {labcoat: true, breathe: 1.5, arms: 'wave'}, {headOnly: true}] as P[]) {
      for (const f of F) {
        const plain = at(f, p);
        expect(at(f, {...p, bodyOverlay: undefined})).toBe(plain);
        expect(at(f, {...p, bodyOverlay: null})).toBe(plain);
      }
    }
  });
});
