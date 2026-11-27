import React from 'react';
import {AbsoluteFill} from 'remotion';
import {C, FONT_MARKER} from '../theme';
import {BoilFreeze, RRect} from './rough';
import {fitPill} from './text';

/** Huge thumbnail word: Permanent Marker, heavy ink stroke, slight rotation. */
export const Big: React.FC<{text: string; x: number; y: number; size: number; color?: string; rot?: number; sw?: number}> = ({text, x, y, size, color = C.yellow, rot = -3, sw}) => (
  <text
    x={x}
    y={y}
    textAnchor="middle"
    fontFamily={FONT_MARKER}
    fontSize={size}
    fill={color}
    stroke={C.ink}
    strokeWidth={sw ?? size * 0.16}
    strokeLinejoin="round"
    paintOrder="stroke"
    transform={`rotate(${rot},${x},${y})`}
  >
    {text}
  </text>
);

/** Static pill label with a hard ink offset shadow (red by default). Sized from the glyph metrics like `Pill`. */
export const PillS: React.FC<{text: string; x: number; y: number; size: number; color?: string; rot?: number; maxW?: number}> = ({text, x, y, size, color = C.red, rot = -3, maxW}) => {
  const L = fitPill(text, size, 'pillS', maxW);
  return (
    <g transform={`translate(${x},${y}) rotate(${rot})`}>
      <RRect x={-L.w / 2 + 8} y={-L.h / 2 + 10} w={L.w} h={L.h} r={L.r} fill={C.ink} sw={0} seed="pillshadow" />
      <RRect x={-L.w / 2} y={-L.h / 2} w={L.w} h={L.h} r={L.r} fill={color} sw={9} seed={'tp' + text} />
      {L.lines.map((l, i) => (
        <text key={i} x={l.x} y={l.y} textAnchor="start" fontFamily={FONT_MARKER} fontSize={L.size} fill={C.white}>
          {l.text}
        </text>
      ))}
    </g>
  );
};

/** Thumbnails are authored on a 1920x1080 canvas and rendered at 1280x720. */
export const ThumbFrame: React.FC<{children: React.ReactNode}> = ({children}) => (
  <AbsoluteFill style={{background: C.ink}}>
    <BoilFreeze>
      <svg viewBox="0 0 1920 1080" width="100%" height="100%">
        {children}
      </svg>
    </BoilFreeze>
  </AbsoluteFill>
);
