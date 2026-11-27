// Semantic binding: a gesture anchored to a spoken word. The hands rest, start 0.13 s before the word,
// hit the pose 0.13 s after it, hold, release, and rest again (timings theirs, DIRECTING.gesture).
import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import type {Arms, CharProps} from '../draw/Character';
import {Mascot} from '../slots';
import {DIRECTING} from './defaults';
import {track, TrackRow} from './track';

export type GestureTiming = {anticipationS: number; attackS: number; holdS: number; releaseS: number};

/** The four marks of a gesture in seconds, from the time of its word. */
export const gestureTimes = (wordS: number, g: GestureTiming = DIRECTING.gesture) => {
  const start = wordS - g.anticipationS;
  const peak = wordS + g.attackS;
  const holdEnd = peak + g.holdS;
  const end = holdEnd + g.releaseS;
  return {start, peak, holdEnd, end};
};

/** The amount of a gesture (0 rest, 1 full pose) as track rows, in seconds from the word. */
export const gestureRows = (g: GestureTiming = DIRECTING.gesture): TrackRow[] => {
  const t = gestureTimes(0, g);
  return [[t.start, 0], [t.peak, 1, 'out'], [t.holdEnd, 1], [t.end, 0, 'inOut']];
};

/** Hook: arm props for a gesture whose word is at frame `at` of the Sequence. */
export const useGesture = (at: number, pose: Arms, rest: Arms = 'down', g: GestureTiming = DIRECTING.gesture): Pick<CharProps, 'arms' | 'armsFrom' | 'armsK'> => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = track(gestureRows(g))((f - at) / fps);
  return k <= 0 ? {arms: rest} : {arms: pose, armsFrom: rest, armsK: k};
};

/**
 * `<Gesture at={atWord(TL, 'why', 1, 'here')} pose="point" char={{x: 600, y: 900}} />`: the mascot (or a
 * Character drawn by `render`) gestures on that word and rests otherwise. Give the word as a frame
 * (`at`), or as `wordIndex` with the beat's `words` and `beatStart` (seconds).
 */
export const Gesture: React.FC<{
  at?: number; wordIndex?: number; words?: {s: number}[]; beatStart?: number; pose: Arms; rest?: Arms; timing?: GestureTiming;
  char?: Omit<CharProps, 'arms' | 'armsFrom' | 'armsK'>; render?: (arms: Pick<CharProps, 'arms' | 'armsFrom' | 'armsK'>) => React.ReactNode;
}> = ({at, wordIndex, words, beatStart = 0, pose, rest = 'down', timing, char = {}, render}) => {
  const {fps} = useVideoConfig();
  const frame = at ?? (wordIndex !== undefined && words?.[wordIndex] ? Math.round((words[wordIndex].s - beatStart) * fps) : 0);
  const arms = useGesture(frame, pose, rest, timing);
  return <>{render ? render(arms) : <Mascot {...char} {...arms} />}</>;
};
