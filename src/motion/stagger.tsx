// Staggered starts: secondary layers get their own start (and, optionally, their own exit), so nothing
// shares one pulse.
import React from 'react';
import {useVideoConfig} from 'remotion';
import {DIRECTING} from './defaults';

/** Start frames of `n` items from `at`, `offsetS` seconds apart (rounded to frames, always increasing). */
export const staggerFrames = (n: number, at: number, offsetS: number, fps: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = at + Math.round(i * offsetS * fps);
    out.push(i > 0 && f <= out[i - 1] ? out[i - 1] + 1 : f);
  }
  return out;
};

/**
 * `<Stagger at={12} offset={0.25}>` gives child i the start `at + i * offset` (in frames, on the prop
 * named by `prop`, default `at`: Show, Title, Tag, Note, Lead; use `prop="d"` for Pop, Jolt, Squash).
 * `exitOffset` (seconds) also delays child i's numeric `out` by i * exitOffset, so the tails do not
 * leave together either. Children without that prop are passed through unchanged.
 */
export const Stagger: React.FC<{at?: number; offset?: number; exitOffset?: number; prop?: string; children: React.ReactNode}> = ({
  at = 0, offset = DIRECTING.staggerS, exitOffset, prop = 'at', children,
}) => {
  const {fps} = useVideoConfig();
  const kids = React.Children.toArray(children);
  const starts = staggerFrames(kids.length, at, offset, fps);
  return (
    <>
      {kids.map((k, i) => {
        if (!React.isValidElement(k)) return k;
        const p = k.props as Record<string, unknown>;
        const extra: Record<string, unknown> = {[prop]: starts[i]};
        if (exitOffset !== undefined && typeof p.out === 'number') extra.out = p.out + Math.round(i * exitOffset * fps);
        return React.cloneElement(k as React.ReactElement<Record<string, unknown>>, extra);
      })}
    </>
  );
};
