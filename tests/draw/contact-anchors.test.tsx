// Contact by construction and the contact gate (qa.contact). Regression tests for the two errors of video 010
// of the first channel (2026-11-29, lesson L21): a lab sleeper's head drawn beside its pillow, floating over the
// mattress, and sensor wires that arced from the head into the air without reaching anything. The solvers in
// src/draw/contact.ts place things from their anchors; the judge in src/contactJudge.ts measures the result.
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';
import {hangWire, headOnPillow, lieAngle, lieFrom, onCircle, pillowOn, restY, type V} from '../../src/draw/contact';
import {CONTACT_DEFAULTS, boxGap, contactRuns, judgeContact, judgeContacts, lintWires, type AItem, type Box, type CItem, type ContactSample} from '../../src/contactJudge';

vi.mock('remotion', async (orig) => ({...(await orig<typeof import('remotion')>()), useCurrentFrame: () => 0}));
const props = await import('../../src/draw/props');
const svg = (el: React.ReactElement) => renderToStaticMarkup(<svg>{el}</svg>);

const rot = (p: V, deg: number): V => {
  const a = (deg * Math.PI) / 180;
  return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
};
const C = (kind: CItem['kind'], box: Box, to: string, order = 10, id: string = kind): CItem => ({kind, id, to, box, o: 1, order});
const A = (id: string, box: Box, order = 1): AItem => ({id, box, o: 1, order});

describe('anchor solvers (contact by construction)', () => {
  it('restY puts the bottom of a thing on the surface top, minus its give', () => {
    expect(restY(-160, 44)).toBe(-204);
    expect(restY(-160, 44, 12) + 44).toBe(-160 + 12);
  });
  it('a pillow rests on the mattress and a head rests on the pillow, centered over it', () => {
    const p = pillowOn(-160, -300, 100, 44, 12);
    expect(p.cy + p.ry).toBe(-160 + 12); // pillow bottom pressed 12 px into the mattress
    const r = 79;
    const h = headOnPillow(p, r, 20);
    expect(h[0]).toBe(-300);
    expect(h[1] + r).toBe(p.cy - p.ry + 20); // head bottom 20 px into the pillow top
  });
  it('lieFrom puts the rotated rig head exactly on the solved head center, for any angle and scale', () => {
    for (const [s, deg] of [[0.82, -60], [1, -78], [0.5, -90], [0.95, -30]] as const) {
      const head: V = [-300, -295];
      const o = lieFrom(head, s, deg);
      const h = rot([0, -300 * s], deg);
      expect(o[0] + h[0]).toBeCloseTo(head[0], 6);
      expect(o[1] + h[1]).toBeCloseTo(head[1], 6);
    }
  });
  it('lieAngle lays the hips down on the mattress (the body never hovers)', () => {
    const s = 0.82;
    const head: V = [-300, -295];
    const hipY = -200;
    const deg = lieAngle(head, s, hipY);
    const o = lieFrom(head, s, deg);
    const hip = rot([0, -70 * s], deg);
    expect(o[1] + hip[1]).toBeCloseTo(hipY, 4);
    expect(o[0] + hip[0]).toBeGreaterThan(head[0]); // the feet point away from the headboard
  });
  it('hangWire starts and ends exactly on its anchors and sags under gravity', () => {
    const a: V = [350, 586];
    const b: V = [1198, 476];
    const w = hangWire(a, b, 80, 40);
    expect(w[0]).toEqual(a);
    expect(w[w.length - 1]).toEqual(b);
    const mid = w[Math.floor(w.length / 2)];
    expect(mid[1]).toBeGreaterThan((a[1] + b[1]) / 2); // below the straight line: it hangs
  });
  it('onCircle gives points on the scalp (electrodes)', () => {
    const p = onCircle([0, 0], 80, -90);
    expect(p[0]).toBeCloseTo(0, 6);
    expect(p[1]).toBeCloseTo(-80, 6);
  });
});

describe('the contact judge', () => {
  const pillow = A('pillow', [-400, -236, -200, -148]);
  it('passes a head resting on its pillow', () => {
    expect(judgeContact(C('head', [-380, -374, -222, -216], 'pillow'), pillow, CONTACT_DEFAULTS)).toEqual([]);
  });
  it('010 regression: the lab head beside the pillow, floating over the mattress (shot 1 and 2)', () => {
    // the original LabSleeper: head center (-67,-194) in bed units, radius 82, pillow at cx -330
    const head = C('head', [-149, -276, 15, -112], 'pillow');
    const lab = A('pillow', [-426, -220, -234, -136]);
    const kinds = judgeContact(head, lab, CONTACT_DEFAULTS).map((p) => p.kind);
    expect(kinds).toContain('beside');
    // the original evidence[8] volunteer: head bottom 637, mattress top 650, no pillow drawn
    const floating = judgeContact(C('head', [483, 483, 637, 637], 'mattress'), A('mattress', [410, 650, 1390, 710]), CONTACT_DEFAULTS).map((p) => p.kind);
    expect(floating).toContain('floating');
  });
  it('010 regression: wires that end in the air fail, wires with both ends attached pass', () => {
    const dangling: ContactSample = {frame: 7, contacts: [], anchors: [], wires: [{id: 'sensor0', ends: 0, anchored: 0, o: 1}]};
    expect(judgeContacts(dangling).map((p) => p.kind)).toEqual(['wire-ends']);
    const oneEnd: ContactSample = {
      frame: 7,
      contacts: [C('end', [346, 582, 354, 590], 'electrode0', 5, 's:head'), C('end', [1300, 400, 1308, 408], 'monitor-jack', 6, 's:jack')],
      anchors: [A('electrode0', [341, 577, 359, 595]), A('monitor-jack', [1198, 460, 1228, 540])],
      wires: [{id: 's', ends: 2, anchored: 2, o: 1}],
    };
    const probs = judgeContacts(oneEnd);
    expect(probs.map((p) => p.kind)).toEqual(['dangling']);
    expect(probs[0].id).toBe('s:jack');
    oneEnd.contacts[1].box = [1194, 472, 1202, 480];
    expect(judgeContacts(oneEnd)).toEqual([]);
  });
  it('flags a missing anchor, a sunk object, wrong occlusion and an implausible head scale', () => {
    const s: ContactSample = {frame: 1, contacts: [C('rest', [0, 0, 10, 10], 'floor')], anchors: [], wires: []};
    expect(judgeContacts(s)[0].kind).toBe('no-anchor');
    const table = A('table', [0, 100, 400, 120], 5);
    expect(judgeContact(C('rest', [10, 40, 90, 140], 'table', 9), table, CONTACT_DEFAULTS).map((p) => p.kind)).toContain('sunk');
    expect(judgeContact(C('rest', [10, 40, 90, 100], 'table', 2), table, CONTACT_DEFAULTS).map((p) => p.kind)).toEqual(['occlusion']);
    const tiny = judgeContact(C('head', [-310, -250, -290, -230], 'pillow'), pillow, CONTACT_DEFAULTS);
    expect(tiny.find((p) => p.kind === 'scale')?.severity).toBe('warn');
  });
  it('a cover must lie across its mattress; a hand must touch what it holds', () => {
    const mat = A('mattress', [0, 100, 500, 160], 1);
    expect(judgeContact(C('cover', [50, 60, 500, 170], 'mattress', 4), mat, CONTACT_DEFAULTS)).toEqual([]);
    expect(judgeContact(C('cover', [50, 10, 500, 60], 'mattress', 4), mat, CONTACT_DEFAULTS).map((p) => p.kind)).toEqual(['floating']);
    expect(judgeContact(C('hand', [0, 0, 10, 10], 'knob'), A('knob', [40, 0, 50, 10]), CONTACT_DEFAULTS).map((p) => p.kind)).toEqual(['not-holding']);
    expect(boxGap([0, 0, 10, 10], [10, 0, 20, 10])).toBe(0);
  });
  it('picks the nearest anchor of that id (two beds in one frame)', () => {
    const s: ContactSample = {
      frame: 3,
      contacts: [C('head', [120, -40, 200, 40], 'pillow', 9)],
      anchors: [A('pillow', [-900, 30, -700, 90]), A('pillow', [100, 30, 220, 90])],
      wires: [],
    };
    expect(judgeContacts(s)).toEqual([]);
  });
  it('merges consecutive sampled frames into one run per element and kind', () => {
    const p = (frame: number) => ({frame, id: 'h', kind: 'floating', detail: 'x', severity: 'fail' as const});
    const rs = contactRuns([p(10), p(20), p(30), p(60)], [10, 20, 30, 40, 50, 60]);
    expect(rs.map((r) => [r.from, r.to, r.count])).toEqual([[10, 30, 3], [60, 60, 1]]);
  });
  it('lints a wire drawn without a declaration, not one drawn with Wire or data-wire', () => {
    expect(lintWires('{/* the sensor wires */}\n<RCurve pts={pts} />').length).toBe(1);
    expect(lintWires('{/* the sensor wires */}\n<Wire from={a} to={b} fromAnchor="x" toAnchor="y" />')).toEqual([]);
    expect(lintWires('<g data-wire="w">{/* cable */}<RCurve pts={p} /></g>')).toEqual([]);
  });
});

describe('library props declare their contacts', () => {
  it('Bed: mattress and pillow anchors, the pillow resting, the head on the pillow, the blanket a cover', () => {
    const html = svg(<props.Bed x={0} y={0} />);
    expect(html).toContain('data-anchor="mattress"');
    expect(html).toContain('data-anchor="pillow" data-contact="rest" data-contact-to="mattress"');
    expect(html).toContain('data-contact="head" data-contact-to="pillow"');
    expect(html).toContain('data-contact="cover" data-contact-to="mattress"');
  });
  it('Bed geometry: the head rests on the pillow by construction', () => {
    const p = props.BED.pillow;
    const [hx, hy] = props.bedHead();
    const r = 96 * props.BED.headS;
    expect(p.cy + p.ry).toBeCloseTo(props.BED.matTop + 10, 6);
    expect(hy + r).toBeGreaterThan(p.cy - p.ry); // touches (sunk a little)
    expect(hy + r - (p.cy - p.ry)).toBeLessThan(0.45 * 2 * r);
    expect(Math.abs(hx - p.cx)).toBeLessThan(p.rx);
  });
  it('Wire: both ends declared and anchored, the path starting and ending on them', () => {
    const html = svg(<props.Wire from={[10, 20]} to={[300, 40]} fromAnchor="electrode0" toAnchor="monitor-jack" id="lead" />);
    expect(html).toContain('data-wire="lead"');
    expect(html.match(/data-contact="end"/g)?.length).toBe(2);
    expect(html).toContain('data-contact-to="electrode0"');
    expect(html).toContain('data-contact-to="monitor-jack"');
  });
  it('Pillow and Lying declare their contacts', () => {
    expect(svg(<props.Pillow x={0} y={100} />)).toContain('data-anchor="pillow" data-contact="rest" data-contact-to="mattress"');
    const html = svg(<props.Lying pillow={pillowOn(-160, -300, 100, 44)} matTop={-160} mascot={false} />);
    expect(html).toContain('data-contact="head" data-contact-to="pillow"');
    expect(html).toContain('<clipPath');
  });
  it('Cot: the head rests on the cot top', () => {
    const html = svg(<props.Cot />);
    expect(html).toContain('data-anchor="cot"');
    expect(html).toContain('data-contact="head" data-contact-to="cot"');
  });
});

describe('the anchor of the contact\'s own drawing wins (dissolves)', () => {
  it('judges a head against its own pillow, not the nearer pillow of the shot dissolving out', () => {
    const head = C('head', [100, 0, 200, 100], 'pillow', 9);
    head.anchor = A('pillow', [80, 90, 240, 150], 8);
    const s: ContactSample = {frame: 1, contacts: [head], anchors: [A('pillow', [90, 120, 230, 180], 1), head.anchor], wires: []};
    expect(judgeContacts(s)).toEqual([]);
    head.anchor = undefined; // without it the nearest pillow (30 px lower) is used, and the head floats over it
    s.anchors = [A('pillow', [90, 130, 230, 180], 1)];
    expect(judgeContacts(s).map((p) => p.kind)).toContain('floating');
  });
});
