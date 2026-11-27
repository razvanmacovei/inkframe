// track(): a linear outer clock with one curve per segment, evaluated against an event time.
//
//   const y = track([[0, 400], [0.18, 300, 'out'], [1.4, 300], [1.75, 520, 'in']]);
//   y(t)   // t = seconds since the event
//
// Rows are [relativeSeconds, value, incomingCurve?]. The curve of a row shapes the segment that ENDS at
// that row (the first row's curve is ignored). Times strictly increase. Before the first row the value
// holds the first value; after the last row it holds the last one (ends held). A value is a number or a
// fixed-length number array (a point, a color channel list).
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {Curve, CurveName, CURVES, curveOf} from './curves';

export type TrackValue = number | readonly number[];
export type TrackRow<V extends TrackValue = number> = readonly [number, V, (CurveName | Curve)?];

/** Every problem with a row list, empty when it is valid. */
export const trackErrors = (rows: readonly TrackRow<TrackValue>[]): string[] => {
  const errs: string[] = [];
  if (!rows.length) return ['a track needs at least one row'];
  const len = (v: TrackValue) => (typeof v === 'number' ? -1 : v.length);
  const n0 = len(rows[0][1]);
  rows.forEach(([t, v, c], i) => {
    if (!Number.isFinite(t)) errs.push(`row ${i}: time ${t} is not a finite number`);
    if (i > 0 && !(t > rows[i - 1][0])) errs.push(`row ${i}: time ${t} does not increase (previous ${rows[i - 1][0]})`);
    if (len(v) !== n0) errs.push(`row ${i}: value shape differs from row 0`);
    const vals = typeof v === 'number' ? [v] : v;
    if (vals.some((x) => !Number.isFinite(x))) errs.push(`row ${i}: value is not finite`);
    if (c !== undefined && typeof c !== 'function' && !(c in CURVES)) errs.push(`row ${i}: unknown curve "${String(c)}"`);
  });
  return errs;
};

const mix = <V extends TrackValue>(a: V, b: V, k: number): V =>
  (typeof a === 'number' ? a + ((b as number) - a) * k : (a as readonly number[]).map((x, i) => x + ((b as readonly number[])[i] - x) * k)) as V;

/** Build an evaluator from rows; throws on an invalid row list. */
export const track = <V extends TrackValue = number>(rows: readonly TrackRow<V>[]): ((t: number) => V) => {
  const errs = trackErrors(rows as readonly TrackRow<TrackValue>[]);
  if (errs.length) throw new Error('track: ' + errs.join('; '));
  const curves = rows.map((r) => curveOf(r[2]));
  return (t: number) => {
    if (t <= rows[0][0]) return rows[0][1];
    const last = rows.length - 1;
    if (t >= rows[last][0]) return rows[last][1];
    let i = 1;
    while (rows[i][0] < t) i++;
    const [t0, v0] = rows[i - 1];
    const [t1, v1] = rows[i];
    return mix(v0, v1, curves[i]((t - t0) / (t1 - t0)));
  };
};

/** The seconds a track spans (first to last row). */
export const trackSpan = (rows: readonly TrackRow<TrackValue>[]): number => (rows.length ? rows[rows.length - 1][0] - rows[0][0] : 0);

/** Hook form: evaluate `rows` against an event at frame `at` of the current Sequence. */
export const useTrack = <V extends TrackValue = number>(rows: readonly TrackRow<V>[], at = 0): V => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return track(rows)((f - at) / fps);
};
