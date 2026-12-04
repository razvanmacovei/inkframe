---
name: render-video
description: Render a video or a vertical Short with the engine and QA it with the engine checks and frame inspection, from setup and sound to the sample check, the full render, the generated docs and the contact sheets. Use when asked to render, re-render, export, check or QA a video or a Short, or as the render stage of create-video.
---

# Render and QA

Input: a video folder with `script.json`, `timeline.json`, `shots/` and the voice cache. Output: `video.mp4` (the picture plus `audio/mix.wav`), the generated docs (`script.md`, `captions.srt`, `chapters.txt`), the thumbnail stills when `shots/thumbnails.tsx` exists, and the QA reports under `build/`.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. Render, docs and QA are core and always on. Modules that are on add gates around them, and after gates run only inside `inkframe all <video>`:
- `script` on: the `qa` stage also re-checks banned words, the loops on the real timings and the real runtime. `script` off: do those by reading (section 5).
- `assets` on: the manifest gate runs on the `assets` stage, before the typecheck. `assets` off: skip it.
- `thumbnail` on: the phone-size check is reported at the `qa` stage as warnings; its hard gate is at the `publish` stage. `thumbnail` off: no thumbnail check, and the stills are only rendered if the video has thumbnails.
- `reference` on: the comparison against the project's reference target is reported as a warning.
- `topic` on: the topic gate guards the `check` stage, so a full `inkframe all` on a video without a passing scorecard stops before anything is spent.

Read the project's `CLAUDE.md` for what the look must be, so the sheets can be judged against it.

## 1. Preconditions
- A few GB of free disk (frames, WAVs, the browser the renderer downloads on its first run).
- `inkframe doctor` is clean. If `node_modules` or the Python environment is missing: `inkframe setup` (once per machine; the engine has one `node_modules`, at its root).

## 2. Audio
```
inkframe voice <video>     # instant if the cache is current; rebuilds audio/narration.wav
inkframe sound <video>     # music, effects, the mix, sound-manifest.json, credits.md
```
Sound is documented in `sound/README.md`. To change only the audio of a finished render, run `inkframe sound <video>` and then `inkframe mux <video>`: no frame is rendered again.

## 3. Design check, typecheck and the sample check
```
inkframe design <video>                 # static checks: palette, fonts, motion events, enter and exit, safe area
inkframe typecheck <video>
inkframe render <video> --frames=a-b    # a partial render, in seconds instead of minutes
```
**Sample check, before the full render.** Render and look at three places: the hook (the first seconds), one mid section (a stretch in the middle of a chapter) and one section transition (from just before to just after a chapter card). Take the frame numbers from `timeline.json`. From each clip extract a handful of stills around the beat changes and the card, tile them, and look at every sheet:
- no element appears without an entrance, nothing vanishes in one frame;
- at most one element in focus (the old one has left or dimmed);
- nothing outside the safe area or under the captions;
- the mascot looks consistent and calm in every still (the expression fits; blink and a small idle are enough; do not add acting just to look busy);
- the card enters and leaves smoothly.
Fix problems now, while a render takes seconds. With `owner` on, `owner-feedback` pre-reviews the same samples (its Animation block).

## 4. Full render, docs, stills
```
inkframe render <video>     # silent picture -> build/picture.mp4, then the mux with audio/mix.wav -> video.mp4
inkframe docs <video>       # script.md, captions.srt, chapters.txt from the real timings
inkframe stills <video>     # the thumbnails, when shots/thumbnails.tsx exists (see thumbnails-and-titles)
```
A full render takes several minutes. Run it in the background and wait for it. Never start a second render in parallel. The generated docs are never edited by hand: edit `script.json` and regenerate.

Or run the whole chain with its gates: `inkframe all <video> --from typecheck --to qa` (it runs `motionqa` right after `render`).

**Does every beat move.** Right after the render, run `inkframe motionqa <video>` (the `motionqa` stage does it inside `inkframe all`). It samples five frames across every beat and reports the motion of each in `build/qa/motion-beats.txt`. A FAIL is a beat that holds still for longer than `motion.beatStaticFailS` (3 s): fix the shot, never the threshold. Give it visible action that carries the line (a build, a move, a reaction, a camera push), re-render the scene and run `motionqa` again. A WARN is a short static beat or low motion: look at it and fix it, or explain it in `status.md`. Mark a beat `"hold": true` (or a reason, `"hold": "the punchline lands on silence"`) in `script.json` only for a still you intend, never to silence the check. Before a render exists, `inkframe motionqa <video> --render` measures stills of the same frames.

**Render hygiene** (our wording of the render advice in Remotion's agent skills, https://github.com/remotion-dev/skills, and of the review discipline of Stickman Video Director, https://github.com/kaomei/stickman-video-director, MIT):
- **Frames before the film.** Anything new is first seen as single frames (`inkframe frame <video> <s>`) and a short range (`inkframe render <video> --frames=a-b`, kept as `build/sample.mp4`), at the moments that matter: first contact, the change, the result, the reaction. The full render comes once those look right.
- **A frame repeats.** Render one frame twice and compare: different pixels mean something reads the clock, randomness or a timer instead of the frame. Fix it before the full render; the segment cache trusts that a frame never changes on its own.
- **A slow frame has a cause.** A segment much slower than its neighbours usually holds a filter, a huge path or a canvas redrawn from scratch every frame. Keep a `PixelFX` near its beat (its `at` inside the shot), not thousands of frames into a long scene, since a simulated effect steps forward from its start.
- **Three separate decisions.** The checks passing says the file is technically sound; your own look at the frames says it reads; only the owner's word on the exact preview approves it. One never stands in for another, and a passing check is never reported as "approved".

## 5. QA
```
inkframe qa <video>
```
The checks are those of the `qa` module (`kit/qa/module.json`): the streams, the runtime against the bounds of the format, the duration against the timeline, loudness and true peak, the first word, frame 0 not empty and the last frames not frozen, the longest beat, motion density and composition cadence (thresholds in the theme tokens `motion` and `reference`), pop-ins, abrupt exits and hard cuts (`inkframe pops <video>`, report in `build/qa/pops.txt`), label fit (`inkframe labels <video>`), the rhythm (`inkframe rhythm <video>`, report in `build/qa/rhythm.txt`; after `inkframe framing` it also counts the text labels of every shot), the bike rig contact and the `over` props placed from x, y, s only (`inkframe contact <video>`), and one frame per beat on contact sheets under `build/qa/`. `FAIL` lines must be fixed. `WARN` lines are either fixed or explained in `status.md`.

Then the part that cannot be automated. **Look at every contact sheet** (the index next to the sheets maps each tile to its beat, time and narration):
1. The tile shows what the beat says. No leftover from a previous beat, no empty background.
2. No text cut off at an edge. No label or prop under the captions.
3. Captions are readable against the background, and the highlighted word is the spoken one.
4. The mascot looks right: the expression fits and changes from tile to tile, nothing floats, nothing overlaps. Contact: every character touches what it uses. The sheets are an overview only: contact is judged on the full-size frames of the review above.
5. Variety: no two neighbouring tiles with the same composition.
6. The palette and fonts look like every other video of the project; no prop teleported between neighbouring tiles of a scene; at most one reacting object per scene; a static hold the motion report names is a real hold, not a chapter card.

**Full-resolution review and scene logic (gate `qa.review`).** Contact sheets are 480 px tiles: a head 20 px off its pillow or a wire that stops short of its plug does not show on them. After every render run `inkframe framereview export <video>`: three full-size frames per beat in `build/qa/fullres/` and the sheet `build/qa/review.md`. Open every frame at full size, and per beat tick `viewed`, `contact` (heads on pillows, bodies on their supports, hands on held items, feet on the floor, wires attached at both ends, nothing floating or interpenetrating, plausible scale and occlusion) and `logic` (the drawing shows what the narration line says), with `ok` or `FIX: <what>`. The gate fails on a missing sheet, a sheet of another render, an unticked row or an open FIX.

**Contact gate (`qa.contact`).** `inkframe contactcheck <video>` measures every declared contact on sampled frames (`build/qa/contact.txt`). A FAIL line names the beat, the time, the element and the rule.

**The self-fixing loop** (every contact, physics or scene-logic error, from a gate, the review or the owner; `docs/contact.md`): 1. detect (beat, time, element, rule); 2. fix the shot from its anchors, never by nudging numbers; 3. patch the root cause in the engine (the prop, pose or layout rule that allowed it) so the class of error cannot recur; 4. add a regression test in the engine; 5. re-run the check, re-export and re-review, then the gates. Record the lesson.

Run QA a second time early in the beats to catch entrance problems (`inkframe qa <video> --at 0.15`). For anything suspicious pull the full-size frame (`inkframe frame <video> <seconds>`). Also check by hand:
- The first seconds: something is already moving in the first half second and the hook is on screen.
- Every chapter card: a frame from the middle of each. The title fits and stays long enough to read (theme tokens `timing.chapterCardMinS` and its per-word term).
- The end card.
- Audio and picture in sync: the highlighted caption word at a known timestamp matches `timeline.json`.

**Claim strength on the render.** Every strong-certainty word in the narration and every on-screen label is checked against the fact table: nothing is stronger than its source. With `script` on the check prints the claim words; with it off, read the labels on the sheets.

The agent cannot hear. Say so in the report, and list in `status.md` what a human should listen to: the music level under the opening, each risky pronunciation with its timestamp, the end card.

**The reviewer, before publishing.** `inkframe reviewer <video>` (the `reviewer` stage, after `qa`) writes `build/review/report.md`: the verdict line `reviewer: pass|warn|fail`, the render against the timeline, motion QA per beat, the `inkframe check` results and key frames (first, each scene's midpoint, last). Read the whole report and open every key frame before handing the video on; a FAIL blocks `publish`, and every WARN is fixed or explained in `status.md`. Not to be confused with `inkframe review`, the script advisors' stamps before the voice.

## 6. Fix and repeat
| Changed | Re-run |
|---|---|
| A shot | `typecheck`, `design`, `render`, `motionqa`, `qa` (with `qa.contact`), `framereview export` and the review, then `reviewer` |
| Narration text | the advisors (with `script` on), `voice`, `sound`, `render`, `docs`, `qa` |
| Only the sound | `sound`, `mux`, `qa` |
| A thumbnail | `stills` (and `thumbcheck` with `thumbnail` on) |
| Engine code | `typecheck`, then a few frames of an older video to confirm it still renders the same |

Up to three fix rounds without asking. If something still fails, write exactly what and why in `status.md` and report it.

## 7. Vertical Shorts
A Short (`<video>/shorts/<slug>/`, `"format": "short"` in its `script.json`, made with `make-shorts` when `shorts` is on) uses the same commands on the Short's folder. What changes:
- **Format:** 1080x1920, the same loudness as the long video. QA checks the resolution, the length (`kit/qa/module.json`: `shortMinS` and `shortMaxS`, default: 20 and 35) and the file size.
- **A Short loops.** No lead-in (the first word lands on the first frames), no end card, no chapter cards, and a camera drift that runs whole cycles. QA measures the **loop seam**, the last frame against frame 0 (setting `loopMax`), and fails an empty frame 0 and frozen last frames.
- **Captions** are drawn by the engine in the Shorts caption band, in shorter chunks.
- **Safe area, by eye:** nothing important in the bottom band (the platform's title and channel overlay) or near the right edge (the action buttons). The zones are the theme token `layout.short`.
- **Frames to look at:** frame 0, half a second in, the middle, the most label-heavy beat and the last frame. Put frame 0 and the last frame side by side: the same composition. The hook is already on screen at frame 0, no cropped heads, no text overflowing its pill, captions inside the band, characters touching their props, nothing left over from a landscape layout.

## 8. Close
- `status.md`: QA passed, runtime, loudness, the `reviewer:` verdict line of `build/review/report.md`, every warning and its explanation, the listen-check list.
- Delete partial renders left in `build/`. Keep `audio/` until the assistant confirmed the upload, then `inkframe clean <video>`.
