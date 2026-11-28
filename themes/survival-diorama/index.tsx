// Survival diorama: a painted room set built in depth. The back wall (planks, a high window on a cold
// night, shelves of supplies, a pipe run), haze that thickens with depth, the drawn beat in the middle
// layer, and dark foreground silhouettes that move more than the set when the camera pushes in. Warm
// practical lights throw soft pools (soft-light and screen blends); film grain and a heavy vignette
// finish the picture; the 16:9 frame is letterboxed to a wide format. Characters are small in the set
// (tokens look.scale). Exports the theme slots and, in `props`, Backdrop, Frame, Overlay and Bulb (the
// demo prop as a bare bulb hanging from its cord).
import React, {useId} from 'react';
import {AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig} from 'remotion';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RCircle, RCurve, RPoly, RRect} from 'inkframe/draw/rough';
import {titleLines} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

type Area = {w: number; h: number; short?: boolean};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const WARM = C.yellow;
const COLD = '#8fa6c8';

/**
 * The slow camera: a push-in over the first six seconds of a sequence, stronger for nearer layers
 * (depth 0 = back wall, 1 = the action, 2 = foreground silhouettes), so the set opens up in depth.
 */
const useCam = (w: number, h: number, depth: number): string => {
  const f = useCurrentFrame();
  const t = Easing.inOut(Easing.sin)(Math.min(1, f / 180));
  const k = 1 + 0.035 * t * (0.5 + depth);
  const cx = w * 0.5;
  const cy = h * 0.58;
  return `translate(${cx},${cy}) scale(${k}) translate(${-cx},${-cy})`;
};

/** The floor line of the set (the layout's ground). */
const groundOf = (short?: boolean) => (short ? 1240 : 905);

/** A shelf unit against the back wall with rows of supplies: cans, jars, boxes, in muted colors. */
const Shelves: React.FC<{x: number; y: number; w: number; h: number; rows: number; seed: string}> = ({x, y, w, h, rows, seed}) => {
  const cols = [C.blue, C.red, C.mustard, C.teal, C.cream, C.purple, C.greyDark];
  const rowH = h / rows;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#2a2a2e" />
      {Array.from({length: rows}).map((_, r) => {
        const sy = y + (r + 1) * rowH;
        const items: React.ReactNode[] = [];
        let cx = x + 10;
        let i = 0;
        while (cx < x + w - 30) {
          const kind = random(`${seed}k${r}-${i}`);
          const iw = kind < 0.5 ? 26 : kind < 0.8 ? 34 : 52;
          const ih = kind < 0.5 ? 34 : kind < 0.8 ? 44 : rowH * 0.62;
          if (random(`${seed}gap${r}-${i}`) > 0.82) {
            cx += iw + 6;
            i++;
            continue;
          }
          const c = cols[Math.floor(random(`${seed}c${r}-${i}`) * cols.length)];
          items.push(
            kind < 0.5 ? (
              <g key={i}>
                <rect x={cx} y={sy - ih - 6} width={iw} height={ih} rx={4} fill={c} />
                <rect x={cx} y={sy - ih - 6 + ih * 0.3} width={iw} height={ih * 0.35} fill={C.cream} opacity={0.45} />
              </g>
            ) : kind < 0.8 ? (
              <g key={i}>
                <rect x={cx} y={sy - ih - 6} width={iw} height={ih} rx={8} fill={c} opacity={0.85} />
                <rect x={cx + 4} y={sy - ih - 12} width={iw - 8} height={8} rx={2} fill={C.greyDark} />
              </g>
            ) : (
              <rect key={i} x={cx} y={sy - ih - 6} width={iw} height={ih} fill={C.wood} stroke={C.woodDark} strokeWidth={3} />
            ),
          );
          cx += iw + 6;
          i++;
        }
        return (
          <g key={r}>
            {items}
            <rect x={x - 6} y={sy - 6} width={w + 12} height={10} fill={C.woodDark} />
          </g>
        );
      })}
      <rect x={x - 8} y={y} width={12} height={h + 4} fill={C.woodDark} />
      <rect x={x + w - 4} y={y} width={12} height={h + 4} fill={C.woodDark} />
    </g>
  );
};

/** The high window: a cold night outside, snow drifting past, frost in the corners. */
const NightWindow: React.FC<{x: number; y: number; w: number; h: number}> = ({x, y, w, h}) => {
  const f = useCurrentFrame();
  return (
    <g>
      <defs>
        <clipPath id="sd-win">
          <rect x={x} y={y} width={w} height={h} />
        </clipPath>
        <linearGradient id="sd-night" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.skyNight} />
          <stop offset="1" stopColor="#3a4762" />
        </linearGradient>
      </defs>
      <rect x={x - 14} y={y - 14} width={w + 28} height={h + 28} fill={C.woodDark} />
      <g clipPath="url(#sd-win)">
        <rect x={x} y={y} width={w} height={h} fill="url(#sd-night)" />
        {Array.from({length: 26}).map((_, i) => {
          const sx = x + ((random('sx' + i) * w + f * (0.6 + random('sw' + i))) % w);
          const sy = y + ((random('sy' + i) * h + f * (1.2 + random('sv' + i) * 1.4)) % h);
          return <circle key={i} cx={sx} cy={sy} r={1.5 + random('sr' + i) * 2.5} fill="#dfe7f2" opacity={0.75} />;
        })}
        <path d={`M${x},${y + h} q${w * 0.3},${-h * 0.25} ${w},${-h * 0.12} L${x + w},${y + h} Z`} fill="#c9d4e2" opacity={0.85} />
      </g>
      <rect x={x + w / 2 - 5} y={y} width={10} height={h} fill={C.woodDark} />
      <rect x={x} y={y + h / 2 - 5} width={w} height={10} fill={C.woodDark} />
    </g>
  );
};

/** The back of the set: plank wall, window, shelves, a pipe run, the floor, the haze. */
const Backdrop: React.FC<Area> = ({w, h, short}) => {
  const ground = groundOf(short);
  const cam = useCam(w, h, 0);
  const plank = 86;
  const win = short ? {x: 640, y: 400, w: 300, h: 220} : {x: 640, y: 210, w: 300, h: 190};
  const shelf = short ? {x: 620, y: 760, w: 400, h: 470, rows: 4} : {x: 1460, y: 330, w: 400, h: 560, rows: 5};
  return (
    <g>
      <defs>
        <linearGradient id="sd-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24262c" />
          <stop offset="0.7" stopColor={C.wall} />
          <stop offset="1" stopColor="#2c2e33" />
        </linearGradient>
        <linearGradient id="sd-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3d342d" />
          <stop offset="1" stopColor="#1d1a18" />
        </linearGradient>
        <linearGradient id="sd-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a90a0" stopOpacity={0.0} />
          <stop offset="0.75" stopColor="#8a90a0" stopOpacity={0.16} />
          <stop offset="1" stopColor="#8a90a0" stopOpacity={0.05} />
        </linearGradient>
      </defs>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="#1b1c20" />
      <g transform={cam}>
        <rect x={-60} y={-60} width={w + 120} height={ground + 60} fill="url(#sd-wall)" />
        {Array.from({length: Math.ceil((w + 120) / plank)}).map((_, i) => (
          <g key={i}>
            <rect x={-60 + i * plank} y={-60} width={3} height={ground + 60} fill="#1c1d21" opacity={0.7} />
            <rect x={-60 + i * plank + 3} y={-60} width={2} height={ground + 60} fill="#5a5d66" opacity={0.25} />
            {random('knot' + i) > 0.6 && <ellipse cx={-60 + i * plank + 40} cy={random('ky' + i) * ground * 0.8 + 80} rx={8} ry={4} fill="#26272c" />}
          </g>
        ))}
        {/* the pipe run under the ceiling, with a valve and brackets */}
        <rect x={-60} y={120} width={w + 120} height={22} fill="#4a4d55" />
        <rect x={-60} y={120} width={w + 120} height={6} fill="#6c707a" opacity={0.6} />
        {Array.from({length: 6}).map((_, i) => (
          <rect key={i} x={i * (w / 5) - 10} y={112} width={18} height={38} fill="#33353b" />
        ))}
        <NightWindow {...win} />
        <Shelves {...shelf} seed="sh" />
        {/* the floor */}
        <rect x={-60} y={ground} width={w + 120} height={h - ground + 60} fill="url(#sd-floor)" />
        {Array.from({length: 9}).map((_, i) => (
          <line key={i} x1={-60} y1={ground + 12 + i * i * 6} x2={w + 60} y2={ground + 12 + i * i * 6} stroke="#14120f" strokeWidth={2} opacity={0.5} />
        ))}
        <rect x={-60} y={ground - 4} width={w + 120} height={10} fill="#1a1714" />
        {/* the cold window light falling across the floor */}
        <path d={`M${win.x},${win.y + win.h} L${win.x + win.w},${win.y + win.h} L${win.x + win.w + 260},${ground + 70} L${win.x + 120},${ground + 70} Z`} fill={COLD} opacity={0.06} />
        <rect x={-60} y={-60} width={w + 120} height={ground + 60} fill="url(#sd-haze)" />
      </g>
    </g>
  );
};

/** The action layer, pushed in with the camera (no filter here: the light pools must blend with the set). */
const Frame: React.FC<Area & {children: React.ReactNode}> = ({w, h, children}) => {
  const cam = useCam(w, h, 1);
  return (
    <>
      <g transform={cam}>{children}</g>
    </>
  );
};

/**
 * Foreground silhouettes, the light pools, grain, vignette and the letterbox. `practical` (0 to 1,
 * default 1) is the indoor dressing: the lantern, its pools and the foreground silhouettes; an exterior
 * shot sets 0 (SceneDef.overlay) and keeps the grain, the vignette and the letterbox.
 */
export const Overlay: React.FC<Area & {practical?: number}> = ({w, h, short, practical = 1}) => {
  const f = useCurrentFrame();
  const ground = groundOf(short);
  const cam = useCam(w, h, 2.4);
  const flick = 0.92 + 0.08 * Math.sin(f / 2.7) * Math.sin(f / 5.3);
  const lamp = short ? {x: 300, y: 560} : {x: 470, y: 380};
  const bar = short ? 0 : ((T as {framing?: {letterbox?: number}}).framing?.letterbox ?? 92);
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="sd-pool">
          <stop offset="0" stopColor={WARM} stopOpacity={1} />
          <stop offset="0.45" stopColor={WARM} stopOpacity={0.4} />
          <stop offset="1" stopColor={WARM} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="sd-vig" cx="50%" cy="52%" r="72%">
          <stop offset="0.42" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#07060a" stopOpacity={0.9} />
        </radialGradient>
        <filter id="sd-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={2} seed={f % 29} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <filter id="sd-dof" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation={5} />
        </filter>
      </defs>
      {/* the lantern on its hook, and its pool of light on the wall, the floor and the figures */}
      <g transform={useCam(w, h, 1)} opacity={practical < 1 ? Math.max(0, practical) : undefined}>
        <line x1={lamp.x} y1={-40} x2={lamp.x} y2={lamp.y - 50} stroke="#111" strokeWidth={4} />
        <rect x={lamp.x - 26} y={lamp.y - 54} width={52} height={10} rx={3} fill="#2a2a2e" />
        <rect x={lamp.x - 22} y={lamp.y - 44} width={44} height={60} rx={10} fill={WARM} opacity={0.95 * flick} />
        <rect x={lamp.x - 26} y={lamp.y + 14} width={52} height={10} rx={3} fill="#2a2a2e" />
        <circle cx={lamp.x} cy={lamp.y - 14} r={150} fill="url(#sd-pool)" opacity={0.55 * flick} style={{mixBlendMode: 'screen'}} />
        <ellipse cx={lamp.x} cy={ground - 120} rx={short ? 420 : 560} ry={short ? 520 : 420} fill="url(#sd-pool)" opacity={0.5 * flick} style={{mixBlendMode: 'soft-light'}} />
        <ellipse cx={lamp.x + 30} cy={ground + 20} rx={300} ry={50} fill="url(#sd-pool)" opacity={0.35 * flick} style={{mixBlendMode: 'screen'}} />
      </g>
      {/* foreground silhouettes, out of focus: a door jamb with a coat on a hook, a crate, a chair back */}
      <g transform={cam} filter="url(#sd-dof)" fill="#0c0b0e" opacity={practical < 1 ? Math.max(0, practical) : undefined}>
        <rect x={-80} y={-40} width={short ? 110 : 150} height={h + 80} />
        <path d={`M${short ? 30 : 70},${short ? 700 : 300} q60,20 70,120 l20,${short ? 520 : 420} l-120,0 z`} />
        <rect x={short ? w - 230 : w - 300} y={ground + (short ? 140 : 60)} width={short ? 300 : 380} height={400} rx={10} />
        <path d={`M${w + 40},${short ? 1000 : 520} l-140,40 l-10,${short ? 420 : 360} l60,0 l6,-300 l84,-20 z`} />
      </g>
      <rect x={-40} y={-40} width={w + 80} height={h + 80} fill="url(#sd-vig)" />
      <rect x={-40} y={-40} width={w + 80} height={h + 80} filter="url(#sd-grain)" opacity={0.16} style={{mixBlendMode: 'overlay'}} />
      {bar > 0 && (
        <>
          <rect x={-60} y={-60} width={w + 120} height={bar + 60} fill="#050507" />
          <rect x={-60} y={h - bar} width={w + 120} height={bar + 60} fill="#050507" />
        </>
      )}
    </g>
  );
};

/** The filament: two lead wires and a small coil between them (bulb units, glass centered at 0, -20). */
const coilPts = (y0 = 4, x0 = 14, lead = 42): [number, number][] => {
  const pts: [number, number][] = [[-x0, lead], [-x0, y0 + 4]];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const a = t * Math.PI * 2 * 4;
    pts.push([-x0 + 2 * x0 * t + 3 * Math.sin(a), y0 - 7 * Math.cos(a) + 7]);
  }
  pts.push([x0, y0 + 4], [x0, lead]);
  return pts;
};

/** The demo's bulb: a bare bulb hanging from its cord; lit, it throws a warm pool around it. */
const Bulb: React.FC<{x: number; y: number; s?: number; on: number; at?: number}> = ({x, y, s = 1, on}) => {
  const f = useCurrentFrame();
  const sway = Math.sin(f / 30) * 2.5;
  const flick = 0.9 + 0.1 * Math.sin(f / 1.9) * Math.sin(f / 4.1);
  return (
    <g transform={`rotate(${sway},${x},-40)`}>
      <defs>
        <radialGradient id="sd-bulb">
          <stop offset="0" stopColor={WARM} stopOpacity={1} />
          <stop offset="0.5" stopColor={WARM} stopOpacity={0.35} />
          <stop offset="1" stopColor={WARM} stopOpacity={0} />
        </radialGradient>
      </defs>
      <line x1={x} y1={-40} x2={x} y2={y - 78 * s} stroke="#111" strokeWidth={4} />
      {on > 0 && <circle cx={x} cy={y - 20 * s} r={420 * s} fill="url(#sd-bulb)" opacity={0.9 * on * flick} style={{mixBlendMode: 'screen'}} />}
      <g transform={`translate(${x},${y}) scale(${s})`}>
        <RCircle cx={0} cy={20} r={58} fill={on > 0.5 ? WARM : C.cream} seed="sdbulb" />
        <RCurve pts={coilPts(14, 11, -40)} stroke={on > 0.5 ? C.orange : C.greyDark} sw={4} seed="sdfil" amp={0.5} />
        <RRect x={-28} y={-62} w={56} h={22} fill={C.grey} seed="sdcap1" />
        <RRect x={-22} y={-80} w={44} h={20} fill={C.greyDark} seed="sdcap2" />
      </g>
    </g>
  );
};

/**
 * The fur trim of the parka hood, around the face: one band whose outer edge is a run of uneven tufts
 * (each a point of its own height and lean, valleys between them) over a smooth inner edge, so it reads
 * as fluffy fur, not a row of beads. Deterministic: the tuft sizes come from a fixed pattern.
 */
const FUR_TUFTS = [0.9, 0.55, 1.0, 0.7, 1.1, 0.6, 0.95, 0.75, 0.85];
const furPoints = (): [number, number][] => {
  const a0 = Math.PI * 0.96;
  const a1 = Math.PI * 2.04;
  const rx = 100;
  const ry = 108;
  const n = FUR_TUFTS.length;
  const at = (a: number, r: number): [number, number] => [Math.cos(a) * (rx + r), Math.sin(a) * (ry + r) - 4];
  const outer: [number, number][] = [];
  for (let j = 0; j < n; j++) {
    // one rounded lobe per tuft: a dip, three points over the crown (its height and lean vary), the next dip
    const s = FUR_TUFTS[j];
    const lo = a0 + ((a1 - a0) * j) / n;
    const w = (a1 - a0) / n;
    const lean = 0.12 * w * (((j * 7) % 3) - 1);
    outer.push(at(lo, 4));
    outer.push(at(lo + w * 0.2 + lean, 8 + 7 * s));
    outer.push(at(lo + w * 0.5 + lean, 11 + 10 * s));
    outer.push(at(lo + w * 0.8 + lean, 8 + 7 * s));
  }
  outer.push(at(a1, 4));
  const inner: [number, number][] = [];
  for (let k = 12; k >= 0; k--) inner.push(at(a0 + ((a1 - a0) * k) / 12, -14));
  return [...outer, ...inner];
};
const FUR = furPoints();
/** Short strands inside the trim, leaning with the fur: the texture that says fur, not cloth. */
const FUR_STRANDS: [number, number][][] = Array.from({length: 10}, (_, i) => {
  const a = Math.PI * (1.0 + (i + 0.5) * (0.96 / 10)) + 0.04 * ((i % 3) - 1);
  const p = (r: number, d = 0): [number, number] => [Math.cos(a + d) * (100 + r), Math.sin(a + d) * (108 + r) - 4];
  return [p(-6), p(2, 0.03), p(9 + 4 * (i % 2), 0.07)];
});

/** A parka hood with a fluffy fur trim framing the face. */
const Hood: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway * 0.3},0,-60)` : undefined}>
    <RPoly pts={[[-118, 70], [-128, -30], [-96, -116], [-30, -150], [30, -150], [96, -116], [128, -30], [118, 70], [96, 76], [100, -20], [70, -90], [0, -110], [-70, -90], [-100, -20], [-96, 76]]} fill={color} seed={seed + 'hood'} amp={1.2} />
    <RCurve pts={FUR} closed fill={C.cream} sw={3} amp={0.8} seed={seed + 'fur'} />
    {FUR_STRANDS.map((pts, i) => <RCurve key={i} pts={pts} sw={2} amp={0.5} seed={seed + 'strand' + i} />)}
  </g>
);

/** The survivor: an ochre parka with a fur-trimmed hood, slate trousers, rimmed by the warm practical light. */
export const Mascot: React.FC<MascotProps> = (p) => {
  // one filter per figure: two mascots in a frame must not share an SVG id
  const rim = 'sd-rim-' + useId().replace(/[^A-Za-z0-9_-]/g, '');
  return (
    <g filter={`url(#${rim})`}>
      <defs>
        <filter id={rim} x="-10%" y="-10%" width="120%" height="120%">
          {/* the practicals catch the edges: a warm rim just outside every figure, stronger toward the lantern */}
          <feMorphology in="SourceAlpha" operator="dilate" radius={3} result="out" />
          <feComposite in="out" in2="SourceAlpha" operator="out" result="halo" />
          <feFlood floodColor="#d8b98a" floodOpacity={0.75} />
          <feComposite in2="halo" operator="in" result="soft" />
          <feOffset in="SourceAlpha" dx={4} dy={2} result="shifted" />
          <feComposite in="halo" in2="shifted" operator="out" result="lampSide" />
          <feFlood floodColor={WARM} floodOpacity={1} />
          <feComposite in2="lampSide" operator="in" result="warm" />
          <feMerge>
            <feMergeNode in="soft" />
            <feMergeNode in="warm" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <Character hair={Hood} hairColor={C.mustard} shirt={C.mustard} pants={C.blue} seed="sd" {...p} />
    </g>
  );
};

/** The project name in worn stencil capitals. */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.cream} letterSpacing={size * 0.14} opacity={0.92}>
    {T.brand.name.toUpperCase()}
  </text>
);

/** The chapter card: the picture dims to black, a day counter and the title fade up under a lamp glow. */
export const ChapterCard: React.FC<ChapterCardProps> = ({title, index, duration, first}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const inK = interpolate(f, [0, 18], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});
  const outK = interpolate(f, [duration - 20, duration - 1], [1, 0], {...clamp, easing: Easing.inOut(Easing.sin)});
  const text = interpolate(f, [16, 16 + fps * 0.6], [0, 1], clamp);
  const lines = titleLines(title.toUpperCase());
  return (
    <AbsoluteFill style={{opacity: inK * outK, background: '#070709'}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <defs>
          <radialGradient id="sd-card">
            <stop offset="0" stopColor={WARM} stopOpacity={0.22} />
            <stop offset="1" stopColor={WARM} stopOpacity={0} />
          </radialGradient>
        </defs>
        <ellipse cx={960} cy={560} rx={760} ry={360} fill="url(#sd-card)" />
        <g opacity={text}>
          {first && (
            <g transform="translate(960,300)">
              <Wordmark size={40} />
            </g>
          )}
          <text x={960} y={lines.length > 1 ? 450 : 480} textAnchor="middle" fontFamily={FONT_HAND} fontSize={52} fill={WARM} letterSpacing={10}>
            DAY {index}
          </text>
          {lines.map((l, i) => (
            <text key={i} x={960} y={(lines.length > 1 ? 580 : 610) + i * 110} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={88} fill={C.white} letterSpacing={8}>
              {l}
            </text>
          ))}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

/** The end card: the set at night, the survivor small by the lantern, the name and the line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: interpolate(f, [0, 24], [0, 1], clamp)}}>
      <svg viewBox="0 0 1920 1080" width={1920} height={1080}>
        <Backdrop w={1920} h={1080} />
        <Frame w={1920} h={1080}>
          <Mascot x={560} y={905} s={0.75} expr="happy" arms="wave" />
          <g transform="translate(1160,470)">
            <Wordmark size={80} />
          </g>
          <text x={1160} y={570} textAnchor="middle" fontFamily={FONT_HAND} fontSize={50} fill={C.cream}>{line ?? T.brand.endLine}</text>
        </Frame>
        <Overlay w={1920} h={1080} />
      </svg>
    </AbsoluteFill>
  );
};

/** A tin can (an extra prop for the set). */
const Can: React.FC<{x: number; y: number; s?: number; color?: string}> = ({x, y, s = 1, color = C.red}) => (
  <g transform={`translate(${x},${y}) scale(${s})`}>
    <RRect x={-22} y={-60} w={44} h={60} r={6} fill={color} seed="can" />
    <RCurve pts={[[-22, -40], [22, -40]]} stroke={C.cream} sw={10} seed="canlabel" />
  </g>
);

/** The label under the prop: pale hand lettering on a dark tag, readable over the bulb's glow. */
const Label: React.FC<{x: number; y: number; size: number; text: string}> = ({x, y, size, text}) => (
  <g>
    <defs>
      <filter id="sd-label" x="-10%" y="-40%" width="120%" height="180%">
        <feDropShadow dx={0} dy={3} stdDeviation={6} floodColor="#000" floodOpacity={0.9} />
      </filter>
    </defs>
    <rect x={x - text.length * size * 0.24 - 24} y={y - size * 0.8} width={text.length * size * 0.48 + 48} height={size * 1.1} rx={10} fill="#0d0c10" opacity={0.72} />
    <text x={x} y={y} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size * 0.85} fill={C.cream} letterSpacing={2} filter="url(#sd-label)">
      {text}
    </text>
  </g>
);

export const props = {Backdrop, Frame, Bulb, Can, Label};
