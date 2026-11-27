// The building blocks of the chapter card and the end card. A theme composes its own cards from
// them (themes/default/index.tsx does), so every project keeps the same motion and timing and
// changes only what is drawn on the card.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import rules from '@theme/chapter-card.json';
import {C, FONT_HAND, FONT_MARKER} from './theme';
import {FPS, T} from './tokens';
import {Background} from './draw/backgrounds';
import type {ChapterCardProps} from './types';

/** Chapter card timing (theme chapter-card.json, shared with the tool that writes timeline.chapterCards). */
export const chapterCardRules = rules;

/** How long a chapter card stays, in seconds: long enough to read its title. */
export const chapterCardSeconds = (title: string): number => {
  const words = title.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(rules.minSeconds, rules.secondsPerWord * words + rules.baseSeconds);
};

/** A chapter title on one line, or split into two lines of about the same length when it is long. */
export const titleLines = (title: string): string[] => {
  if (title.length <= 22) return [title];
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [title];
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
};

/**
 * The chapter panel: a slanted mustard panel slides in with a small overshoot (a yellow strip trails
 * it), holds with "part N" and the chapter title, then slides out. `children` draws what the theme
 * adds between the panel and the title (a face, the wordmark); it rides with the panel and gets
 * `textOp`, the 0..1 fade of the card's text. The free area above the title is about y 60 to 460.
 */
export const ChapterPanel: React.FC<Omit<ChapterCardProps, 'first'> & {part?: string; children?: (s: {textOp: number}) => React.ReactNode}> = ({
  title, index, duration, part = `part ${index}`, children,
}) => {
  const f = useCurrentFrame();
  const enter = Math.round(rules.enterSeconds * FPS);
  const exit = Math.round(rules.exitSeconds * FPS);
  const outStart = Math.max(enter + 1, duration - exit);
  // the panel overshoots a little and settles (follow-through) instead of stopping dead
  const inT = interpolate(f, [0, enter], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.25))});
  const outT = interpolate(f, [outStart, duration - 2], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic)});
  const travel = 1800;
  const x = -travel * (1 - inT) + travel * outT;
  const textK = interpolate(f, [enter * 0.35, enter], [0.92, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  const textOp = interpolate(f, [enter * 0.2, enter * 0.75], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const lines = titleLines(title);
  const two = lines.length > 1;
  const titleSize = two ? T.type.chapterTitleTwoLines : title.length > 22 ? 110 : T.type.chapterTitle;
  const textY = two ? 620 : 650;
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g transform={`translate(${x},0)`}>
          <g transform="skewX(-10)">
            {/* a trailing yellow strip that lags the panel by a few frames (secondary motion); the panel
                reaches further left so its small overshoot never shows the scene underneath */}
            <rect x={-700 - 90 * (1 - interpolate(f, [4, enter + 6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}))} y={-20} width={120} height={1120} fill={C.yellow} stroke={C.ink} strokeWidth={8} />
            <rect x={-560} y={-20} width={3020} height={1120} fill={C.ink} />
            <rect x={-500} y={-20} width={2900} height={1120} fill={C.mustard} />
          </g>
          {children?.({textOp})}
          <g transform={`translate(960,${textY}) scale(${textK})`} opacity={textOp}>
            <text x={0} y={two ? -70 : -36} textAnchor="middle" fontFamily={FONT_HAND} fontSize={T.type.chapterPart} fill={C.ink}>
              {part}
            </text>
            {lines.map((line, i) => (
              <text
                key={i}
                x={0}
                y={(two ? 20 : 78) + i * (titleSize + 12)}
                textAnchor="middle"
                fontFamily={FONT_MARKER}
                fontSize={titleSize}
                fill={C.white}
                stroke={C.ink}
                strokeWidth={titleSize > 100 ? 16 : 14}
                paintOrder="stroke"
              >
                {line}
              </text>
            ))}
          </g>
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/**
 * The end card's frame: fades in over the last scene, on the night background, with a slow push-in
 * that keeps the last frames alive. `children` is drawn on the 1920x1080 canvas (the mascot, the
 * wordmark, a closing line).
 */
export const EndScene: React.FC<{bg?: string; children: React.ReactNode}> = ({bg = 'night', children}) => {
  const f = useCurrentFrame();
  const k = interpolate(f, [0, 14], [0, 1], {extrapolateRight: 'clamp'});
  const z = 1 + 0.0009 * f;
  return (
    <AbsoluteFill style={{opacity: k}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g transform={z !== 1 ? `translate(960,540) scale(${z}) translate(-960,-540)` : undefined}>
          <Background name={bg} />
          {children}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
