// Entry point for engine spot renders that do not depend on any video folder (QA tooling):
//   Labels       label fit stills: one pill per row, sized from input props {labels: LabelSpec[]}
//   Bike         the exercise bike contact rig through one turn of the cranks
//   Face         the object Face on a few props
//   Expressions  the theme mascot's expressions and poses, and the other-character variants
// The label fit check renders `Labels` for every label string of a video.
import React from 'react';
import {AbsoluteFill, CalculateMetadataFunction, Composition, registerRoot, Still} from 'remotion';
import {Background} from './draw/backgrounds';
import {Pill} from './draw/anim';
import {Book, Clock, ExerciseBike} from './draw/props';
import {Face} from './draw/Face';
import {Arms, Character, Expr, Hair} from './draw/Character';
import {Mascot} from './slots';
import {BoilFreeze, RCircle, RRect} from './draw/rough';
import {fitPill, PillKind} from './draw/text';
import {PillS} from './draw/thumb';
import {C, FONT_HAND, FONT_MARKER, loadFonts} from './theme';

loadFonts();

export type LabelSpec = {text: string; size: number; kind?: PillKind; rot?: number; maxW?: number; naive?: boolean};

/**
 * A pill whose width is guessed from the character count (len * 0.56 em) instead of measured.
 * Only used as a negative control (`naive: true`), to prove the pixel check of the label fit
 * check catches letters outside a pill.
 */
const NaivePill: React.FC<{text: string; x: number; y: number; size: number; rot: number}> = ({text, x, y, size, rot}) => {
  const w = text.length * size * 0.56 + size * 1.2;
  const h = size * 1.5;
  return (
    <g transform={`translate(${x},${y}) rotate(${rot})`}>
      <RRect x={-w / 2} y={-h / 2} w={w} h={h} r={h / 2} fill={C.red} sw={7} seed={'pill' + text} />
      <text x={0} y={size * 0.34} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.white}>
        {text}
      </text>
    </g>
  );
};
type LabelsProps = {labels: LabelSpec[]};

// Spot-render layout: one label per row on the cream paper colour, so any white letter
// that escapes its pill lands on cream and the label fit check can find it pixel by pixel.
const ROW_PAD = 70;
const SIDE_PAD = 140;
const rows = (labels: LabelSpec[]) => {
  let y = ROW_PAD;
  return labels.map((l) => {
    const L = fitPill(l.text, l.size, l.kind ?? 'pill', l.maxW);
    // a rotated pill needs a little more height than its own h
    const extra = Math.abs(Math.sin(((l.rot ?? 0) * Math.PI) / 180)) * L.w;
    const cy = y + (L.h + extra) / 2;
    y += L.h + extra + ROW_PAD;
    return {l, L, cy, bottom: y};
  });
};
const size = (labels: LabelSpec[]) => {
  const r = rows(labels);
  const w = Math.max(800, ...r.map((x) => x.L.w + 2 * SIDE_PAD));
  return {width: Math.ceil(w / 2) * 2, height: Math.ceil((r.length ? r[r.length - 1].bottom : 200) / 2) * 2};
};
const labelsMeta: CalculateMetadataFunction<LabelsProps> = ({props}) => size(props.labels);

const Labels: React.FC<LabelsProps> = ({labels}) => {
  const {width, height} = size(labels);
  return (
    <AbsoluteFill style={{background: C.cream}}>
      <BoilFreeze>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%">
          {rows(labels).map(({l, cy}, i) =>
            l.naive ? (
              <NaivePill key={i} text={l.text} x={width / 2} y={cy} size={l.size} rot={l.rot ?? -2} />
            ) : (l.kind ?? 'pill') === 'pillS' ? (
              <PillS key={i} text={l.text} x={width / 2} y={cy} size={l.size} rot={l.rot ?? -3} maxW={l.maxW} />
            ) : (
              // d=-60: the pop-in spring has settled at frame 0
              <Pill key={i} text={l.text} x={width / 2} y={cy} size={l.size} rot={l.rot ?? -2} maxW={l.maxW} d={-60} />
            ),
          )}
        </svg>
      </BoilFreeze>
    </AbsoluteFill>
  );
};

/** The mascot pedalling the ExerciseBike. One crank turn = 30 frames at 60 rpm. */
const Bike: React.FC = () => (
  <AbsoluteFill style={{background: C.ink}}>
    <svg viewBox="0 0 1920 1080" width="100%" height="100%">
      <Background name="lab" />
      <ExerciseBike x={820} y={900} s={1.35} rider={{mascot: true, expr: 'worried'}} />
    </svg>
  </AbsoluteFill>
);

/** The object Face on props: a clock, a gas tank, a book and a yawn bubble, in four moods. */
const FaceProof: React.FC = () => (
  <AbsoluteFill style={{background: C.paper}}>
    <svg viewBox="0 0 1280 720" width="100%" height="100%">
      <g transform="translate(180,300)">
        <Clock s={1.15} h={5} m={35} />
        <Face y={-18} s={0.9} mood="unimpressed" look={[0.7, 0]} lid={C.paper} brows={false} seed="clock" />
      </g>
      <g transform="translate(480,330)">
        <RRect x={-80} y={-170} w={160} h={330} r={60} fill={C.teal} seed="tank" />
        <RRect x={-34} y={-215} w={68} h={50} r={10} fill={C.grey} seed="valve" />
        <Face y={-50} mood="skeptical" look={[-0.6, -0.2]} lid={C.teal} mouth="flat" seed="tank" />
      </g>
      <g transform="translate(800,320)">
        <Book s={1} color={C.red} />
        <Face y={-6} s={0.85} gap={58} mood="sleepy" look={[0, 0.5]} lid={C.white} seed="book" />
      </g>
      <g transform="translate(1100,300)">
        <RCircle cx={0} cy={0} r={120} ry={100} fill={C.yellow} seed="bubble" />
        <Face y={-14} mood="sleepy" mouth="yawn" yawn={0.9} lid={C.yellow} seed="bubble" />
      </g>
      {[['unimpressed', 180], ['skeptical', 480], ['sleepy', 800], ['yawn', 1100]].map(([t, x]) => (
        <text key={t} x={x} y={600} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={40} fill={C.ink}>{t}</text>
      ))}
    </svg>
  </AbsoluteFill>
);

/**
 * The expression sheet: every expression of the theme's mascot, the arm poses and the leg poses,
 * plus the other-character variants of the rig, on one still.
 */
const EXPRS: Expr[] = ['happy', 'curious', 'surprised', 'sleepy', 'asleep', 'worried', 'scared', 'grin', 'neutral', 'dazed', 'smug', 'yawn'];
const ARMS: Arms[] = ['down', 'wave', 'point', 'up', 'shrug', 'hips', 'think', 'reach', 'hold'];
const ExpressionSheet: React.FC = () => (
  <AbsoluteFill style={{background: C.paper}}>
    <BoilFreeze>
      <svg viewBox="0 0 1920 1080" width="100%" height="100%">
        <text x={60} y={44} fontFamily={FONT_MARKER} fontSize={36} fill={C.ink}>mascot: expressions</text>
        {EXPRS.map((e, i) => (
          <g key={e} transform={`translate(${120 + i * 150},330)`}>
            <Mascot x={0} y={0} s={0.58} expr={e} bob={false} yawn={0.9} />
            <text x={0} y={36} textAnchor="middle" fontFamily={FONT_HAND} fontSize={30} fill={C.ink}>{e}</text>
          </g>
        ))}
        <text x={60} y={400} fontFamily={FONT_MARKER} fontSize={36} fill={C.ink}>arms and legs</text>
        {ARMS.map((a, i) => (
          <g key={a} transform={`translate(${120 + i * 150},680)`}>
            <Mascot x={0} y={0} s={0.58} expr="neutral" arms={a} bob={false} />
            <text x={0} y={36} textAnchor="middle" fontFamily={FONT_HAND} fontSize={30} fill={C.ink}>{a}</text>
          </g>
        ))}
        <g transform="translate(1520,680)"><Mascot x={0} y={0} s={0.58} legs="walk" bob={false} /><text x={0} y={36} textAnchor="middle" fontFamily={FONT_HAND} fontSize={30} fill={C.ink}>walk</text></g>
        <g transform="translate(1670,680)"><Mascot x={0} y={0} s={0.58} legs="sit" bob={false} /><text x={0} y={36} textAnchor="middle" fontFamily={FONT_HAND} fontSize={30} fill={C.ink}>sit</text></g>
        <text x={60} y={750} fontFamily={FONT_MARKER} fontSize={36} fill={C.ink}>other people (same rig, other hair and shirt; scientists in a lab coat)</text>
        {(['short', 'bun', 'bald', 'curly', 'long', 'kid'] as Hair[]).map((h, i) => (
          <g key={h} transform={`translate(${120 + i * 150},1030)`}>
            <Character x={0} y={0} s={0.58} hair={h} shirt={[C.teal, C.blue, C.purple, C.red, C.orange, C.grass][i]} expr="happy" bob={false} seed={'p' + h} labcoat={i === 2} />
            <text x={0} y={36} textAnchor="middle" fontFamily={FONT_HAND} fontSize={30} fill={C.ink}>{h}</text>
          </g>
        ))}
        <g transform="translate(1250,1030)">
          <Mascot x={0} y={0} s={0.58} expr="curious" bob={false} />
          <line x1={-110} y1={0} x2={-70} y2={0} stroke={C.red} strokeWidth={3} />
          <line x1={-110} y1={-174} x2={-70} y2={-174} stroke={C.red} strokeWidth={3} />
          <line x1={-110} y1={-41} x2={-70} y2={-41} stroke={C.red} strokeWidth={3} />
          <text x={-120} y={-168} textAnchor="end" fontFamily={FONT_HAND} fontSize={24} fill={C.red}>head center -300</text>
          <text x={-120} y={-38} textAnchor="end" fontFamily={FONT_HAND} fontSize={24} fill={C.red}>hips -70</text>
          <text x={-120} y={6} textAnchor="end" fontFamily={FONT_HAND} fontSize={24} fill={C.red}>feet 0</text>
        </g>
      </svg>
    </BoilFreeze>
  </AbsoluteFill>
);

const ProofRoot: React.FC = () => (
  <>
    <Still id="Expressions" component={ExpressionSheet} width={1920} height={1080} />
    <Still id="Labels" component={Labels} width={800} height={200} defaultProps={{labels: [{text: 'NEXT FEW MINUTES', size: 64}]}} calculateMetadata={labelsMeta} />
    <Composition id="Bike" component={Bike} durationInFrames={30} fps={30} width={1280} height={720} />
    <Composition id="Face" component={FaceProof} durationInFrames={120} fps={30} width={1280} height={720} />
  </>
);

registerRoot(ProofRoot);
