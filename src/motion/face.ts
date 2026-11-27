// Mouth, blink and expression: the face follows the voice and the words, not a loop. Opt-in on the rig
// (Character props `speechLevels` and `mood`); pure helpers here.
import {random} from 'remotion';
import type {Expr} from '../draw/Character';
import {DIRECTING} from './defaults';

/** Discrete moods; each maps to one expression of the rig. */
export type Mood = 'calm' | 'pleased' | 'delighted' | 'curious' | 'surprised' | 'worried' | 'tired' | 'smug';
export const MOOD_EXPR: Record<Mood, Expr> = {
  calm: 'neutral', pleased: 'happy', delighted: 'grin', curious: 'curious', surprised: 'surprised', worried: 'worried', tired: 'sleepy', smug: 'smug',
};

/** Mouth opening 0..1 from a voice level 0..1: closed below `closed`, then linear to fully open. */
export const mouthOpen = (level: number, closed: number = DIRECTING.mouthClosedBelow): number =>
  level < closed ? 0 : Math.min(1, (level - closed) / Math.max(1e-6, 1 - closed));

/** The level at a frame of a per-frame level list (speech-levels.json), 0 outside it. */
export const levelAt = (levels: readonly number[] | undefined, frame: number): number =>
  levels && frame >= 0 && frame < levels.length ? levels[Math.floor(frame)] : 0;

/** speech-levels.json levels from a video frame on: index 0 is that frame (give it to a shot's Character). */
export const levelsFrom = (levels: readonly number[], fromFrame: number): number[] => levels.slice(Math.max(0, Math.round(fromFrame)));

/** Blink start frames up to `frames`: intervals drawn per seed between blinkEveryS[0] and [1] seconds. */
export const blinkStarts = (seed: string, frames: number, fps = 30, range: readonly [number, number] = DIRECTING.blinkEveryS): number[] => {
  const out: number[] = [];
  let f = Math.round(range[0] * fps * (0.3 + 0.7 * random(seed + 'b0')));
  let i = 1;
  while (f < frames) {
    out.push(f);
    f += Math.round((range[0] + (range[1] - range[0]) * random(seed + 'b' + i)) * fps);
    i++;
  }
  return out;
};

/** Is the character blinking at `frame` (4-frame blinks on the natural schedule)? */
export const blinkAt = (seed: string, frame: number, fps = 30, len = 4): boolean => {
  if (frame < 0) return false;
  return blinkStarts(seed, frame + 1, fps).some((s) => frame >= s && frame < s + len);
};

/**
 * Head dip in degrees at `frame`: a quick nod down on each key frame (dipWordDeg) or reaction frame
 * (dipReactionDeg), 4 frames down, 8 back up.
 */
export const headDip = (frame: number, words: readonly number[] = [], reactions: readonly number[] = []): number => {
  const one = (k: number, amp: number) => {
    const t = frame - k;
    if (t < 0 || t >= 12) return 0;
    return t < 4 ? amp * (t / 4) : amp * (1 - (t - 4) / 8);
  };
  let d = 0;
  for (const k of words) d = Math.max(d, one(k, DIRECTING.dipWordDeg));
  for (const k of reactions) d = Math.max(d, one(k, DIRECTING.dipReactionDeg));
  return d;
};

/** Eyes lead the head: the look value of a head turn keyed in `turns` ([frame, look]), eyeLeadFrames early. */
export const eyesLead = (frame: number, turns: readonly [number, number][], lead: number = DIRECTING.eyeLeadFrames): number => {
  let v = 0;
  for (const [f, look] of turns) if (frame >= f - lead) v = look;
  return v;
};

/**
 * A stand-in for speech-levels.json when there is no voice (a silent demo, a draft): per-frame levels
 * from the word timings, open on each word with a syllable flap, closed between words. `from` is the
 * first frame (the shot's or the scene's start in video frames), `n` the number of frames.
 */
export const wordLevels = (words: readonly {s: number; e: number}[], fps: number, from: number, n: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (from + i) / fps;
    const w = words.find((x) => t >= x.s && t < x.e);
    if (!w) {
      out.push(0);
      continue;
    }
    const u = (t - w.s) / Math.max(1e-6, w.e - w.s);
    out.push(Math.max(0, Math.sin(Math.PI * u)) * (0.55 + 0.45 * Math.abs(Math.sin(t * Math.PI * 4.5))));
  }
  return out;
};
