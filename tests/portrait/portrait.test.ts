// src/portrait.tsx: the portrait zones of the default theme and the fit helpers.
import {describe, expect, it} from 'vitest';
import {T} from '../../src/tokens';
import {shortCaptionBand} from '../../src/captions';
import {Z} from '../../src/draw/stage';
import {ZP, fitBox, fitScale, frameZones, safeFromFrac, shareOfSafe} from '../../src/portrait';

describe('portrait zones', () => {
  it('the safe zone is the frame minus the platform margins (short.safeFrac)', () => {
    const s = safeFromFrac(1080, 1920);
    expect([s.x0, s.y0, s.x1, s.y1]).toEqual([ZP.safe.x0, ZP.safe.y0, ZP.safe.x1, ZP.safe.y1]);
    expect([s.x0, s.y0, s.x1, s.y1]).toEqual([65, 154, 950, 1574]);
  });

  it('the captions zone is the native caption band, inside the safe area and below the content', () => {
    const b = shortCaptionBand(T as Record<string, any>);
    expect([b.left, b.top, 1080 - b.right, b.bottom]).toEqual([ZP.captions.x0, ZP.captions.y0, ZP.captions.x1, ZP.captions.y1]);
    expect(b.size).toBe((T as any).short.captionSize);
    expect(ZP.captions.x0).toBeGreaterThanOrEqual(ZP.safe.x0);
    expect(ZP.captions.x1).toBeLessThanOrEqual(ZP.safe.x1);
    expect(ZP.captions.y1).toBeLessThanOrEqual(ZP.safe.y1);
    expect(ZP.content.y1).toBeLessThanOrEqual(ZP.captions.y0);
  });

  it('two caption lines fit the band, capitals readable on a phone', () => {
    const b = shortCaptionBand(T as Record<string, any>);
    expect(2 * b.size * 1.05).toBeLessThanOrEqual(b.bottom - b.top);
    expect((b.size * 661) / 1000).toBeGreaterThanOrEqual(60); // PatrickHand capHeight / upm
  });

  it('the compat layout ("cover") keeps the original band and size', () => {
    const tok = {...T, short: {...(T as any).short, backgrounds: 'cover'}} as Record<string, any>;
    const s = T.space.shortBand;
    expect(shortCaptionBand(tok)).toEqual({left: s.left, top: s.top, right: s.right, bottom: s.bottom, size: T.type.captionShort});
  });

  it('diagram above the character, a third of the frame for the character, shoes clear of the captions', () => {
    expect(ZP.diagram.y1).toBeLessThanOrEqual(ZP.mascot.y0);
    expect(ZP.mascot.h / 1920).toBeGreaterThanOrEqual(0.3);
    expect(ZP.captions.y0 - ZP.mascot.y1).toBeGreaterThanOrEqual(50);
  });
});

describe('fit helpers', () => {
  it('scales up and down to the zone, capped by max', () => {
    expect(fitScale(ZP.diagram, 100, 100)).toBeCloseTo(ZP.diagram.h / 100);
    expect(fitScale(ZP.diagram, 100, 100, 0, 2)).toBe(2);
    const b = fitBox(ZP.mascot, 200, 400, {anchor: 'bottom'});
    expect(b.y1).toBeCloseTo(ZP.mascot.y1);
    expect(b.h).toBeCloseTo(ZP.mascot.h);
  });

  it('shareOfSafe measures the covered share', () => {
    expect(shareOfSafe(ZP.safe)).toBeCloseTo(1);
    expect(shareOfSafe({x0: 0, y0: 0, x1: 10, y1: 10})).toBe(0);
  });
});

describe('frameZones', () => {
  it('a Short stacks, a long video uses the landscape grid', () => {
    const s = frameZones(true);
    expect(s.stacked).toBe(true);
    expect(s.safe).toEqual(ZP.content);
    const l = frameZones(false);
    expect(l.stacked).toBe(false);
    expect(l.mascot).toEqual(Z.mascot);
    expect(l.diagram).toEqual(Z.diagram);
  });
});
