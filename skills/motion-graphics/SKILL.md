---
name: motion-graphics
description: Plan a video's sets and asset manifest before any shot is drawn, library first, and turn a reference clip into a motion brief written in the engine's own directing primitives, never copying drawings or footage. Use before animate-shots, when the owner points at a reference video, or when asked to make the animation feel like something.
---

# Motion graphics: references and the asset library

Two jobs before the shots are drawn: (1) plan the video's sets and assets, library first; (2) if there is a reference, turn it into a motion brief in the project's own look. Both feed `animate-shots`.

**Every visual is drawn in code.** No generated images, no downloaded images, no stock footage. **A reference changes how things move, never what is drawn.** The project's drawings, its lead character, its palette and its fonts stay. A reference's drawings, characters, layouts, text, music and footage never enter a render, a thumbnail or a description.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `assets` module.
- `assets` off: no manifest and no assets gate. Do sections 1 and 2 as a plan in `status.md` (the sets, what the library already has, what is new) and skip the commands.
- `reference` off: no measuring commands. A reference can still be described by eye in the brief (section 3), without numbers nobody measured.
- `script` off: the staging marks (`set`, `enter`, `insert`, `build`) are not checked. Plan sets all the same.
- `owner` off: there is no inbox a reference can come from, and no pre-review of the samples.

Read the project's `CLAUDE.md` (the look, the standing style rules), the project theme (tokens and `theme/index.tsx`), and **`src/motion/README.md`** in the engine: the directing primitives and the motion checks of the `motion` module are documented there. A brief is written in those terms.

## 1. Plan the sets first
A scene happens in a drawn place, not on a flat background with objects floating on it.
1. Give every scene of `script.json` its set (`"set"`: one drawn place) and, for every scene after the first, say how the story moves there (`"enter"`: `walk`, `door`, `pan`, `zoom`, `travel` or `same`). The story moves through the sets without a break; reuse a set when the story returns to it.
2. A set has depth: layers and environment props (the minimums are the `sets` settings of `assets`: `minLayers`, default: 3; `minProps`, default: 4). A flat background (the `flatBackgrounds` setting lists the names) is not a set.
3. Mark the beats that leave the set for a diagram on a flat background with `"insert": "diagram"`, and keep them rare (the `script` setting `staging.maxDiagramBeatShare`, default: 0.35). Mark the diagrams that build step by step with `"build": <steps>` (`staging.minBuilds`, default: 5, of at least `staging.minBuildSteps` steps, default: 3).
4. Place a drawn gag (`"gag": true` with a `visual`) at a regular interval (`gags.maxGapSeconds` of `script`, default: 30).
5. Shot plan: a new composition often (the camera moves to another part of the set, a new set, a build step), never long on one composition (theme tokens `reference.compositionMeanMaxS` and `reference.compositionMaxS`); transitions by camera moves, never hard cuts.
6. One focus: the set sits at lower contrast behind the beat's focus.

## 2. The asset manifest (every video, before any shot)
1. The manifest is the file the `manifest` setting of `assets` names (default: `assets.md`) in the video folder. Start from the project's template; its format is in `kit/assets/README.md`.
2. Read every beat's `visual` and list what it needs, one table row each: `| Kind | Name | Source | Used in | Notes |`. Kind is one of the `kinds` setting (default: `mascot-pose`, `prop`, `background`, `character`, `effect`, `text`). Add the sets of section 1 as a `## Sets` table: `| Set | Scenes | Layers | Props | Notes |`, one row for every `"set"` the script names.
3. For each row, **search the library first**:
```
inkframe assets --library <word>
```
It searches the engine's components, the theme, the mascot's poses, the backgrounds and the kits of earlier videos. Set each row's Source to `library` (an engine or theme export, a mascot pose, a background), `kit:<video>` (a component exported by the kit file of an earlier video: import or copy that one component into this video's kit file, never a whole scene) or `new` (only when nothing fits).
4. New rows are drawn once, in this video's kit file (the `kitFile` setting, default: `shots/kit.tsx`), named for reuse so a later video can take them. If a new prop would be useful to every video, promote it to the engine's prop library as this video's craft upgrade: video-agnostic, brand-free, typechecked, with a few frames of an older video re-rendered to confirm nothing moved.
5. Check it, before drawing and again after:
```
inkframe assets <video>
```
A missing or broken manifest fails, a `library` or `kit:` row must name something that exists, a `new` row that the library already has is a warning (reuse it), and once shots exist a planned `new` asset that no shot uses fails. The same check is the gate of the `assets` stage in `inkframe all <video>`. A Short needs no manifest of its own: it draws from its long video's kit and the library.

## 3. Is there a reference?
A reference arrives through the assistant: the owner sends a link, the assistant files it in the inbox, and the weekly triage turns it into a note in the video folder or in the project's references folder (the `dir` setting of `reference`, default: `references/` under the data folder). The project may also keep standing references that apply to every video. No reference: the theme and the motion rules are the baseline, and this section is skipped.

Rules for reference media:
- Fetch a reference only when the owner approved its link (a recorded inbox row, not a guess), as a short low-resolution segment, into a folder that is ignored by git, for measurements only.
- Never keep reference media in the repository, and never put a frame, a clip or a sound of it into a render.

## 4. The motion brief
1. Read the note: what the owner wants from the reference.
2. With `reference` on, measure instead of guessing:
```
inkframe reference measure <video.mp4>                        # cut cadence, density, palette, line weight, as one summary JSON
inkframe reference compare <ours.json> <reference.json>      # ours against it, later, on our own render
inkframe reference pair ...                                   # one image, the reference beside ours, for review
```
The subcommands and their arguments are in `kit/reference/README.md`. Then look at contact sheets of the reference. Numbers that were not measured do not go into the brief.
3. Fill six rows, each with what the reference does and its translation into the engine:
   - **Timing:** seconds per visual change. The beats are frozen after the voice, so the brief adjusts what changes inside a beat (a second entrance timed to a word, a build step) to reach the reference's rhythm.
   - **Easing:** snappy means entrances with overshoot; soft means rises and fades; weight means anticipation before a move and a settle after it. Translate it into numbers in the project theme's `motion.spring` (base `damping`, `stiffness`, `mass` and the presets `pop`, `slide`, `enterPop` ...): more damping or mass is calmer, less damping or more stiffness is snappier. The defaults are the engine's own look.
   - **Camera:** push-ins on the key word, pans, depth through parallax layers and the set camera.
   - **Transitions:** match moves through a shared prop that travels or a morph; every exit overlaps the next entrance, so there are no hard cuts.
   - **Color:** the mood of each section, with the palette tokens and the library's backgrounds only (extra colors within the theme's limit).
   - **Density:** the reference's busiest moment is the ceiling, and never more than the "one focus, two or three elements" rule.
   Name the primitive for each translation as `src/motion/README.md` names it, and where the beat's `lead` and `action` fields carry it.
4. Write the brief next to the reference note, with the scenes where it applies, and note it in `status.md`. If the reference asks for something the engine cannot do, that is this video's one craft upgrade: small and reusable, never a rewrite.

## 5. Direction
Every beat is directed before it is drawn, with or without a reference.
- **A one-sentence visual brief per beat:** "the viewer sees [object] do [action] in [place], revealing [idea]". Write it in the beat's `storyboard.intent`. No sentence, no shot.
- **The two-second no-text test.** Picture the first two seconds of the beat with no captions and no labels: the viewer still sees what changed. If only the words carry it, change the action, not the text.
- **Type budget:** one main phrase or number plus one short line per beat, at most. The rest is said, not written.
- **Progressive build** (from the beat start; frames at 30 fps): the container (panel, set, card) 0 to 0.3 s (0 to 9), the main motion 0.3 to 1.6 s (9 to 48), the punch 1.6 to 2.4 s (48 to 72) with a sound cue on it (`pop`, `ding`, `thud`, `sub-drop`), then a hold of 0.8 to 1.2 s with only small life. Never everything at frame 0.
- **Motivated camera.** A move reveals, follows or lands on the punch, with its `purpose` in `storyboard.camera`; otherwise the camera holds.
- **Vary the light.** Pick light or dark for the subject, not by habit: not every video is dark neon. The themes and what each is best for: `create-video`, Direction.
- **Dual-aspect safe zones.** Text stays in title-safe on 16:9 and inside `short.safeFrac` on 9:16; compose each format natively (`FZ`, `ZP`). `inkframe readcheck` (also inside `inkframe check`) warns on text outside the zone or text over text, from the boxes `inkframe framing` measured.

Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md. The director rules, in our words.

## 6. Check
`inkframe motionqa <video>` after the render (or `--render` on stills before it) shows the motion of every beat; a reference with a busy rhythm and a beat our render holds still disagree there first. The sample stills and clips of `render-video` (the hook, a mid section, a transition) are compared with the brief: does it move the way the reference does, inside the project's rules (one focus, safe areas, physics, entrances and exits)? With `reference` on and a target set (`target` setting), the `qa` stage reports the comparison as a warning. With `owner` on, `owner-feedback` pre-reviews the same samples. Then the full render.

## Do not
- Do not trace, redraw or imitate a reference's characters, mascot, layouts or signature visuals.
- Do not put any part of a reference (frame, clip, sound) in a render, a thumbnail or a description.
- Do not download a reference without the owner's recorded approval, and never keep its media in git.
- Do not break the one-focus rule because the set is full: the set sits at lower contrast behind the focus.
- Do not draw a new prop before searching the library.
