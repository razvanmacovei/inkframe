// The contact probe: with the render input prop `contactProbe: true` the composition measures, after each
// frame is laid out, the on-screen box of every declared contact, anchor and wire (data-contact,
// data-anchor, data-wire: src/contactJudge.ts documents the attributes) and prints one line per frame:
//   INKFRAME_CONTACT {"frame": n, "contacts": [...], "anchors": [...], "wires": [...]}
// cli/contact.ts collects the lines and judges them (gate qa.contact). Normal renders never set the prop.
// While probing, the rig tags are on (RigTag), so a lying head drawn by a Character is measured by its
// data-rig="head" group and a sitting body by its data-rig="torso" group, not by the whole figure.
import React, {useLayoutEffect, useRef} from 'react';
import {continueRender, delayRender, getInputProps, useCurrentFrame, useVideoConfig} from 'remotion';
import type {AItem, Box, CItem, ContactKind, WItem} from './contactJudge';

export const CONTACT_PREFIX = 'INKFRAME_CONTACT ';
export const CONTACT_PROBE = typeof window !== 'undefined' && (getInputProps() as {contactProbe?: boolean}).contactProbe === true;

const KINDS = new Set<ContactKind>(['head', 'seat', 'rest', 'body', 'cover', 'hand', 'end']);

const opacityOf = (el: Element): number => {
  let o = 1;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    const v = parseFloat(cs.opacity);
    if (!Number.isNaN(v)) o *= v;
    const a = e.getAttribute('opacity');
    if (a !== null && cs.opacity === '1') {
      const av = parseFloat(a);
      if (!Number.isNaN(av)) o *= av;
    }
    if (o <= 0.001) return 0;
  }
  return o;
};

const measure = (root: Element | null, w: number) => {
  const R = root?.getBoundingClientRect();
  const ox = R?.left ?? 0;
  const oy = R?.top ?? 0;
  const k = R && R.width > 0 ? w / R.width : 1;
  const box = (el: Element): Box => {
    const b = el.getBoundingClientRect();
    return [b.left, b.top, b.right, b.bottom].map((v, i) => Math.round((v - (i % 2 ? oy : ox)) * k * 10) / 10) as Box;
  };
  const all = Array.from(document.querySelectorAll('[data-contact], [data-anchor], [data-wire]'));
  const order = new Map(all.map((el, i) => [el, i]));
  const inDefs = (el: Element) => !!el.closest('defs, clipPath, mask, pattern, symbol, marker');
  const contacts: CItem[] = [];
  const anchors: AItem[] = [];
  const wires: WItem[] = [];
  for (const el of all) {
    if (inDefs(el)) continue;
    const o = Math.round(opacityOf(el) * 1000) / 1000;
    const aid = el.getAttribute('data-anchor');
    if (aid) anchors.push({id: aid, box: box(el), o, order: order.get(el) ?? 0});
    const kind = el.getAttribute('data-contact') as ContactKind | null;
    if (kind && KINDS.has(kind)) {
      // a rig inside: a head is its head group, a seated body its torso
      const part = kind === 'head' ? el.querySelector('[data-rig="head"]') : kind === 'seat' || kind === 'body' ? el.querySelector('[data-rig="torso"]') : null;
      const to = el.getAttribute('data-contact-to') || '';
      // the anchor of the same drawing: the closest ancestor that contains an anchor with that id (two beds
      // overlap during a dissolve, and a head must be judged against its own pillow, not the other one)
      let own: Element | null = null;
      for (let a: Element | null = el.parentElement; a && !own; a = a.parentElement) {
        own = Array.from(a.querySelectorAll(`[data-anchor="${CSS.escape(to)}"]`)).find((x) => x !== el && !inDefs(x)) ?? null;
      }
      contacts.push({
        kind,
        id: el.getAttribute('data-contact-id') || kind,
        to,
        box: box(part ?? el),
        o,
        order: order.get(el) ?? 0,
        ...(own ? {anchor: {id: to, box: box(own), o: Math.round(opacityOf(own) * 1000) / 1000, order: order.get(own) ?? 0}} : {}),
      });
    }
    const wid = el.getAttribute('data-wire');
    if (wid) {
      const ends = Array.from(el.querySelectorAll('[data-contact="end"]'));
      wires.push({id: wid, ends: ends.length, anchored: ends.filter((e) => !!e.getAttribute('data-contact-to')).length, o});
    }
  }
  return {contacts, anchors, wires};
};

/** Mounted last in the composition when `contactProbe` is set: measures and prints one line per frame. */
export const ContactProbe: React.FC = () => {
  const frame = useCurrentFrame();
  const {width} = useVideoConfig();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const handle = delayRender(`contact probe ${frame}`);
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        continueRender(handle);
      }
    };
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        try {
          const m = measure(ref.current, width);
          // eslint-disable-next-line no-console
          console.log(CONTACT_PREFIX + JSON.stringify({frame, ...m}));
        } finally {
          finish();
        }
      }),
    );
    return finish;
  }, [frame, width]);
  return <div ref={ref} style={{position: 'absolute', left: 0, top: 0, width, height: '100%', pointerEvents: 'none', visibility: 'hidden'}} />;
};
