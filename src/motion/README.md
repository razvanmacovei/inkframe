# inkframe/motion: directing primitives

Good motion is decisive travel, then a readable hold; one lead per beat that hands over to the next;
starts that do not share one pulse; motion that has a reason. These primitives make that the easy path.
The checks that measure it are the `motion` module (`kit/motion/README.md`). `src/draw/motion.tsx` and
`src/draw/anim.tsx` keep working with their defaults unchanged.

| Primitive | File | One line |
|---|---|---|
| `track(rows)`, `useTrack` | `track.ts` | rows `[seconds, value, incomingCurve?]`, a linear outer clock with one curve per segment, ends held, validated (`trackErrors`) |
| `CURVES`, `cubicIn`, `cubicOut`, `cubicInOut`, `backOut(c1)` | `curves.ts` | q^3, 1 - (1 - q)^3, cubic in-out, back 1 + c3 u^3 + c1 u^2 (c1 1.7 or 2.2) |
| `Relay`, `Lead`, `relayPlan` | `relay.tsx` | one lead at a time: the outgoing lead exits (or dims, `demote`) under the incoming decisive entrance, overlap 0.25 to 0.5 s |
| `Stagger`, `staggerFrames` | `stagger.tsx` | child i starts `i * offset` (0.25 s) later; `exitOffset` delays the tails |
| `Gesture`, `useGesture`, `gestureTimes` | `gesture.tsx` | a pose anchored to a word: 0.13 s before, attack 0.13 s after, hold 0.28 s, release 0.3 s, rest otherwise |
| `atWord`, `atWordInScene`, `beatStartFrame` | `words.ts` | a word's start as a frame of the shot or of the scene stage |
| `Connector`, `connectorGeometry` | `connector.tsx` | an arrow whose tail stays on its source and whose tip lands within 24 units of its target, every frame |
| `twoBone`, `stableSide`, `solvePath`, `ikArm`, `trackRig`, `assert*` | `ik.ts` | two-bone IK with fixed bones, clamped (and reported) out of reach, no elbow flip, joint speed and head turn bounds |
| `SquashHit`, `squashScale`, `Flatten` | `squash.tsx` | contact squash capped at 0.18 around the contact point; flattening is a named gag (entry, extreme, recovery) |
| `actionErrors`, `actionTrack` | `action.ts` | the action card of a beat, validated; a physical action's phases as a track |
| `mouthOpen`, `wordLevels`, `blinkStarts`, `headDip`, `eyesLead`, `MOOD_EXPR` | `face.ts` | mouth from `speech-levels.json`, blinks every 2.4 to 4.2 s, 3 and 5 degree dips, eyes first, discrete moods |
| `Act`, `MotionDecl`, `ISOLATING` | `isolate.tsx` | `motion={{id, role, reason}}`: only declared layers earn principal-motion credit; the isolate render mode |
| `ShotCam`, `shotCam`, `frameOn`, `moveErrors`, `SHOT_SIZES`, `MOVE_KINDS`, `ShotSeq`, `shotOpacities`, `Framed` | `shot.tsx` | film shot grammar: `ShotSeq` joins full-frame shots with a short dissolve (8 to 12 frames reads as a cut and passes the pops check); a start framing plus moves (`cut`, `pan` for an establishing pan, `push` in, `pull` out, `hold`) inside world bounds; `frameOn` puts a subject box on a third line with headroom at a shot size; no shot needs the mascot; `Framed` gives an element its framing-check role (`label`, `key`, `prop`, `set`, `bleed`, `free`; a `prop` is never shown cut by the frame, `bleed` scenery may run off it) |
| `DIRECTING` | `defaults.ts` | every default above, with its source |

Extensions of existing components (all opt-in, defaults unchanged): `Show` `inS` / `outS` (decisive
entrance and cubic-in exit in seconds) and `motion`; `LiveMascot` `motion`; `Jolt`, `Squash`, `Reaction`
`tailDelay` (hold the extreme before the recovery); `Anticipate` `phases` (pull back, travel, settle in
frames); `Drop` `fallS`; `Camera`, `ZoomIn`, `Pan` `purpose` and `landsOn`; `Character` `speechLevels`, `mood` and
`ik` (fixed-length arms by two-bone IK on the pose's elbow side, with the rig assertions reporting).

**Stage shots and the design check.** When a scene films its beats as full-frame `ShotSeq` shots on the stage and
leaves the beat's `shots` entry to the labels (or to nothing), give each stage shot the beat it cuts in on (`beat: N,`
in its entry). `inkframe design` then credits that beat with the cut and with what moves inside the shot (entrances,
the mascot, a `pan`, `push` or `pull`, a timed change through `interpolate` or a kit helper built on it).

## One beat, worked

The beat: *"Then a reward locks the loop in place."* In `script.json` (scene `example`, beat 2):

```json
{"text": "Then a reward locks the loop in place.",
 "lead": {"id": "prize", "takeover": "replace"},
 "action": {"kind": "physical", "meaning": "the reward closes the loop", "before": "the guide alone",
            "change": "a check drops on 'reward' and lands with a squash", "hold_exit": "it rests while the arrows close the loop",
            "phases": {"anticipation": 0.55, "contact": 0.85, "consequence": 0.95, "delayed_response": 1.25, "recovery": 1.7}}}
```

The shot, rendered as beat 2 of scene `example` in `examples/motion-demo` (`videos/demo/shots/example.tsx`,
quoted as is; frames are relative to the shot, `TL` is `@video/timeline.json`):

```tsx
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {Check} from 'inkframe/draw/props';
import {Connector, Gesture, Lead, Relay, Stagger, actionTrack, atWord, squashScale, track} from 'inkframe/motion';

const PHASES = {anticipation: 0.55, contact: 0.85, consequence: 0.95, delayed_response: 1.25, recovery: 1.7};
const drop = track(actionTrack(PHASES)); // the action card, as a track

const Reward: React.FC = () => {
  const f = useCurrentFrame();
  const a = drop(f / 30); // 0 rest, -0.12 windup, 1 contact, 1.08 overshoot
  const y = 260 + (500 - 260) * Math.min(1, a);
  const {sx, sy} = squashScale(Math.max(0, a - 1) * 1.5, 0.5); // capped at 0.18, pivot on the contact point
  return (
    <g transform={`translate(1470,${y + 80}) scale(${sx},${sy}) translate(-1470,${-y - 80})`}>
      <Check x={1470} y={y} />
    </g>
  );
};

export const LocksTheLoop: Sh = () => {
  const {fps} = useVideoConfig();
  const word = atWord(TL, 'example', 2, 'reward'); // the frame of the word in this shot
  const lands = Math.round(PHASES.contact * fps);
  return (
    <>
      <Relay overlap={0.35}>
        <Lead id="guide" at={0} x={1000} y={900} in="rise" role="actor" reason="the routine">
          {/* points on "reward", rests otherwise */}
          <Gesture at={word} pose="point" char={{x: 1000, y: 900}} />
        </Lead>
        <Lead id="prize" at={word - 4} x={1470} y={500} demote role="information" reason="the reward lands on its word">
          <Reward />
        </Lead>
      </Relay>
      {/* each arrow starts as its target lands, 0.25 s apart: no shared pulse */}
      <Stagger at={lands} offset={0.25}>
        <Connector from={[1110, 600]} to={[1360, 520]} seed="a1" />
        <Connector from={[1430, 610]} to={[1060, 800]} bend={-0.25} seed="a2" />
      </Stagger>
    </>
  );
};
```

What makes it read: one lead at a time (the mascot dims under the reward instead of competing); the
reward's travel is 0.3 s, then it holds; the gesture is tied to the word, not stretched across the
sentence; the two arrows start one after the other, each as its target lands; no camera move stands in
for action. `examples/motion-demo` has the same three beats authored the old way and this way, with the
numbers of every check. Beats 0 and 1 of the same scene render the talking mascot (`speechLevels`,
`mood`, `Gesture`, `headDip`, `Jolt` `tailDelay`, `ik`) and the `Flatten` gag with a `Squash` `tailDelay`.

## Do not

- **A continuous acted tableau with small limb moves.** Small arm swings and wiggles across a whole
  beat are not an action. Give the beat one action card with a before, a change and a hold.
- **Smooth but slow, everything peaks together.** One long ease over the sentence (`dur={d}`), and
  every element on the same `at` with the same spring. Travel decisively (0.11 to 0.3 s), hold, and
  stagger the secondary layers (`Stagger`, `tailDelay`).
- **Perpetual jitter.** Float, a looping wiggle or a pulsing zoom as "life". Idle loops earn no motion
  credit (the isolate render freezes them).
- **The same build in every shot.** Title, icon, underline, again. Vary what leads: an object, a
  diagram, the character.
- **Everything shown at once, then a wobble.** A full frame popped in on frame 8, then nothing but
  drift. Build in steps, each with its reason.
- **Recap panels that fill time.** A panel repeating what was just shown is not a beat. Cut it or give
  it a new lead.
- **Camera drift as motion.** A camera push with no `purpose` and `landsOn`, over 6.5 % (rarely 10 %),
  or chained punch-ins. Cameras earn no credit; a cut under 0.9 s needs a stated purpose.
- **Stretching a squash.** Over 0.18 is the `Flatten` gag, named and timed, never a side effect.
