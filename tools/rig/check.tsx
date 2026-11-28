// The rig check: a theme's Mascot may draw things beside its Character only if they are meant to stay
// put. Everything that should move with the body (clothing, a hat, a name tag) belongs inside the
// Character: `bodyOverlay`, `headOverlay` or a HairFC. Drawn in a group beside it, it only gets the outer
// x, y and scale, and drifts against the bob and the breathing. Intentional static drawing (a measurement
// label, a puppet rod) is wrapped in `Static` (inkframe/draw/rig).
//
// No browser: the Mascot is rendered to markup with react-dom/server under RigTag, where Character tags
// its groups (data-rig) and Static marks its children (data-static). The caller makes useCurrentFrame()
// controllable (vi.mock('remotion') in a vitest file) and passes `setFrame`.
//
//   tests/draw/rig-coherence.test.tsx    every engine theme
//   inkframe rigcheck [video]            a project's own theme (tools/rigcheck.mjs)
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {RigTag} from '../../src/draw/rig';
import {MascotStyleProvider} from '../../src/mascot';
import type {MascotProps} from '../../src/types';

/** Elements that put ink on the picture. */
const DRAWN = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'image', 'use', 'foreignObject']);
/** Containers whose contents are never drawn in place (definitions, paint servers, filters). */
const DEFS = new Set(['defs', 'clipPath', 'mask', 'pattern', 'linearGradient', 'radialGradient', 'filter', 'symbol', 'marker', 'title', 'desc', 'style']);

export type RigScan = {
  /** Drawn elements outside every Character and every Static, as "<tag> in <g transform=...>". */
  loose: string[];
  /** Characters found (outermost only) and the Static markers. */
  characters: number;
  statics: string[];
  /** The bob transform of each Character, in order (two frames should differ). */
  bobs: string[];
};

/** Scan the markup of one render: what is drawn outside the Character groups. */
export const scanRig = (html: string): RigScan => {
  type Open = {name: string; free: boolean; parent: string};
  const stack: Open[] = [];
  const out: RigScan = {loose: [], characters: 0, statics: [], bobs: []};
  for (const m of html.matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/g)) {
    const [, close, name, attrs, self] = m;
    if (close) {
      stack.pop();
      continue;
    }
    const top = stack[stack.length - 1];
    const attr = (k: string) => attrs.match(new RegExp(`\\s${k}="([^"]*)"`))?.[1];
    const rig = attr('data-rig');
    const stat = attr('data-static');
    let free = top?.free ?? false;
    if (!free) {
      if (rig === 'character') {
        out.characters++;
        free = true;
      } else if (stat !== undefined) {
        out.statics.push(stat);
        free = true;
      } else if (DEFS.has(name)) free = true;
      else if (DRAWN.has(name)) out.loose.push(`<${name}> in ${top?.parent || '<svg>'}`);
    }
    if (rig === 'bob') out.bobs.push(attr('transform') ?? '');
    const t = attr('transform');
    const parent = name === 'g' && t ? `<g transform="${t}">` : top?.parent ?? '';
    if (!self) stack.push({name, free, parent});
  }
  return out;
};

export type RigIssue = {frame: number; props: string; what: string};
export type RigReport = {issues: RigIssue[]; renders: number; statics: string[]; bobs: string[][]};

/** The prop sets checked by default: standing, breathing with a pose and a tilt, flipped and walking, the head alone. */
export const RIG_PROPS: MascotProps[] = [
  {x: 960, y: 900, s: 1.15},
  {x: 960, y: 900, s: 1.15, breathe: 0.8, arms: 'wave', expr: 'curious', tilt: 6},
  {x: 700, y: 900, s: 1.15, flip: true, legs: 'walk', breathe: 0.8},
  {x: 960, y: 400, s: 1.35, headOnly: true},
];
/** Two idle frames about half a breath apart: the bob and the inhale differ. */
export const RIG_FRAMES = [10, 60];

/**
 * Render `Mascot` at each frame and prop set (with the video's mascot props `style`) and report every
 * element it draws outside its Character that is not marked Static, and a Mascot that draws no Character.
 */
export const checkMascotRig = (
  Mascot: React.FC<MascotProps>,
  {setFrame, frames = RIG_FRAMES, props = RIG_PROPS, style = {}}: {setFrame: (f: number) => void; frames?: number[]; props?: MascotProps[]; style?: Record<string, unknown>},
): RigReport => {
  const rep: RigReport = {issues: [], renders: 0, statics: [], bobs: []};
  for (const p of props) {
    const bobs: string[] = [];
    for (const f of frames) {
      setFrame(f);
      const html = renderToStaticMarkup(
        <RigTag.Provider value={true}>
          <MascotStyleProvider value={style}>
            <svg>
              <Mascot {...p} />
            </svg>
          </MascotStyleProvider>
        </RigTag.Provider>,
      );
      rep.renders++;
      const scan = scanRig(html);
      const label = JSON.stringify(p);
      if (!scan.characters) rep.issues.push({frame: f, props: label, what: 'no Character drawn (the rig check reads the Character groups)'});
      for (const l of new Set(scan.loose)) {
        rep.issues.push({frame: f, props: label, what: `${l} is drawn beside the Character and does not follow its bob and breathing: pass it as bodyOverlay or headOverlay, or wrap it in Static if it stays put on purpose`});
      }
      for (const s of scan.statics) if (!rep.statics.includes(s)) rep.statics.push(s);
      bobs.push(scan.bobs.join(' '));
    }
    rep.bobs.push(bobs);
  }
  return rep;
};
