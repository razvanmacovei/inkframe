<div align="center">

# ✏️ Inkframe

**Hand-drawn explainer videos, drawn entirely in code.**

![Remotion 4.0.542](https://img.shields.io/badge/Remotion-4.0.542-0B84F3?style=flat-square)
![Node 20+](https://img.shields.io/badge/Node-20%2B-339933?style=flat-square)
![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)

A modular engine where every frame is SVG drawn in React, timed to the real voice, mixed with licensed or synthesized sound, rendered with a per-scene cache and checked before it ships.

[Quick start](#-get-started) · [Toolkit](#-whats-in-the-toolkit) · [Themes](#-themes) · [Examples](#-examples) · [FAQ](#-faq) · [License](#-license)

</div>

<table width="100%">
<tr>
<td width="50%" align="center">
<b>Notebook</b><br>
<img src="docs/media/theme-notebook.gif" width="90%" alt="Notebook theme: marker lines on cream paper, a mascot in a teal hoodie, a light bulb that pops in and lights up">
</td>
<td width="50%" align="center">
<b>Ink Minimal</b><br>
<img src="docs/media/theme-ink-minimal.gif" width="90%" alt="Ink Minimal theme: a fine black line on white paper with one vermilion accent">
</td>
</tr>
<tr>
<td width="50%" align="center">
<b>Warm Watercolor</b><br>
<img src="docs/media/theme-warm-watercolor.gif" width="90%" alt="Warm Watercolor theme: pastel washes with pooled rims, paper grain and a soft sepia contour">
</td>
<td width="50%" align="center">
<b>Chalkboard</b><br>
<img src="docs/media/theme-chalkboard.gif" width="90%" alt="Chalkboard theme: dusty chalk lines on a green board">
</td>
</tr>
<tr>
<td width="50%" align="center">
<b>Blueprint</b><br>
<img src="docs/media/theme-blueprint.gif" width="90%" alt="Blueprint theme: white lines on technical blue with a grid, a title block and dimension marks">
</td>
<td width="50%" align="center">
<b>Retro Broadcast</b><br>
<img src="docs/media/theme-retro-broadcast.gif" width="90%" alt="Retro Broadcast theme: an 80s studio set with scanlines, a color fringe and a CRT bezel">
</td>
</tr>
<tr>
<td width="50%" align="center">
<b>Pixel Quest</b><br>
<img src="docs/media/theme-pixel-quest.gif" width="90%" alt="Pixel Quest theme: a tiled pixel world snapped to a 12 px grid with a bitmap font">
</td>
<td width="50%" align="center">
<b>Midnight Noir</b><br>
<img src="docs/media/theme-midnight-noir.gif" width="90%" alt="Midnight Noir theme: black and greys, light through blinds, rain and one amber accent">
</td>
</tr>
<tr>
<td width="50%" align="center">
<b>Paper Cut</b><br>
<img src="docs/media/theme-paper-cut.gif" width="90%" alt="Paper Cut theme: layered cut paper on a puppet stage with a rod puppet and a bulb on a thread">
</td>
<td width="50%" align="center">
<b>Pop Burst</b><br>
<img src="docs/media/theme-pop-burst.gif" width="90%" alt="Pop Burst theme: saturated colors, thick outlines and a turning ray burst with halftone dots">
</td>
</tr>
<tr>
<td width="50%" align="center">
<b>Survival Diorama</b><br>
<img src="docs/media/theme-survival-diorama.gif" width="90%" alt="Survival Diorama theme: a painted room set in depth with warm practical lights, haze and a letterboxed frame">
</td>
<td width="50%" align="center"></td>
</tr>
</table>

<sub>The same 5 second beat under each theme, at 16:9 (`examples/themes-demo`). Nothing in the beat names a color, a line width or a timing: the theme decides all of it.</sub>

## 🎬 What it is and how a video gets made

Inkframe is a renderer with taste built in. A video is a folder: a `script.json` (scenes, one sentence per beat, a planned visual per beat), shots written as React components, and everything the engine derives from them (the voice, the timeline, the mix, the picture, captions, chapters, credits). Around that core sits an optional production kit, one module at a time.

**No generated images, no stock footage, no brand.** Every visual is drawn in code. A channel brings its own theme and config; the engine stays video-agnostic and channel-agnostic.

Three roles share the work (`docs/GETTING_STARTED.md`):

| Role | Does | Touches the engine? |
|---|---|---|
| **The owner** | Has the ideas and the taste. Picks a pitch, approves the preview and the Shorts, gives feedback, owns the voice account, the schedule and any exception to a gate. | Never. Talks only to the assistant. |
| **The assistant** (a bot or a person) | The owner's single point of contact. Files ideas and feedback, starts engine runs, shows the owner pitches, previews and Shorts and records the answers, uploads from the upload kit, reports the numbers. | Through commands and files. |
| **The agent** (Claude Code) | Makes the video end to end inside a run: script, voice, shots, sound, render, checks, the upload kit. Never uploads and never talks to the platform. | Fully. |

Every owner decision reaches the engine as a file or a recorded stamp, never as a chat message somebody has to remember. With every kit module off, you are the agent yourself and the engine is just a renderer with checks.

The pipeline is a fixed list of stages, each with the gates of the modules that are on:

```text
check → voice → sound → assets → typecheck → design → render → motionqa → docs → qa → reviewer → publish
```

`inkframe all <video>` runs them in order and prints a table of every step and gate with its result and time. A failing gate stops the run unless its severity is `warn`. `motionqa` checks that every beat of the render actually moves, and `reviewer` writes one report (`build/review/report.md`) to read before publishing.

## 🧰 What's in the toolkit

### Drawing and characters (`src/`, `src/README.md`)

- **Hand-drawn primitives with line boil**: `RCircle`, `RCurve`, `RPoly`, `RRect`, `RLine`, `BoilFreeze`.
- **The character rig** (`Character`): twelve expressions (`happy`, `curious`, `surprised`, `sleepy`, `asleep`, `worried`, `scared`, `grin`, `neutral`, `dazed`, `smug`, `yawn`), arm poses (`wave`, `point`, `shrug`, `think`, `reach`, `hold`, ...), legs that stand, walk, run or sit, an idle bob and breathing, `bodyOverlay` and `headOverlay` for clothing that moves with the body, fixed-length arms by two-bone IK.
- **The mascot**: each theme exports its `Mascot` on the rig. Shots draw it with `LiveMascot`, whose `over` state (`hands`, `head`, `bob`, `lift`, `breath`, `tilt`) places a held card or a worn hat so it follows the body. A video can pass its own mascot props (an outfit, colors) through `script.json`.
- **A props library** of drawn objects (clocks, a brain, a heart, gauges, books, phones, a gremlin, gears, beds, wires, and more) in `src/draw/props.tsx`, plus backgrounds by name, each with a portrait composition for Shorts.
- **The stage system**: `Show`, `Title`, `Tag`, `Note`, `Focus`, `Dim`, a layout grid, drawn sets with their own camera (`SetCam`).

### Directing primitives (`inkframe/motion`, `src/motion/README.md`)

Decisive travel, then a readable hold; one lead per beat that hands over to the next; starts that do not share one pulse; motion with a reason.

| Primitive | What it does |
|---|---|
| `track`, `CURVES` | Keyframe rows with one curve per segment, ends held, validated |
| `Relay`, `Lead` | One lead at a time: the outgoing lead exits or dims (`demote`) under the incoming entrance |
| `Stagger` | Child *i* starts `i * offset` (0.25 s) later |
| `Gesture`, `atWord` | A pose anchored to a word of the narration, with attack, hold and release |
| `Connector` | An arrow whose tail stays on its source and whose tip lands on its target, every frame |
| `twoBone`, `ikArm` | Two-bone IK with fixed bones and rig assertions |
| `SquashHit`, `Flatten` | Contact squash capped at 0.18; flattening is a named gag with entry, extreme and recovery |
| `actionTrack` | A beat's action card (anticipation, contact, consequence, recovery) turned into a track |
| `mouthOpen`, `blinkStarts`, `headDip`, `MOOD_EXPR` | Lip sync from speech levels, natural blinks, head dips, discrete moods |
| `ShotCam`, `ShotSeq`, `frameOn`, `Framed` | Film shot grammar: cuts, pans, pushes and pulls inside world bounds, framing roles for the checks |
| `Act`, `MotionDecl` | Declared layers; only they earn principal-motion credit in the isolate render |

Cameras get a purpose: `Camera`, `ZoomIn` and `Pan` take `purpose` and `landsOn`, and the `motion` checks flag a move without them.

### Storyboard (`docs/storyboard.md`)

- **A shot list per beat** in `script.json`, all optional: shot size, a camera move (`static`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `zoom-detail` on a subject), the characters' expression, pose and position, the action, props, background, the intent and emotion, and the transition (`cut`, `dissolve`). The composition films the camera and the dissolve, `LiveMascot` starts from the planned character, shots read it with `useStoryboard()`, and `inkframe storyboard <video>` checks it (gate `core.storyboard` on `check`) with the allowed values and a "did you mean" for every bad one.

### Pacing (`docs/pacing.md`)

Per beat in the script: `pace` (`fast`, `breath`, `hold`, `slow`), an exact `pause`, `reveal: true`, and inline marks (`[breath]`, `[hold]`, `[pause 0.8]`) that are never spoken or captioned. With `rhythm.auto` the engine adds holds after reveals and questions and before a payoff. `inkframe rhythm <video>` measures words per minute (overall and per window), breaths, the longest stretch with no breath, the beat pause spread, numbers per minute and labels per shot. The voice speed is never raised to fit a runtime.

### Voice (`cli/README.md`, Voice)

| Provider | Cost | Notes |
|---|---|---|
| `placeholder` | free, offline | A soft tone per word with exact timings, for layout, previews and tests. Never the channel's voice. |
| `edge` (edge-tts) | free, needs the network | What `inkframe init` picks. |
| `kokoro` | free, local | `inkframe setup --with kokoro` (Python 3.10 to 3.13) plus the two model files. |
| `elevenlabs` | your account | The key lives in `~/.config/inkframe/elevenlabs.env` as one line `ELEVENLABS_API_KEY=<the key>`, or in the environment. |

One clip per beat, cached by a hash of provider, voice, settings and text: change one line and only that line is voiced again. `--dry-run` lists the beats, characters and estimated cost without spending anything; `--redo scene:beat` forces one retake. `inkframe voice check` shows what is ready and the credits left (`--live` makes one tiny real call). Inkframe never asks for, prints or stores a key. Settings resolve provider, project, profile, video, then beat; pronunciations map a written word to its spoken form.

### Sound (`sound/README.md`)

- **A licensed library**, fetched and never committed: `inkframe sounds fetch` downloads it into `~/.cache/inkframe/sounds/` from a pinned commit, checking every file's size and sha256 against `sound/library.lock.json`. Only CC0-1.0, CC-BY-3.0 and CC-BY-4.0 assets.
- **A synth fallback**: music moods, 31 effect kinds (among them `marker`, `keystroke`, `riser`, `sub-drop`, `radar-ping`, `glitch` and `shutter`) and ambience beds generated in code, deterministic, nothing to credit. Music and sfx each pick `library` or `synth` separately.
- **A sound script** in `script.json`: music and beds per scene, cues per beat by intent (`reveal`, `gag`, `payoff`, `walk`, ...), placed on a word, before or after the line, and motivated silences (`"cut"`).
- **The mixer** (`inkframe sound`): ducking that follows the voice's envelope, -14 LUFS integrated, a true-peak limiter, a mono fold-down check, and `credits.md` with every attribution the used assets require.

### Rendering (`cli/README.md`)

- **The segment cache**: `inkframe render` renders the silent picture scene by scene into `build/segments/`, re-renders only the scenes whose inputs changed, joins them by stream copy and muxes the audio into `video.mp4`.
- **Samples**: `inkframe render <video> --frames=a-b` or `--scale=n` writes a single-pass `build/sample.mp4` and leaves the full render untouched. `inkframe frames <video>` tiles one still per beat into a contact sheet (`--phone` for Shorts review).
- **Drafts**: `inkframe draft <video>` is the whole video at half size with the mix, with the time it took next to the estimated full render.
- **Mux**: `inkframe mux <video>` swaps in a new mix without rendering a frame.
- **Docs**: `captions.srt`, `chapters.txt` and `script.md` from the real timings. `inkframe brand` renders the theme's avatar, banner and watermark.

### Checks and gates

| Command | What it checks |
|---|---|
| `inkframe design` | Static checks on the shots, no render: palette and font tokens, motion events, enter and exit, one focus, safe area, continuity |
| `inkframe qa` | The render: codec, resolution, duration, runtime bounds, loudness, frame 0, the ending, a Short's loop seam, motion density, pops, label fit, contact sheets |
| `inkframe motionqa` | Every beat of the render moves: frames sampled across each beat, a static beat longer than 3 s fails (`"hold": true` marks an intended still), `build/qa/motion-beats.txt`; `--render` measures stills when there is no render yet |
| `inkframe reviewer` | The render review before publishing: the render against the timeline, motion QA per beat, the `inkframe check` results and key frames in `build/review/report.md`, verdict `reviewer: pass\|warn\|fail` |
| `inkframe framing` | Labels in title-safe, no text or key element cut by the edge, no prop shown half inside the picture, captions in action-safe, after every camera move |
| `inkframe readcheck` | Readability per beat from the text boxes `framing` measured: a WARN when a text leaves the safe zone of its aspect (16:9 or 9:16) or two texts overlap by more than 32% of the smaller one; never fails, and `inkframe check` (and `check --json`) reports the same lines |
| `inkframe contrast` | Caption, label and character contrast on rendered stills (WCAG 4.5:1 and 3:1), with protanopia and deuteranopia simulated |
| `inkframe contactcheck`, `contact` | Heads on pillows, bodies on supports, held props touching the hand, wires with two anchored ends |
| `inkframe rigcheck` | Anything a theme's Mascot draws beside the Character that would drift against the breathing body |
| `inkframe storyboard` | The shot list of every beat: known keys and values (with a "did you mean"), props and backgrounds the video draws, agreement with `shot`, the coverage |
| `inkframe motion ...` | Lead, action and hold fields, shot lints, principal motion, simultaneity, the relay, the opening |
| `inkframe portrait`, `captions`, `pops`, `labels`, `framereview` | A Short's portrait layout, caption chunks, pop-ins, label fit, the full-resolution review sheet |

### Shorts (9:16)

A Short is composed natively for 1080x1920, never cropped from 16:9: portrait zones (`ZP`, `PortraitFit` from `inkframe/portrait`) keep the subject and the captions inside the platform's safe area, and `inkframe portrait` checks it. Shot code can compose one scene for both ratios with `FZ` from `inkframe/format`. With the `shorts` module, `inkframe new-short <video> <slug>` scaffolds one in five timed parts (cold open, setting, escalation in threes, snap, loop ending) that reuses the parent's voice cache, `inkframe check` scores it part by part, `inkframe short-drafts` writes and ranks up to ten scripts in one run, `--part2` continues a winning Short as a series, and `inkframe unique` keeps Shorts from turning into a template.

### Optional kit modules (`kit/<module>/README.md`)

All off after `inkframe init`; `inkframe modules` lists them. `core`, `draw`, `motion`, `sound` and `qa` are always on.

| Module | What it adds |
|---|---|
| `topic` | Search-first topic scorecards: fetched evidence, a 0 to 100 score, knock-outs, the production gate, a ranking, an outlier scan of other channels |
| `script` | Script structure and lint before any money is spent, and the advisor review stamps that gate the voice |
| `hooks` | One hook taxonomy for long videos and Shorts, read from the project's hook bank |
| `assets` | The asset manifest: what a video needs drawn, checked against the library before any shot |
| `preview` | A short opening preview for the owner before the full production spend |
| `owner` | The owner's touchpoints as data and commands: inbox, pitches, approvals, feedback |
| `thumbnail` | Three thumbnail concepts and the phone-size check |
| `publish` | The upload kit: titles, description, chapters, hashtag and tag rules, pinned comment, and the credits gate |
| `shorts` | Native vertical Shorts: five-part scaffolding, batch drafts, series parts and the anti-template fingerprint |
| `schedule` | The publishing slots, defined once: days, time and timezone are settings |
| `analytics` | Own-outlier flags from a results CSV, and the lessons log |
| `reference` | Measure a reference video and compare a render against it: cut cadence, density, palette, line weight |
| `ops` | Headless launcher for an agent run: lock file, log, keep-awake |
| `launch` | A product or open-source launch video: `inkframe launch new <slug> [--theme <id>] [--versus]` from a template (hook, problem, reveal, three features, proof, pricing or versus, call to action), a launch profile, the warn gate `launch.beats`, and per-frame shot helpers from `inkframe/launch` (`BentoGrid`, `Terminal`, `BeforeAfter`, `Versus`, `PricingTiers`, `StatCounter`) for 16:9 and 9:16 |

### Claude Code skills (`skills/README.md`)

`inkframe skills sync` copies the skills of the core and of the enabled modules into the project's `.claude/skills/`.

| Skill | Module | What it does |
|---|---|---|
| `create-video` | core | Orchestrates a video end to end, running only the stages whose modules are on |
| `voiceover` | core | Voices the script one clip per beat after a credit check and a dry run, then builds the sound |
| `animate-shots` | core | Draws and animates one shot per beat with the drawing library, the theme and the directing primitives |
| `render-video` | core | Renders a video or a Short and QAs it with the engine checks and frame inspection |
| `new-video-idea` | topic | Runs the topic system from intake to scorecard, score, gate and ranking |
| `idea-advisor` | topic | Judges a topic's angle harshly and records a pass or a reject |
| `idea-ritual` | topic | Weekly inbox triage, outlier scan and a two-voice debate, ending in N pitches for the owner |
| `research-and-script` | script | Researches a topic, builds the sourced fact table and writes the retention script |
| `script-advisor` | script | Reviews a long script against the retention structure and stamps a pass or a fix |
| `hook-advisor` | hooks | Scores the hook of a video or a Short against the hook bank |
| `motion-graphics` | assets | Plans the sets and the asset manifest, library first, and turns a reference into a motion brief |
| `thumbnails-and-titles` | thumbnail | Three thumbnail concepts and the title options, checked at phone size |
| `upload-kit` | publish | Titles, description, chapters, credits, tags, pinned comment and settings |
| `make-shorts` | shorts | The native vertical Shorts of a long video, each distinct and looping |
| `publish-and-track` | analytics | Hands a finished video to the assistant and keeps status, results and lessons current |
| `owner-feedback` | owner | Pre-reviews work in the owner's voice from the feedback log, and files new feedback |

### The assistant's playbook (`kit/owner/ASSISTANT.md`)

What the assistant files the moment it arrives: ideas into the inbox (`inkframe owner inbox add`), comments into the feedback log (`inkframe owner feedback add`), a pitch pick (`inkframe owner pitch pick`), approvals and rejections of a preview or the Shorts (`inkframe owner approve` / `reject`), and gate exceptions as a dated row in the exceptions file. What it starts, through `ops`: `inkframe run ritual` once a week, `inkframe run produce --video <slug>` after a pick, `inkframe run publish-check` once a video is public, and `inkframe run report` weekly. It never records an approval the owner did not give, never bypasses a gate without a written exception, and never writes a number the platform did not report.

## 🧭 Get started

You need Node 20 or newer, Python 3.10 or newer and ffmpeg (`brew install ffmpeg` on a Mac). Every step below also works as a message to Claude Code opened in the right folder.

### Step 1: Install (once per machine)

```text
git clone <the engine repository> inkframe
cd inkframe
npm ci                    # the exact versions of package-lock.json
bin/inkframe setup        # the Python venv and its pinned packages
```

Put the engine's `bin/` on your `PATH` (the skills and the `ops` runs call a bare `inkframe`). In `~/.zshrc` or `~/.bashrc`:

```text
export PATH="$HOME/path/to/inkframe/bin:$PATH"
```

Optional: `bin/inkframe setup --with kokoro` for the free local voice; `inkframe --project examples/showcase sounds fetch` for the library sound effects (about 95 MB, add `--kind music` for about 165 MB of music).

### Step 2: Check the machine

```text
inkframe doctor           # every line should be OK; a WARN names what is missing and how to fix it
```

Send this to Claude Code, opened in the engine folder:

```text
Read README.md and docs/GETTING_STARTED.md, then run `inkframe doctor`.
Tell me which lines are not OK and how to fix each one. Do not install anything without asking me.
```

### Step 3: Create a channel

```text
inkframe init ~/channels/my-channel
cd ~/channels/my-channel
```

`inkframe.config.json` is the channel: its `name`, its `voice` (`init` picks `edge`; use `"default": "placeholder"` to work with no voice at all), the `modules` it turns on, its `profiles` and an optional `theme`. A machine-only override (a voice id, a different default voice) goes in an untracked `inkframe.local.json`.

```text
In this channel folder, set up inkframe.config.json for a calm explainer channel:
the base theme "warm-watercolor", the placeholder voice for now, and the script, hooks,
assets and thumbnail modules on. Then run `inkframe doctor` and `inkframe skills sync`
and show me what changed.
```

### Step 4: The first video

```text
inkframe new 001-my-first-video
inkframe voice 001-my-first-video --dry-run    # beats, characters, estimated cost, free
inkframe voice 001-my-first-video              # audio/narration.wav and timeline.json
inkframe frames 001-my-first-video             # one still per beat, as a contact sheet
inkframe all 001-my-first-video --from sound   # sound, assets, typecheck, design, render, motionqa, docs, qa, reviewer, publish
inkframe draft 001-my-first-video              # a half-size render for a quick look
```

Edit `videos/001-my-first-video/script.json` first, and draw each scene in `shots/<scene>.tsx` (exported as `SCENES` from `shots/index.tsx`). The result is `video.mp4`, `captions.srt`, `chapters.txt` and `credits.md`. Or hand the whole thing to the agent:

```text
Use the create-video skill to make 001-my-first-video, a 60-second explainer:
"Why does bread go stale?". Write the script first, one sentence per beat with a planned
visual each, and stop for me to read it. After I approve it, voice it, draw the shots,
run `inkframe all 001-my-first-video --from sound` and show me the contact sheet and the QA table.
```

Targeted changes stay cheap: a changed line re-voices only that beat, a changed scene re-renders only its segment, and a new mix goes on with `inkframe mux`.

```text
In 001-my-first-video, the kitchen scene feels rushed. Add a hold after the reveal beat,
re-voice only what changed, re-render only that scene and run `inkframe rhythm` on it.
```

## 🎞️ Examples

<table width="100%">
<tr>
<td width="50%" align="center">
<b>A talking mascot</b><br>
<img src="docs/media/motion-talking-mascot.gif" width="90%" alt="The mascot talking: the mouth follows speech levels, a natural blink, a gesture timed to a word">
</td>
<td width="50%" align="center">
<b>The Flatten gag</b><br>
<img src="docs/media/motion-flatten-gag.gif" width="90%" alt="A book falls on its action-card track and flattens a gremlin, which squashes and recovers">
</td>
</tr>
<tr>
<td width="50%" align="center">
<b>A relay and a loop</b><br>
<img src="docs/media/motion-relay-loop.gif" width="90%" alt="The lead is handed to the reward, the mascot dims, and two loop arrows draw in as Connectors in a Stagger">
</td>
<td width="50%" align="center">
<b>A native 9:16 Short</b><br>
<img src="docs/media/short-warm-watercolor-9x16.gif" width="45%" alt="The themes-demo beat composed natively as a vertical Short under the Warm Watercolor theme">
</td>
</tr>
</table>

<sub>The first three come from the `example` scene of `examples/motion-demo`: lip sync levels, blink and a word-bound gesture; a falling book with squash and recovery; the worked beat of `src/motion/README.md`, the same code.</sub>

| Example | What it shows | Run it |
|---|---|---|
| `examples/minimal` | Core only: three tiny videos (two long ones and a Short), every kit module off | `bash make-audio.sh` (silent narration for each video), then `inkframe render <video>` from its folder |
| `examples/motion-demo` | The same three beats authored the old way and with `inkframe/motion`, plus a worked-example scene, with the numbers of every check | `bash make-audio.sh` then `../../bin/inkframe render demo` (and `qa demo`, `motion check demo`) from its folder |
| `examples/themes-demo` | One 5 s beat under each of the 23 themes, at 16:9 and 9:16, into `~/.cache/inkframe/themes-demo/` | `node examples/themes-demo/render.mjs` from the engine root (`--themes chalkboard --formats 16x9 --stills-only` for one) |
| `examples/showcase` | Everything on: a one-minute video and its Short, library music with credits, three thumbnails, the upload kit | `../../bin/inkframe sounds fetch`, then `../../bin/inkframe all how-a-pencil-writes` from its folder |

The showcase's first `all` takes a while (the motion module's isolate checks render every declared layer alone, about 15 minutes); `inkframe all <video> --to render` stops before them, and `inkframe draft` is under a minute.

## 🎨 Themes

A theme is a folder with `tokens.json` (palette, line weights and boil, type, spacing, timing, motion thresholds) and an `index.tsx` that exports its `Mascot` and, optionally, `ChapterCard`, `EndCard`, `Wordmark`, `Overlay`, extra `props` and the brand stills. A video picks a base theme with `"theme": "<id>"` in `script.json` or in its profile; a project theme laid on top overrides only the files and keys it contains.

Motion feel is numbers too: `motion.spring` in `tokens.json` holds the damping, stiffness and mass of every engine spring (pop-ins, slides, the `Show` enter presets), with named presets. Raise damping or mass for calmer motion, lower damping or raise stiffness for snappier motion; the defaults reproduce the engine's look frame for frame, and a bad number is a config error.

| id | Look |
|---|---|
| `notebook` (`themes/default`) | Marker lines on cream paper, a teal hoodie, springy pops |
| `ink-minimal` | A fine black line on white paper, one vermilion accent, a horizon in one stroke, long calm fades |
| `warm-watercolor` | Pastel washes that bleed in with pooled rims, paper grain, a soft sepia contour, gentle easing |
| `chalkboard` | Chalk lines with a dusty grain on a green board, an eraser wipe on every chapter card |
| `blueprint` | White lines on technical blue, a grid, a title block, dimension marks, strokes that draw themselves |
| `retro-broadcast` | An 80s studio set in faded colors, scanlines, a rolling tracking band, a CRT bezel, channel-change cards |
| `pixel-quest` | A tiled pixel world snapped to a 12 px grid, motion on every third frame, a bitmap font |
| `midnight-noir` | Black and greys, light through blinds, a long cast shadow, rain, grain, one amber accent |
| `paper-cut` | Layered cut paper with soft shadows and parallax on a puppet stage, a rod puppet, a bulb on a thread |
| `pop-burst` | Saturated colors, thick outlines, a fast boil, a turning ray burst with halftone dots, big squash and stretch |
| `survival-diorama` | A painted room set in depth, warm practical lights, haze, film grain, a letterboxed wide frame, a slow push-in |

Twelve more looks adapted from explainer-video (MIT, see `NOTICE.md`), opt-in like the rest; the `create-video` skill says which subject each one suits:

| id | Look |
|---|---|
| `bento-keynote` | A daylight launch stage: satin tiles that snap in on a spring, slate type, one orange accent |
| `terminal` | A frosted dark terminal over drifting aurora light: a command types out, a progress bar fills |
| `quant-terminal` | An amber-on-black market terminal: a ticker, seeded candles, a depth ladder, scanlines |
| `liquid-glass` | An alabaster gallery with an optical mobile: swinging spheres, glass lenses, soft shadows |
| `exploded-view` | A bright engineering spec sheet: a layered stack that separates along guide rails, numbered balloons |
| `isometric` | A sunlit isometric model city on a stone base: roads, towers, parks, vans driving the loop |
| `fluid-field` | A dark flowing noise field with two-source interference rings and emitter reticles |
| `flat-cosmos` | Flat-vector space in deep violet: diamond stars, pill nebulae, a ringed planet, an iris-wipe card |
| `declassified` | A manila dossier on a steel desk: redaction bars that dissolve under a cyan scan, red stamps |
| `neon-timeline` | A rainy neon night: a lit skyline, a wet street that mirrors the signs, a timeline rail |
| `zine` | A two-ink zine on newsprint: torn strips, masking tape, halftone plates printed off register |
| `microfiche` | A sepia archive table: brass rulers, tilted clippings, a gliding loupe that magnifies one |

## ❓ FAQ

### Is it free?

Inkframe is free and open source under the MIT License (see [License](#-license)). Rendering uses Remotion, which is free for individuals, for-profit organizations with up to 3 employees and non-profits, and requires a paid Company License for other organizations. Three voices cost nothing: `placeholder` (offline tones), `edge` (edge-tts, needs the network) and `kokoro` (local). Synthesized music and effects are free and need no credit; the library sound is CC0 or CC BY.

### Do I need ElevenLabs?

No. It is one provider among four. `init` starts a channel on `edge`, and `placeholder` lets the timeline, the mix, a render and the loudness checks work before any voice exists. ElevenLabs is there when the owner wants it, with their own account and key.

### Does it use generated images or stock footage?

No. Every visual is drawn in code: the rig, the props, the backgrounds, the sets. An asset manifest never names a downloaded or generated image, and the `reference` module measures a reference video without ever reusing a frame.

### What machine do I need?

A machine with Node 20+, Python 3.10+ and ffmpeg (the install guide shows a Mac with Homebrew). Rendering runs locally on the CPU through Remotion; no GPU is needed. The segment cache, `draft` and `--frames` samples keep iteration fast, and the `ops` launcher keeps the machine awake during a run where the system offers `caffeinate`.

### Can I bring my own theme or mascot?

Yes. Copy `themes/default` into your project's `theme/`, change `tokens.json` and export your own `Mascot` from `index.tsx`, built on the engine's `Character` (a custom hair shape, `bodyOverlay`, `headOverlay`). Or stand on one of the 23 themes and override only what you need. The contract is `docs/CONTRACT.md`, section 6; `inkframe rigcheck` tells you when something you drew drifts against the body.

## 📚 Where to read next

| Read | For |
|---|---|
| `docs/GETTING_STARTED.md` | Install, create a channel, make the first video, who does what |
| `docs/CONTRACT.md` | The interfaces: project config, modules, the video folder, theme, sound |
| `docs/pacing.md` | Rhythm fields, automatic holds and the rhythm check |
| `docs/storyboard.md` | The shot list per beat: every field, what the engine does with it, the check |
| `cli/README.md` | Every command, the stages and gates, the voice settings, the render cache |
| `examples/minimal` | Core only: three tiny videos (two long ones and a Short), every kit module off |
| `examples/motion-demo` | The directing primitives: the same beats authored twice, plus a worked example |
| `examples/themes-demo` | One beat under each of the 23 themes, at 16:9 and 9:16 |
| `examples/showcase` | Everything on: a one-minute video and its Short, library sound with credits, the upload kit |
| `kit/<module>/README.md` | One optional module each |
| `kit/owner/ASSISTANT.md` | The assistant's playbook |
| `src/README.md`, `src/motion/README.md` | The drawing system and the directing primitives |
| `sound/README.md` | The sound library, the sound script, the mixer |
| `skills/README.md` | The Claude Code skill templates |

```text
npm test && npm run test:py           # the fast suites; test:e2e and test:golden render
npm run typecheck
npm run brand-gate
```

## 📄 License

Inkframe itself is released under the **MIT License** (`LICENSE`). The third-party parts keep their own licenses, listed below and in `NOTICE.md`.

**Remotion is not open source in the usual sense.** Inkframe renders with Remotion (version 4.0.542, pinned in `package.json`), and Remotion has its own license, `node_modules/remotion/LICENSE.md`. In short, as that file states it:

- **Free License:** individuals, for-profit organizations with up to 3 employees, non-profit or not-for-profit organizations, and anyone still evaluating Remotion without commercial use may use it for free, also commercially, to create videos and images, and may modify it for their own use.
- **Company License:** every other entity, typically a for-profit organization with more than 3 employees, must buy a Company License before using Remotion (pricing at [remotion.pro/license](https://www.remotion.pro/license); edge cases in the [FAQ](https://www.remotion.pro/faq)).
- **Never allowed:** copying or modifying Remotion code to sell, rent, license or sublicense your own derivative of Remotion.
- The file notes that the license changes slightly in Remotion 5.0.

Whoever runs Inkframe for an organization must check which tier applies to them before rendering. This summary is not legal advice; the license file is the authority.

**Sound.** The audio library is not in this repository. `inkframe sounds fetch` downloads it into a local cache and verifies every file; `sound/library.lock.json` records each asset's license (CC0-1.0, CC-BY-3.0 or CC-BY-4.0 only). Assets that require attribution end up in the video's `credits.md`, and the `publish` module refuses an upload kit whose description lacks that block. Correct credit does not prevent a Content ID claim on a music track; `inkframe sound <video> --music synth` then `inkframe mux <video>` swaps in synthesized music without rendering a frame (`sound/README.md`).

**Voices.** ElevenLabs, edge-tts and Kokoro have their own terms; the voice a channel uses is the owner's account and the owner's responsibility. No voice, voice id or model ships with the engine. The `placeholder` voice is a tone per word, for layout and tests only.

**Fonts.** The default theme ships Patrick Hand (SIL Open Font License 1.1) and Permanent Marker (Apache License 2.0), unmodified; details in `NOTICE.md`.

**Python packages.** The pinned packages of `requirements.txt` come with their own licenses and none is committed here. The optional Kokoro extra (`inkframe setup --with kokoro`) installs `phonemizer`, licensed under the GNU GPL 3.0; it is not shipped with Inkframe and is installed only on request.
