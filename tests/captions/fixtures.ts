// Shared helpers for the caption tests: a beat from a sentence with even word timings, and the
// caption config of the default theme (its font metrics, so widths are the rendered ones).
import fs from 'node:fs';
import path from 'node:path';
import {captionConfig, type BeatWords, type CaptionConfig, type SceneWords, type Word} from '../../src/captions';

const HOME = path.resolve(import.meta.dirname, '../..');
export const TOKENS = JSON.parse(fs.readFileSync(path.join(HOME, 'themes/default/tokens.json'), 'utf8'));
export const METRICS = JSON.parse(fs.readFileSync(path.join(HOME, 'themes/default/fonts/metrics.json'), 'utf8'));

/** The default theme's caption config with the grouping forced. */
export const config = (short = false, grouping: 'semantic' | 'length' = 'semantic', over: Record<string, unknown> = {}): CaptionConfig =>
  captionConfig({...TOKENS, captions: {...(TOKENS.captions ?? {}), grouping, ...over}}, short, METRICS);

/**
 * A beat from a sentence: one word every `step` seconds, each lasting `dur`. A "/" between words is a
 * pause of `pause` seconds there (it is not a word). The text keeps its punctuation; `bareWords`
 * strips it from the timeline words, as some voice providers do.
 */
export const beat = (sentence: string, opts: {t0?: number; step?: number; dur?: number; pause?: number; bareWords?: boolean} = {}): BeatWords => {
  const {t0 = 0, step = 0.3, dur = 0.25, pause = 0.5, bareWords = false} = opts;
  const words: Word[] = [];
  let t = t0;
  for (const tok of sentence.split(/\s+/).filter(Boolean)) {
    if (tok === '/') {
      t += pause;
      continue;
    }
    const w = bareWords ? tok.replace(/[^\p{L}\p{N}'%$]+/gu, '') : tok;
    words.push({w, s: +t.toFixed(3), e: +(t + dur).toFixed(3)});
    t += step;
  }
  return {text: sentence.replace(/\s\/\s/g, ' '), words};
};

export const scenesOf = (...beats: BeatWords[]): SceneWords[] => [{beats}];
