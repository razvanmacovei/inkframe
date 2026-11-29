# motion (always on)

Directing checks: the script fields of section 7 of `docs/CONTRACT.md` (Motion), static lints on the shot
source, and render checks that draw each declared layer alone. The primitives they check are in
`src/motion/` (`inkframe/motion`, see `src/motion/README.md`). Every gate ships with
`"severity": "warn"` until calibrated on real videos.

## Commands and gates

`inkframe motion fields|lint|check|opening|levels <video>`

| Gate | Stage | Tool | What fails |
|---|---|---|---|
| `motion.fields` | check | `tools/motion/fields.py` | a malformed `lead`, `action`, `holds` or `hook`; the same lead on two beats in a row; a lead over `leadMaxS` without `lead.hold`; physical phases that do not increase on distinct frames |
| `motion.lint` | design | `tools/motion/lint.py` | camera moves without `purpose` and `landsOn`, pushes over the bound, cuts under `cutMinS` without a stated purpose, chained punch-ins, motion stretched over the beat, long entrances, shared starts, everything at once, squash over the cap, motion declared on text, Float, the same Title plus Tag build, no declared layer |
| `motion.principal` | qa | `tools/motion/principal.py` | a stretch longer than `gapMaxS` with no credited motion inside a scene (declared holds excepted; a standing mascot with no declared action is skipped); only decisive moves (at most `decisiveMaxS`) earn credit |
| `motion.simultaneity` | qa | same render | more than `simultaneityMax` layers starting together with the same duration inside a beat |
| `motion.relay` | qa | same render | a lead not on screen in time, an outgoing lead that neither exits nor dims, a lead on screen too long |
| `motion.opening` | qa | `tools/motion/opening.py` | no change inside the focal region in the first `openingS` seconds or in a `hook` beat |

`check` renders every declared layer alone (input prop `isolate`, `tools/motion/isolate.mjs`, a
temporary bundle with no cache) into `build/motion/iso/<id>/`, then writes `build/motion/report.json`.
The two gates after `motion.principal` reuse those frames (`--no-render`). `levels` writes
`speech-levels.json` from `audio/narration.wav` (numpy and `wave` only) for the rig's `speechLevels`.

## Settings

Every threshold is a setting (`modules.motion` in the project config, or a profile). "theirs" =
measured in the studied engine (a 1280-unit plane at 30 fps, rescaled where it is a distance); "ours"
= a proposal to calibrate.

| Setting | Default | Source | Meaning |
|---|---|---|---|
| `wordsPerSecond` | 2.6 | ours | beat length estimate before the voice stage (fields) |
| `leadMaxS` | 5.4 | ours | longest a lead stays without `lead.hold` (top of the 2.0 to 5.4 s cadence of the reference channels) |
| `leadInMaxS` | 1.0 | ours | the beat's lead is dominant within this long of its beat start (it may land on its word) |
| `relayExitMaxS` | 0.6 | ours | the outgoing lead has left or dimmed this long after the takeover (overlap 0.25 to 0.5 s, theirs, plus margin) |
| `relayDropShare` | 0.5 | ours | a lead is dominant while its ink is over this share of its peak; "left or dimmed" is under it (a Dim keeps about 0.3) |
| `entranceMaxS` | 0.3 | ours | longest entrance travel (theirs: entrances 0.11 to 0.28 s) |
| `entranceMaxShare` | 0.35 | ours | a literal `inS` is also under this share of its beat (lint) |
| `pushMax` | 0.065 | theirs | largest camera push (6.5 %) |
| `pushRareMax` | 0.10 | theirs | a rare push may reach 10 % |
| `accentMaxS` | 0.2 | theirs | an impact accent is shorter than this and is not counted as a push |
| `cutMinS` | 0.9 | theirs | a beat (a cut) shorter than this needs a stated purpose: `// cut: <why>` in its shot |
| `squashMax` | 0.18 | theirs | largest plain squash amount |
| `sameStartMax` | 2 | ours | elements of a shot allowed on one literal start frame without a Stagger |
| `allAtOnceMin` | 5 | ours | this many elements entering in the first frames reads as "everything at once" |
| `allAtOnceFrames` | 10 | ours | the "first frames" of the rule above |
| `sameBuildShare` | 0.8 | ours | share of a scene's shots with the same Title plus Tag build that warns |
| `isolateScale` | 0.5 | ours | scale of the isolate renders (960 px wide, close to their 1280 plane) |
| `sampleEveryFrames` | 2 | ours | isolate sample step (15 samples per second) |
| `paintMinPixels` | 8 | theirs | a step is motion when at least this many pixels change... |
| `paintDelta` | 12 | theirs | ...by more than this in a channel (0..255) |
| `wideShare` | 0.9 | theirs | a layer whose painted box spans this share of the width earns nothing |
| `windowS` | 2.25 | theirs | rolling window length |
| `stepS` | 0.25 | theirs | rolling window step |
| `gapMaxS` | 5 | ours | longest stretch with no credited motion on a prop, an information layer, or an acting mascot (a standing mascot does not fail the gap; the qa pixel check allows 8 s and counts camera drift) |
| `decisiveMaxS` | 1.0 | ours | a move earns credit only when it lasts at most this long (theirs: entrances 0.11 to 0.28 s, exits up to 0.53 s, a whole gesture about 0.84 s) |
| `moveFloor` | 0.25 | ours | a run of motion is split into moves where its step falls under this share of its peak (settles and holds are not travel) |
| `simultaneityMax` | 2 | ours | layers allowed to share a start and a duration in one beat |
| `simultaneityDurShare` | 0.5 | ours | two durations are "the same" within this share of the longer (the paint test ends a small element's spring sooner than a big one's) |
| `keepFrames` | true | ours | keep `build/motion/iso/` after the check (the later gates read it) |
| `openingS` | 3.0 | theirs | the opening window |
| `openingWidth` | 320 | theirs | frames are measured at this width |
| `openingSampleFps` | 10 | ours | samples per second in the window |
| `openingMeanMin` | 0.012 | theirs | mean difference inside the focal region (0..1) |
| `openingChangedMin` | 0.025 | theirs | share of focal pixels that changed |
| `openingOutsideMaxRatio` | 0.35 | theirs | change outside the region, at most this share of the change inside |
| `changedDelta` | 0.08 | ours | a pixel "changed" when it moves by more than this (0..1) |
| `focalBox` | [0.2, 0.12, 0.8, 0.82] | ours | the focal region, fractions x0, y0, x1, y1 (the caption band is always masked) |
| `levelPercentile` | 95 | ours | speech levels are normalized by this percentile of the voiced frames |

The primitives' own defaults (relay overlap 0.35 s, lead entrance 0.2 s, stagger 0.25 s, gesture
0.13 / 0.13 / 0.28 / 0.30 s, connector tolerance 24 units, mouth closed below 0.09, blinks every 2.4 to
4.2 s, head dip 3 and 5 degrees, head turn 20 degrees and 7 per frame) are in `src/motion/defaults.ts`
with the same source notes.

## Script fields

```jsonc
{"text": "The chain snaps.",
 "lead": {"id": "chain", "takeover": "replace", "demotes": "clock", "hold": "optional reason"},
 "action": {"kind": "physical", "meaning": "the habit breaks", "before": "a whole chain", "change": "one link snaps",
            "hold_exit": "the halves rest, then fall away", "sound": "snap",
            "phases": {"anticipation": 0.3, "contact": 0.6, "consequence": 0.75, "delayed_response": 1.1, "recovery": 1.6}},
 "holds": [{"reason": "the number must read", "from": 1.8, "until": 3.6}],
 "hook": true}
```

Times are seconds from the beat start. A shot layer declares its motion with
`motion={{id: "chain", role: "prop", reason: "snaps on the word snaps"}}` (Show, LiveMascot, Act) or is
a `<Lead id="chain">` of a Relay; the lead id of the script names that layer.
