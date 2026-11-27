# motion-demo

The same three beats authored twice, on the default theme, plus a worked-example scene, in one video of
41.9 s:

> A habit starts with a tiny cue. / The cue sets off a routine, almost on its own. / Then a reward
> locks the loop in place.

- **scene `old`** (0.4 to 11.0 s): the way reviewers called chaotic. Every shot is a Title plus Tag
  build; title, tag, prop and note enter on the same frame with the same spring; a camera push drifts
  over the whole beat (`dur={d}`); one move eases across the whole sentence; no lead, no relay.
- **scene `new`** (13.6 to 24.2 s): `inkframe/motion`. A `Relay` hands the lead from the clock to the
  mascot to the reward: the clock slides out (cubic in, 0.35 s) under the mascot's 0.2 s entrance, then
  the mascot dims under the reward (`demote`); the clock's drop is the beat's action card turned into a
  `track` (windup, cubic-in fall, squash on contact, a 0.2 s ring accent, rest); the mascot recoils 2
  frames after it lands; it points on the word "reward" (gesture timing); the two loop arrows are
  `Connector`s in a `Stagger`, 0.25 s apart, starting as the reward lands; no camera move. Beat 0
  declares a hold (`holds`, 1.2 to 3.4 s): the landed clock reads before the mascot answers it.
- **scene `example`** (26.8 to 37.4 s, `videos/demo/shots/example.tsx`): what the first two scenes do
  not show. Beat 0, a talking mascot: the mouth follows voice levels (`wordLevels` stands in for
  `speech-levels.json`, the narration here is silent), `mood="curious"` with the natural blink, a
  `Gesture` on "explains" with a head dip, a `Jolt` with `tailDelay` and a reaction dip on "idea", and
  the arms on fixed bones (`ik`). Beat 1, the `Flatten` gag: a book falls on its action card's track,
  the gremlin flattens (entry, extreme, recovery), the book squashes on contact and holds it
  (`Squash` `tailDelay`), then leaves on its own tail before the gremlin. Beat 2 is the worked beat of
  `src/motion/README.md`, the same code.

```
bash make-audio.sh                    # silent narration as long as the timeline
../../bin/inkframe render demo        # videos/demo/video.mp4 (not committed)
../../bin/inkframe qa demo            # the existing metrics
../../bin/inkframe motion fields|lint|check|opening demo
```

`timeline.json` is hand-written (even word spacing). Shots: `videos/demo/shots/index.tsx`.

## Old against new

Existing metrics: `inkframe qa` (2 fps, grayscale 1/8, captions masked; per scene with the same
functions). New checks: the `motion` module (`kit/motion/README.md`).

| Metric | old | new | Reads |
|---|---|---|---|
| qa: motion events per minute | 79.6 | 11.4 | the old pixel metric rewards the drifting camera (qa fails the new scene, under 12) |
| qa: longest static hold | 0.0 s | 1.0 s | the drift never lets the old scene hold still |
| qa: new compositions (mean between) | 0 (10.5 s) | 1 (5.2 s) | the relay changes the picture; the drift does not |
| qa: pops | 0 | 0 | |
| motion.fields | no lead, no action | 3 leads, 1 physical action card, valid | |
| motion.lint warnings | 9 | 0 | old: camera without purpose, 12 % push, 2 x stretched over the beat, 3 x same start, all at once, same build |
| motion.principal: longest gap with no credited motion | 3.2 s (FAIL) | 2.2 s (pass) | cameras, boil and idle loops frozen, and only decisive moves (at most 1.0 s) earn credit: the old sentence-long ease (2.9 s) earns nothing |
| motion.principal: credited motion samples | 52 | 60 | |
| motion.simultaneity: shared pulses | 1 (heart, check, arrow at 7.87 s) | 0 | |
| motion.relay | no lead declared | 3 leads: the clock is gone 0.4 s after the takeover, the mascot dims; none leads over 5.4 s | |
| motion.opening (first 3 s / hook beat) | 0.066 mean, 13.3 % changed, outside 13 % of inside | 0.019, 3.5 %, 27 % | both pass; the old opening's change includes the drift |

What the table says: the old scene scores far higher on the old pixel-density number because the
camera never stops. The new checks freeze the camera and the idle loops, credit only declared actors,
props and information layers, and only their decisive moves. They then show the old scene's motion as
pops at the beat starts, one stretched ease and a shared pulse, with no lead to follow: a 3.2 s gap
fails. The new scene keeps every credited gap under 2.5 s (its one longer rest is a declared hold),
never peaks three layers together, and hands over one lead per beat. The `example` scene passes the
same checks: longest credited gap 2.0 s, no shared pulse, no lint, 6 leads hand over cleanly across
the video. Its falling book is one 1.4 s move (fade in, windup, fall, ride, squash) and earns no credit
of its own; the gremlin's flattening carries the beat.

The new scene's qa events per minute read 17.1 when it was the last scene and read 11.4 now. Its frames
are identical in both renders (bisected on a clean copy). The difference is qa's last 2 fps step of the
scene window: when the end card followed the scene, that step reached the card's first frames and
counted as one more event (3 instead of 2 in 10.55 s). 11.4 is the honest figure. Two of the scene's
decisive moves (the mascot's recoil, the reward's pop) land at a step of 5.94, just under qa's
`eventStep` of 6.0, because qa measures how much of the frame changes, not how decisively.

Thresholds are the module defaults; every check is a warning until calibrated on real videos. Four
were set while looking at this demo: `decisiveMaxS` (1.0 s) and `moveFloor` (0.25), `leadInMaxS` (1.0 s, so a lead may land on its word) and
`simultaneityDurShare` (0.5, because the paint test ends a small element's spring sooner than a big
one's). The old scene's layers carry `motion` declarations only so the render checks can measure them;
an old video would declare none (`motion.lint` warns `[undeclared]`).
