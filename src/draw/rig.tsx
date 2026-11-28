// The rig as seen from outside a Character: where its hands and head are on screen this frame, and the
// markers the rig check (tools/rig/check.tsx) reads. Pure helpers and two contexts; no drawing of its own.
//
//   RigReport  LiveMascot listens here: the first Character drawn under it reports its pose (the theme's
//              own seed and props included), so `over` gets the hands and the head where they are drawn.
//   RigTag     the rig check turns it on: Character tags its groups (data-rig) and Static marks a theme's
//              intentional static drawing (data-static). Off, both add nothing: the markup is unchanged.
import React, {createContext, useContext} from 'react';

export type RigPt = [number, number];

/** The body motion of a Character on one frame (character units: feet at y=0, head center at y=-300). */
export type RigPose = {
  /** The idle bob: the whole body is drawn in translate(0, bob). */
  bob: number;
  /** Breathing depth (CharProps.breathe as a number, 0 = off) and the inhale phase 0..1. */
  depth: number;
  inhale: number;
  /** How far the head and the arms rise with the breath (negative = up). */
  lift: number;
  /** The torso's breathing transform (a swell up from the hips), undefined without breathing. */
  breath: string | undefined;
  /** Head tilt in degrees, about the neck (head units 0, 80). */
  tilt: number;
  /** The two arms [back, front] as drawn: shoulder, elbow, hand (before the bob). */
  arms: [RigPt[], RigPt[]];
  /** The hand centers [back, front] as drawn (before the bob). */
  hands: [RigPt, RigPt];
};

/** A Character's pose with its placement: what it reports to a RigReport listener. */
export type RigSeen = {pose: RigPose; x: number; y: number; s: number; flip: boolean; rotate: number};

/** A point in character units (inside the bob) to screen units, through the Character's x, y, s, flip, rotate and bob. */
export const rigToScreen = (r: RigSeen, [px, py]: RigPt): RigPt => {
  const a = (r.rotate * Math.PI) / 180;
  const ly = py + r.pose.bob;
  const rx = px * Math.cos(a) - ly * Math.sin(a);
  const ry = px * Math.sin(a) + ly * Math.cos(a);
  return [r.x + (r.flip ? -r.s : r.s) * rx, r.y + r.s * ry];
};

/**
 * The head on screen: its center and its rotation. Something drawn in head units (center 0,0, radius 96)
 * at `translate(x,y) rotate(tilt) scale(flip ? -s : s, s)` sits on the head, tilt, lift and bob included.
 */
export const rigHead = (r: RigSeen): {x: number; y: number; tilt: number} => {
  const t = (r.pose.tilt * Math.PI) / 180;
  // the head center turns about the neck (head units 0, 80)
  const [x, y] = rigToScreen(r, [80 * Math.sin(t), -300 + r.pose.lift + 80 * (1 - Math.cos(t))]);
  const tilt = r.rotate + r.pose.tilt;
  return {x, y, tilt: r.flip ? -tilt : tilt};
};

/** Character reports its pose here (LiveMascot listens, for `over`). */
export const RigReport = createContext<((seen: RigSeen) => void) | null>(null);

/** On in the rig check: Character tags its groups with data-rig and Static marks static drawing. */
export const RigTag = createContext(false);
export const useRigTag = () => useContext(RigTag);

/**
 * Drawing of a theme's Mascot that stays put on purpose while the body bobs and breathes (a measurement
 * label, a puppet rod), outside the Character. `why` says what it is. It draws its children unchanged;
 * in the rig check it marks them, so the check does not report them as drifting.
 */
export const Static: React.FC<{why: string; children?: React.ReactNode}> = ({why, children}) =>
  useContext(RigTag) ? <g data-static={why}>{children}</g> : <>{children}</>;
