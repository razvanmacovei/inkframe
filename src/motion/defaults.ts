// Default timings of the directing primitives, in seconds unless noted. "theirs" = measured in the
// studied engine (rescaled from a 1280-unit plane to 1920 where it is a distance), "ours" = a proposal
// to calibrate. The thresholds of the checks are module settings (kit/motion/module.json); these are the
// values the primitives draw with.
export const DIRECTING = {
  /** Relay: outgoing exit under the incoming entrance (theirs: 0.25 to 0.5 s). */
  relayOverlapS: 0.35,
  /** Relay: the decisive entrance of a lead (theirs: 0.11 to 0.28 s). */
  leadInS: 0.2,
  /** Relay: longest a lead stays without a declared hold (ours). */
  leadMaxS: 5.4,
  /** Stagger: chain items 0.24 to 0.26 s apart (theirs). */
  staggerS: 0.25,
  /** Gesture, anchored to a word (theirs). */
  gesture: {anticipationS: 0.13, attackS: 0.13, holdS: 0.28, releaseS: 0.3},
  /** Connector: the tip lands within this distance of its target (theirs: 16 units of 1280, here 24 of 1920). */
  connectorTolerance: 24,
  /** Connector: gap left between the tip and the target, inside the tolerance (ours). */
  connectorGap: 12,
  /** Connector: the line grows from tail to tip over this long (ours, inside the entrance band). */
  connectorGrowS: 0.22,
  /** Squash: the largest amount a plain squash may use (theirs). */
  squashMax: 0.18,
  /** Rig: head turn bound and step per frame at 30 fps, degrees (theirs). */
  headTurnMaxDeg: 20,
  headTurnStepDeg: 7,
  /** Face: the mouth is closed below this voice level (theirs). */
  mouthClosedBelow: 0.09,
  /** Face: blink interval range (theirs). */
  blinkEveryS: [2.4, 4.2] as const,
  /** Face: head dip on a key word and on a reaction, degrees (theirs). */
  dipWordDeg: 3,
  dipReactionDeg: 5,
  /** Face: the eyes lead a head move by this many frames (ours). */
  eyeLeadFrames: 3,
  /** Camera: the usual push-in (zoom ratio minus 1); the same as the motion setting pushMax, the lint bound. */
  pushMax: 0.065,
  /** Camera: the rare, bigger push (a zoom on a detail); the same as the motion setting pushRareMax. */
  pushRareMax: 0.1,
  /** Camera: a zoom on a detail lands within this long, then holds (the motion setting decisiveMaxS). */
  cameraLandS: 1.0,
} as const;
