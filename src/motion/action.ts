// The action card: what one beat's action means and how it plays. A script field on a beat
// (docs/CONTRACT.md, section 7), validated by tools/motion/fields.py on the check stage and here.
import {TrackRow} from './track';

export const PHASES = ['anticipation', 'contact', 'consequence', 'delayed_response', 'recovery'] as const;
export type Phase = (typeof PHASES)[number];
/** Phase times in seconds from the beat start. */
export type PhaseTimes = Record<Phase, number>;

export type ActionCard = {
  kind: 'physical' | 'visual';
  /** What the action says (the idea it carries). */
  meaning: string;
  /** The picture before. */
  before: string;
  /** What changes. */
  change: string;
  /** How the result holds, then leaves. */
  hold_exit: string;
  sound?: string;
  /** Physical actions only. */
  phases?: PhaseTimes;
};

/** Every problem with an action card, empty when valid. Phases must land on distinct, increasing frames. */
export const actionErrors = (card: unknown, fps = 30): string[] => {
  const errs: string[] = [];
  if (!card || typeof card !== 'object') return ['action must be an object'];
  const c = card as Record<string, unknown>;
  if (c.kind !== 'physical' && c.kind !== 'visual') errs.push('action.kind must be "physical" or "visual"');
  for (const k of ['meaning', 'before', 'change', 'hold_exit']) {
    if (typeof c[k] !== 'string' || !(c[k] as string).trim()) errs.push(`action.${k} must be a non-empty string`);
  }
  if (c.sound !== undefined && typeof c.sound !== 'string') errs.push('action.sound must be a string');
  if (c.kind === 'physical') {
    const p = c.phases as Record<string, unknown> | undefined;
    if (!p || typeof p !== 'object') errs.push('a physical action needs phases: ' + PHASES.join(', '));
    else {
      let prev: number | null = null;
      for (const k of PHASES) {
        const v = p[k];
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          errs.push(`action.phases.${k} must be a number (seconds from the beat start)`);
          continue;
        }
        const fr = Math.round(v * fps);
        if (prev !== null && fr <= prev) errs.push(`action.phases.${k} (frame ${fr}) must come after the previous phase (frame ${prev})`);
        prev = fr;
      }
    }
  } else if (c.phases !== undefined) errs.push('only a physical action has phases');
  return errs;
};

/** Values of a physical action at each phase (a 0..1 amount, overshoot and settle included). */
export type PhaseValues = Record<Phase, number> & {rest: number; windup: number};
export const DEFAULT_PHASE_VALUES: PhaseValues = {rest: 0, windup: -0.12, anticipation: 0, contact: 1, consequence: 1.08, delayed_response: 0.97, recovery: 1};

/**
 * A physical action's phases as a track (seconds from the beat start): rest until anticipation, a windup
 * halfway to contact, a fast cubic-in into contact, the consequence overshoot, a delayed response, then
 * recovery. Feed it to `track()` and map the amount onto any property.
 */
export const actionTrack = (phases: PhaseTimes, v: Partial<PhaseValues> = {}): TrackRow[] => {
  const val = {...DEFAULT_PHASE_VALUES, ...v};
  const errs = actionErrors({kind: 'physical', meaning: '-', before: '-', change: '-', hold_exit: '-', phases});
  if (errs.length) throw new Error('actionTrack: ' + errs.join('; '));
  const wind = (phases.anticipation + phases.contact) / 2;
  return [
    [phases.anticipation, val.rest],
    [wind, val.windup, 'out'],
    [phases.contact, val.contact, 'in'],
    [phases.consequence, val.consequence, 'out'],
    [phases.delayed_response, val.delayed_response, 'inOut'],
    [phases.recovery, val.recovery, 'inOut'],
  ];
};
