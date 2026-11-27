// Deformation bounds: a squash on contact capped at 0.18, pivot on the contact point; flattening is a
// named gag with an entry, an extreme and a recovery, never a side effect.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {backOut, cubicIn} from './curves';
import {DIRECTING} from './defaults';

/** The capped squash amount. */
export const squashAmount = (a: number, max: number = DIRECTING.squashMax) => Math.max(0, Math.min(max, a));

/** Scale of a contact squash at u (0..1 of its length): sx = 1 + a sin(pi u), sy = 1 - a sin(pi u). */
export const squashScale = (a: number, u: number, max: number = DIRECTING.squashMax): {sx: number; sy: number} => {
  const k = squashAmount(a, max) * Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
  return {sx: 1 + k, sy: 1 - k};
};

/** A squash on contact at frame `at`, over `dur` frames, pivoting on the contact point (x, y). */
export const SquashHit: React.FC<{x: number; y: number; at?: number; dur?: number; amp?: number; children: React.ReactNode}> = ({
  x, y, at = 0, dur = 6, amp = 0.12, children,
}) => {
  const f = useCurrentFrame();
  const u = (f - at) / Math.max(1, dur);
  if (u <= 0 || u >= 1) return <>{children}</>;
  const {sx, sy} = squashScale(amp, u);
  return <g transform={`translate(${x},${y}) scale(${sx},${sy}) translate(${-x},${-y})`}>{children}</g>;
};

export type FlattenPhases = {entry: number; extreme: number; recovery: number};

/**
 * The flattening gag's vertical scale at frame t from its start: entry (cubic in down to 1 - depth),
 * the extreme held, then a back-out recovery to 1. Phases in frames.
 */
export const flattenScale = (t: number, p: FlattenPhases, depth = 0.7): {sx: number; sy: number} => {
  let flat: number;
  if (t <= 0) flat = 0;
  else if (t < p.entry) flat = cubicIn(t / p.entry);
  else if (t < p.entry + p.extreme) flat = 1;
  else if (t < p.entry + p.extreme + p.recovery) flat = 1 - backOut(1.7)((t - p.entry - p.extreme) / p.recovery);
  else flat = 0;
  const sy = 1 - depth * flat;
  return {sx: 1 + depth * 0.5 * flat, sy};
};

/** The named flattening gag (a character pressed flat), pivot on the contact point (x, y). */
export const Flatten: React.FC<{x: number; y: number; at?: number; phases?: FlattenPhases; depth?: number; children: React.ReactNode}> = ({
  x, y, at = 0, phases = {entry: 4, extreme: 10, recovery: 9}, depth = 0.7, children,
}) => {
  const f = useCurrentFrame();
  const {sx, sy} = flattenScale(f - at, phases, depth);
  if (sx === 1 && sy === 1) return <>{children}</>;
  return <g transform={`translate(${x},${y}) scale(${sx},${sy}) translate(${-x},${-y})`}>{children}</g>;
};
