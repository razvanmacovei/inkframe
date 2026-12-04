import React from 'react';
import {interpolate, Sequence, spring, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {C, FONT_HAND, FONT_MARKER} from '../theme';
import {RRect} from './rough';
import {fitPill} from './text';
import {idleFrame} from '../motion/isolate';
import {T} from '../tokens';
import {resolveSpring, type SpringConfig, type SpringGroup} from '../spring';

/**
 * The spring config of a theme preset (tokens `motion.spring`, src/spring.ts): the base values, the
 * preset's, then `over`. Every engine spring goes through here, so a theme makes motion calmer or
 * snappier with numbers.
 */
export const springConfig = (preset?: string, over?: Partial<SpringConfig>): SpringConfig =>
  resolveSpring((T.motion as {spring?: SpringGroup}).spring, preset, over);

/** Remotion spring() at `frame` with a theme preset (see springConfig). */
export const springAt = (frame: number, fps: number, preset?: string, over?: Partial<SpringConfig>): number =>
  spring({frame, fps, config: springConfig(preset, over)});

/**
 * 0 to 1 with overshoot, starting `delay` frames into the Sequence. `preset` names a theme spring
 * (default "pop"); a number is an explicit damping over the base (the older call form usePop(d, 14)).
 */
export const usePop = (delay = 0, preset: string | number = 'pop') => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return typeof preset === 'number' ? springAt(f - delay, fps, 'pop', {damping: preset}) : springAt(f - delay, fps, preset);
};

/** Pop-in (scale with overshoot) around an anchor point. */
export const Pop: React.FC<{x?: number; y?: number; d?: number; children: React.ReactNode; from?: number}> = ({
  x = 960, y = 540, d = 0, children, from = 0,
}) => {
  const k = usePop(d);
  const s = from + (1 - from) * k;
  if (k <= 0.001) return null;
  return <g transform={`translate(${x},${y}) scale(${s}) translate(${-x},${-y})`}>{children}</g>;
};

/** Slide in from an offset. */
export const Slide: React.FC<{dx?: number; dy?: number; d?: number; children: React.ReactNode}> = ({dx = 0, dy = 200, d = 0, children}) => {
  const k = usePop(d, 'slide');
  if (k <= 0.001) return null;
  return <g transform={`translate(${dx * (1 - k)},${dy * (1 - k)})`} opacity={Math.min(1, k * 2)}>{children}</g>;
};

export const Fade: React.FC<{d?: number; dur?: number; children: React.ReactNode; out?: number}> = ({d = 0, dur = 10, children, out}) => {
  const f = useCurrentFrame();
  let o = interpolate(f, [d, d + dur], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  if (out !== undefined) o *= interpolate(f, [out, out + dur], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  if (o <= 0) return null;
  return <g opacity={o}>{children}</g>;
};

/** Move a child linearly/eased between two points over a frame range. */
export const Move: React.FC<{from: [number, number]; to: [number, number]; d?: number; dur?: number; children: React.ReactNode; ease?: 'inout' | 'in' | 'out'}> = ({
  from, to, d = 0, dur = 30, children, ease = 'inout',
}) => {
  const f = useCurrentFrame();
  const e = ease === 'in' ? Easing.in(Easing.cubic) : ease === 'out' ? Easing.out(Easing.cubic) : Easing.inOut(Easing.cubic);
  const t = interpolate(f, [d, d + dur], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: e});
  return <g transform={`translate(${from[0] + (to[0] - from[0]) * t},${from[1] + (to[1] - from[1]) * t})`}>{children}</g>;
};

/** Gentle floating motion. */
export const Float: React.FC<{amp?: number; speed?: number; phase?: number; children: React.ReactNode; rot?: number}> = ({
  amp = 8, speed = 1, phase = 0, children, rot = 0,
}) => {
  const f = idleFrame(useCurrentFrame());
  const y = Math.sin((f / 20) * speed + phase) * amp;
  const r = Math.sin((f / 26) * speed + phase) * rot;
  return <g transform={`translate(0,${y}) rotate(${r})`}>{children}</g>;
};

export const Shake: React.FC<{d?: number; dur?: number; amp?: number; children: React.ReactNode}> = ({d = 0, dur = 12, amp = 14, children}) => {
  const f = useCurrentFrame();
  const t = f - d;
  const on = t >= 0 && t < dur;
  const k = on ? (1 - t / dur) * amp : 0;
  return <g transform={`translate(${Math.sin(t * 2.7) * k},${Math.cos(t * 3.3) * k * 0.6})`}>{children}</g>;
};

/** Big hand-lettered word: marker font, white/yellow fill, thick black outline. */
export const Word: React.FC<{
  text: string; x?: number; y?: number; size?: number; color?: string; rot?: number; d?: number; font?: 'marker' | 'hand';
  anchor?: 'middle' | 'start' | 'end';
}> = ({text, x = 960, y = 200, size = 110, color = C.white, rot = -3, d = 0, font = 'marker', anchor = 'middle'}) => {
  const k = usePop(d, 'word');
  if (k <= 0.001) return null;
  return (
    <g transform={`translate(${x},${y}) rotate(${rot}) scale(${k})`}>
      <text
        x={0}
        y={size * 0.35}
        textAnchor={anchor}
        fontFamily={font === 'marker' ? FONT_MARKER : FONT_HAND}
        fontSize={size}
        fill={color}
        stroke={C.ink}
        strokeWidth={size * 0.13}
        strokeLinejoin="round"
        paintOrder="stroke"
        style={{letterSpacing: font === 'marker' ? 2 : 0}}
      >
        {text}
      </text>
    </g>
  );
};

/**
 * Red pill label with white text. The pill is sized from the real glyph
 * metrics of the marker font (src/draw/text.ts), so it always contains its text: long labels
 * shrink a little, then wrap to two lines, before they get wider than `maxW` (default 1500).
 * Rotation and the pop-in scale apply to pill and text together, so they never break the fit.
 */
export const Pill: React.FC<{text: string; x?: number; y?: number; size?: number; color?: string; textColor?: string; d?: number; rot?: number; maxW?: number}> = ({
  text, x = 960, y = 140, size = 60, color = C.red, textColor = C.white, d = 0, rot = -2, maxW,
}) => {
  const k = usePop(d, 'pill');
  if (k <= 0.001) return null;
  const L = fitPill(text, size, 'pill', maxW);
  return (
    <g transform={`translate(${x},${y}) rotate(${rot}) scale(${k})`}>
      <RRect x={-L.w / 2} y={-L.h / 2} w={L.w} h={L.h} r={L.r} fill={color} sw={7} seed={'pill' + text} />
      {L.lines.map((l, i) => (
        <text key={i} x={l.x} y={l.y} textAnchor="start" fontFamily={FONT_MARKER} fontSize={L.size} fill={textColor}>
          {l.text}
        </text>
      ))}
    </g>
  );
};

/** Handwritten label (the theme's hand font), no box. */
export const Label: React.FC<{text: string; x: number; y: number; size?: number; color?: string; d?: number; anchor?: 'middle' | 'start' | 'end'; rot?: number}> = ({
  text, x, y, size = 48, color = C.ink, d = 0, anchor = 'middle', rot = 0,
}) => (
  <Fade d={d} dur={8}>
    <text x={x} y={y} textAnchor={anchor} fontFamily={FONT_HAND} fontSize={size} fill={color} transform={rot ? `rotate(${rot},${x},${y})` : undefined}>
      {text}
    </text>
  </Fade>
);

/** Card with handwritten text, like a sticky note. */
export const Card: React.FC<{text: string | string[]; x: number; y: number; w?: number; size?: number; fill?: string; d?: number; rot?: number}> = ({
  text, x, y, w = 420, size = 46, fill = C.paper, d = 0, rot = -2,
}) => {
  const lines = Array.isArray(text) ? text : [text];
  const h = lines.length * size * 1.15 + size * 0.9;
  return (
    <Pop x={x} y={y} d={d}>
      <g transform={`rotate(${rot},${x},${y})`}>
        <RRect x={x - w / 2} y={y - h / 2} w={w} h={h} r={18} fill={fill} sw={6} seed={'card' + lines[0]} />
        {lines.map((l, i) => (
          <text key={i} x={x} y={y - h / 2 + size * 0.45 + (i + 1) * size * 1.15 - size * 0.25} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={C.ink}>
            {l}
          </text>
        ))}
      </g>
    </Pop>
  );
};

/** Draws a path progressively (stroke-dash reveal). */
export const Draw: React.FC<{d: string; len?: number; start?: number; dur?: number; stroke?: string; sw?: number; fill?: string}> = ({
  d, len = 3000, start = 0, dur = 30, stroke = C.ink, sw = 8, fill = 'none',
}) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [start, start + dur], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad)});
  return <path d={d} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={len * (1 - t)} />;
};

export const useT = (start: number, dur: number, ease = true) => {
  const f = useCurrentFrame();
  return interpolate(f, [start, start + dur], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease ? Easing.inOut(Easing.cubic) : undefined,
  });
};

/**
 * Yawn amount over time for `expr="yawn"` (Character `yawn` prop, Dog `yawn` prop):
 * a slow opening, a hold at full gape, then a quicker close. Frames are relative to the shot.
 */
export const useYawn = (start = 0, dur = 90) => {
  const f = useCurrentFrame();
  const t = (f - start) / Math.max(1, dur);
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.45) return Easing.inOut(Easing.cubic)(t / 0.45);
  if (t < 0.75) return 1;
  return 1 - Easing.inOut(Easing.quad)((t - 0.75) / 0.25);
};

/**
 * Shorts loop: the last shot of a Short ends on the frame-0 composition, so the replay
 * is seamless. Wrap the last shot's drawing in LoopSeam and pass the opening composition as `to`: over
 * its last `frames` frames the shot cross-fades into `to`, which is then fully on screen on the last
 * frame. `d` is the shot length (the `d` every shot receives). `to` runs from its own frame 0, so draw
 * the opening composition without pop-ins (it is also frame 0 of the video) and let only periodic motion
 * (blink, bob, line boil) move in it. QA measures the seam.
 */
export const LoopSeam: React.FC<{d: number; to: React.ReactNode; frames?: number; children: React.ReactNode}> = ({d, to, frames = 12, children}) => {
  const f = useCurrentFrame();
  const from = Math.max(0, d - frames);
  const k = interpolate(f, [from, from + frames * 0.6], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad)});
  return (
    <>
      {k < 1 && <g opacity={1 - k}>{children}</g>}
      <Sequence from={from} layout="none">
        <g opacity={k}>{to}</g>
      </Sequence>
    </>
  );
};
