// The contact judge: pure rules on boxes measured by the contact probe (src/contactProbe.tsx), shared by
// the gate qa.contact (cli/contact.ts) and the unit tests. No DOM, no imports.
//
// A drawing declares what touches what:
//   data-anchor="<id>"                   a support or an attach point (a mattress, a pillow, a seat, a floor,
//                                        a nightstand top, a monitor jack, an electrode); its box's top edge
//                                        is the surface things rest on
//   data-contact="<kind>" data-contact-to="<anchor id>" [data-contact-id="<name>"]
//       head    a lying head on its pillow: the head's bottom on the pillow's top, its center over the pillow
//       seat    hips on a seat or a mattress: the body's bottom on the seat's top
//       rest    an object resting on a support (gravity): its bottom on the support's top
//       body    a torso lying on a mattress: same rule as rest
//       cover   a blanket over a mattress: it lies across the mattress top edge
//       hand    a held prop: the hand and the prop touch
//       end     one end of an attached prop (a wire, a cable, a cord): the end touches its anchor
//   data-wire="<id>"                     a wire, cable or cord: exactly two data-contact="end" inside it
// The probe pairs each contact with the anchor of its own drawing (the closest ancestor holding that anchor id),
// so two beds overlapping in a dissolve are never cross-judged; without it, the nearest anchor with that id.
// Measured boxes are [left, top, right, bottom] in composition pixels; `order` is the document order (later
// is drawn on top). A head with a rig (Character) is measured by its data-rig="head" group.

export type Box = [number, number, number, number];
export type ContactKind = 'head' | 'seat' | 'rest' | 'body' | 'cover' | 'hand' | 'end';
export type CItem = {kind: ContactKind; id: string; to: string; box: Box; o: number; order: number; anchor?: AItem};
export type AItem = {id: string; box: Box; o: number; order: number};
export type WItem = {id: string; ends: number; anchored: number; o: number};
export type ContactSample = {frame: number; tokens?: Partial<ContactTokens>; contacts: CItem[]; anchors: AItem[]; wires: WItem[]};
export type ContactTokens = {
  /** px of air allowed between a thing and its support before it floats */
  gap: number;
  /** how deep a soft thing (a head in a pillow, a pillow in a mattress) may sink, as a share of its height */
  sink: number;
  /** how deep a hard thing may sink into its support, as a share of its height */
  hardSink: number;
  /** a head's height against its pillow's height: outside [min, max] the scale is implausible */
  headToPillow: [number, number];
  /** elements under this opacity are not judged (entering, leaving, dimmed out) */
  minOpacity: number;
};
export const CONTACT_DEFAULTS: ContactTokens = {gap: 4, sink: 0.45, hardSink: 0.12, headToPillow: [0.6, 5], minOpacity: 0.5};

export type ContactProblem = {frame: number; id: string; kind: string; detail: string; severity: 'fail' | 'warn'};

const r = (v: number) => Math.round(v);
const cx = (b: Box) => (b[0] + b[2]) / 2;
const h = (b: Box) => b[3] - b[1];
const overlapX = (a: Box, b: Box) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
/** The distance between two boxes (0 when they touch or overlap). */
export const boxGap = (a: Box, b: Box): number => {
  const dx = Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2]));
  const dy = Math.max(0, Math.max(a[1], b[1]) - Math.min(a[3], b[3]));
  return Math.hypot(dx, dy);
};

/** The anchor with that id closest to the contact (two beds in a frame both have a "pillow"). */
export const nearestAnchor = (c: CItem, anchors: AItem[], minO: number): AItem | null => {
  let best: AItem | null = null;
  let bd = Infinity;
  for (const a of anchors) {
    if (a.id !== c.to || a.o < minO) continue;
    const d = boxGap(c.box, a.box) + Math.abs(cx(c.box) - cx(a.box)) * 0.01;
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
};

/** One contact against its anchor. */
export const judgeContact = (c: CItem, a: AItem, t: ContactTokens): {kind: string; detail: string; severity: 'fail' | 'warn'}[] => {
  const out: {kind: string; detail: string; severity: 'fail' | 'warn'}[] = [];
  const add = (kind: string, detail: string, severity: 'fail' | 'warn' = 'fail') => out.push({kind, detail, severity});
  const top = a.box[1];
  if (c.kind === 'head' || c.kind === 'seat' || c.kind === 'rest' || c.kind === 'body') {
    const air = top - c.box[3];
    const soft = c.kind === 'head' || c.to === 'mattress' || c.to === 'pillow';
    const maxSink = (soft ? t.sink : t.hardSink) * h(c.box);
    if (air > t.gap) add('floating', `${c.kind} "${c.id}" floats ${r(air)} px above its ${c.to}`);
    else if (-air > maxSink + t.gap) add('sunk', `${c.kind} "${c.id}" sinks ${r(-air)} px into its ${c.to} (at most ${r(maxSink)})`);
    if (c.kind === 'head') {
      if (cx(c.box) < a.box[0] || cx(c.box) > a.box[2]) add('beside', `head "${c.id}" is beside its pillow, not on it (center ${r(cx(c.box))}, pillow ${r(a.box[0])}-${r(a.box[2])})`);
      const k = h(c.box) / Math.max(1, h(a.box));
      if (k < t.headToPillow[0] || k > t.headToPillow[1]) add('scale', `head "${c.id}" is ${k.toFixed(2)} times its pillow's height (plausible ${t.headToPillow[0]} to ${t.headToPillow[1]})`, 'warn');
    } else if (overlapX(c.box, a.box) <= 0) add('beside', `${c.kind} "${c.id}" is beside its ${c.to}, not on it`);
    if (c.order < a.order) add('occlusion', `${c.kind} "${c.id}" is drawn behind the ${c.to} it rests on`);
  } else if (c.kind === 'cover') {
    if (!(c.box[1] <= top + t.gap && c.box[3] >= top - t.gap) || overlapX(c.box, a.box) <= 0) add('floating', `cover "${c.id}" does not lie across its ${c.to}`);
    if (c.order < a.order) add('occlusion', `cover "${c.id}" is drawn behind the ${c.to} it covers`);
  } else if (c.kind === 'hand' || c.kind === 'end') {
    const g = boxGap(c.box, a.box);
    if (g > t.gap) add(c.kind === 'end' ? 'dangling' : 'not-holding', `${c.kind} "${c.id}" is ${r(g)} px from its ${c.to}`);
  }
  return out;
};

/** The problems of one sample. */
export function judgeContacts(s: ContactSample): ContactProblem[] {
  const t: ContactTokens = {...CONTACT_DEFAULTS, ...(s.tokens ?? {})};
  const out: ContactProblem[] = [];
  for (const c of s.contacts) {
    if (c.o < t.minOpacity) continue;
    // the probe resolves the anchor inside the contact's own drawing; else the nearest one with that id
    const a = c.anchor && c.anchor.o >= t.minOpacity ? c.anchor : nearestAnchor(c, s.anchors, t.minOpacity);
    if (!a) {
      out.push({frame: s.frame, id: c.id, kind: 'no-anchor', detail: `${c.kind} "${c.id}" declares data-contact-to="${c.to}" but no such anchor is drawn`, severity: 'fail'});
      continue;
    }
    for (const p of judgeContact(c, a, t)) out.push({frame: s.frame, id: c.id, ...p});
  }
  for (const w of s.wires) {
    if (w.o < t.minOpacity) continue;
    if (w.ends !== 2 || w.anchored !== 2) out.push({frame: s.frame, id: w.id, kind: 'wire-ends', detail: `wire "${w.id}" declares ${w.ends} ends (${w.anchored} anchored); a wire needs both ends attached`, severity: 'fail'});
  }
  return out;
}

export type ContactRun = {id: string; kind: string; from: number; to: number; detail: string; severity: 'fail' | 'warn'; count: number};
/** Problems of consecutive sampled frames merged into one line per element and kind. */
export function contactRuns(problems: ContactProblem[], sampled: number[]): ContactRun[] {
  const idx = new Map(sampled.map((f, i) => [f, i]));
  const open = new Map<string, ContactRun & {last: number}>();
  const done: (ContactRun & {last: number})[] = [];
  for (const p of [...problems].sort((a, b) => a.frame - b.frame)) {
    const key = `${p.id}\0${p.kind}`;
    const i = idx.get(p.frame) ?? -1;
    const cur = open.get(key);
    if (cur && (i === cur.last + 1 || i === cur.last)) {
      if (i !== cur.last) cur.count++;
      cur.to = p.frame;
      cur.last = i;
      continue;
    }
    if (cur) done.push(cur);
    open.set(key, {id: p.id, kind: p.kind, from: p.frame, to: p.frame, detail: p.detail, severity: p.severity, count: 1, last: i});
  }
  for (const v of open.values()) done.push(v);
  return done.map((x) => ({id: x.id, kind: x.kind, from: x.from, to: x.to, detail: x.detail, severity: x.severity, count: x.count})).sort((a, b) => a.from - b.from);
}

// ---------------------------------------------------------------- static lint of the shot sources
/**
 * Lines of a shot source that draw a wire, cable, cord or lead (by name) without declaring it a data-wire or
 * using the engine's Wire: such a wire cannot be measured, so it is reported (warning) for a look at the frames.
 */
export function lintWires(src: string): {line: number; text: string}[] {
  const out: {line: number; text: string}[] = [];
  const lines = src.split('\n');
  const declared = /data-wire|<Wire\b|hangWire\(/.test(src);
  lines.forEach((l, i) => {
    if (/\b(wire|wires|cable|cables|cord|cords|lead|leads|electrode wires)\b/i.test(l) && /RCurve|RLine|<path|<line/.test(l + (lines[i + 1] ?? '')) && !declared) out.push({line: i + 1, text: l.trim().slice(0, 100)});
  });
  return out;
}
