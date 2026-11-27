// Lead-visual relay: each beat has ONE pictured lead; at a takeover the previous lead exits (or is
// demoted) while the next one enters, with a short overlap. A zoom, an entrance or a label inside a
// still-dominant picture is not a new lead.
import React from 'react';
import {useVideoConfig} from 'remotion';
import {Dim, Enter, Exit, Focus, Show} from '../draw/stage';
import {DIRECTING} from './defaults';
import type {MotionRole} from './isolate';

export type Takeover = 'wipe' | 'transform' | 'replace' | 'reframe' | 'contact';
/** The script field `lead` of a beat (docs/CONTRACT.md, section 7). */
export type LeadField = {id: string; takeover: Takeover; demotes?: string; hold?: string};

export type LeadProps = {
  id: string;
  /** Frame (of the Sequence) at which this lead takes over. */
  at: number;
  x?: number;
  y?: number;
  in?: Enter;
  exit?: Exit;
  /** Entrance travel in seconds (default DIRECTING.leadInS). */
  inS?: number;
  takeover?: Takeover;
  /** Keep the previous lead on screen, dimmed, instead of taking it out. */
  demote?: boolean;
  /** A reason that allows this lead to stay longer than DIRECTING.leadMaxS. */
  hold?: string;
  role?: MotionRole;
  reason?: string;
  children: React.ReactNode;
};

/** One lead inside a Relay. Outside a Relay it is a Show at `at` with a decisive entrance. */
export const Lead: React.FC<LeadProps> = ({id, at, x, y, in: inKind, exit, inS = DIRECTING.leadInS, role = 'information', reason, children}) => (
  <Show x={x} y={y} at={at} in={inKind} exit={exit} inS={inS} motion={{id, role, reason: reason ?? `lead ${id}`}}>
    {children}
  </Show>
);

export type RelaySpan = {id: string; in: number; out: number | undefined; exitFrames: number; demoted: boolean};

/**
 * The plan of a relay: when each lead enters and when its exit starts (the next lead's `at`), in frames.
 * A lead the next one demotes is not taken out: it stays to the end, dimmed by the Focus. The last lead
 * leaves at `end` (undefined: at the end of the beat, like any Show). Throws when the leads are not in
 * strictly increasing order, or when two leads share an id.
 */
export const relayPlan = (leads: {id: string; at: number; demote?: boolean}[], overlapFrames: number, end?: number): RelaySpan[] => {
  const ids = new Set<string>();
  leads.forEach((l, i) => {
    if (ids.has(l.id)) throw new Error(`Relay: lead id "${l.id}" is used twice; every takeover needs a new lead`);
    ids.add(l.id);
    if (i > 0 && !(l.at > leads[i - 1].at)) throw new Error(`Relay: lead "${l.id}" at ${l.at} does not come after "${leads[i - 1].id}" at ${leads[i - 1].at}`);
  });
  return leads.map((l, i) => {
    const next = leads[i + 1];
    const demoted = !!next?.demote;
    return {id: l.id, in: l.at, out: next && !demoted ? next.at : end, exitFrames: Math.max(1, overlapFrames), demoted};
  });
};

/** Leads that stay longer than `maxFrames` without a hold reason (the relay rule of kit/motion). */
export const relayLongLeads = (spans: RelaySpan[], holds: Record<string, string | undefined>, maxFrames: number, end: number): string[] =>
  spans.filter((s) => (s.out ?? end) - s.in > maxFrames && !holds[s.id]).map((s) => s.id);

/**
 * `<Relay overlap={0.35}>` sequences `<Lead>` children: each lead enters decisively at its `at`, and the
 * previous one exits under that entrance over `overlap` seconds (0.25 to 0.5), or dims when the new lead
 * has `demote`. Every lead is a declared principal-motion layer under its own id.
 */
export const Relay: React.FC<{overlap?: number; end?: number; children: React.ReactNode}> = ({overlap = DIRECTING.relayOverlapS, end, children}) => {
  const {fps} = useVideoConfig();
  const kids = React.Children.toArray(children).filter(React.isValidElement) as React.ReactElement<LeadProps>[];
  const leads = kids.map((k) => k.props);
  const plan = relayPlan(leads, Math.round(overlap * fps), end);
  return (
    <Focus at={leads.map((l) => [l.at, l.id] as [number, string])}>
      {leads.map((l, i) => {
        const span = plan[i];
        return (
          <Dim key={l.id} k={l.id} x={l.x} y={l.y}>
            <Show
              x={l.x} y={l.y} at={span.in} out={span.out} in={l.in} exit={l.exit}
              inS={l.inS ?? DIRECTING.leadInS} outS={span.exitFrames / fps}
              motion={{id: l.id, role: l.role ?? 'information', reason: l.reason ?? `lead ${l.id}`}}
            >
              {l.children}
            </Show>
          </Dim>
        );
      })}
    </Focus>
  );
};
