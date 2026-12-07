// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
//
// Fluid field: a dark, slowly flowing membrane of light. The field is seeded SVG noise warped by a
// second noise (a domain warp, no WebGL), drifting on sine paths of the frame and mapped to a ramp of
// abyssal blue, violet, magenta and cyan crests; it is veiled where the content stands. Two wave
// sources send out rings whose brightness beats like interference, each marked by a small reticle.
// Figures carry a pale rim of light so they read on the dark. Exports the theme slots and, in
// `props`, Backdrop, Frame and Label.
import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const PEARL = C.white;
const CYAN = C.teal;
const MAGENTA = C.red;
const VOID = C.paper;

/** The flowing membrane: warped noise on an oversized sheet that drifts on slow sine paths. */
const Field: React.FC<Area & {id: string; f: number}> = ({w, h, id, f}) => {
  const pad = 320;
  const dx = -pad + 180 * Math.sin(f / 230);
  const dy = -pad + 160 * Math.cos(f / 290);
  const warp = 150 + 70 * Math.sin(f / 85);
  return (
    <g>
      <defs>
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.0019 0.0027" numOctaves={2} seed={11} result="warp" />
          <feTurbulence type="fractalNoise" baseFrequency="0.0032" numOctaves={2} seed={4} result="base" />
          <feDisplacementMap in="base" in2="warp" scale={warp} xChannelSelector="R" yChannelSelector="G" result="warped" />
          <feColorMatrix in="warped" type="matrix" values="3.2 0 0 0 -1.25  3.2 0 0 0 -1.25  3.2 0 0 0 -1.25  0 0 0 0 1" result="v" />
          <feComponentTransfer in="v">
            <feFuncR type="table" tableValues="0.02 0.04 0.30 0.48 1.0 0.0" />
            <feFuncG type="table" tableValues="0.03 0.05 0.10 0.17 0.0 0.96" />
            <feFuncB type="table" tableValues="0.09 0.14 0.45 0.75 0.5 0.83" />
          </feComponentTransfer>
        </filter>
      </defs>
      <rect x={dx} y={dy} width={w + 2 * pad} height={h + 2 * pad} filter={`url(#${id})`} />
    </g>
  );
};

/** Rings from one wave source: steady spacing, moving out, brightness beating with radius and time. */
const Rings: React.FC<{cx: number; cy: number; f: number; color: string; n?: number; gap?: number; k?: number}> = ({cx, cy, f, color, n = 22, gap = 44, k = 1}) => {
  const phase = (f * 1.1) % gap;
  const rmax = n * gap;
  return (
    <g fill="none" stroke={color} strokeWidth={1.6}>
      {Array.from({length: n}).map((_, i) => {
        const r = i * gap + phase;
        const beat = 0.55 + 0.45 * Math.sin(r * 0.021 - f * 0.06);
        const o = 0.4 * k * (1 - r / rmax) * beat * Math.min(1, r / gap);
        return o > 0.005 ? <circle key={i} cx={cx} cy={cy} r={r} opacity={o} /> : null;
      })}
    </g>
  );
};

/** A source marker: a ring, four ticks and a whisper of a name. */
const Reticle: React.FC<{x: number; y: number; name: string; color: string; f: number; left?: boolean}> = ({x, y, name, color, f, left}) => {
  const p = 0.6 + 0.4 * Math.sin(f / 9);
  return (
    <g stroke={color} fill="none" strokeWidth={2} opacity={0.85}>
      <circle cx={x} cy={y} r={14 + 3 * p} />
      <circle cx={x} cy={y} r={4} fill={color} />
      {[0, 90, 180, 270].map((a) => {
        const r = (a * Math.PI) / 180;
        return <line key={a} x1={x + Math.cos(r) * 24} y1={y + Math.sin(r) * 24} x2={x + Math.cos(r) * 36} y2={y + Math.sin(r) * 36} />;
      })}
      <text x={left ? x - 46 : x + 46} y={y + 7} textAnchor={left ? 'end' : 'start'} stroke="none" fill={PEARL} fontFamily={FONT_MARKER} fontSize={18} letterSpacing={3} opacity={0.75}>{name}</text>
    </g>
  );
};

/** The set: the membrane, a veil over the content zones, the two sources and their rings, a faint floor. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const f = useCurrentFrame();
  const ground = short ? 1290 : 900;
  const a = short ? {x: w * 0.12, y: h * 0.06} : {x: w * 0.12, y: h * 0.17};
  const b = short ? {x: w * 0.8, y: h * 0.56} : {x: w * 0.88, y: h * 0.2};
  const wake = interpolate(f, [0, 30], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
  return (
    <g>
      <defs>
        <radialGradient id="ff-veil" cx="50%" cy={short ? '52%' : '60%'} r="62%">
          <stop offset="0" stopColor={VOID} stopOpacity={0.72} />
          <stop offset="0.75" stopColor={VOID} stopOpacity={0.4} />
          <stop offset="1" stopColor={VOID} stopOpacity={0.2} />
        </radialGradient>
        <linearGradient id="ff-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={VOID} stopOpacity={0.35} />
          <stop offset="1" stopColor={VOID} stopOpacity={0.9} />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={VOID} />
      <g opacity={wake}>
        <Field w={w} h={h} id="ff-flow" f={f} />
      </g>
      <rect width={w} height={h} fill="url(#ff-veil)" />
      <Rings cx={a.x} cy={a.y} f={f} color={CYAN} k={wake} />
      <Rings cx={b.x} cy={b.y} f={f + 20} color={MAGENTA} k={wake} />
      <Reticle x={a.x} y={a.y} name="SOURCE A" color={CYAN} f={f} />
      <Reticle x={b.x} y={b.y} name="SOURCE B" color={MAGENTA} f={f + 5} left />
      <rect x={0} y={ground} width={w} height={h - ground} fill="url(#ff-floor)" />
      <line x1={0} y1={ground} x2={w} y2={ground} stroke={PEARL} strokeWidth={1.5} opacity={0.18} />
    </g>
  );
};

/** A pale rim of light around every figure, so dark outlines read on the dark field. */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({children}) => (
  <>
    <defs>
      <filter id="ff-rim" x="-10%" y="-10%" width="120%" height="120%">
        <feMorphology in="SourceAlpha" operator="dilate" radius={4} result="out" />
        <feComposite in="out" in2="SourceAlpha" operator="out" result="halo" />
        <feFlood floodColor="#cfe9ff" floodOpacity={0.6} />
        <feComposite in2="halo" operator="in" result="rim" />
        <feMerge>
          <feMergeNode in="rim" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <g filter="url(#ff-rim)">{children}</g>
  </>
);

/** The edges sink into the void; a slow cool sheen breathes across the top. */
export const Overlay: React.FC<Area> = ({w, h}) => {
  const f = useCurrentFrame();
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="ff-vig" cx="50%" cy="50%" r="72%">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.6} />
        </radialGradient>
        <linearGradient id="ff-sheen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={CYAN} stopOpacity={0.06 + 0.03 * Math.sin(f / 50)} />
          <stop offset="0.35" stopColor={CYAN} stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#ff-sheen)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#ff-vig)" />
    </g>
  );
};

/** Swept hair with a thin ring of light hovering over it. */
const HaloSweep: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.5},0,-90)` : undefined}>
    <ellipse cx={0} cy={-168} rx={70} ry={14} fill="none" stroke={CYAN} strokeWidth={6} opacity={0.9} />
    <RPoly pts={[[-84, -58], [-86, -100], [-52, -132], [0, -142], [52, -134], [92, -108], [104, -76], [70, -92], [20, -112], [-30, -104], [-60, -86]]} fill={color} seed={seed + 'sweep'} sw={5} amp={0.6} />
  </g>
);

/** The researcher: a violet top, dark trousers, swept hair under a ring of light. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={HaloSweep} hairColor={C.hairBrown} shirt={C.purple} pants={C.navy} seed="fluid" {...p} />
);

/** The project name in pearl capitals, widely spaced, between two small source dots. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => {
  const half = (T.brand.name.length * size * 0.78) / 2 + size * 0.5;
  return (
    <g>
      <text x={0} y={0} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={PEARL} letterSpacing={size * 0.22}>{T.brand.name.toUpperCase()}</text>
      <circle cx={-half} cy={-size * 0.32} r={size * 0.1} fill={CYAN} />
      <circle cx={half} cy={-size * 0.32} r={size * 0.1} fill={MAGENTA} />
    </g>
  );
};

/** The label on a frosted dark glass chip with a pearl edge and a cyan source dot. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => {
  const wd = text.length * size * 0.46 + size * 1.4;
  return (
    <g>
      <rect x={x - wd / 2} y={y - size * 0.95} width={wd} height={size * 1.35} rx={size * 0.3} fill="#0d1226" fillOpacity={0.82} stroke={PEARL} strokeOpacity={0.45} strokeWidth={2} />
      <circle cx={x - wd / 2 + size * 0.55} cy={y - size * 0.28} r={size * 0.13} fill={CYAN} />
      <text x={x + size * 0.25} y={y} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size * 0.86} fill={PEARL} letterSpacing={size * 0.03}>{text}</text>
    </g>
  );
};

/** The chapter card: the field wakes out of the dark and settles into rings around the title. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const inK = interpolate(f, [0, 16], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const outK = interpolate(f, [duration - 16, duration - 1], [1, 0], clamp);
  const settle = interpolate(f, [6, 40], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const lines = titleLines(title);
  const longest = Math.max(...lines.map((l) => l.length));
  const size = Math.min(112, 1500 / (longest * 0.56));
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: VOID}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <g opacity={1 - 0.55 * settle}>
          <Field w={1920} h={1080} id="ff-card-flow" f={f + 400} />
        </g>
        <rect width={1920} height={1080} fill={VOID} opacity={0.45} />
        <Rings cx={620} cy={560} f={f} color={CYAN} k={settle * 1.6} n={18} />
        <Rings cx={1300} cy={560} f={f + 20} color={MAGENTA} k={settle * 1.6} n={18} />
        <g opacity={settle} transform={`translate(0,${(1 - settle) * 24})`}>
          {first && (
            <g transform="translate(960,250)">
              <Wordmark size={46} />
            </g>
          )}
          <text x={960} y={lines.length > 1 ? 450 : 480} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={34} fill={CYAN} letterSpacing={10}>{`PHASE ${String(index).padStart(2, '0')}`}</text>
          {lines.map((l, i) => (
            <text key={i} x={960} y={(lines.length > 1 ? 580 : 620) + i * size * 1.1} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={PEARL} letterSpacing={size * 0.04}>{l}</text>
          ))}
        </g>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the field, the researcher waves in its rim of light, the name and the closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 18], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={480} y={900} s={1.1} expr="happy" arms="wave" />
        </Frame>
        <g transform="translate(1200,470)">
          <Wordmark size={74} />
        </g>
        <text x={1200} y={585} textAnchor="middle" fontFamily={FONT_HAND} fontSize={54} fill={PEARL} opacity={0.85}>{line ?? T.brand.endLine}</text>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

export const props = {Backdrop, Frame, Label};
