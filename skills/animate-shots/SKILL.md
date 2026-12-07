---
name: animate-shots
description: Draw and animate the visuals of a video in code as Remotion SVG components, one shot per narration beat, with the engine's drawing library, the project theme and the directing primitives of the motion module. Use when asked to create, storyboard, draw, animate or fix scenes or shots, add a prop, or as the shots stage of create-video.
---

# Draw the shots (one per beat)

Input: `script.json` (beats with their planned visuals) and `timeline.json` (real durations). Output: `shots/index.ts(x)` and the shot files it imports. **Every visual is drawn in code.** No generated images, no downloaded images, no stock footage, no third-party artwork, in any shot, thumbnail or Short.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. Drawing, the typecheck, the design check and the motion checks are core and always on.
- `assets` on: run `motion-graphics` first. The asset manifest must pass `inkframe assets <video>` before the first shot and again after the last. `assets` off: no manifest and no gate, but still search the engine library before drawing anything new.
- `reference` on and a reference exists for this video: `motion-graphics` turns it into a motion brief first. `reference` off: the theme and the motion rules below are the baseline.
- `script` off: the structure marks (`gag`, `set`, `enter`, `insert`, `build`) are not checked by a gate. Draw to them anyway when the script carries them.
- `owner` on: the Animation block of the feedback checklist applies (`owner-feedback`).

Read, in this order: the project's `CLAUDE.md` (the look and the lead character's rules), the project theme (`theme/tokens.json`, `theme/index.tsx`; it falls back to `themes/default` in the engine), then **`src/motion/README.md`** in the engine: the directing primitives and the motion checks of the `motion` module are documented there, and nowhere in this skill in full. Read the signatures in the source before using a component.

## 1. How the engine uses shots
- `shots/index.ts(x)` exports `SCENES: Record<sceneId, SceneDef>`. The keys are the scene ids of `script.json`.
- `SceneDef = {bg?, shots, stage?}`. `shots[i]` is drawn during beat `i`. A shot is a component `({d}) => ...` (`d` is the beat length in frames), or `{bg, C}` to override the scene background for that beat. `stage` is an optional layer drawn for the whole scene, over the background and under the shots, so what lives there (the mascot, a persistent diagram) is never cut between beats. It receives `{b, starts, d}`: `b(i, off)` is the frame of beat `i` plus `off`.
- Shots render inside one SVG canvas (1920x1080 for a long video, 1080x1920 for a Short). Return SVG elements only. No HTML.
- Inside a shot the frame counter starts at 0 when the beat starts. The frame rate is the theme token `timing.fps`.
- The engine adds the camera drift, the chapter cards, the captions, the end card and the audio. Do not draw those.
- Import only from `react`, `remotion` and the aliases: `@engine/*` or `inkframe/*` (the engine's `src/`), `@theme` (the project theme: `Mascot`, and optionally `ChapterCard`, `EndCard`, `Wordmark`, extra props), `@video/*` (this video folder). The directing primitives come from `inkframe/motion`.

## 2. File conventions
- **Every shot starts with a comment `// <beat index> <what we see>`**, so a reader, a reviewer and the generated docs can map shots to beats.
- A handful of scenes per file, in script order. Components this video draws for itself live in the kit file (setting `kitFile` of `assets`, default: `shots/kit.tsx`), named for reuse.

## 3. The library
| Where | What |
|---|---|
| `src/draw/Character.tsx` | The character rig (expressions, arm and leg poses, contact points). The project's lead character is the theme's `Mascot`, built on it. Other people are drawn with `Character`. |
| `src/draw/stage.tsx` | The stage system: `Show` (enter and exit presets), `Title`, `Tag`, `Note` (text), `Focus` and `Dim`, the layout zones `Z` (long) and `ZS` (Shorts), `Fit`, `LiveMascot` (the mascot living on the scene stage). |
| `src/draw/anim.tsx`, `src/draw/motion.tsx` | Animation helpers: pops, slides, moves, walks, reactions, squash, anticipation, drops with gravity, camera moves, parallax layers, diagrams that build in steps, `LoopSeam` for Shorts. |
| `src/draw/set.tsx` | Drawn sets with depth layers and a set camera. |
| `src/draw/props.tsx`, `src/draw/backgrounds.tsx`, `src/draw/Face.tsx` | Props, backgrounds, and a face any prop can wear for a dry reaction. |
| `src/draw/rough.tsx` | Hand-drawn primitives for new drawings (circles, rectangles, polygons, curves, lines, all with line boil). |
| `src/motion/` | The directing primitives (for example `track`, `Relay`, `Stagger`, `Gesture`, `Connector`). `src/motion/README.md`. |
| the theme tokens | Palette, line weights, type sizes, spacing, the layout grid, timing, the motion thresholds. One copy, read through `src/theme.ts` and `src/tokens.ts`. |

With `assets` on, `inkframe assets --library [word]` searches all of it, including the kits of earlier videos.

## 4. Directing (the `motion` module)
The full rules are in `src/motion/README.md`. In short:
- **One lead per beat.** A beat may carry `lead: {id, takeover, demotes}` in `script.json`: the one pictured subject of that beat, and how it takes over from the previous one (`wipe`, `transform`, `replace`, `reframe` or `contact`).
- **The storyboard is the plan.** A beat's `storyboard` in `script.json` (engine `docs/storyboard.md`) names its shot size, camera, characters, action, props, background, intent and transition. Draw what it says, or change the storyboard first. Shots read it with `useStoryboard()`; `LiveMascot` starts from the planned expression, pose and position (its keys and `x` win); a drifting scene films the planned camera itself, so a shot in it runs no camera of its own; in a `drift: false` scene wrap the shot in `StoryboardCam` (with `subject` for the planned size). A stage mascot takes its keys from `storyboardKeys(b, useSceneStoryboards())`.
- **The action card.** A beat may carry `action: {kind, meaning, before, change, hold_exit, sound}`: what physically or visually changes in this beat, what it means, the state before, the change, and how it holds and leaves. Write it before drawing a beat that matters.
- **Motion has a reason.** A stage or shot layer declares `motion={{role, reason}}` (role `actor`, `prop` or `information`). Only such layers earn principal-motion credit in the checks. Decoration does not count.
- The motion checks are gates on the `design` and `qa` stages. A new check ships as a warning until it is calibrated: read the warnings anyway.
- **A visible change every two to three seconds, from a real device.** Every beat uses at least one of four devices: a character action (a reach, a jump, a recoil), a change of the place (the light, the weather, the set), a concrete visual metaphor (the figure of speech drawn literally), or a diagram or icon that builds. A beat that only holds a talking character is not a beat yet.
- **Act in four parts.** A gesture that matters reads as anticipation, a weight shift, the action and a recovery, with the eyes leading the body. Plan where the hand touches and where it lets go; the `action` card's phases carry those times.
- **Hand over on something.** The end of one beat and the start of the next share an action, a prop or a screen direction (an exit to the right enters from the left). A cut with nothing in common reads as a jump.
- **The character's left is not the screen's left.** When a beat says which hand, check that hand at the frames of first contact, change, result and reaction, not only at the first and last frame of the beat.
- **Stage for the frame.** A 16:9 beat spreads its action over left, center and right and keeps negative space for the focus; a 9:16 beat stacks it, uses depth and reveals top to bottom.
- **An effect serves the beat.** A storyboard `fx` (or a `<PixelFX>` in a shot) marks a contact, a change of weather or a change of place; it never decorates. Land a one-shot on the contact frame (`x`, `y` and `at` from the action card), keep it small next to the subject, and keep weather and screen wipes for scene changes.

These directing rules are written in our words after the directing notes of Stickman Video Director (https://github.com/kaomei/stickman-video-director, MIT License).

### Direction
- **Brief first.** Before drawing, the beat's `storyboard.intent` reads "the viewer sees [object] do [action] in [place], revealing [idea]". Draw that sentence.
- **The two-second no-text test.** With captions and labels hidden, the first two seconds still show what changed.
- **Type budget:** one main phrase or number plus one short line per beat.
- **Build in steps** (from the beat start): container 0 to 0.3 s, main motion 0.3 to 1.6 s, punch 1.6 to 2.4 s with a sound cue (the beat's `sound`), hold 0.8 to 1.2 s. In frames: `Math.round(s * fps)`.
- **Motivated camera:** push or pan only to reveal, follow or land the punch; else hold.
- **Light:** the video's theme sets it; do not darken a light theme into neon. Picking a theme: `create-video`, Direction.
- **Both aspects:** text inside title-safe (16:9) or `short.safeFrac` (9:16), never two texts on top of each other. `inkframe framing` then `inkframe readcheck` warn on both.

Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md. The director rules, in our words.

## 5. Composition rules
- **Every element enters and exits.** Nothing pops in and nothing vanishes in one frame. Use the enter and exit presets (`Show` and the stage text components). Exits play at the end of the beat while the next beat enters, so there is no hard cut. The design check fails a top-level element without an entrance and an exit, and the pop check fails a pop-in or a cut on the render.
- **One focus at a time.** One new thing per beat, entering on the word that names it. When two things share the screen, the one not named dims (`Focus`, `Dim`).
- **The layout grid.** Anchor from the zones of the theme's `layout` token: text in the title zone, the mascot in its zone, the explanation in the diagram zone, or the mirrored pair for a whole chapter. Everything stays inside the safe area, above the caption band and away from the edges (the camera drifts and zooms).
- **No prop is ever cut by the frame.** The framing check (`inkframe framing`, gate `qa.framing`) fails a bounded prop that shows only partly inside the picture at any sampled frame, after every camera move: the engine library props (`Clock`, `Bed`, `Book`, ...) are tagged for you; tag your own bounded drawings (a wall clock, a picture frame, a lamp, a window, a machine) with `<Framed role="prop" id="clock">` or `data-frame="prop" data-frame-id="clock"` on their root `<g>`, in the shared kit component so every scene inherits it. A prop must sit whole inside every shot that shows it, or wholly off it: place it for the tightest camera that films the set, not only the wide. Scenery meant to run off the frame (a wall, a floor, a rug, a bed or a table in a close-up) is not a prop: leave it untagged, or mark a library prop `bleed` (`<Clock bleed />`, `<Framed role="bleed">`) in the one shot that crops it on purpose. Never mark a prop `bleed` only to pass the check.
- **The mascot lives on the scene stage** (`LiveMascot` in `SceneDef.stage`), mostly still, with only a small idle (a slight bob, a breath, blinks). It stays present across beats instead of being cut. React, walk or change pose only when the line needs it, timed to that word. Default `enter="none"` (or one fade at the start of a chapter); do not walk the mascot in and out of every beat. A shot draws the mascot itself only when it must do something the stage cannot (sit on a prop); then hide the stage mascot for that beat.
- **Calm, not busy.** One clear idea per shot. Two or three elements, not ten. Big.
- **Motion density.** Something in the picture changes at a regular interval (theme tokens `motion.staticMaxS`, `motion.minEventsPerMinute`; a new composition often enough, `reference.compositionMeanMaxS` and `reference.compositionMaxS`). That change should come from diagrams, props and the camera, not from a fidgeting character. A long beat needs a second event inside it, timed to the word that names it: a diagram that builds as the narrator lists, a drop for anything that falls, a push-in on the detail, a reaction only when the line surprises. A walk into frame only when the story needs an entrance. A hold may be a still person and a changing board.
- **Physics.** Objects obey gravity (never a linear fall), heavy things anticipate more and overshoot less, nothing teleports between consecutive shots (move it, or note `// continuity: <why>`), nothing floats unless floating is the joke, scale stays consistent across a scene. Squash on landings and pose changes.
- **One idea per shot, and let it read.** A shot shows one new thing: at most two text labels (qa setting `rhythm.maxLabelsPerShot`), not a label on every fact. A beat with `"pace": "hold"`, `"reveal": true` or a `pause` lasts longer than its words: that silence is the hold of the shot. Land the reveal on its word, then let the picture settle with only small life in it (a boil, a blink, a slow push). Add nothing new during a hold.
- **Contact and physics, by construction.** Characters physically touch what they use: a lying head on its pillow, the body on the mattress under the blanket, hips on the seat, hands on what they hold, feet on the floor or the pedals; objects rest on a surface (gravity); a wire, cable or cord is attached at both ends; nothing floats, nothing passes through something else, sizes are plausible and the right thing is in front. Never place a body part or a resting object by eye: solve it from its anchor (`src/draw/contact.ts`: `restY`, `pillowOn`, `headOnPillow`, `lieAngle`, `lieFrom`, `onCircle`, `hangWire`, `solveArm`, `solveLeg`) or use the library props that do it (`Bed`, `Pillow`, `Lying`, `Wire`, `Cot`, the bike rig; `Character` `hands` and `feet`, `LiveMascot` `char={{hands}}`). Declare what touches what (`data-anchor`, `data-contact` + `data-contact-to`, `data-wire`): the gate `qa.contact` (`inkframe contactcheck <video>`) measures it on sampled frames. A character that sits or holds without contact points carries a `// support: <what it rests on>` note. A prop held or worn through `LiveMascot` `over` is placed with the state's `hands` or `head`, never from `x`, `y`, `s` alone. Full rules and the self-fixing loop: `docs/contact.md`.
- **Tokens only.** Colors from the palette, fonts and sizes from the tokens. A video may declare a few extra colors in its kit file (the limit is the theme token `palette_ext_max`), each with a comment saying why. A raw color or font name fails the design check.
- **Time reveals to words.** Look up the word's start in `timeline.json`, subtract the beat's start, multiply by the frame rate.
- **On-screen words.** One to three words, exactly matching what the narrator says or sharpening it. A hedged claim gets a visible hedge ("small study", "debated"). No label is ever stronger than its source, and no em dashes or banned words on screen (the script check reads the string literals of the shots).
- **Labels size themselves.** Use the engine's pill and label components, which measure their text from the font metrics. Never draw your own text box with a guessed width. `inkframe labels <video>` fails a letter outside or crammed against its pill.
- **Sets and builds** (when the script carries `set`, `enter`, `insert`, `build`): every scene is a drawn place with depth layers and props (the minimums are the `sets` settings of `assets` and the theme's `reference` token), the story moves through the sets by camera moves, the set sits at lower contrast behind the beat's focus, a diagram on a flat background is an insert (`"insert": "diagram"`) and stays rare, and a `build` beat builds its diagram in the steps the script names.
- Vary backgrounds between chapters and keep them stable inside one. Change the mascot's expression when the line needs it, not on every beat. Never the same composition for two beats in a row, and never a scene copied from another video (a component from an earlier kit is fine, a scene is not).
- No real brands. No realistic people: a historical person is drawn with the character rig and a name label.

## 6. Gags
- Beats marked `"gag": true` are visual jokes, dry and self-aware. The drawing carries the joke while the narrator stays calm: a deadpan stare, a figure of speech drawn literally, a label that undercuts the narration, an absurd scale. Give the punchline its own entrance timed to the word, and hold it long enough to read.
- A prop that reacts gets a face with a dry mood: an unimpressed glance or a slow look at the mascot carries the joke. One reacting object per scene at most. Never cute.
- A gag may carry a sound cue (the beat's `sound` field, `sound/README.md`). Run `inkframe sound <video>` after adding one.

## 7. New props and upgrades
- Draw with the rough primitives, the ink outline and flat fills from the palette.
- Could another video use it? Then it belongs in the engine's prop library, video-agnostic and brand-free, typechecked, with a few frames of an older video re-rendered to confirm nothing moved. Only this video (a specific chart)? Then the kit file.
- A prop a character sits on, rides or holds defines its contact points and drives the rider's hands and feet from them.
- Build the one or two craft upgrades listed in `status.md` and note what was done.

## 8. Remotion craft (frame-driven code)
Our own wording of the rules in Remotion's public agent skills (https://github.com/remotion-dev/skills, `remotion-best-practices`), kept to what applies to an SVG engine. That repository has no license file, so nothing of it is copied here: read it there for the details.
- **Everything that moves is a function of the frame.** `useCurrentFrame()` with `interpolate`, `spring` or the engine's `track`. No CSS transitions or animations, no timers, no `Date.now()`, no `Math.random()`: randomness comes from a seed (Remotion's `random(seed)`, the `seed` of the rough primitives and of `PixelFX`). Frames render out of order across several browser tabs, so frame N must draw the same pixels whatever was drawn before it.
- **Seconds to frames with the real rate.** Use `fps` from `useVideoConfig()` (or `FPS` from the tokens), never a literal 30.
- **Clamp interpolations** (`extrapolateLeft` and `extrapolateRight: 'clamp'`) unless the overshoot is the point; an unclamped range keeps moving after its mark.
- **Ease every move.** A push or a slide eases with no bounce (a damped spring, the `inOut` curves of `track`); only something that lands bounces. Linear motion is for a constant drift.
- **Spring feel is a theme setting, not a shot setting.** Every engine spring (`Pop`, `usePop`, `Slide`, `Word`, `Pill`, the `Show` enter presets) reads `motion.spring` from the theme tokens: the base `damping`, `stiffness`, `mass` and named `presets` (`pop`, `slide`, `word`, `pill`, `enterPop`, `enterGrow`, `enterRise`, `enterSlide`, `enterSwing`). For calmer motion raise damping (or mass), for snappier motion lower damping or raise stiffness, in the project's `theme/tokens.json`, never with numbers inside a shot. A spring of your own reads a preset too: `springAt(frame, fps, 'slide')` from `inkframe/draw/anim`.
- **Zoom in proportion.** A scale reads evenly when interpolated in log space: 1 to 2 should feel like 2 to 4. The shot cameras do it; a hand-made zoom must too.
- **A stepped look is a posterized frame** (`Math.floor(f / 2) * 2` for drawing on twos), not a lower frame rate.
- **Keep `useCurrentFrame()` in the smallest component that needs it**, so a frame tick does not re-render a whole scene: a moving label is its own component.
- **A `Sequence` restarts the clock.** Inside a beat the frame counts from that beat's start; put timing on the `Sequence`, on `Show at` or on `Lead at`, instead of subtracting offsets in every child.
- **Canvas layers draw from the frame alone.** `PixelFX` paints in a layout effect from the current frame and scales with `image-rendering: pixelated`; a new canvas layer follows the same pattern, never a timer or a loop that runs on its own.
- **Measure text, never guess it.** The engine labels measure their glyphs from the font metrics, and fonts load before the first measured frame (the theme waits with `delayRender`). The same holds for anything new that sizes itself to text.
- **One transition per cut.** Either the shots overlap (the beat tail plays under the next beat, or a storyboard `dissolve`) or an effect covers the cut (a wipe `fx` at `"end"`), not both.
- **Prefer drawn effects to filters.** Blur, glow and other filter effects are slow and can differ between machines; flat fills, the rough primitives and `PixelFX` render the same everywhere.
- **Respect edits you did not make.** When a shot file changed since you last read it, assume the owner or another agent meant it: read it again and work with it, never overwrite it.

## 9. Check as you go
```
inkframe design <video>              # static checks on the shots: palette, fonts, motion events, enter and exit, safe area
inkframe typecheck <video>
inkframe frame <video> <seconds>     # one frame at that time
inkframe frames <video> [scene ...]  # one still per beat of those scenes, as sheets under build/frames/
inkframe labels <video>              # label fit
inkframe studio <video>              # live preview, when a human is watching
```
- After each scene: typecheck, then render two frames per beat for a few beats (early and late in the beat) and look at them. Beat times are in `timeline.json`.
- Check: nothing cut off, nothing under the captions, text readable, the entrance finished by the late frame, the visual matches the words.
- **Visual checklist per scene, by eye, on full-size frames (never only on sheets):** the mascot's expression changed since the previous beat; something is moving at the early frame and something else has happened by the late frame; every character touches what it uses (head on the pillow, body on the mattress, hands on what they hold, feet on the floor), every wire ends in something at both ends, every object rests on a support; no prop teleported from the previous shot; nothing floats by accident; one focus; the palette and fonts look like every other video of the project; the composition differs from the neighbouring beats.
- A missing shot shows up as an empty background, a missing scene id as a render error naming the scene.
- **Every beat moves.** Before the full render, `inkframe motionqa <video> --render` samples stills across every beat and fails a beat that stays static for more than 3 s; after the render, `inkframe motionqa <video>` measures the mp4 (`build/qa/motion-beats.txt`). Fix a static beat with action that carries its line. Mark `"hold": true` in `script.json` only on a still you intend (a punchline that lands on silence), never to quiet the check.

The render needs the audio to exist: `inkframe voice <video>` and `inkframe sound <video>` first.

Next: set `status.md` to state `render` and continue with `render-video`.
