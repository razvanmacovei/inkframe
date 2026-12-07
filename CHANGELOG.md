# Changelog

## v2.2.0 (2026-12-08)

Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei; what and where is listed in `NOTICE.md`. Everything is added beside what was there: PixelFX, motion QA, the reviewer, the story checks, the springs, Shorts and the existing themes are unchanged, and the golden stills of `examples/minimal` pass untouched.

### Twelve new themes
- **Opt-in looks** `bento-keynote`, `terminal`, `quant-terminal`, `liquid-glass`, `exploded-view`, `isometric`, `fluid-field`, `flat-cosmos`, `declassified`, `neon-timeline`, `zine` and `microfiche`, each a `themes/<id>/` folder (`tokens.json`, `index.tsx` with its set, Mascot, chapter and end cards, Overlay), drawn per frame and deterministic. A video picks one with `"theme": "<id>"`; nothing changes for a video that does not. Seven are light and five dark, so a channel can vary the light.
- **Tests.** `tests/themes/` draws every slot of each theme at 16:9 and 9:16 (no error, the same markup for the same frame, the CLI accepts every id, no banned names), and the new golden stills of `tests/golden/themes` sit beside the untouched `tests/golden/minimal`. `examples/themes-demo` renders all 23 themes.

### Readcheck (WARN only)
- **`inkframe readcheck <video> [--json]`** (`tools/readcheck.py`, qa module, gate `qa.readcheck` on `qa` after `qa.framing`, severity warn): per beat, a WARN when a label, text, set text or caption leaves the safe zone of the aspect (16:9: title-safe, captions the action-safe area; 9:16: tokens `short.safeFrac`) or when two text boxes of one frame overlap by more than 32% of the smaller box. It never fails. Settings: qa `readcheck` (`overlapMax` 0.32, `minOpacity` 0.45).
- **No second measurement.** `inkframe framing` now also writes every measured text box to `build/qa/onscreen.json` (`texts`, beside the `beats` the rhythm check reads); readcheck judges those boxes.
- **In `inkframe check`.** The script check runs the readcheck as its own process (a kit tool never imports a core tool) and adds its lines to the warnings; `check --json` lists them again under `readcheck`. Before a render has been measured it adds a note only, so existing projects keep passing.

### The launch module
- **New optional module `launch`** (off by default; `"modules": {"launch": true}` and the profile of `kit/launch/profile.json` under `profiles.launch`): `inkframe launch new <slug> [--theme <id>] [--versus]` writes a launch video from the template (hook, problem, reveal, three feature beats, proof, pricing or versus, call to action), `inkframe launch check <video>` and the warn gate `launch.beats` check the beat plan of a `"launch": true` script.
- **Shot helpers in `inkframe/launch`** (`src/launch.tsx`): `BentoGrid`, `Terminal` (typing), `BeforeAfter` (a wipe), `Versus` (a split), `PricingTiers` (a spotlight on one tier), `StatCounter`, each a pure function of the frame in the theme palette, at 16:9 and 9:16. Tests in `tests/launch/` and `tests/kit/test_kit_launch.py`.

### Sound
- **Seven new synth effects**: `marker`, `keystroke`, `riser`, `sub-drop`, `radar-ping`, `glitch` and `shutter` (31 kinds in all), seeded and deterministic, each usable as a bare cue name. The other upstream cues map to kinds we had (`paper`, `whoosh`, `pop`, `click`, `ding`, `tick`, `thud`). Tests in `tests/sound/test_sound_sfx_launch.py`.

### Direction in the skills
- A short **Direction** section in `motion-graphics`, `animate-shots` and `create-video`: a one-sentence visual brief per beat, the two-second no-text test, a type budget (one main phrase or number plus one short line), the progressive build (container 0 to 0.3 s, main motion 0.3 to 1.6 s, punch 1.6 to 2.4 s with a sound cue, hold 0.8 to 1.2 s), a motivated camera, varied light, dual-aspect safe zones, and which new theme suits which subject. `create-video` points launch videos at the `launch` module.

### Docs
- `README.md` (the new themes, `readcheck`, the `launch` module, the new effects), `docs/CONTRACT.md` (the readcheck, `onscreen.json`, the `launch` module and its fields), `cli/README.md`, `src/README.md`, `skills/README.md`, `sound/README.md`, `kit/launch/README.md` and `NOTICE.md` (the explainer-video entry with its license).

### Fixed
- `inkframe motionqa --file` no longer crashes when the file sits outside the video folder; the report then names its absolute path.

## v2.1.0

### Motion feel in the theme
- **`motion.spring` theme tokens.** Every engine spring (`usePop`, `Pop`, `Slide`, `Word`, `Pill` and the `Show` enter presets of `enterPose`) reads its damping, stiffness and mass from the theme through one helper (`springAt`, `springConfig` in `inkframe/draw/anim`; resolution in `src/spring.ts`). The group has a base (`damping` 11, `stiffness` 170, `mass` 0.7) and named presets laid over it: `pop`, `slide`, `word`, `pill`, `enterPop`, `enterGrow`, `enterRise`, `enterSlide`, `enterSwing`. The defaults are the numbers the engine used before, so a theme that sets none renders frame for frame as before. A project makes motion calmer (more damping or mass) or snappier (less damping, more stiffness) with numbers in its `theme/tokens.json`.
- **Validated.** Every spring value must be a positive number under a sane maximum (damping 200, stiffness 2000, mass 50) and every key known; the CLI stops with a config error naming the key, and `tools/_ctx.py` (`spring_errors`, `motion_token_errors`) checks the same for the Python tools. `usePop(d, 14)` (an explicit damping) still works.

### Motion QA per beat
- **`inkframe motionqa <video> [--file f] [--samples N] [--json] [--render]`** (`tools/motionqa.py`): samples N frames across every beat of `timeline.json` (after the previous beat's exit tail), from `video.mp4` or `build/picture.mp4`, at 1/8 size, grayscale, the caption band masked (the same metric as `inkframe qa`, now `qa.masked_diff`). A beat that stays static longer than `motion.beatStaticFailS` (3 s) FAILS; a shorter static beat or low motion (under `motion.beatLowStep`) WARNS. Writes `build/qa/motion-beats.txt` (and `.json` with `--json`).
- **`"hold": true`** (or a reason string) on a beat marks an intended still: reported as `HOLD`, never failed.
- **No render yet:** a clear message and exit 1; `--render` measures stills of the same frames with one bundle (`kit/draw/stills.mjs`).
- **New stage `motionqa`** right after `render` in `inkframe all`: a static beat stops the run.
- New theme tokens `motion.beatSamples` (5), `motion.beatStaticStep` (1.0), `motion.beatLowStep` (2.5), `motion.beatStaticFailS` (3.0).

### The reviewer
- **`inkframe reviewer <video> [--file f]`** (`tools/renderreview.py`), a new command beside the unchanged `inkframe review` (the script advisors): writes `build/review/report.md` and `report.json` with the verdict line `reviewer: pass|warn|fail`, the render file and its duration against `timeline.json`, motion QA per beat (measured again when stale or missing), the results of `inkframe check` (run with the new `--json` flag of the script check, never imported), and key frames (first, each scene's midpoint, last) in `build/review/frames/`.
- **New stage `reviewer`** after `qa`, before `publish`. It fails only when motion QA or the checks fail. The stages are now `check`, `voice`, `sound`, `assets`, `typecheck`, `design`, `render`, `motionqa`, `docs`, `qa`, `reviewer`, `publish`; `inkframe all <video> --to check` behaves as before.

### Story rules
- **A curiosity loop around 45 s.** `inkframe check` warns when a long video longer than `story.curiosityAtSeconds` (45) has no beat starting within `story.curiosityWindowSeconds` (15, so 30 to 60 s) with a `loop_open`, `"rehook": true`, a `"hook"` or a narration line that is a question. Shorts and shorter videos are skipped; 0 switches it off. Real beat times from `timeline.json` are used when present.
- `inkframe check <video> --json` prints the same results as one JSON object.

### Shorts
- **Five timed parts, scored part by part.** A Short is written in five parts, `cold-open`, `setting`, `escalate`, `snap` and `loop` (stop, stay, feel, finish, send), marked with `"part"` on each beat, with windows written for a 24 s Short that scale with its length. `inkframe check` gives a Short a one-line score, `words`, `length`, `parts`, `timing`, `escalation`, `lines`, `cold-open`, `loop-back`, `title` and `series`, each PASS, WARN or FAIL, with the thresholds under `short` in `kit/script/module.json` (40 to 70 words, 20 to 30 s, a cold open line of at most 10 words, a title of about six words with three options in `titles`). The rules live in one shared library, `tools/shortform.py`.
- **`inkframe check <short> --fix`** applies only the safe fixes: it marks missing `part`s from the timing, sets `leadIn` and `endCard` to 0, cuts a greeting or filler phrase from the start of the first line, swaps a failing title for the strongest valid option and adds `Part N` to a series title. It never rewrites a line, moves a beat or adds motion.
- **`inkframe short-drafts <video> new [--count N] | check | pick <draft-id> <slug>`**: up to 10 five-part Short scripts (`batchMax`) in one `drafts.json`, checked and ranked by failures, and a picked draft becomes a Short folder.
- **`--part2 <video>/<short-slug>`** on `new-short` and `short-drafts new` makes the next part of a series from a Short that did well: the winner is copied in as `"reference"` (never voiced) and the new Short carries `"series": {"of": ..., "part": N}`. A series Short must point at a Short that exists and name its part in the title.
- **Docs and skills.** `kit/script/README.md` (the five parts and every `short` setting), `kit/shorts/README.md`, `README.md`, `cli/README.md`, `docs/CONTRACT.md`, the research note in `docs/research/` and the sources in `NOTICE.md`; skills `make-shorts`, `hook-advisor`, `research-and-script`, `script-advisor` and `upload-kit`.

### Tests
- The golden stills of `examples/minimal` were regenerated after the calmer line boil of v2.0.0 (34 of 34 pass).

### Docs and skills
- `docs/CONTRACT.md` (springs in the theme section, the two new stages, the `hold` field), `README.md`, `cli/README.md`, `docs/GETTING_STARTED.md` and `kit/script/README.md`.
- Skills `render-video`, `animate-shots`, `motion-graphics`, `research-and-script`, `script-advisor` and `create-video`: run `motionqa` after the render and fix static beats, `"hold": true` only for intended stills, read the reviewer's report before publishing, tune `motion.spring` for calmer or snappier motion, plan a curiosity loop around 45 s.

## v2.0.0

- **PixelFX.** Ten vendored MIT pixel effects behind a deterministic `<PixelFX>` layer (canvas, nearest neighbour, fixed seed), and an optional storyboard `fx` per beat that lands an effect on a point.
- **Directing and Remotion rules.** The storyboard (an optional shot list per beat, checked by `inkframe storyboard`), shot grammar (`ShotCam`, `frameOn`), the framing, contact and rig checks, and the Remotion craft and render hygiene rules in the `animate-shots` and `render-video` skills, in our own words with their sources credited in `NOTICE.md`.
- **Story rules and checks.** The five jobs of a story (stop, stay, feel, finish, send) in the skills, and `inkframe check` rules for them: a question opened in the first seconds, an `orient` beat, beats linked by "but" or "so" and never "and then", no beat without new information, a one-sentence `logline` and one `emotion`.
