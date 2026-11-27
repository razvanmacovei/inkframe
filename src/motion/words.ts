// Word times as frames of a shot or of a scene stage, matching how Video.tsx places its Sequences:
// scene 0 starts at frame 0, every other scene at its start; beat 0 of a scene starts with the scene,
// every other beat at its own start.
import type {Timeline} from '../types';

const findScene = (tl: Timeline, scene: string | number) => {
  const i = typeof scene === 'number' ? scene : tl.scenes.findIndex((s) => s.id === scene);
  const sc = tl.scenes[i];
  if (!sc) throw new Error(`atWord: no scene ${String(scene)}`);
  return {sc, i};
};

const wordIndex = (words: {w: string}[], word: number | string): number => {
  if (typeof word === 'number') return word;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9']/g, '');
  const i = words.findIndex((w) => norm(w.w) === norm(word));
  if (i < 0) throw new Error(`atWord: no word "${word}"`);
  return i;
};

/** Frame at which the shot of (scene, beat) starts, in video frames. */
export const beatStartFrame = (tl: Timeline, scene: string | number, beat: number): number => {
  const {sc, i} = findScene(tl, scene);
  const fps = tl.fps;
  if (beat === 0) return i === 0 ? 0 : Math.round(sc.start * fps);
  return Math.round(sc.beats[beat].start * fps);
};

/**
 * The frame, relative to the shot of (scene, beat), at which a word starts. `word` is its index in the
 * beat or the word itself (first match, case and punctuation ignored).
 */
export const atWord = (tl: Timeline, scene: string | number, beat: number, word: number | string): number => {
  const {sc} = findScene(tl, scene);
  const b = sc.beats[beat];
  if (!b) throw new Error(`atWord: no beat ${beat} in scene ${sc.id}`);
  const w = b.words[wordIndex(b.words, word)];
  if (!w) throw new Error(`atWord: no word ${String(word)} in ${sc.id}[${beat}]`);
  return Math.round(w.s * tl.fps) - beatStartFrame(tl, scene, beat);
};

/** The same word as a frame of the scene stage (SceneDef.stage). */
export const atWordInScene = (tl: Timeline, scene: string | number, beat: number, word: number | string): number =>
  atWord(tl, scene, beat, word) + beatStartFrame(tl, scene, beat) - beatStartFrame(tl, scene, 0);
