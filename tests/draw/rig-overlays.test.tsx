// CharProps.headOverlay, rigPose and LiveMascot's `over` state: a hat follows the head (tilt, lift, bob)
// and `over` gets the hands and the head where the Character draws them, at frames whose bob and
// breathing differ. Plus the bob default with contact points.
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';

let frame = 0;
vi.mock('remotion', async (orig) => ({
  ...(await orig<typeof import('remotion')>()),
  useCurrentFrame: () => frame,
  useVideoConfig: () => ({fps: 30, width: 1920, height: 1080, durationInFrames: 900, id: 'test'}),
}));

const {Character, rigPose} = await import('../../src/draw/Character');
const {LiveMascot} = await import('../../src/draw/stage');
const {RigTag} = await import('../../src/draw/rig');
type P = React.ComponentProps<typeof Character>;
type OverState = import('../../src/draw/stage').OverState;

const render = (f: number, el: React.ReactElement, tag = false) => {
  frame = f;
  return renderToStaticMarkup(<RigTag.Provider value={tag}><svg>{el}</svg></RigTag.Provider>);
};

// ---------------------------------------------------------------- a tiny SVG transform calculator
type M = [number, number, number, number, number, number]; // a b c d e f
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ID: M = [1, 0, 0, 1, 0, 0];
const parse = (t: string): M => {
  let m = ID;
  for (const [, op, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = args.split(/[ ,]+/).filter(Boolean).map(Number);
    if (op === 'translate') m = mul(m, [1, 0, 0, 1, v[0], v[1] ?? 0]);
    else if (op === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (op === 'rotate') {
      const a = (v[0] * Math.PI) / 180;
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
      m = mul(mul(mul(m, [1, 0, 0, 1, cx, cy]), [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
};
const apply = (m: M, [x, y]: [number, number]): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** The transforms of the open <g> elements at the end of the first match of `marker`, outermost first. */
const chain = (html: string, marker: string): string[] => {
  const end = html.indexOf(marker);
  expect(end).toBeGreaterThan(-1);
  const open: string[] = [];
  for (const m of html.slice(0, end + marker.length).matchAll(/<g(?: transform="([^"]*)")?[^>]*>|<\/g>/g)) {
    if (m[0] === '</g>') open.pop();
    else open.push(m[1] ?? '');
  }
  return open;
};
const ctm = (html: string, marker: string): M => chain(html, marker).reduce((m, t) => mul(m, parse(t)), ID);

/**
 * The centers of the hand circles as drawn, in screen units: the mean of the on-curve points of the third
 * path of each arm group (a rough ellipse, so within about half a unit of its center).
 */
const drawnHands = (html: string): [number, number][] =>
  [...html.matchAll(/<g data-rig="arm">(?:<path[^>]*><\/path>){2}<path d="([^"]*)"/g)].map((m) => {
    const nums = [...m[1].matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0]));
    const pts: [number, number][] = [];
    // M x,y then C c1 c2 p triplets: keep M and every third point; the closing point repeats M
    for (let i = 0, k = 0; i + 1 < nums.length; i += 2, k++) if (k === 0 || k % 3 === 0) pts.push([nums[i], nums[i + 1]]);
    pts.pop();
    const c: [number, number] = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
    return apply(ctm(html, m[0]), c);
  });
/** Within 1.5 px: the hand drawing's roughness at s = 2.5 (the bob and breath move the hands 10 px or more). */
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1.5);

const HAT = <rect data-hat="" x={-60} y={-130} width={120} height={40} />;
// half a bob period apart (and a quarter breath): the bob and the inhale both differ
const F = [100, 130];

describe('Character headOverlay', () => {
  it('draws inside the head group: bob, breathing lift and tilt', () => {
    for (const f of F) {
      const p: P = {x: 500, y: 900, s: 2.5, breathe: true, tilt: 6, headOverlay: HAT};
      const r = rigPose(p, f);
      const html = render(f, <Character {...p} />);
      expect(chain(html, '<rect data-hat')).toEqual(['translate(500,900) scale(2.5,2.5) rotate(0)', `translate(0,${r.bob})`, `translate(0,${-300 + r.lift})`, 'rotate(6,0,80)']);
    }
    const [a, b] = F.map((f) => rigPose({breathe: true}, f));
    expect(a.bob).not.toBeCloseTo(b.bob, 1);
    expect(a.lift).not.toBeCloseTo(b.lift, 1);
  });

  it('is drawn with headOnly, and drawn last in the head', () => {
    const html = render(100, <Character headOnly tilt={-4} headOverlay={HAT} />);
    expect(chain(html, '<rect data-hat').slice(-1)).toEqual(['rotate(-4,0,80)']);
    expect(html.indexOf('<rect data-hat')).toBeGreaterThan(html.lastIndexOf('<path'));
  });

  it('changes nothing when unused', () => {
    for (const p of [{}, {breathe: true, tilt: 6}, {headOnly: true}, {hands: [[40, -120], [60, -120]], bob: false}] as P[]) {
      expect(render(100, <Character {...p} headOverlay={undefined} />)).toBe(render(100, <Character {...p} />));
    }
  });
});

describe('Character bob with contact points', () => {
  const hands: [[number, number], [number, number]] = [[-40, -120], [60, -110]];
  it('is off by default with hands or feet, so the limbs stay on their targets', () => {
    for (const p of [{hands}, {feet: [[-30, 0], [30, 0]]}] as P[]) {
      for (const f of F) expect(render(f, <Character {...p} />)).toBe(render(f, <Character {...p} bob={false} />));
      expect(rigPose(p, F[0]).bob).toBe(0);
    }
  });

  it('stays on with bob={true}, and without contact points', () => {
    expect(rigPose({hands, bob: true}, F[0]).bob).not.toBe(0);
    expect(rigPose({}, F[0]).bob).not.toBe(0);
    expect(render(F[0], <Character hands={hands} bob />)).not.toBe(render(F[0], <Character hands={hands} bob={false} />));
  });
});

describe('LiveMascot over state', () => {
  const seen: OverState[] = [];
  const over = (st: OverState) => {
    seen.push(st);
    return null;
  };
  const cases: [string, Record<string, unknown>][] = [
    ['plain Character', {mascot: false, char: {seed: 'abcdef'}}],
    ['theme Mascot (its own seed)', {}],
    ['flipped, rotated, hold pose', {mascot: false, char: {rotate: 8}, keys: [[0, {arms: 'hold', flip: true, expr: 'curious'}]]}],
  ];

  it.each(cases)('%s: hands and head match the drawn Character at frames with different bob and breath', (_, extra) => {
    const states: OverState[] = [];
    for (const f of F) {
      seen.length = 0;
      const html = render(f, <LiveMascot keys={[[0, {arms: 'wave'}]]} x={700} y={900} s={2.5} over={over} {...(extra as object)} />, true);
      expect(seen).toHaveLength(1);
      const st = seen[0];
      states.push(st);
      const hands = drawnHands(html);
      expect(hands).toHaveLength(2);
      for (const k of [0, 1]) {
        near(st.hands[k][0], hands[k][0]);
        near(st.hands[k][1], hands[k][1]);
      }
      // the head: its center and its rotation through the drawn transform chain
      const head = mul(ctm(html, 'data-rig="head">'), parse(st.tilt ? `rotate(${st.tilt},0,80)` : ''));
      const [hx, hy] = apply(head, [0, 0]);
      expect(st.head.x).toBeCloseTo(hx, 6);
      expect(st.head.y).toBeCloseTo(hy, 6);
      // a head-unit drawing at translate(x,y) rotate(tilt) scale(±s, s) lands where the head draws it
      const hat = parse(`translate(${st.head.x},${st.head.y}) rotate(${st.head.tilt}) scale(${st.flip ? -st.s : st.s},${st.s})`);
      for (const q of [[0, -96], [60, -130], [-60, -90]] as [number, number][]) {
        const [ax, ay] = apply(hat, q);
        const [bx, by] = apply(head, q);
        expect(ax).toBeCloseTo(bx, 6);
        expect(ay).toBeCloseTo(by, 6);
      }
    }
    // the frames differ in bob and breath, and so do the hands and the head
    expect(states[0].bob).not.toBeCloseTo(states[1].bob, 1);
    expect(states[0].breath).not.toBeCloseTo(states[1].breath, 1);
    expect(states[0].head.y).not.toBeCloseTo(states[1].head.y, 0);
    expect(states[0].hands[1][1]).not.toBeCloseTo(states[1].hands[1][1], 0);
    // the placement fields are unchanged
    expect(states[0]).toMatchObject({x: 700, y: 900, s: 2.5, f: F[0]});
  });

  it('an old-style over callback draws exactly what it drew (placement only)', () => {
    const old = ({x, y, s}: {x: number; y: number; s: number}) => <rect data-old="" x={x - 40 * s} y={y - 420 * s} width={80 * s} height={30 * s} />;
    for (const f of F) {
      const html = render(f, <LiveMascot keys={[[0, {expr: 'happy'}]]} x={700} y={900} s={2} over={old} />);
      expect(html).toContain('<rect data-old="" x="620" y="60" width="160" height="60"></rect>');
    }
  });
});
