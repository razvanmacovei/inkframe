// src/captions.ts captionLook and the font-aware caption width: no captions.style = the original look.
import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {captionConfig, captionLook} from '../../src/captions';

const HOME = path.resolve(import.meta.dirname, '../..');
const TOK = JSON.parse(fs.readFileSync(path.join(HOME, 'themes/default/tokens.json'), 'utf8'));
const METRICS = JSON.parse(fs.readFileSync(path.join(HOME, 'themes/default/fonts/metrics.json'), 'utf8'));
const withStyle = (style: Record<string, unknown>) => ({...TOK, captions: {...TOK.captions, style}});

describe('captionLook', () => {
  it('defaults to the original look', () => {
    expect(captionLook(TOK)).toEqual({
      font: 'hand', family: TOK.type.hand, fill: TOK.palette.white, active: TOK.palette.yellow, stroke: TOK.palette.ink,
      strokeWidth: TOK.line.captionStroke, uppercase: false, activeLift: 4, box: null, activeCue: 'underline',
    });
  });

  it('the non-hue cue follows captions.activeCue (off when the theme says none)', () => {
    expect(captionLook({...TOK, captions: {...TOK.captions, activeCue: 'none'}}).activeCue).toBe('none');
  });

  it('takes the theme style over the defaults', () => {
    const box = {fill: '#000000', opacity: 0.5, radius: 12, padX: 20, padY: 8};
    const l = captionLook(withStyle({font: 'marker', fill: '#eeeeee', strokeWidth: 0, uppercase: true, activeLift: 0, box, shadow: '0 0 4px #000'}));
    expect(l).toMatchObject({font: 'marker', family: TOK.type.marker, fill: '#eeeeee', active: TOK.palette.yellow, strokeWidth: 0, uppercase: true, activeLift: 0, box, shadow: '0 0 4px #000'});
  });
});

describe('caption width follows the look', () => {
  it('default width is unchanged, marker and capitals measure wider', () => {
    const base = captionConfig(TOK, true, METRICS).wordWidth;
    const upper = captionConfig(withStyle({uppercase: true}), true, METRICS).wordWidth;
    const marker = captionConfig(withStyle({font: 'marker'}), true, METRICS).wordWidth;
    expect(upper('quiet')).toBeCloseTo(base('QUIET'));
    expect(upper('quiet')).toBeGreaterThan(base('quiet'));
    expect(marker('quiet')).not.toBeCloseTo(base('quiet'));
  });
});
