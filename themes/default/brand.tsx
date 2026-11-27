// The default brand stills of `inkframe brand`, for a theme that draws none of its own. Brand-free: the
// only words are tokens brand.name (and brand.tagline on the banner); with no name, no words at all.
// The set behind them is the theme's `props.Backdrop` (the base theme's, when the project uses one),
// else the paper background, in the palette of the tokens.
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {Background} from 'inkframe/draw/backgrounds';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {BrandProps} from 'inkframe/types';

const NAME: string = String((T.brand as {name?: string}).name ?? '').trim();
const TAGLINE: string = String((T.brand as {tagline?: string}).tagline ?? '').trim();
/** The monogram: the first letter of the name, for the small sizes (the avatar at 24 px, the watermark). */
const INITIAL = NAME ? Array.from(NAME)[0].toUpperCase() : '';

/** The theme's set, a 1920x1080 drawing scaled to cover the still. */
const Set: React.FC<BrandProps> = ({parts}) => {
  const B = parts.Backdrop;
  return (
    <AbsoluteFill>
      <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
        {B ? <B w={1920} h={1080} short={false} /> : <Background name="paper" />}
      </svg>
    </AbsoluteFill>
  );
};

/** A round badge with the monogram, centered on (cx, cy). */
const Badge: React.FC<{cx: number; cy: number; r: number}> = ({cx, cy, r}) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill={C.paper} stroke={C.ink} strokeWidth={r * 0.08} />
    <text x={cx} y={cy + r * 0.36} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={r * 1.05} fill={C.ink}>
      {INITIAL}
    </text>
  </g>
);

export const Avatar: React.FC<BrandProps> = (p) => (
  <AbsoluteFill>
    <Set {...p} />
    {INITIAL ? (
      <svg viewBox={`0 0 ${p.w} ${p.h}`} width="100%" height="100%" style={{position: 'absolute'}}>
        <Badge cx={p.w / 2} cy={p.h / 2} r={p.w * 0.34} />
      </svg>
    ) : null}
  </AbsoluteFill>
);

export const Banner: React.FC<BrandProps> = (p) => {
  const [x, y, w, h] = p.safe;
  const size = Math.min(h * 0.42, (w * 0.8) / Math.max(4, NAME.length * 0.62));
  const {Wordmark} = p.parts;
  return (
    <AbsoluteFill>
      <Set {...p} />
      {NAME ? (
        <svg viewBox={`0 0 ${p.w} ${p.h}`} width="100%" height="100%" style={{position: 'absolute'}}>
          <g transform={`translate(${x + w / 2},${y + h * (TAGLINE ? 0.5 : 0.62)})`}>
            <Wordmark size={size} />
          </g>
          {TAGLINE ? (
            <text x={x + w / 2} y={y + h * 0.84} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size * 0.36} fill={C.ink} stroke={C.paper} strokeWidth={size * 0.06} paintOrder="stroke">
              {TAGLINE}
            </text>
          ) : null}
        </svg>
      ) : null}
    </AbsoluteFill>
  );
};

/** The monogram badge on a transparent background; nothing at all when the tokens name no brand. */
export const Watermark: React.FC<BrandProps> = (p) =>
  INITIAL ? (
    <svg viewBox={`0 0 ${p.w} ${p.h}`} width={p.w} height={p.h}>
      <Badge cx={p.w / 2} cy={p.h / 2} r={p.w * 0.44} />
    </svg>
  ) : null;
