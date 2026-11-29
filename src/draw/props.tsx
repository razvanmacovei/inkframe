import React from 'react';
import {interpolate, random, useCurrentFrame} from 'remotion';
import {C, FONT_HAND, FONT_MARKER} from '../theme';
import {idleFrame} from '../motion/isolate';
import {Character, CharProps, Head} from './Character';
import {Mascot} from '../slots';
import {RCircle, RCurve, RPoly, RRect} from './rough';
import {BIKE, bikePedals, bikeRider, bikeTargets, V, type Ellipse, hangWire, headOnPillow, lieAngle, lieFrom, pillowOn, restY} from './contact';

/** `bleed`: the prop deliberately runs off the frame in this shot (a giant close-up), so the framing check skips it. */
type P = {x?: number; y?: number; s?: number; rot?: number; bleed?: boolean};
const T = ({x = 0, y = 0, s = 1, rot = 0}: P) => `translate(${x},${y}) rotate(${rot}) scale(${s})`;
/**
 * The framing role of a bounded prop (src/framing.tsx): `prop`, never shown cut by a picture edge, or
 * `bleed` (not judged) when the shot means it to run off the frame.
 */
export const framed = (p: P, id: string) => ({'data-frame': p.bleed ? 'bleed' : 'prop', 'data-frame-id': id});

// ---------------------------------------------------------------- symbols
export const Zzz: React.FC<P> = (p) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p)}>
      {[0, 1, 2].map((i) => {
        const t = ((f / 40 + i / 3) % 1);
        return (
          <text key={i} x={t * 80} y={-t * 160} fontFamily={FONT_MARKER} fontSize={44 + i * 14} fill={C.white} stroke={C.ink} strokeWidth={7} paintOrder="stroke" opacity={Math.sin(t * Math.PI)}>
            Z
          </text>
        );
      })}
    </g>
  );
};

export const Question: React.FC<P & {color?: string}> = ({color = C.yellow, ...p}) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p) + ` rotate(${Math.sin(f / 10) * 6})`}>
      <text x={0} y={60} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={200} fill={color} stroke={C.ink} strokeWidth={14} paintOrder="stroke">
        ?
      </text>
    </g>
  );
};

export const Exclaim: React.FC<P & {color?: string; n?: number}> = ({color = C.red, n = 1, ...p}) => (
  <g transform={T(p)}>
    <text x={0} y={60} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={200} fill={color} stroke={C.ink} strokeWidth={14} paintOrder="stroke">
      {'!'.repeat(n)}
    </text>
  </g>
);

export const Check: React.FC<P & {ok?: boolean}> = ({ok = true, ...p}) => (
  <g transform={T(p)}>
    <RCircle cx={0} cy={0} r={70} fill={ok ? C.grass : C.red} seed={'chk' + ok} />
    {ok ? (
      <RCurve pts={[[-32, 0], [-8, 26], [36, -26]]} sw={16} stroke={C.white} seed="tick" amp={1} />
    ) : (
      <>
        <RCurve pts={[[-28, -28], [28, 28]]} sw={16} stroke={C.white} seed="x1" amp={1} />
        <RCurve pts={[[28, -28], [-28, 28]]} sw={16} stroke={C.white} seed="x2" amp={1} />
      </>
    )}
  </g>
);

export const Arrow: React.FC<{x1: number; y1: number; x2: number; y2: number; color?: string; sw?: number; bend?: number}> = ({x1, y1, x2, y2, color = C.ink, sw = 9, bend = 0}) => {
  const mx = (x1 + x2) / 2 - (y2 - y1) * bend;
  const my = (y1 + y2) / 2 + (x2 - x1) * bend;
  const a = Math.atan2(y2 - my, x2 - mx);
  const h = 34;
  return (
    <g>
      <RCurve pts={[[x1, y1], [mx, my], [x2, y2]]} stroke={color} sw={sw} seed={`ar${x1}${y1}`} />
      <RCurve pts={[[x2 - h * Math.cos(a - 0.5), y2 - h * Math.sin(a - 0.5)], [x2, y2], [x2 - h * Math.cos(a + 0.5), y2 - h * Math.sin(a + 0.5)]]} stroke={color} sw={sw} seed={`ah${x1}${y1}`} amp={0.5} />
    </g>
  );
};

export const Puff: React.FC<P & {fill?: string}> = ({fill = C.white, ...p}) => (
  <g transform={T(p)}>
    {[[-50, 10, 46], [40, 14, 50], [0, -30, 56], [-10, 40, 44], [60, -26, 36], [-60, -30, 34]].map(([x, y, r], i) => (
      <RCircle key={i} cx={x} cy={y} r={r} fill={fill} sw={6} seed={'puff' + i} />
    ))}
  </g>
);

export const Bubble: React.FC<P & {w?: number; h?: number; think?: boolean; tail?: [number, number]; children?: React.ReactNode; fill?: string}> = ({
  w = 420, h = 260, think = false, tail = [-160, 200], children, fill = C.white, ...p
}) => (
  <g transform={T(p)}>
    {think ? (
      <>
        <RCircle cx={tail[0] * 0.55} cy={tail[1] * 0.6} r={22} fill={fill} sw={6} seed="tb1" />
        <RCircle cx={tail[0]} cy={tail[1]} r={13} fill={fill} sw={5} seed="tb2" />
      </>
    ) : (
      <RPoly pts={[[-40, h / 2 - 12], [tail[0], tail[1]], [30, h / 2 - 12]]} fill={fill} sw={6} seed="sbt" />
    )}
    <RCircle cx={0} cy={0} r={w / 2} ry={h / 2} fill={fill} sw={7} seed="sb" amp={0.03} />
    {!think && <rect x={-36} y={h / 2 - 22} width={62} height={16} fill={fill} />}
    {children}
  </g>
);

// ---------------------------------------------------------------- bedroom
/** Bed geometry in bed units (floor at y 130, the mattress top at -10): the anchors everything is solved from. */
export const BED = {matTop: -10, pillow: pillowOn(-10, -240, 90, 40, 10), headS: 0.62};
/** Where the sleeper's head center lands in Bed (bed units): on the pillow, by construction. */
export const bedHead = (): V => headOnPillow(BED.pillow, 96 * BED.headS, 0.2 * 96 * BED.headS, 8);

export const Bed: React.FC<P & {sleeper?: CharProps | null; blanket?: string; flail?: boolean}> = ({sleeper = {}, blanket = C.blanket, flail, ...p}) => {
  const f = useCurrentFrame();
  const kick = flail ? Math.sin(f * 0.8) * 18 : 0;
  const pil = BED.pillow;
  const [hx, hy] = bedHead();
  return (
    <g transform={T(p)} {...framed(p, 'Bed')}>
      {/* frame */}
      <RRect x={-380} y={-120} w={60} h={250} fill={C.wood} seed="bedhead" r={12} />
      <RRect x={-340} y={30} w={720} h={70} fill={C.woodDark} seed="bedbase" />
      <RRect x={320} y={-20} w={50} h={150} fill={C.wood} seed="bedfoot" r={10} />
      <g data-anchor="mattress">
        <RRect x={-330} y={BED.matTop} w={680} h={60} fill={C.white} seed="mattress" r={14} />
      </g>
      {/* pillow: rests on the mattress (pillowOn) */}
      <g data-anchor="pillow" data-contact="rest" data-contact-to="mattress" data-contact-id="bed-pillow">
        <RCircle cx={pil.cx} cy={pil.cy} r={pil.rx} ry={pil.ry} fill={C.paper} seed="pillow" />
      </g>
      {sleeper && (
        // the head rests on the pillow (headOnPillow), never placed by eye
        <g transform={`translate(${hx},${hy}) rotate(-14) scale(${BED.headS})`} data-contact="head" data-contact-to="pillow" data-contact-id="bed-sleeper">
          {sleeper.hair === undefined ? (
            // no look given: the theme's mascot is in bed
            <Mascot headOnly bob={false} expr={sleeper.expr ?? 'asleep'} look={sleeper.look ?? 0} {...(sleeper.seed ? {seed: sleeper.seed} : {})} />
          ) : (
            <Head expr={sleeper.expr ?? 'asleep'} hair={sleeper.hair} hairColor={sleeper.hairColor ?? C.hairBrown} skin={C.skin} seed={sleeper.seed ?? 'sleeper'} look={sleeper.look ?? 0} />
          )}
        </g>
      )}
      {/* blanket: lies on the mattress up to the chin */}
      <g transform={`translate(0,${-kick * 0.3}) rotate(${kick * 0.08})`} data-contact="cover" data-contact-to="mattress" data-contact-id="bed-blanket">
        <RPoly pts={[[-150, -70], [330, -60], [350, 40], [-150, 40]]} fill={blanket} seed="blanket" amp={3} />
        <RCurve pts={[[-150, -50], [330, -42]]} sw={5} stroke={C.blanketDark} seed="blanketline" />
        {flail && <RCircle cx={360 + kick} cy={-60} r={26} ry={18} fill={C.ink} seed="kickfoot" />}
      </g>
    </g>
  );
};

/**
 * A pillow lying on a surface whose top is at y (a mattress, a sofa, a floor): its bottom presses `give` px
 * in. Declares itself an anchor ("pillow") and a contact resting on `on` (default "mattress").
 */
export const Pillow: React.FC<{x: number; y: number; rx?: number; ry?: number; give?: number; on?: string; fill?: string; seed?: string}> = ({
  x, y, rx = 90, ry = 38, give = 10, on = 'mattress', fill = C.paper, seed = 'pillow',
}) => {
  const p = pillowOn(y, x, rx, ry, give);
  return (
    <g data-anchor="pillow" data-contact="rest" data-contact-to={on} data-contact-id={seed}>
      <RCircle cx={p.cx} cy={p.cy} r={p.rx} ry={p.ry} fill={fill} seed={seed} sw={6} />
    </g>
  );
};

/**
 * A wire, cable, cord or lead attached at both ends: it leaves `from` (lifted by `rise`), sags `sag` px under
 * its own weight and arrives at `to` (contact.ts hangWire), so it can never end in the air. Each end declares
 * its anchor (`fromAnchor`, `toAnchor`: the data-anchor ids of what it plugs into) for the gate qa.contact.
 */
export const Wire: React.FC<{from: V; to: V; fromAnchor: string; toAnchor: string; sag?: number; rise?: number; color?: string; sw?: number; id?: string; plug?: boolean}> = ({
  from, to, fromAnchor, toAnchor, sag = 60, rise = 0, color = C.ink, sw = 4, id = 'wire', plug = false,
}) => (
  <g data-wire={id}>
    <RCurve pts={hangWire(from, to, sag, rise)} sw={sw} stroke={color} seed={id} amp={0.5} />
    <circle cx={from[0]} cy={from[1]} r={sw} fill={plug ? color : 'none'} data-contact="end" data-contact-to={fromAnchor} data-contact-id={`${id}:from`} />
    <circle cx={to[0]} cy={to[1]} r={sw} fill={plug ? color : 'none'} data-contact="end" data-contact-to={toAnchor} data-contact-id={`${id}:to`} />
  </g>
);

/**
 * A character lying in bed: the head rests on `pillow` (headOnPillow), the body runs down to the mattress top
 * `matTop` (lieAngle, lieFrom), and only the head shows (the body is under the blanket the caller draws after
 * it; a half-plane at the neck hides the rest). `mascot` draws the theme's Mascot, else a Character with `char`.
 * Declares the head contact for the gate qa.contact. Units are the caller's (a bed's own units).
 */
export const Lying: React.FC<{pillow: Ellipse; matTop: number; s?: number; sink?: number; mascot?: boolean; char?: Omit<CharProps, 'x' | 'y' | 's'>; id?: string}> = ({
  pillow, matTop, s = 0.8, sink, mascot = true, char = {}, id = 'sleeper',
}) => {
  const clip = 'lying' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const r = 96 * s;
  const head = headOnPillow(pillow, r, sink ?? 0.22 * r);
  const rot = lieAngle(head, s, restY(matTop, 48 * s));
  const o = lieFrom(head, s, rot);
  const a = (rot * Math.PI) / 180;
  const u: V = [-Math.sin(a), Math.cos(a)];
  const n: V = [head[0] + u[0] * (r - 4), head[1] + u[1] * (r - 4)];
  const pv: V = [-u[1], u[0]];
  const pts = [
    [n[0] + pv[0] * 4000, n[1] + pv[1] * 4000],
    [n[0] - pv[0] * 4000, n[1] - pv[1] * 4000],
    [n[0] - pv[0] * 4000 - u[0] * 4000, n[1] - pv[1] * 4000 - u[1] * 4000],
    [n[0] + pv[0] * 4000 - u[0] * 4000, n[1] + pv[1] * 4000 - u[1] * 4000],
  ].map((q) => q.join(',')).join(' ');
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <polygon points={pts} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <g transform={`translate(${o[0]},${o[1]}) rotate(${rot})`} data-contact="head" data-contact-to="pillow" data-contact-id={id}>
          {mascot ? <Mascot x={0} y={0} s={s} legs="sit" arms="down" expr="asleep" {...char} /> : <Character x={0} y={0} s={s} legs="sit" arms="down" expr="asleep" {...char} />}
        </g>
      </g>
    </g>
  );
};

export const Clock: React.FC<P & {h?: number; m?: number; spin?: number}> = ({h = 11, m = 0, spin = 0, ...p}) => {
  const f = useCurrentFrame();
  const mm = m + f * spin;
  const ma = (mm / 60) * 360;
  const ha = ((h % 12) / 12) * 360 + mm / 2;
  return (
    <g transform={T(p)} {...framed(p, 'Clock')}>
      <RCircle cx={0} cy={0} r={110} fill={C.paper} seed="clk" />
      {Array.from({length: 12}).map((_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <line key={i} x1={Math.sin(a) * 82} y1={-Math.cos(a) * 82} x2={Math.sin(a) * 96} y2={-Math.cos(a) * 96} stroke={C.ink} strokeWidth={i % 3 === 0 ? 8 : 4} strokeLinecap="round" />;
      })}
      <line x1={0} y1={0} x2={Math.sin((ha * Math.PI) / 180) * 50} y2={-Math.cos((ha * Math.PI) / 180) * 50} stroke={C.ink} strokeWidth={11} strokeLinecap="round" />
      <line x1={0} y1={0} x2={Math.sin((ma * Math.PI) / 180) * 78} y2={-Math.cos((ma * Math.PI) / 180) * 78} stroke={C.red} strokeWidth={7} strokeLinecap="round" />
      <circle r={9} fill={C.ink} />
    </g>
  );
};

export const AlarmClock: React.FC<P & {ringing?: boolean}> = ({ringing = true, ...p}) => {
  const f = useCurrentFrame();
  const r = ringing ? Math.sin(f * 1.6) * 8 : 0;
  return (
    <g transform={T(p) + ` rotate(${r})`} {...framed(p, 'AlarmClock')}>
      <RCircle cx={-70} cy={-95} r={34} fill={C.red} seed="bell1" />
      <RCircle cx={70} cy={-95} r={34} fill={C.red} seed="bell2" />
      <RCurve pts={[[-60, 100], [-80, 130]]} sw={12} seed="leg1" />
      <RCurve pts={[[60, 100], [80, 130]]} sw={12} seed="leg2" />
      <RCircle cx={0} cy={0} r={115} fill={C.red} seed="ac" />
      <RCircle cx={0} cy={0} r={88} fill={C.paper} seed="acf" />
      <line x1={0} y1={0} x2={0} y2={-60} stroke={C.ink} strokeWidth={9} strokeLinecap="round" />
      <line x1={0} y1={0} x2={44} y2={10} stroke={C.ink} strokeWidth={9} strokeLinecap="round" />
      {ringing && (
        <g stroke={C.ink} strokeWidth={8} strokeLinecap="round" opacity={f % 8 < 5 ? 1 : 0.3}>
          <line x1={-150} y1={-120} x2={-190} y2={-150} />
          <line x1={-160} y1={-60} x2={-210} y2={-60} />
          <line x1={150} y1={-120} x2={190} y2={-150} />
          <line x1={160} y1={-60} x2={210} y2={-60} />
        </g>
      )}
    </g>
  );
};

export const Moon: React.FC<P & {bg?: string}> = ({bg = C.skyNight, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Moon')}>
    <RCircle cx={0} cy={0} r={90} fill={C.yellow} seed="moonp" />
    <circle cx={42} cy={-26} r={82} fill={bg} />
  </g>
);

export const Sun: React.FC<P> = (p) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p) + ` rotate(${f * 0.6})`} {...framed(p, 'Sun')}>
      {Array.from({length: 10}).map((_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return <line key={i} x1={Math.cos(a) * 110} y1={Math.sin(a) * 110} x2={Math.cos(a) * 150} y2={Math.sin(a) * 150} stroke={C.ink} strokeWidth={10} strokeLinecap="round" />;
      })}
      <RCircle cx={0} cy={0} r={90} fill={C.sun} seed="sunp" />
    </g>
  );
};

// ---------------------------------------------------------------- body
export const Heart: React.FC<P & {bpm?: number; color?: string}> = ({bpm = 60, color = C.red, ...p}) => {
  // the beat is an idle loop: frozen in an isolate render (inkframe/motion)
  const f = idleFrame(useCurrentFrame());
  const period = (60 / bpm) * 30;
  const ph = (f % period) / period;
  const k = 1 + (ph < 0.15 ? Math.sin((ph / 0.15) * Math.PI) * 0.14 : 0);
  return (
    <g transform={T(p) + ` scale(${k})`} {...framed(p, 'Heart')}>
      <RPoly
        pts={[[0, -40], [30, -80], [80, -80], [105, -35], [80, 20], [0, 95], [-80, 20], [-105, -35], [-80, -80], [-30, -80]]}
        fill={color}
        seed="heart"
        amp={2}
        step={200}
      />
      <ellipse cx={-50} cy={-40} rx={18} ry={11} fill={C.white} opacity={0.6} transform="rotate(-30,-50,-40)" />
    </g>
  );
};

export type BrainHL = 'none' | 'hypo' | 'left' | 'right' | 'back' | 'stem' | 'all' | 'face' | 'lang' | 'front';
export const Brain: React.FC<P & {hl?: BrainHL[]; glow?: string; face?: boolean; expr?: 'happy' | 'asleep' | 'surprised' | 'none'; top?: boolean}> = ({
  hl = [], glow = C.yellow, face = false, expr = 'happy', top = false, ...p
}) => {
  const f = useCurrentFrame();
  const pulse = 0.65 + 0.35 * Math.sin(f / 6);
  const has = (h: BrainHL) => hl.includes(h);
  if (top) {
    // top view, two hemispheres (left on screen-left)
    return (
      <g transform={T(p)} {...framed(p, 'Brain')}>
        <RCircle cx={-82} cy={0} r={90} ry={130} fill={has('left') || has('all') ? glow : C.brain} seed="bl" />
        <RCircle cx={82} cy={0} r={90} ry={130} fill={has('right') || has('all') ? glow : C.brain} seed="br" />
        {[-1, 1].map((sd) => (
          <g key={sd}>
            <RCurve pts={[[sd * 40, -90], [sd * 100, -60], [sd * 60, -20]]} sw={6} stroke={C.brainDark} seed={'g1' + sd} />
            <RCurve pts={[[sd * 30, 10], [sd * 120, 30], [sd * 80, 80]]} sw={6} stroke={C.brainDark} seed={'g2' + sd} />
          </g>
        ))}
        {has('left') && <circle cx={-82} cy={0} r={150} fill={glow} opacity={0.18 * pulse} />}
      </g>
    );
  }
  return (
    <g transform={T(p)} {...framed(p, 'Brain')}>
      {/* stem */}
      <RPoly pts={[[20, 70], [70, 70], [80, 190], [40, 190]]} fill={has('stem') ? glow : C.brainDark} seed="stem" amp={2} />
      {/* cerebellum */}
      <RCircle cx={120} cy={80} r={62} ry={44} fill={C.brainDark} seed="cbl" />
      <RCircle cx={0} cy={0} r={190} ry={135} fill={has('all') ? glow : C.brain} seed="brainmain" amp={0.03} />
      {/* gyri */}
      {[
        [[-120, -60], [-60, -90], [0, -60], [60, -100]],
        [[-150, 10], [-90, -20], [-30, 10], [40, -30], [110, -10]],
        [[-110, 70], [-50, 40], [10, 80], [80, 50], [140, 60]],
        [[80, -90], [130, -50], [160, -60]],
      ].map((pts, i) => (
        <RCurve key={i} pts={pts as [number, number][]} sw={7} stroke={C.brainDark} seed={'gy' + i} />
      ))}
      {has('hypo') && (
        <g>
          <circle cx={-10} cy={70} r={60 * pulse} fill={glow} opacity={0.35} />
          <RCircle cx={-10} cy={70} r={24} fill={glow} sw={5} seed="hypo" />
        </g>
      )}
      {has('back') && (
        <g>
          <circle cx={130} cy={-20} r={80 * pulse} fill={C.orange} opacity={0.35} />
          <RCircle cx={130} cy={-20} r={44} fill={C.orange} sw={5} seed="hot" />
        </g>
      )}
      {has('face') && <RCircle cx={70} cy={70} r={30} fill={glow} sw={5} seed="ffa" opacity={pulse} />}
      {has('lang') && <RCircle cx={20} cy={-10} r={32} fill={C.teal} sw={5} seed="lang" opacity={pulse} />}
      {has('front') && <RCircle cx={-130} cy={-20} r={44} fill={glow} sw={5} seed="front" opacity={pulse} />}
      {has('stem') && <circle cx={58} cy={140} r={60 * pulse} fill={glow} opacity={0.3} />}
      {face && (
        <g transform="translate(-60,10) scale(0.55)">
          {expr === 'asleep' ? (
            <>
              <RCurve pts={[[-52, 0], [-34, 10], [-16, 0]]} sw={8} seed="be1" />
              <RCurve pts={[[16, 0], [34, 10], [52, 0]]} sw={8} seed="be2" />
            </>
          ) : (
            <>
              <circle cx={-34} cy={-4} r={expr === 'surprised' ? 16 : 12} fill={C.ink} />
              <circle cx={34} cy={-4} r={expr === 'surprised' ? 16 : 12} fill={C.ink} />
            </>
          )}
          {expr === 'surprised' ? (
            <RCircle cx={0} cy={44} r={14} fill={C.ink} sw={3} seed="bm" />
          ) : (
            <RCurve pts={[[-20, 36], [0, 50], [20, 36]]} sw={8} seed="bm2" />
          )}
        </g>
      )}
    </g>
  );
};

export const Thermometer: React.FC<P & {level?: number; color?: string}> = ({level = 0.7, color = C.red, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Thermometer')}>
    <RRect x={-34} y={-220} w={68} h={300} r={34} fill={C.white} seed="th" />
    <rect x={-16} y={-200 + 260 * (1 - level)} width={32} height={260 * level + 30} fill={color} rx={14} />
    <RCircle cx={0} cy={110} r={60} fill={color} seed="thb" />
    {[0, 1, 2, 3, 4].map((i) => (
      <line key={i} x1={14} y1={-170 + i * 50} x2={34} y2={-170 + i * 50} stroke={C.ink} strokeWidth={5} />
    ))}
  </g>
);

export const HeatWaves: React.FC<P & {color?: string; n?: number}> = ({color = C.orange, n = 3, ...p}) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p)}>
      {Array.from({length: n}).map((_, i) => {
        const t = (f / 30 + i / n) % 1;
        return (
          <path
            key={i}
            d={`M${(i - (n - 1) / 2) * 40},${-t * 120} q12,-20 0,-40 q-12,-20 0,-40`}
            fill="none"
            stroke={color}
            strokeWidth={9}
            strokeLinecap="round"
            opacity={Math.sin(t * Math.PI)}
          />
        );
      })}
    </g>
  );
};

export const Hand: React.FC<P & {fill?: string}> = ({fill = C.skin, ...p}) => (
  <g transform={T(p)}>
    <RPoly pts={[[-60, 100], [-70, -10], [-90, -60], [-70, -70], [-45, -20], [-45, -110], [-20, -115], [-15, -40], [-10, -130], [15, -128], [15, -40], [25, -115], [48, -110], [45, -30], [60, -90], [82, -84], [70, 20], [55, 100]]} fill={fill} seed="hand" amp={2} step={200} />
  </g>
);

export const Foot: React.FC<P & {fill?: string}> = ({fill = C.skin, ...p}) => (
  <g transform={T(p)}>
    <RPoly pts={[[-40, -110], [30, -110], [30, 0], [120, 20], [130, 60], [-50, 60], [-60, 20]]} fill={fill} seed="foot" amp={2} step={200} />
    {[0, 1, 2, 3].map((i) => (
      <RCircle key={i} cx={128 - i * 6} cy={24 + i * 0} r={1} fill={C.ink} sw={0} seed={'toe' + i} opacity={0} />
    ))}
  </g>
);

export const Eye: React.FC<P & {open?: boolean; dart?: boolean}> = ({open = true, dart = false, ...p}) => {
  const f = useCurrentFrame();
  const lx = dart ? (random(Math.floor(f / 6)) * 2 - 1) * 40 : Math.sin(f / 20) * 20;
  return (
    <g transform={T(p)} {...framed(p, 'Eye')}>
      <RPoly pts={[[-150, 0], [-70, -70], [70, -70], [150, 0], [70, 70], [-70, 70]]} fill={C.white} seed="eye" amp={2} step={300} />
      {open ? (
        <>
          <RCircle cx={lx} cy={0} r={52} fill={C.blue} seed="iris" />
          <circle cx={lx} cy={0} r={24} fill={C.ink} />
          <circle cx={lx + 14} cy={-14} r={9} fill={C.white} />
        </>
      ) : (
        <g>
          <ellipse cx={lx} cy={-4} rx={52} ry={50} fill={C.blue} opacity={0.35} />
          <path d="M-150,0 L-70,-70 L70,-70 L150,0 Q0,40 -150,0Z" fill={C.skin} stroke={C.ink} strokeWidth={7} strokeLinejoin="round" />
          {[-80, -30, 30, 80].map((x) => (
            <line key={x} x1={x} y1={22} x2={x * 1.15} y2={48} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
          ))}
        </g>
      )}
    </g>
  );
};

export const Ear: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Ear')}>
    <RPoly pts={[[-30, 140], [-70, 60], [-90, -40], [-50, -130], [40, -140], [90, -70], [70, 20], [20, 60], [10, 130]]} fill={C.skin} seed="ear" amp={2} step={300} />
    <RCurve pts={[[-30, 60], [-50, -30], [-10, -90], [40, -70], [30, -10], [0, 20]]} sw={7} seed="ear2" />
  </g>
);

export const Nose: React.FC<P & {sniff?: boolean}> = ({sniff, ...p}) => {
  const f = useCurrentFrame();
  const k = sniff ? 1 + Math.max(0, Math.sin(f / 4)) * 0.05 : 1;
  return (
    <g transform={T(p) + ` scale(${k})`} {...framed(p, 'Nose')}>
      <RPoly pts={[[-10, -150], [40, -150], [90, 40], [120, 90], [60, 120], [-80, 120], [-120, 90], [-80, 40]]} fill={C.skin} seed="nose" amp={2} step={300} />
      <ellipse cx={-50} cy={95} rx={22} ry={12} fill={C.ink} />
      <ellipse cx={40} cy={95} rx={22} ry={12} fill={C.ink} />
    </g>
  );
};

// ---------------------------------------------------------------- objects
export const Hourglass: React.FC<P & {fill?: number}> = ({fill = 0.5, ...p}) => {
  const top = 1 - fill;
  return (
    <g transform={T(p)} {...framed(p, 'Hourglass')}>
      <RRect x={-130} y={-200} w={260} h={34} fill={C.wood} seed="hg1" />
      <RRect x={-130} y={166} w={260} h={34} fill={C.wood} seed="hg2" />
      <path d="M-100,-166 L100,-166 L12,0 L100,166 L-100,166 L-12,0Z" fill="#e6f6ff" stroke={C.ink} strokeWidth={7} strokeLinejoin="round" />
      <path d={`M${-100 * top + 0},${-166 + 166 * (1 - top)} L${100 * top},${-166 + 166 * (1 - top)} L0,0Z`} fill={C.mustard} />
      <path d={`M-100,166 L100,166 L${100 - 88 * fill},${166 - 166 * fill} L${-100 + 88 * fill},${166 - 166 * fill}Z`} fill={C.mustard} />
      <line x1={0} y1={0} x2={0} y2={166} stroke={C.mustard} strokeWidth={5} opacity={fill < 1 ? 1 : 0} />
    </g>
  );
};

export const Gauge: React.FC<P & {value?: number; label?: string}> = ({value = 0.5, label, ...p}) => {
  const a = Math.PI + value * Math.PI;
  return (
    <g transform={T(p)} {...framed(p, 'Gauge')}>
      <path d="M-200,0 A200,200 0 0 1 200,0 Z" fill={C.paper} stroke={C.ink} strokeWidth={8} />
      <path d="M-160,0 A160,160 0 0 1 -80,-138" fill="none" stroke={C.grass} strokeWidth={30} />
      <path d="M-80,-138 A160,160 0 0 1 80,-138" fill="none" stroke={C.yellow} strokeWidth={30} />
      <path d="M80,-138 A160,160 0 0 1 160,0" fill="none" stroke={C.red} strokeWidth={30} />
      <line x1={0} y1={0} x2={Math.cos(a) * 150} y2={Math.sin(a) * 150} stroke={C.ink} strokeWidth={12} strokeLinecap="round" />
      <circle r={20} fill={C.ink} />
      {label && (
        <text x={0} y={70} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={44} fill={C.white} stroke={C.ink} strokeWidth={8} paintOrder="stroke">
          {label}
        </text>
      )}
    </g>
  );
};

export const Coffee: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Coffee')}>
    <HeatWaves y={-110} color={C.white} />
    <RCircle cx={110} cy={0} r={50} ry={56} fill="none" sw={18} seed="cup-h" />
    <RPoly pts={[[-110, -100], [110, -100], [90, 110], [-90, 110]]} fill={C.white} seed="cup" amp={2} />
    <RRect x={-80} y={-30} w={160} h={70} r={10} fill={C.red} seed="cuplabel" sw={5} />
    <ellipse cx={0} cy={-100} rx={108} ry={18} fill="#6b3f22" stroke={C.ink} strokeWidth={6} />
  </g>
);

export const Lock: React.FC<P & {color?: string}> = ({color = C.purple, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Lock')}>
    <RCurve pts={[[-70, -40], [-70, -130], [0, -170], [70, -130], [70, -40]]} sw={26} seed="shackle" />
    <RRect x={-120} y={-50} w={240} h={200} r={22} fill={color} seed="lockbody" />
    <RCircle cx={0} cy={30} r={26} fill={C.ink} seed="kh" />
    <rect x={-10} y={40} width={20} height={60} fill={C.ink} />
  </g>
);

export const Key: React.FC<P & {color?: string; label?: string}> = ({color = C.yellow, label, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Key')}>
    <RCircle cx={-140} cy={0} r={60} fill={color} seed="keyring" />
    <circle cx={-140} cy={0} r={20} fill="none" stroke={C.ink} strokeWidth={6} />
    <RPoly pts={[[-84, -16], [120, -16], [120, 16], [100, 16], [100, 50], [74, 50], [74, 16], [50, 16], [50, 40], [28, 40], [28, 16], [-84, 16]]} fill={color} seed="keyblade" amp={1.5} step={300} />
    {label && (
      <text x={-140} y={110} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={40} fill={C.white} stroke={C.ink} strokeWidth={8} paintOrder="stroke">
        {label}
      </text>
    )}
  </g>
);

export const LightSwitch: React.FC<P & {on?: boolean; label?: [string, string]}> = ({on = true, label, ...p}) => (
  <g transform={T(p)} {...framed(p, 'LightSwitch')}>
    <RRect x={-110} y={-170} w={220} h={340} r={26} fill={C.paper} seed="swplate" />
    <RRect x={-50} y={-100} w={100} h={200} r={14} fill={C.greyDark} seed="swslot" />
    <RRect x={-46} y={on ? -96 : 0} w={92} h={96} r={14} fill={on ? C.yellow : C.blue} seed={'swtog' + on} />
    {label && (
      <>
        <text x={0} y={-120} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={34} fill={C.ink}>
          {label[0]}
        </text>
        <text x={0} y={150} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={34} fill={C.ink}>
          {label[1]}
        </text>
      </>
    )}
  </g>
);

export const Bathtub: React.FC<P & {who?: CharProps}> = ({who, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Bathtub')}>
    <HeatWaves x={-120} y={-80} color={C.white} />
    <HeatWaves x={160} y={-80} color={C.white} />
    <g transform="translate(-40,-60) scale(0.7)">
      <Mascot headOnly bob={false} expr={who?.expr ?? 'happy'} look={0} {...(who?.seed ? {seed: who.seed} : {})} />
    </g>
    <RPoly pts={[[-330, -40], [330, -40], [300, 120], [-300, 120]]} fill={C.white} seed="tub" amp={2} />
    <rect x={-322} y={-36} width={644} height={30} fill="#9fd7f5" />
    <RCurve pts={[[-322, -10], [-200, -22], [-80, -6], [60, -22], [200, -6], [322, -20]]} stroke="#4aa3dc" sw={6} seed="water" />
    <RCurve pts={[[-240, 120], [-250, 160]]} sw={14} seed="tubleg1" />
    <RCurve pts={[[240, 120], [250, 160]]} sw={14} seed="tubleg2" />
  </g>
);

export const Trapdoor: React.FC<P & {open?: number}> = ({open = 0, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Trapdoor')}>
    <rect x={-220} y={-10} width={440} height={60} fill="#1a1626" />
    <g transform={`translate(-220,0) rotate(${open * 80})`}>
      <RRect x={0} y={-14} w={220} h={28} fill={C.woodDark} seed="td1" />
    </g>
    <g transform={`translate(220,0) rotate(${-open * 80})`}>
      <RRect x={-220} y={-14} w={220} h={28} fill={C.woodDark} seed="td2" />
    </g>
  </g>
);

const WAVE_TYPES = {
  awake: {amp: 26, freq: 0.16, noise: 0.9},
  alpha: {amp: 34, freq: 0.1, noise: 0.25},
  theta: {amp: 40, freq: 0.06, noise: 0.3},
  spindle: {amp: 30, freq: 0.07, noise: 0.15},
  slow: {amp: 90, freq: 0.022, noise: 0.08},
  rem: {amp: 28, freq: 0.15, noise: 0.85},
  flat: {amp: 4, freq: 0.05, noise: 0.5},
};
export type WaveType = keyof typeof WAVE_TYPES;

export const BrainWave: React.FC<P & {type?: WaveType; w?: number; color?: string; speed?: number}> = ({type = 'awake', w = 1200, color = C.ink, speed = 1, ...p}) => {
  const f = useCurrentFrame();
  const cfg = WAVE_TYPES[type];
  const pts: string[] = [];
  for (let x = 0; x <= w; x += 6) {
    const u = x + f * 6 * speed;
    let yv = Math.sin(u * cfg.freq) * cfg.amp + (random('w' + Math.floor(u / 6)) * 2 - 1) * cfg.amp * cfg.noise;
    if (type === 'spindle') {
      const burst = Math.max(0, Math.sin((u / w) * Math.PI * 2.4));
      yv = Math.sin(u * 0.05) * 18 + Math.sin(u * 0.45) * 40 * Math.pow(burst, 6);
    }
    pts.push(`${x - w / 2},${yv.toFixed(1)}`);
  }
  return (
    <g transform={T(p)}>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" />
    </g>
  );
};

// Standard textbook-style night: stage values 0=Wake,1=REM,2=N1,3=N2,4=N3 at 10-min steps (8h)
const NIGHT = [0, 2, 3, 4, 4, 3, 3, 1, 3, 3, 4, 4, 3, 2, 3, 1, 1, 3, 3, 4, 3, 3, 2, 3, 1, 1, 1, 3, 3, 3, 2, 3, 3, 1, 1, 1, 1, 3, 3, 3, 2, 3, 1, 1, 1, 1, 0, 0];
const STAGE_LABEL = ['AWAKE', 'REM', 'STAGE 1', 'STAGE 2', 'STAGE 3'];

export const Hypnogram: React.FC<P & {progress?: number; hl?: number | null; w?: number; h?: number; marks?: boolean}> = ({
  progress = 1, hl = null, w = 1300, h = 420, marks = true, ...p
}) => {
  const n = NIGHT.length;
  const sx = (i: number) => (i / (n - 1)) * w;
  const sy = (v: number) => (v / 4) * h;
  const cut = Math.max(1, Math.round(progress * (n - 1)));
  let d = `M${sx(0)},${sy(NIGHT[0])}`;
  for (let i = 1; i <= cut; i++) d += ` L${sx(i)},${sy(NIGHT[i - 1])} L${sx(i)},${sy(NIGHT[i])}`;
  const remSegs = NIGHT.map((v, i) => (v === 1 && i <= cut ? i : -1)).filter((i) => i >= 0);
  return (
    <g transform={T(p) + ` translate(${-w / 2},${-h / 2})`}>
      <RRect x={-260} y={-50} w={w + 310} h={h + 140} r={24} fill={C.paper} seed="hypbg" />
      {STAGE_LABEL.map((l, v) => (
        <g key={l}>
          <line x1={0} y1={sy(v)} x2={w} y2={sy(v)} stroke={C.grey} strokeWidth={3} strokeDasharray="10 12" />
          <text x={-24} y={sy(v) + 14} textAnchor="end" fontFamily={FONT_HAND} fontSize={38} fill={hl === v ? C.red : C.ink}>
            {l}
          </text>
        </g>
      ))}
      {hl !== null && <rect x={0} y={sy(hl) - 22} width={w} height={44} fill={C.yellow} opacity={0.45} rx={10} />}
      {remSegs.map((i) => (
        <rect key={i} x={sx(i)} y={sy(1) - 10} width={w / (n - 1)} height={20} fill={C.red} opacity={0.8} />
      ))}
      <path d={d} fill="none" stroke={C.blue} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
      {marks &&
        [0, 1.5, 3, 4.5, 6, 7.5].map((hr) => (
          <text key={hr} x={(hr / 8) * w} y={h + 62} textAnchor="middle" fontFamily={FONT_HAND} fontSize={34} fill={C.greyDark}>
            {hr === 0 ? 'lights out' : `${hr}h`}
          </text>
        ))}
    </g>
  );
};

export const Speaker: React.FC<P & {waves?: boolean; color?: string}> = ({waves = true, color = C.greyDark, ...p}) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p)} {...framed(p, 'Speaker')}>
      <RPoly pts={[[-80, -40], [-20, -40], [50, -110], [50, 110], [-20, 40], [-80, 40]]} fill={color} seed="spk" />
      {waves &&
        [0, 1, 2].map((i) => {
          const t = (f / 24 + i / 3) % 1;
          const r = 80 + t * 120;
          return <path key={i} d={`M${r * 0.5 + 40},${-r * 0.8} Q${r + 60},0 ${r * 0.5 + 40},${r * 0.8}`} fill="none" stroke={C.ink} strokeWidth={9} strokeLinecap="round" opacity={1 - t} />;
        })}
    </g>
  );
};

export const SmokeAlarm: React.FC<P & {beeping?: boolean}> = ({beeping = true, ...p}) => {
  const f = useCurrentFrame();
  const on = beeping && f % 16 < 8;
  return (
    <g transform={T(p)} {...framed(p, 'SmokeAlarm')}>
      <RCircle cx={0} cy={0} r={140} ry={46} fill={C.white} seed="sa" />
      <RRect x={-150} y={-70} w={300} h={40} fill={C.paper} seed="sa2" />
      <RCircle cx={0} cy={8} r={18} fill={on ? C.red : '#7a1a1a'} sw={5} seed="led" />
      {[-90, -55, 55, 90].map((x) => (
        <line key={x} x1={x} y1={-4} x2={x} y2={20} stroke={C.ink} strokeWidth={5} strokeLinecap="round" />
      ))}
      {on && (
        <g stroke={C.red} strokeWidth={8} strokeLinecap="round">
          <line x1={-170} y1={50} x2={-220} y2={90} />
          <line x1={0} y1={70} x2={0} y2={130} />
          <line x1={170} y1={50} x2={220} y2={90} />
        </g>
      )}
    </g>
  );
};

export const Smoke: React.FC<P & {color?: string}> = ({color = '#8d8a94', ...p}) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p)}>
      {Array.from({length: 7}).map((_, i) => {
        const t = (f / 50 + i / 7) % 1;
        return <circle key={i} cx={Math.sin(t * 6 + i) * 40} cy={-t * 300} r={30 + t * 50} fill={color} opacity={0.55 * (1 - t)} stroke={C.ink} strokeWidth={4} />;
      })}
    </g>
  );
};

export const Leaf: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Leaf')}>
    <RPoly pts={[[0, 120], [-80, 20], [-60, -80], [0, -130], [60, -80], [80, 20]]} fill={C.grass} seed="leaf" amp={2} step={300} />
    <RCurve pts={[[0, 120], [0, -110]]} sw={6} seed="leafv" />
    <RCurve pts={[[0, 0], [-40, -40]]} sw={5} seed="leafv2" />
    <RCurve pts={[[0, 40], [40, 0]]} sw={5} seed="leafv3" />
  </g>
);

export const Bottle: React.FC<P & {color?: string; label?: string}> = ({color = '#9bd16a', label, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Bottle')}>
    <RRect x={-30} y={-170} w={60} h={70} fill={C.greyDark} seed="bcap" />
    <RPoly pts={[[-30, -100], [30, -100], [90, -30], [90, 140], [-90, 140], [-90, -30]]} fill={color} seed="bottle" amp={2} />
    <RRect x={-70} y={0} w={140} h={90} fill={C.paper} seed="blabel" sw={5} />
    {label && (
      <text x={0} y={58} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={30} fill={C.ink}>
        {label}
      </text>
    )}
  </g>
);

export const Book: React.FC<P & {color?: string}> = ({color = C.blue, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Book')}>
    <RPoly pts={[[-160, -100], [0, -80], [160, -100], [160, 100], [0, 120], [-160, 100]]} fill={color} seed="book" />
    <RPoly pts={[[-140, -86], [0, -66], [140, -86], [140, 86], [0, 104], [-140, 86]]} fill={C.white} seed="bookp" sw={5} />
    <RCurve pts={[[0, -66], [0, 104]]} sw={6} seed="spine" />
    {[-40, -10, 20, 50].map((y) => (
      <g key={y}>
        <line x1={-120} y1={y} x2={-24} y2={y + 6} stroke={C.grey} strokeWidth={6} />
        <line x1={24} y1={y + 6} x2={120} y2={y} stroke={C.grey} strokeWidth={6} />
      </g>
    ))}
  </g>
);

export const Wrench: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Wrench')}>
    <RPoly pts={[[-20, -100], [20, -100], [20, 120], [-20, 120]]} fill={C.grey} seed="wr1" />
    <RPoly pts={[[-60, -170], [-20, -120], [20, -120], [60, -170], [50, -110], [20, -90], [-20, -90], [-50, -110]]} fill={C.grey} seed="wr2" amp={1.5} />
  </g>
);

export const Molecule: React.FC<P & {color?: string; label?: string}> = ({color = C.purple, label, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Molecule')}>
    <line x1={-60} y1={30} x2={0} y2={-20} stroke={C.ink} strokeWidth={10} />
    <line x1={0} y1={-20} x2={70} y2={20} stroke={C.ink} strokeWidth={10} />
    <line x1={0} y1={-20} x2={10} y2={-90} stroke={C.ink} strokeWidth={10} />
    <RCircle cx={-60} cy={30} r={34} fill={color} seed="m1" />
    <RCircle cx={70} cy={20} r={30} fill={C.white} seed="m2" />
    <RCircle cx={10} cy={-90} r={26} fill={C.white} seed="m3" />
    <RCircle cx={0} cy={-20} r={44} fill={color} seed="m4" />
    {label && (
      <text x={0} y={120} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={40} fill={C.white} stroke={C.ink} strokeWidth={8} paintOrder="stroke">
        {label}
      </text>
    )}
  </g>
);

export const Washer: React.FC<P & {inside?: React.ReactNode}> = ({inside, ...p}) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p)} {...framed(p, 'Washer')}>
      <RRect x={-200} y={-240} w={400} h={460} r={30} fill={C.white} seed="wash" />
      <line x1={-200} y1={-160} x2={200} y2={-160} stroke={C.ink} strokeWidth={6} />
      <RCircle cx={130} cy={-200} r={20} fill={C.red} sw={5} seed="knob" />
      <RCircle cx={0} cy={30} r={150} fill="#a9dcf7" seed="door" />
      <g transform={`translate(0,30) rotate(${f * 6})`}>{inside}</g>
      <RCircle cx={0} cy={30} r={150} fill="none" sw={14} seed="door2" />
    </g>
  );
};

export const Phone: React.FC<P & {children?: React.ReactNode}> = ({children, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Phone')}>
    <RRect x={-130} y={-240} w={260} h={480} r={36} fill={C.ink} seed="ph" />
    <rect x={-110} y={-200} width={220} height={400} rx={14} fill={C.paper} />
    {children}
  </g>
);

export const Dolphin: React.FC<P> = (p) => {
  const f = useCurrentFrame();
  return (
    <g transform={T(p) + ` rotate(${Math.sin(f / 15) * 5})`} {...framed(p, 'Dolphin')}>
      {/* tail flukes */}
      <RPoly pts={[[-230, 10], [-300, -40], [-270, 10], [-300, 60]]} fill="#9cc3ea" seed="fluke" />
      {/* body with rounded melon and short beak */}
      <RPoly
        pts={[[-240, 10], [-120, -40], [20, -66], [110, -70], [160, -50], [185, -15], [250, 0], [255, 16], [180, 30], [90, 52], [-60, 50], [-200, 30]]}
        fill="#9cc3ea"
        seed="dol"
        amp={2}
        step={300}
      />
      {/* pale belly */}
      <path d="M-150,36 Q20,70 170,28 Q40,40 -150,36Z" fill="#e6f2fb" />
      {/* curved dorsal fin, swept back */}
      <RPoly pts={[[-10, -62], [-70, -130], [-60, -60]]} fill="#9cc3ea" seed="fin" />
      {/* flipper */}
      <RPoly pts={[[40, 40], [0, 90], [70, 44]]} fill="#86b3df" seed="flip" sw={5} />
      {/* one eye open (half the brain awake), smile, blowhole */}
      <circle cx={150} cy={-14} r={10} fill={C.ink} />
      <circle cx={153} cy={-17} r={3} fill={C.white} />
      <RCurve pts={[[190, 14], [220, 18], [250, 10]]} sw={5} seed="smile" />
      <ellipse cx={90} cy={-70} rx={10} ry={4} fill={C.ink} />
    </g>
  );
};

export const Bird: React.FC<P & {oneEye?: boolean}> = ({oneEye = true, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Bird')}>
    <RCircle cx={0} cy={0} r={80} ry={70} fill={C.teal} seed="bird" />
    <RCircle cx={50} cy={-60} r={44} fill={C.teal} seed="birdh" />
    <RPoly pts={[[88, -66], [130, -54], [88, -44]]} fill={C.orange} seed="beak" sw={5} />
    {oneEye ? <circle cx={66} cy={-70} r={8} fill={C.ink} /> : <RCurve pts={[[56, -70], [74, -66]]} sw={5} seed="be" />}
    <RCurve pts={[[-40, 60], [-40, 100]]} sw={7} seed="bl1" />
    <RCurve pts={[[10, 66], [10, 100]]} sw={7} seed="bl2" />
  </g>
);

export const Tree: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Tree')}>
    <RPoly pts={[[-40, 0], [40, 0], [30, -320], [-30, -320]]} fill={C.woodDark} seed="trunk" />
    <RPoly pts={[[20, -200], [180, -260], [190, -240], [30, -170]]} fill={C.woodDark} seed="branch" />
    <RCircle cx={0} cy={-400} r={180} ry={140} fill={C.grassDark} seed="crown" />
    <RCircle cx={-120} cy={-330} r={100} fill={C.grass} seed="crown2" />
    <RCircle cx={120} cy={-340} r={100} fill={C.grass} seed="crown3" />
  </g>
);

export const Machine: React.FC<P & {wild?: boolean}> = ({wild = false, ...p}) => {
  const f = useCurrentFrame();
  const pts: string[] = [];
  for (let i = 0; i <= 60; i++) {
    const u = i + f * 1.5;
    const a = wild ? (random('mw' + Math.floor(u)) * 2 - 1) * 60 : Math.sin(u / 4) * 10;
    pts.push(`${-200 + i * 7},${a}`);
  }
  return (
    <g transform={T(p)} {...framed(p, 'Machine')}>
      <RRect x={-260} y={-180} w={520} h={340} r={20} fill="#c9b49a" seed="mach" />
      <RRect x={-220} y={-130} w={440} h={200} fill={C.white} seed="paper" sw={5} />
      <polyline points={pts.join(' ')} fill="none" stroke={C.red} strokeWidth={6} transform="translate(0,-30)" />
      {[-150, -50, 50, 150].map((x, i) => (
        <RCircle key={x} cx={x} cy={115} r={18} fill={[C.red, C.yellow, C.grass, C.blue][i]} sw={5} seed={'knb' + x} />
      ))}
    </g>
  );
};

export const Journal: React.FC<P & {year?: string; title?: string}> = ({year = '1953', title = 'SCIENCE', ...p}) => (
  <g transform={T(p)} {...framed(p, 'Journal')}>
    <RRect x={-200} y={-260} w={400} h={520} fill={C.paper} seed="jr" />
    <text x={0} y={-180} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={70} fill={C.red}>
      {title}
    </text>
    <line x1={-160} y1={-150} x2={160} y2={-150} stroke={C.ink} strokeWidth={5} />
    <text x={0} y={-90} textAnchor="middle" fontFamily={FONT_HAND} fontSize={44} fill={C.ink}>
      {year}
    </text>
    {[-30, 10, 50, 90, 130, 170, 210].map((y, i) => (
      <line key={y} x1={-160} y1={y} x2={i % 3 === 2 ? 60 : 160} y2={y} stroke={C.grey} strokeWidth={8} strokeLinecap="round" />
    ))}
  </g>
);

export const Shield: React.FC<P & {color?: string}> = ({color = C.teal, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Shield')}>
    <RPoly pts={[[0, -160], [140, -110], [130, 40], [0, 170], [-130, 40], [-140, -110]]} fill={color} seed="shield" />
    <RCurve pts={[[-50, 0], [-10, 40], [60, -50]]} sw={18} stroke={C.white} seed="shchk" amp={1} />
  </g>
);

export const Shadow: React.FC<P> = (p) => {
  const f = useCurrentFrame();
  const o = 0.75 + 0.2 * Math.sin(f / 8);
  return (
    <g transform={T(p)} opacity={o}>
      <ellipse cx={0} cy={-330} rx={80} ry={90} fill="#14111f" />
      <path d="M-110,0 C-130,-150 -110,-250 0,-250 C110,-250 130,-150 110,0Z" fill="#14111f" />
      <ellipse cx={-28} cy={-340} rx={14} ry={9} fill={C.red} />
      <ellipse cx={28} cy={-340} rx={14} ry={9} fill={C.red} />
    </g>
  );
};

export const Gremlin: React.FC<P> = (p) => {
  // the bob is an idle loop: frozen in an isolate render (inkframe/motion)
  const f = idleFrame(useCurrentFrame());
  return (
    <g transform={T(p) + ` translate(0,${Math.sin(f / 7) * 6})`} {...framed(p, 'Gremlin')}>
      <RPoly pts={[[-70, -60], [-110, -150], [-40, -95]]} fill={C.purple} seed="horn1" />
      <RPoly pts={[[70, -60], [110, -150], [40, -95]]} fill={C.purple} seed="horn2" />
      <RCircle cx={0} cy={0} r={100} ry={90} fill={C.purple} seed="grem" />
      <RCircle cx={-34} cy={-20} r={22} fill={C.yellow} sw={5} seed="ge1" />
      <RCircle cx={34} cy={-20} r={22} fill={C.yellow} sw={5} seed="ge2" />
      <circle cx={-34} cy={-18} r={8} fill={C.ink} />
      <circle cx={34} cy={-18} r={8} fill={C.ink} />
      <RPoly pts={[[-40, 30], [40, 30], [0, 60]]} fill={C.white} seed="gm" sw={5} />
    </g>
  );
};

export const Funnel: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Funnel')}>
    <RPoly pts={[[-220, -150], [220, -150], [40, 40], [40, 160], [-40, 160], [-40, 40]]} fill={C.paper} seed="funnel" />
    <ellipse cx={0} cy={-150} rx={220} ry={30} fill={C.grey} stroke={C.ink} strokeWidth={7} />
  </g>
);

export const Gears: React.FC<P & {color?: string}> = ({color = C.grey, ...p}) => {
  const f = useCurrentFrame();
  const gear = (r: number, teeth: number, rot: number, fill: string, seed: string) => (
    <g transform={`rotate(${rot})`}>
      {Array.from({length: teeth}).map((_, i) => (
        <rect key={i} x={-14} y={-r - 26} width={28} height={36} fill={fill} stroke={C.ink} strokeWidth={6} transform={`rotate(${(i / teeth) * 360})`} />
      ))}
      <RCircle cx={0} cy={0} r={r} fill={fill} seed={seed} />
      <RCircle cx={0} cy={0} r={r * 0.3} fill={C.paper} seed={seed + 'c'} />
    </g>
  );
  return (
    <g transform={T(p)} {...framed(p, 'Gears')}>
      <g transform="translate(-90,0)">{gear(100, 10, f * 2, color, 'g1')}</g>
      <g transform="translate(95,-70)">{gear(66, 8, -f * 3 + 12, C.mustard, 'g2')}</g>
    </g>
  );
};

export const Flag: React.FC<P & {colors: string[]; cross?: boolean}> = ({colors, cross, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Flag')}>
    <RCurve pts={[[-90, -80], [-90, 200]]} sw={12} seed="pole" />
    {cross ? (
      <g>
        <RRect x={-90} y={-80} w={180} h={130} fill={C.red} seed="chf" />
        <rect x={-16} y={-60} width={32} height={90} fill={C.white} />
        <rect x={-46} y={-31} width={92} height={32} fill={C.white} />
      </g>
    ) : (
      <g>
        {colors.map((c, i) => (
          <rect key={i} x={-90 + (i * 180) / colors.length} y={-80} width={180 / colors.length} height={130} fill={c} />
        ))}
        <RRect x={-90} y={-80} w={180} h={130} fill="none" seed="flagb" />
      </g>
    )}
  </g>
);

export const Suitcase: React.FC<P> = (p) => (
  <g transform={T(p)} {...framed(p, 'Suitcase')}>
    <RRect x={-50} y={-160} w={100} h={60} r={20} fill="none" sw={14} seed="sch" />
    <RRect x={-140} y={-120} w={280} h={220} r={22} fill={C.orange} seed="sc" />
    <line x1={-60} y1={-110} x2={-60} y2={90} stroke={C.ink} strokeWidth={6} />
    <line x1={60} y1={-110} x2={60} y2={90} stroke={C.ink} strokeWidth={6} />
  </g>
);

export const Bars: React.FC<P & {vals: number[]; labels: string[]; colors?: string[]; progress?: number; w?: number; h?: number}> = ({
  vals, labels, colors, progress = 1, w = 900, h = 380, ...p
}) => {
  const n = vals.length;
  const bw = (w / n) * 0.6;
  return (
    <g transform={T(p)}>
      <RCurve pts={[[-w / 2 - 20, 0], [w / 2 + 20, 0]]} sw={8} seed="axis" />
      {vals.map((v, i) => {
        const cx = -w / 2 + (w / n) * (i + 0.5);
        const bh = Math.max(4, v * h * progress);
        return (
          <g key={i}>
            <RRect x={cx - bw / 2} y={-bh} w={bw} h={bh} fill={colors?.[i] ?? C.blue} seed={'bar' + i} />
            <text x={cx} y={54} textAnchor="middle" fontFamily={FONT_HAND} fontSize={38} fill={C.ink}>
              {labels[i]}
            </text>
          </g>
        );
      })}
    </g>
  );
};

/** Row of tiny people heads, the first `hl` highlighted. */
export const People: React.FC<P & {n: number; hl?: number; color?: string; asleep?: boolean; spacing?: number}> = ({n, hl = 0, color = C.yellow, asleep = false, spacing = 150, ...p}) => (
  <g transform={T(p)}>
    {Array.from({length: n}).map((_, i) => (
      <g key={i} transform={`translate(${(i - (n - 1) / 2) * spacing},0) scale(0.6)`}>
        <RRect x={-70} y={60} w={140} h={120} r={40} fill={i < hl ? color : C.grey} seed={'pb' + i} />
        <Head expr={asleep ? 'asleep' : i < hl ? 'surprised' : 'neutral'} hair={(['short', 'bun', 'curly', 'kid', 'long', 'bald'] as const)[i % 6]} hairColor={['#5b3a29', '#2b2b2b', '#c46a2b', '#8a5a2b', '#e0b04a', '#000'][i % 6]} skin={C.skin} seed={'pp' + i} look={0} />
      </g>
    ))}
  </g>
);

export const Calendar: React.FC<P & {label: string; color?: string}> = ({label, color = C.red, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Calendar')}>
    <RRect x={-140} y={-140} w={280} h={280} r={24} fill={C.white} seed="cal" />
    <RRect x={-140} y={-140} w={280} h={80} r={20} fill={color} seed="calh" />
    <text x={0} y={60} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={label.length > 3 ? 60 : 100} fill={C.ink}>
      {label}
    </text>
  </g>
);

export const Cot: React.FC<P & {sleeper?: CharProps}> = ({sleeper, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Cot')}>
    <g data-anchor="cot">
      <RRect x={-300} y={-10} w={600} h={40} fill="#7d8a5a" seed="cot" />
    </g>
    <RCurve pts={[[-260, 30], [-290, 110]]} sw={12} seed="cl1" />
    <RCurve pts={[[260, 30], [290, 110]]} sw={12} seed="cl2" />
    {/* the head rests on the cot top (y -10), a little give: restY, never placed by eye */}
    <g transform={`translate(-190,${restY(-10, 96 * 0.55, 6)}) rotate(-80) scale(0.55)`} data-contact="head" data-contact-to="cot" data-contact-id="cot-sleeper">
      <Head expr={sleeper?.expr ?? 'asleep'} hair="kid" hairColor="#8a5a2b" skin={C.skin} seed="kidcot" look={0} />
    </g>
    <RPoly pts={[[-130, -60], [280, -50], [280, 0], [-130, 0]]} fill={C.red} seed="kidblanket" />
  </g>
);

/** Tiny cartoon EEG wires on a head (drawn above a Head at same origin). */
export const Electrodes: React.FC<P & {n?: number}> = ({n = 14, ...p}) => (
  <g transform={T(p)}>
    {Array.from({length: n}).map((_, i) => {
      const a = Math.PI + (i / (n - 1)) * Math.PI;
      const x = Math.cos(a) * 88;
      const y = Math.sin(a) * 88;
      return (
        <g key={i}>
          <circle cx={x} cy={y} r={11} fill={[C.red, C.blue, C.yellow, C.teal][i % 4]} stroke={C.ink} strokeWidth={4} />
        </g>
      );
    })}
  </g>
);

export const Ape: React.FC<P & {expr?: 'scared' | 'asleep'}> = ({expr = 'asleep', ...p}) => (
  <g transform={T(p)} {...framed(p, 'Ape')}>
    <RCircle cx={0} cy={60} r={80} ry={70} fill="#8a5a3b" seed="apeb" />
    <RCircle cx={0} cy={-60} r={78} fill="#8a5a3b" seed="apeh" />
    <RCircle cx={0} cy={-45} r={54} ry={46} fill="#e8c4a0" seed="apef" />
    {expr === 'asleep' ? (
      <>
        <RCurve pts={[[-34, -60], [-20, -52], [-6, -60]]} sw={6} seed="ae1" />
        <RCurve pts={[[6, -60], [20, -52], [34, -60]]} sw={6} seed="ae2" />
      </>
    ) : (
      <>
        <circle cx={-20} cy={-60} r={10} fill={C.ink} />
        <circle cx={20} cy={-60} r={10} fill={C.ink} />
        <RCircle cx={0} cy={-20} r={12} fill={C.ink} sw={3} seed="am" />
      </>
    )}
  </g>
);

export const Ocean: React.FC<P & {w?: number}> = ({w = 2000, ...p}) => {
  const f = useCurrentFrame();
  let d = `M${-w / 2},0`;
  for (let x = -w / 2; x <= w / 2; x += 20) d += ` L${x},${Math.sin(x / 120 + f / 15) * 30}`;
  d += ` L${w / 2},600 L${-w / 2},600Z`;
  return (
    <g transform={T(p)}>
      <path d={d} fill="#3e86c9" stroke={C.ink} strokeWidth={8} />
    </g>
  );
};

// ---------------------------------------------------------------- animals and timers
/** Sitting dog, front view. Feet at y=0, about 340 tall at s=1. `yawn` 0..1 opens the mouth. */
export const Dog: React.FC<P & {yawn?: number; expr?: 'happy' | 'unimpressed' | 'sleepy'; wag?: boolean; color?: string; ear?: string}> = ({
  yawn = 0, expr = 'happy', wag = true, color = C.wood, ear = C.woodDark, ...p
}) => {
  const f = useCurrentFrame();
  const tw = wag ? Math.sin(f / 4) * 14 : 0;
  const o = Math.max(0, Math.min(1, yawn));
  const squeeze = o > 0.35;
  return (
    <g transform={T(p)} {...framed(p, 'Dog')}>
      <RCurve pts={[[70, -50], [130, -80 + tw * 0.5], [165 + tw, -140]]} sw={26} stroke={C.ink} seed="dogtailo" amp={1} />
      <RCurve pts={[[70, -50], [130, -80 + tw * 0.5], [165 + tw, -140]]} sw={14} stroke={color} seed="dogtail" amp={1} />
      <RCircle cx={0} cy={-115} r={92} ry={112} fill={color} seed="dogbody" />
      <RCircle cx={0} cy={-95} r={52} ry={70} fill={C.cream} sw={5} seed="dogbelly" />
      {[-42, 42].map((x, i) => (
        <g key={i}>
          <RRect x={x - 20} y={-90} w={40} h={86} r={16} fill={color} sw={6} seed={'dogleg' + i} />
          <RCircle cx={x} cy={-6} r={28} ry={16} fill={C.cream} sw={5} seed={'dogpaw' + i} />
        </g>
      ))}
      <g transform={`translate(0,${-262 - o * 6})`}>
        <RPoly pts={[[-62, -50], [-112, -20], [-104, 60], [-70, 40]]} fill={ear} seed="dogearl" amp={1.5} />
        <RPoly pts={[[62, -50], [112, -20], [104, 60], [70, 40]]} fill={ear} seed="dogearr" amp={1.5} />
        <RCircle cx={0} cy={0} r={80} ry={74} fill={color} seed="doghead" />
        {[-30, 30].map((x, i) =>
          squeeze ? (
            <RCurve key={i} pts={[[x - 16, -16], [x, -10], [x + 16, -16]]} sw={6} seed={'dogeye' + i} />
          ) : (
            <g key={i}>
              <circle cx={x} cy={-14} r={expr === 'sleepy' ? 8 : 11} fill={C.ink} />
              <circle cx={x + 3} cy={-18} r={3.5} fill={C.white} />
              {(expr === 'unimpressed' || expr === 'sleepy') && <rect x={x - 16} y={-30} width={32} height={expr === 'sleepy' ? 16 : 13} fill={color} />}
              {(expr === 'unimpressed' || expr === 'sleepy') && <line x1={x - 16} y1={expr === 'sleepy' ? -14 : -17} x2={x + 16} y2={expr === 'sleepy' ? -14 : -17} stroke={C.ink} strokeWidth={5} strokeLinecap="round" />}
            </g>
          ),
        )}
        <RCircle cx={0} cy={30 + o * 10} r={44} ry={32 + o * 16} fill={C.cream} sw={6} seed="dogsnout" />
        <RCircle cx={0} cy={12} r={15} ry={11} fill={C.ink} sw={3} seed="dognose" />
        {o > 0.05 ? (
          <g>
            <RCircle cx={0} cy={44 + o * 12} r={10 + o * 18} ry={4 + o * 22} fill={C.ink} sw={4} seed="dogmouth" amp={0.015} />
            {o > 0.3 && <ellipse cx={0} cy={56 + o * 22} rx={8 + o * 8} ry={4 + o * 6} fill={C.red} />}
          </g>
        ) : (
          <RCurve pts={[[-18, 36], [-8, 44], [0, 36], [8, 44], [18, 36]]} sw={5} seed="dogsmile" />
        )}
      </g>
    </g>
  );
};

/** Stopwatch. `sec` is the time shown by the hand (one turn = `max` seconds); `label` replaces the digital readout. */
export const Stopwatch: React.FC<P & {sec?: number; max?: number; label?: string; color?: string}> = ({sec = 0, max = 10, label, color = C.teal, ...p}) => {
  const a = ((sec % max) / max) * Math.PI * 2;
  return (
    <g transform={T(p)} {...framed(p, 'Stopwatch')}>
      <RRect x={-26} y={-168} w={52} h={34} r={8} fill={color} seed="swbtn" />
      <RRect x={-12} y={-140} w={24} h={26} r={4} fill={C.grey} sw={5} seed="swneck" />
      <RCircle cx={0} cy={0} r={124} fill={color} seed="swcase" />
      <RCircle cx={0} cy={0} r={100} fill={C.paper} seed="swface" />
      {Array.from({length: max}).map((_, i) => {
        const b = (i / max) * Math.PI * 2;
        return <line key={i} x1={Math.sin(b) * 78} y1={-Math.cos(b) * 78} x2={Math.sin(b) * 92} y2={-Math.cos(b) * 92} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />;
      })}
      <line x1={0} y1={0} x2={Math.sin(a) * 82} y2={-Math.cos(a) * 82} stroke={C.red} strokeWidth={8} strokeLinecap="round" />
      <circle r={10} fill={C.ink} />
      <text x={0} y={52} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={34} fill={C.ink}>
        {label ?? sec.toFixed(1) + 's'}
      </text>
    </g>
  );
};


// ---------------------------------------------------------------- investigation
export type BoardCard = {x: number; y: number; text: string | string[]; w?: number; fill?: string; rot?: number; d?: number; check?: number; size?: number};
/**
 * Evidence board: a cork board with pinned cards and red string between them.
 * Cards pop in at their own delay `d` (frames); `strings` are [from, to, delay] card indices,
 * drawn progressively; `check` (frames) pops a green tick on a card. Board-local coordinates,
 * origin at the board center.
 */
export const CorkBoard: React.FC<P & {w?: number; h?: number; cards?: BoardCard[]; strings?: [number, number, number][]}> = ({
  w = 1100, h = 640, cards = [], strings = [], ...p
}) => {
  const f = useCurrentFrame();
  const pop = (d = 0) => {
    const t = f - d;
    if (t <= 0) return 0;
    return Math.min(1.08, 1 - Math.exp(-t / 4) * Math.cos(t / 3.2));
  };
  return (
    <g transform={T(p)} {...framed(p, 'CorkBoard')}>
      <RRect x={-w / 2 - 26} y={-h / 2 - 26} w={w + 52} h={h + 52} r={10} fill={C.woodDark} seed="cbframe" />
      <RRect x={-w / 2} y={-h / 2} w={w} h={h} r={6} fill="#d9a066" seed="cbcork" sw={5} />
      {Array.from({length: 40}).map((_, i) => (
        <circle key={i} cx={-w / 2 + 30 + random('cbx' + i) * (w - 60)} cy={-h / 2 + 30 + random('cby' + i) * (h - 60)} r={3 + random('cbr' + i) * 3} fill="#b9814d" />
      ))}
      {strings.map(([a, b, d], i) => {
        const A = cards[a];
        const B = cards[b];
        if (!A || !B) return null;
        const t = Math.max(0, Math.min(1, (f - d) / 14));
        if (t <= 0) return null;
        const ax = A.x, ay = A.y - 40, bx = ax + (B.x - ax) * t, by = ay + (B.y - 40 - ay) * t;
        const sag = 30 * t;
        return <path key={i} d={`M${ax},${ay} Q${(ax + bx) / 2},${(ay + by) / 2 + sag} ${bx},${by}`} stroke={C.red} strokeWidth={6} fill="none" strokeLinecap="round" />;
      })}
      {cards.map((c, i) => {
        const k = pop(c.d ?? 0);
        if (k <= 0.001) return null;
        const lines = Array.isArray(c.text) ? c.text : [c.text];
        const size = c.size ?? 44;
        const cw = c.w ?? 300;
        const ch = lines.length * size * 1.1 + size * 1.2;
        const ck = c.check !== undefined ? pop(c.check) : 0;
        return (
          <g key={i} transform={`translate(${c.x},${c.y}) rotate(${c.rot ?? (i % 2 ? 3 : -3)}) scale(${k})`}>
            <RRect x={-cw / 2} y={-ch / 2} w={cw} h={ch} r={6} fill={c.fill ?? C.paper} sw={5} seed={'cbc' + i} />
            {lines.map((l, j) => (
              <text key={j} x={0} y={-ch / 2 + size * 0.6 + (j + 1) * size * 1.1 - size * 0.3} textAnchor="middle" fontFamily={FONT_HAND} fontSize={size} fill={C.ink}>
                {l}
              </text>
            ))}
            <circle cx={0} cy={-ch / 2 + 8} r={13} fill={C.red} stroke={C.ink} strokeWidth={4} />
            {ck > 0.001 && (
              <g transform={`translate(${cw / 2 - 10},${ch / 2 - 10}) scale(${ck})`}>
                <RCircle cx={0} cy={0} r={36} fill={C.grass} sw={5} seed={'cbk' + i} />
                <path d="M-16,0 L-4,13 L18,-12" stroke={C.white} strokeWidth={9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
};

/** Magnifying glass: wooden handle, ink rim, faint glass. Put something behind it to "inspect" it. */
export const Magnifier: React.FC<P & {r?: number; handle?: number}> = ({r = 90, handle = 1, ...p}) => (
  <g transform={T(p)} {...framed(p, 'Magnifier')}>
    <g transform="rotate(40)">
      <RRect x={-16} y={r - 4} w={32} h={130 * handle} r={14} fill={C.wood} seed="mghandle" />
      <RRect x={-22} y={r - 14} w={44} h={26} r={6} fill={C.greyDark} sw={5} seed="mgcollar" />
    </g>
    <circle r={r} fill="#d8f0fa" opacity={0.4} />
    <RCircle cx={0} cy={0} r={r} fill="none" seed="mgglass" sw={12} amp={0.015} />
    <RCurve pts={[[-r * 0.55, -r * 0.2], [-r * 0.45, -r * 0.5], [-r * 0.2, -r * 0.62]]} stroke={C.white} sw={10} seed="mgshine" />
  </g>
);

export {Character};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
export const useFrameT = (a: number, b: number) => {
  const f = useCurrentFrame();
  return interpolate(f, [a, b], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
};

// ---------------------------------------------------------------- exercise bike
/** A frame tube: ink outline with a grey core, like the character limbs. */
const Tube: React.FC<{pts: V[]; seed: string; w?: number; fill?: string}> = ({pts, seed, w = 12, fill = C.grey}) => (
  <>
    <RCurve pts={pts} sw={w + 12} seed={seed + 'o'} amp={1} />
    <RCurve pts={pts} sw={w} stroke={fill} seed={seed + 'i'} amp={1} />
  </>
);

/**
 * Stationary exercise bike, side view, facing right, floor at y=0. With `rider` the
 * character sits on the seat, holds the handlebar grips and pedals: the feet ride the
 * pedals through every turn of the cranks (contact rule, see src/draw/contact.ts, which
 * also defines the geometry QA checks). `rpm` sets the cadence; 0 stops the pedals.
 * Rider props `x`, `y`, `s`, `legs`, `arms`, `bob`, `feet`, `hands` are set by the bike.
 * `rider={{mascot: true}}` puts the theme's mascot on the bike.
 */
export const ExerciseBike: React.FC<P & {rider?: (CharProps & {mascot?: boolean}) | null; rpm?: number; seatColor?: string; flywheelColor?: string}> = ({
  rider, rpm = 60, seatColor = C.ink, flywheelColor = C.red, ...p
}) => {
  const f = useCurrentFrame();
  const a = (f / 30) * (rpm / 60) * Math.PI * 2;
  const [cx, cy] = BIKE.crank;
  const [fx, fy] = BIKE.flywheel;
  const pedals = bikePedals(a);
  const [rx, ry] = bikeRider();
  const t = bikeTargets(a);
  const crankArm = (i: 0 | 1) => (
    <g key={'crank' + i}>
      <line x1={cx} y1={cy} x2={pedals[i][0]} y2={pedals[i][1]} stroke={C.ink} strokeWidth={11} strokeLinecap="round" />
      <RRect x={pedals[i][0] - 19} y={pedals[i][1] - BIKE.pedalH / 2} w={38} h={BIKE.pedalH} r={4} fill={C.greyDark} sw={4} amp={0.8} seed={'bkpedal' + i} />
    </g>
  );
  return (
    <g transform={T(p)} {...framed(p, 'ExerciseBike')}>
      {/* floor stabilizers */}
      <RRect x={-175} y={-16} w={135} h={24} r={12} fill={C.greyDark} seed="bkfootr" />
      <RRect x={70} y={-16} w={140} h={24} r={12} fill={C.greyDark} seed="bkfootf" />
      {/* frame: rear leg up to the seat post, bottom bracket, front column */}
      <Tube pts={[[-112, -10], [-32, -150]]} seed="bkrear" />
      <Tube pts={[[-32, -150], [-30, -192]]} seed="bkpost" w={10} />
      <Tube pts={[[-32, -150], [cx, cy], [fx - 34, fy - 18]]} seed="bkmain" />
      <Tube pts={[[150, -10], [fx, fy], [110, -270]]} seed="bkcol" />
      {/* flywheel on the front column, driven by a belt from the crank */}
      <RCircle cx={fx} cy={fy} r={BIKE.flywheelR} fill={flywheelColor} seed="bkwheel" />
      <RCircle cx={fx} cy={fy} r={BIKE.flywheelR * 0.62} fill="none" sw={4} seed="bkwheel2" />
      {[0, 1, 2].map((i) => {
        const sa = a * 2.6 + (i * Math.PI * 2) / 3;
        return <line key={i} x1={fx} y1={fy} x2={fx + Math.cos(sa) * BIKE.flywheelR * 0.62} y2={fy + Math.sin(sa) * BIKE.flywheelR * 0.62} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />;
      })}
      <RCircle cx={fx} cy={fy} r={14} fill={C.grey} sw={5} seed="bkhub" />
      <line x1={cx} y1={cy - 24} x2={fx} y2={fy - 14} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
      <line x1={cx} y1={cy + 24} x2={fx} y2={fy + 14} stroke={C.ink} strokeWidth={6} strokeLinecap="round" />
      {/* handlebars and console */}
      <Tube pts={[[110, -270], [98, -286], [76, -293]]} seed="bkbar" w={10} />
      <RCurve pts={[[62, -298], [88, -281]]} sw={18} seed="bkgrip" amp={0.5} />
      <RRect x={116} y={-314} w={46} h={34} r={8} fill={C.ink} sw={5} seed="bkconsole" />
      <RRect x={123} y={-308} w={32} h={20} r={4} fill={C.teal} sw={0} seed="bkscreen" />
      {/* seat on its post */}
      <RRect x={BIKE.seatX[0]} y={BIKE.seatTop} w={BIKE.seatX[1] - BIKE.seatX[0]} h={22} r={11} fill={seatColor} sw={6} seed="bkseat" />
      {/* drivetrain: back crank, chainring, front crank */}
      {crankArm(0)}
      <RCircle cx={cx} cy={cy} r={26} fill={C.grey} sw={6} seed="bkring" />
      <circle cx={cx} cy={cy} r={7} fill={C.ink} />
      {crankArm(1)}
      {rider && (() => {
        const {mascot, ...who} = rider;
        const Rider = mascot ? Mascot : Character;
        return <Rider {...who} x={rx} y={ry} s={1} legs="sit" bob={false} feet={t.feet} hands={t.hands} />;
      })()}
    </g>
  );
};


// ---------------------------------------------------------------- sleep and wakefulness
/**
 * Odometer-style counter (an hours-awake clock, a score, a day count): a paper plate with a small
 * handwritten caption and a big marker number that ROLLS from `from` to `to` over `dur` frames starting
 * at `d` (each change slides the old number up and the next one in from below, like a mechanical
 * counter). `w` is the plate width; the plate keeps its size while the number changes.
 */
export const HourCounter: React.FC<P & {from?: number; to?: number; d?: number; dur?: number; label?: string; suffix?: string; w?: number; color?: string}> = ({
  from = 0, to = 0, d = 0, dur = 30, label = 'HOURS AWAKE', suffix = '', w = 330, color = C.paper, ...p
}) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [d, d + Math.max(1, dur)], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const v = from + (to - from) * e;
  const up = to >= from;
  const base = up ? Math.floor(v + 1e-6) : Math.ceil(v - 1e-6);
  const frac = Math.abs(v - base);
  const next = up ? base + 1 : base - 1;
  const h = 150;
  const id = `hc${Math.round((p.x ?? 0) * 7 + (p.y ?? 0) * 13)}`;
  const num = (n: number, dy: number) => (
    <text x={0} y={30 + dy} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={112} fill={C.ink}>
      {`${n}${suffix}`}
    </text>
  );
  return (
    <g transform={T(p)} {...framed(p, 'HourCounter')}>
      <RRect x={-w / 2} y={-h / 2 - 34} w={w} h={h + 34} r={22} fill={color} seed="hcplate" />
      <text x={0} y={-h / 2 - 2} textAnchor="middle" fontFamily={FONT_HAND} fontSize={40} fill={C.ink}>{label}</text>
      <defs>
        <clipPath id={id}>
          <rect x={-w / 2 + 14} y={-h / 2 + 8} width={w - 28} height={h - 18} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        {num(base, -frac * h)}
        {frac > 0.001 && num(next, (1 - frac) * h)}
      </g>
      <RCurve pts={[[-w / 2 + 20, -h / 2 + 6], [w / 2 - 20, -h / 2 + 6]]} sw={4} stroke={C.greyDark} seed="hcline" />
    </g>
  );
};

/**
 * A filing cabinet (memory inbox, paperwork gag): `drawers` drawers with handles, an optional `label`
 * on the top drawer, the top drawer pulled out by `open` (0 to 1) and rattling while `jam` is set
 * (it is stuck), and `pile` papers stacked on top (0 to about 12), each landing a little askew.
 */
export const FilingCabinet: React.FC<P & {drawers?: number; label?: string; open?: number; jam?: boolean; pile?: number; color?: string}> = ({
  drawers = 3, label, open = 0, jam = false, pile = 0, color = C.grey, ...p
}) => {
  const f = useCurrentFrame();
  const W = 300;
  const DH = 130;
  const H = drawers * DH + 30;
  const rattle = jam ? Math.sin(f * 2.1) * 5 : 0;
  return (
    <g transform={T(p)} {...framed(p, 'FilingCabinet')}>
      <RRect x={-W / 2} y={-H} w={W} h={H} r={12} fill={color} seed="fcbody" />
      {Array.from({length: drawers}).map((_, i) => {
        const y0 = -H + 15 + i * DH;
        const dx = i === 0 ? open * 120 + rattle : 0;
        return (
          <g key={i} transform={`translate(${dx},0)`}>
            <RRect x={-W / 2 + 18} y={y0 + 8} w={W - 36} h={DH - 16} r={8} fill={C.paper} seed={'fcd' + i} sw={6} />
            <RRect x={-40} y={y0 + DH / 2 - 4} w={80} h={20} r={9} fill={C.greyDark} seed={'fch' + i} sw={5} />
            {i === 0 && label && (
              <text x={0} y={y0 + 46} textAnchor="middle" fontFamily={FONT_HAND} fontSize={34} fill={C.ink}>{label}</text>
            )}
          </g>
        );
      })}
      {Array.from({length: Math.max(0, Math.floor(pile))}).map((_, i) => {
        const r = (random('fcp' + i) - 0.5) * 16;
        const ox = (random('fcpx' + i) - 0.5) * 60;
        return (
          <g key={i} transform={`translate(${ox},${-H - 10 - i * 13}) rotate(${r})`}>
            <RRect x={-110} y={-8} w={220} h={16} r={3} fill={C.white} seed={'fcpp' + i} sw={4} />
          </g>
        );
      })}
    </g>
  );
};

// ---------------------------------------------------------------- fortune booth set
/**
 * Crystal ball on a little wooden stand. `children` are drawn inside the glass (clipped), in ball-local
 * coordinates (radius 110). `fog` 0..1 clouds the glass over. Origin at the bottom of the stand.
 */
export const CrystalBall: React.FC<P & {fog?: number; glow?: string; children?: React.ReactNode}> = ({fog = 0, glow = C.purple, children, ...p}) => {
  const f = useCurrentFrame();
  const id = `cball-${Math.round((p.x ?? 0) * 7 + (p.y ?? 0) * 13)}`;
  const swirl = Math.sin(f / 14) * 10;
  return (
    <g transform={T(p)} {...framed(p, 'CrystalBall')}>
      <RPoly pts={[[-95, 0], [95, 0], [70, -46], [-70, -46]]} fill={C.woodDark} seed="cbstand" />
      <g transform="translate(0,-150)">
        <clipPath id={id}>
          <circle r={108} />
        </clipPath>
        <circle r={110} fill={glow} opacity={0.35} />
        <g clipPath={`url(#${id})`}>
          <circle cx={swirl - 30} cy={20} r={70} fill={C.white} opacity={0.18} />
          {children}
          {fog > 0 && <circle r={112} fill={C.grey} opacity={0.85 * Math.min(1, fog)} />}
        </g>
        <RCircle cx={0} cy={0} r={110} fill="none" seed="cbglass" amp={0.015} />
        <RCurve pts={[[-70, -30], [-58, -66], [-28, -86]]} stroke={C.white} sw={11} seed="cbshine" />
      </g>
    </g>
  );
};

/**
 * A coin flip with spin and gravity: tossed at frame `at`, it rises, spins (the face flattens and
 * flips) and lands `dur` frames later with a small bounce. Origin at the landing spot.
 */
export const Coin: React.FC<P & {at?: number; dur?: number; height?: number; label?: string; color?: string}> = ({at = 0, dur = 36, height = 320, label = '?', color = C.yellow, ...p}) => {
  const f = useCurrentFrame();
  const t = Math.max(0, Math.min(1, (f - at) / dur));
  const flying = f >= at && t < 1;
  const yUp = flying ? -4 * height * t * (1 - t) : 0;
  const after = f - at - dur;
  const bounce = after > 0 && after < 12 ? -Math.sin((after / 12) * Math.PI) * 26 : 0;
  const spin = flying ? Math.cos(t * Math.PI * 9) : 1;
  const sy = Math.max(0.08, Math.abs(spin));
  const face = spin >= 0 ? color : C.mustard;
  return (
    <g transform={T(p)} {...framed(p, 'Coin')}>
      <ellipse cx={0} cy={4} rx={70 * (1 - Math.min(0.6, -yUp / height))} ry={12} fill={C.ink} opacity={0.18} />
      <g transform={`translate(0,${-74 + yUp + bounce}) scale(1,${sy})`}>
        <RCircle cx={0} cy={0} r={72} fill={face} seed="coin" amp={0.012} />
        <RCircle cx={0} cy={0} r={50} fill="none" sw={5} seed="coinin" amp={0.02} />
        {sy > 0.5 && (
          <text x={0} y={24} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={68} fill={C.ink}>
            {label}
          </text>
        )}
      </g>
    </g>
  );
};

/**
 * A striped fortune booth: awning, two posts and a counter, with a sign on top. `sign` is the sign
 * text (marker, wraps on "|"); `children` are drawn on the counter (counter top at y = -280: a crystal
 * ball, a price card). Origin at the floor, center. About 800 wide and 930 tall at s = 1; the window
 * between the counter and the awning (y -670 to -280) leaves room for a character standing behind it.
 */
export const Booth: React.FC<P & {sign?: string; signFill?: string; stripe?: string; wobble?: number; children?: React.ReactNode}> = ({
  sign = '', signFill = C.paper, stripe = C.red, wobble = 0, children, ...p
}) => {
  const f = useCurrentFrame();
  const lines = sign.split('|');
  const wob = wobble ? Math.sin(f / 3) * 4 * wobble : 0;
  return (
    <g transform={T(p)} {...framed(p, 'Booth')}>
      <RRect x={-330} y={-700} w={26} h={700} fill={C.woodDark} seed="bpostL" />
      <RRect x={304} y={-700} w={26} h={700} fill={C.woodDark} seed="bpostR" />
      <RRect x={-380} y={-260} w={760} h={260} fill={C.wood} seed="bcounter" />
      <RRect x={-400} y={-280} w={800} h={40} fill={C.woodDark} seed="bcountertop" />
      {Array.from({length: 8}).map((_, i) => (
        <RPoly key={i} pts={[[-400 + i * 100, -760], [-300 + i * 100, -760], [-300 + i * 100, -700], [-350 + i * 100, -670], [-400 + i * 100, -700]]}
          fill={i % 2 ? C.paper : stripe} seed={'bawn' + i} sw={5} />
      ))}
      <g transform={`translate(0,-850) rotate(${wob})`}>
        <RRect x={-360} y={-80} w={720} h={160} r={18} fill={signFill} seed="bsign" />
        {lines.map((l, i) => (
          <text key={i} x={0} y={(i - (lines.length - 1) / 2) * 62 + 22} textAnchor="middle" fontFamily={FONT_MARKER}
            fontSize={lines.length > 1 ? 54 : 64} fill={C.ink}>
            {l}
          </text>
        ))}
      </g>
      {children}
    </g>
  );
};
