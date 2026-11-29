# Contact, physics and the self-fixing loop

A drawn world must obey the eye's physics: a head lies on its pillow, a body on its mattress, hips on the seat,
a hand on what it holds, feet on the floor, an object on a surface (gravity), a wire plugged in at both ends,
nothing floating, nothing passing through something else, sizes that make sense, the right thing in front.

The engine enforces this three ways: **by construction** (the solvers and library props place things from their
anchors), **by measurement** (the gate `qa.contact` measures the drawn result on sampled frames) and **by eye**
(the gate `qa.review`: every beat looked at in full-resolution frames, contact and scene logic ticked).

Why all three: on 2026-11-29 video 010 of the first channel went out with a lab sleeper whose head floated beside
its pillow and sensor wires that arced from the head into the air, ending nowhere. Every check passed. The
framing check measures text and prop boxes against the frame edges, never one thing against another; the design
check reads the source statically; the old contact check covered only the exercise bike rig; the QA contact
sheets show each beat at 480 px, where a head 20 px off its pillow is a handful of pixels. The owner found both
errors on a phone. Lesson L21 of that channel.

## 1. By construction: anchors and solvers

`src/draw/contact.ts` (pure math, used by the drawings and the tests):

| Solver | What it returns |
|---|---|
| `restY(top, h, give)` | center y of something of half-height `h` resting on a surface whose top is `top` |
| `pillowOn(matTop, cx, rx, ry, give)` | a pillow lying on a mattress |
| `headOnPillow(pillow, r, sink, dx)` | the center of a head resting on the pillow (sunk `sink` px) |
| `lieAngle(head, s, hipY)` | the rotation that lays a Character from that head down to hips on the mattress |
| `lieFrom(head, s, rot)` | the Character origin (its feet) that puts the rotated rig's head exactly on `head` |
| `onCircle(c, r, deg)` | a point on a head's outline (electrodes, a hat brim) |
| `hangWire(a, b, sag, rise)` | the polyline of a cable from `a` to `b`, sagging under its weight, ending exactly on both |
| `solveArm`, `solveLeg` | two-bone IK for hands and feet (`Character` `hands`, `feet`, `LiveMascot` `char`) |

`src/draw/props.tsx`:

| Prop | Contact by construction |
|---|---|
| `Bed` | mattress and pillow anchors; the pillow rests on the mattress; the sleeper's head on the pillow (`bedHead()`); the blanket is a cover |
| `Pillow` | rests on the surface at `y`; declares itself the `pillow` anchor |
| `Lying` | a Character or the Mascot lying with its head on a given pillow and its hips on the mattress; only the head shows (a neck clip hides the body under the blanket you draw after it) |
| `Wire` | a wire, cable, cord or lead from `from` to `to`, both ends declared with their anchors (`fromAnchor`, `toAnchor`) |
| `Cot` | the head rests on the cot |

Never place a body part or a resting object by eye (`translate(-318,-238) rotate(-80)` with numbers tuned on a
contact sheet is how 010's head ended beside its pillow). Solve it from the anchor, so a change of the bed moves
the sleeper with it.

## 2. By measurement: declare, then the gate measures (`qa.contact`)

Declare in the drawing what touches what (the library props above do it for you):

```tsx
<g data-anchor="mattress">...</g>                                   // a support or attach point
<g data-anchor="pillow" data-contact="rest" data-contact-to="mattress">...</g>
<g data-contact="head" data-contact-to="pillow" data-contact-id="sleeper"><Character headOnly .../></g>
<g data-contact="seat" data-contact-to="chair">...</g>               // hips on a seat
<g data-contact="hand" data-contact-to="mug">...</g>                 // a held prop
<g data-contact="cover" data-contact-to="mattress">...blanket...</g>
<g data-contact="rest" data-contact-to="floor">...bed legs...</g>    // gravity (tag the floor data-anchor="floor")
<Wire from={electrode} to={jack} fromAnchor="electrode0" toAnchor="monitor-jack" id="lead0" />
```

`inkframe contactcheck <video>` (gate `qa.contact` on the qa stage) renders sampled frames with a probe
(`src/contactProbe.tsx`: the rig tags are on, so a head is measured by the Character's head, a seated body by its
torso) and judges every sample (`src/contactJudge.ts`):

| Kind | Rule | Fails as |
|---|---|---|
| `head` | the head's bottom on the pillow's top (air at most `gap` px, sunk at most `sink` of its height), its center over the pillow, drawn in front of it; head height against pillow height plausible (warning) | `floating`, `sunk`, `beside`, `occlusion`, `scale` |
| `seat`, `body`, `rest` | the bottom on the support's top, overlapping it, drawn in front (hard objects sink at most `hardSink`) | `floating`, `sunk`, `beside`, `occlusion` |
| `cover` | lies across the support's top edge | `floating`, `occlusion` |
| `hand`, `end` | touches its anchor (gap at most `gap` px) | `not-holding`, `dangling` |
| `data-wire` | exactly two ends, both anchored | `wire-ends` |
| any | its anchor is drawn in the frame | `no-anchor` |

Samples: every `contactEvery` frames (qa setting, default 10), the first and middle frame of every beat and the
last frame. A static lint warns on a wire, cable or cord drawn without `data-wire` or `Wire` (it cannot be
measured). A video with no declaration passes with a warning: older videos stay valid, new ones declare.

What it cannot measure: anything not declared, and the meaning of a picture. That is the third layer.

## 3. By eye: the full-resolution review (`qa.review`)

`inkframe framereview export <video>` extracts three full-size frames per beat (just after it starts, the middle,
just before it ends) to `build/qa/fullres/` and writes `build/qa/review.md`, one row per beat with its narration
line. Open every frame at full size (never only the contact sheets) and tick per beat:

- **viewed**: all three frames opened at full resolution;
- **contact**: heads on pillows, bodies on mattresses and seats, hands on held items, feet on the floor, objects on
  a support, wires attached at both ends, nothing floating or interpenetrating, plausible scale and occlusion;
- **logic**: the drawing shows what the narration line says (the lab sleeper of "healthy people were sent to bed
  early" is awake in a bed; "pushing a swing at the right moment" has the hand on the seat at the top of the swing);

and note `ok` or `FIX: <what>`. The gate `qa.review` fails while the sheet is missing, belongs to another render
(the render's size and time are stamped in it), has an unticked row or an open FIX.

## 4. The self-fixing loop (a standard step after every render)

When a check (`qa.contact`, `qa.review`, the owner) finds a contact or physics error, do all five steps, in order:

1. **Detect.** Name the beat, the time, the element, the rule it breaks (from `build/qa/contact.txt` or the review).
2. **Fix the shot.** Re-place it from its anchor with the solvers, never by nudging numbers until it looks right.
3. **Patch the root cause in the engine** so the same class of error cannot recur: the prop, pose or layout rule
   that let it happen (a library prop that placed a head by eye, a wire with free ends, a missing anchor). If the
   error came from a video's own kit drawing, generalize the fix into a library prop or solver when another video
   could hit it.
4. **Add a regression test** in the engine (`tests/draw/contact-anchors.test.tsx` holds 010's two errors): the
   old geometry must fail the judge, the new construction must pass it.
5. **Re-run the check** (`inkframe contactcheck`, re-export and re-review), then the gates. Record the lesson.

The loop is not done until step 5 passes on the final render.
