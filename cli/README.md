# The Inkframe command line

```
inkframe [--project <dir>] <command> [video] [args]
```

`bin/inkframe` runs `cli/main.ts` with the engine's own `tsx`, from any directory. The project is the
nearest folder with `inkframe.config.json`, walking up from the current directory (or from
`--project <dir>`). A **video** is a path, or a folder name under the project's videos path
(`inkframe voice 001-my-video`, `inkframe qa 001-my-video/shorts/01-hook`).

Global flags, before the command: `--project <dir>` (or `--project=<dir>`) picks the project instead
of walking up from the current directory; `-h` / `--help` is `inkframe help`; `-v` / `--version`
prints the engine version.

Exit codes: `0` ok, `1` a step, a gate or a check failed, `2` a usage or config error (unknown
command, command of a module that is off, bad config, no such video).

## Built-in commands

| Command | Does |
|---|---|
| `all <video> [--from <stage>] [--to <stage>]` | Runs the stages in order, each with its gates, and prints a summary table. |
| `modules` | Every module, on or off, with its commands and gates. |
| `doctor` | Node, `node_modules`, the Python venv and the packages of `requirements.txt`, ffmpeg and ffprobe, the config, the theme, the modules that are on, and each voice provider (key or model present, never the key). Exit 1 on a FAIL line. |
| `init <dir>` | Scaffolds a project: `inkframe.config.json` (every kit module off), `videos/_template`, `theme/README.md`, `.gitignore`. |
| `new <slug>` | A new video folder from the project's `videos/_template`, or from the engine's `kit/core/template`. |
| `skills sync [--force]` | Copies skills into `<project>/.claude/skills/`: the generic ones of `<engine>/skills/` (those no module lists) and the `skills` of every enabled module (`kit/<module>/skills/<name>`, else `skills/<name>`). A project file that differs is kept unless `--force`. |
| `help` | Every command, with the commands of each module. |

## Core commands (`kit/core/module.json`)

| Command | Does |
|---|---|
| `voice <video> [--redo scene[:beat]] [--beats ids] [--force] [--no-fallback] [--dry-run] [--provider name]` | One clip per beat, cached by a hash of provider, voice, settings and text. Writes `audio/narration.wav` and `timeline.json`. No music, no sound effects. `--beats` voices only the opening beats named (`intro[0],intro[1]`) into `build/preview/` (the `preview` module uses it). |
| `voice check [--live] [--provider name]` | Every voice provider: ready or not, key or model present, credits left. `--live` makes one tiny real request that proves the key and the word alignment. |
| `credits` | ElevenLabs credits remaining (the API, else the local ledger). |
| `typecheck <video>` | `tsc` over the engine, the theme and the video's shots (`<project>/.inkframe/tsconfig.video.json`). |
| `frame <video> <seconds> [out.jpg]` | One frame of the video. |
| `frames <video> [scene ...] [--at 0.8] [--phone]` | One still per beat, tiled into `build/frames/sheet_NN.jpg`. `--phone`: 360 px wide tiles (phone size, for Shorts review) into `build/frames/phone_NN.jpg`. `build/frames/index.txt` lists each tile, with the beat's storyboard summary (shot, camera, expression, transition) when it has one. |
| `stills <video>` | `thumbnail.png`, `thumbnail-alt1.png`, `thumbnail-alt2.png` when `shots/thumbnails.tsx` exists. |
| `studio <video>` | Remotion Studio. |
| `render <video> [--no-cache] [--frames=a-b] [--scale=n]` | Renders the **silent** picture scene by scene into the segment cache (`build/segments/<scene>-<hash>.mp4`; only scenes whose inputs changed render again), joins the segments by stream copy into `build/picture.mp4` (the frame count must equal the timeline's), then muxes it with the audio into `video.mp4`. `--no-cache` renders every scene. With `--frames` or `--scale` it is a single-pass sample: `build/sample.mp4`, and `build/picture.mp4` and `video.mp4` stay untouched. |
| `draft <video> [--scale=n]` | The whole video at full frame rate and half size (core setting `render.draftScale`, 0.5), silent picture plus the mix, into `build/draft.mp4`. Prints the time it took next to the estimated full-render time (from the project's last full render, `.inkframe/render-stats.json`). |
| `mux <video>` | Redoes only the last step of `render`: `build/picture.mp4` plus the audio. No frame is rendered, so audio can be swapped in seconds. |
| `docs <video>` | `script.md`, `captions.srt`, `chapters.txt` from the real timings. |
| `clean <video>` | Deletes `build/` and `audio/*.wav`. The voice cache is kept. |
| `brand [--theme <id>] [--out DIR]` | The channel identity from the theme: `avatar.png` (800x800), `banner.png` (2560x1440) and `watermark.png` (150x150, transparent) into `<data>/brand/` (or DIR, relative to where you ran it; required outside a project), plus `check/`: the avatar round at 98 and 24 px, the banner with the 1546x423 safe area outlined, and the safe area at 390 px as a phone shows it. The theme's `Avatar`, `Banner`, `Watermark` exports (project, then base theme, then the default's simple ones from tokens `brand.name`). The base theme: `--theme`, else the project's default profile `theme`. An unknown id exits 2 with the valid ids. |
| `storyboard [video] [--all-in <dir>]` | The shot list check (`tools/storyboard.py`, `docs/storyboard.md`; gate `core.storyboard` on `check`, severity fail): every beat's `storyboard` in `script.json`. FAIL on malformed data where a storyboard is present (an unknown key, a wrong type, a value outside its list), each line with the file, the scene id, the beat index, the field, the bad value, the allowed values and a "did you mean"; WARN on props and backgrounds neither the engine library nor the video's shots and theme draw, on `storyboard.shot` against `shot.size`, the camera against `shot.move`, chained push-ins and a dissolve on a Short's first beat; PASS with the coverage (beats with a storyboard). A beat without a storyboard is never flagged, so a video without any passes. `--all-in <dir>` checks every `script.json` under a folder (relative to where you run it). |
| `setup [--with kokoro]` | `npm ci` (the exact versions of package-lock.json), the Python venv, `pip install -r requirements.txt` (pinned). Runs outside a project too. `--with kokoro` then installs the optional Kokoro voice from `requirements-kokoro.txt` (pinned, with `requirements.txt` as its constraints). kokoro-onnx 0.6.1 supports Python 3.10 to 3.13 and onnxruntime has no wheel for a newer Python: on such a venv pip stops with "No matching distribution found" and the rest of the setup is already done. |

**The segment cache.** A segment is one scene's frame range of the full composition (from its
start frame to the next scene's start, so the next chapter card and the captions are in it). Its hash
covers the engine `src/` and the Remotion version, the theme folder (with the video's base theme folder and id), the scene's shot files and
every file they import, the picture fields of `script.json` and `timeline.json`, the slices of this
scene and of the next one, and the render settings. Audio-only fields (`voice`, `sound`, `music`,
`sfx`, `mix`, `tts`, on the script, a scene or a beat) are left out, so a new mix never re-renders a
frame. Shot files: `shots/<scene>.tsx` (or a folder `shots/<scene>/`) belongs to that scene only;
`index.tsx` and every other file belong to every scene. Files they import through `./`, `../` (at
any depth, also outside the video folder) or `@video/` count too; another scene's own file stays that scene's even when `index.tsx` imports it. Split a video's shots by scene to get per-scene re-renders. The joined picture equals a
single-pass render within x264 tolerance (each segment restarts the encoder; measured minimum
per-frame PSNR 47 dB on the minimal example, tested at 40 dB).

**Bundles.** `render`, `draft`, `frames`, `frame`, `stills`, `studio`, `brand` and the label spot render all
bundle with the persistent webpack cache off (it costs about 250 MB per video and theme pair). The
Node API commands build into a temp folder that is deleted on exit and on an interrupt. `render`
takes no other Remotion flags: the settings are `crf`, `jpegQuality`, `draftScale` and
`audioBitrate` (the AAC bitrate of the mux, default `192k`) under the core module's `render`, after
the video's profile (`profiles.<p>.core.render`). `render` checks for ffmpeg and ffprobe before any
segment renders.

The audio of `render` and `mux`: `audio/mix.wav` when the sound step produced it, used as is
(encoded to AAC, padded or cut to the picture's length, never normalized again). The mix must match
the narration: `sound-manifest.json` records the narration's sha256, and a mix made from another
narration (the video was voiced again) stops the mux with "run inkframe sound"; `inkframe voice`
removes such a stale mix when it writes a new narration. Without it, a
fallback mix of `narration.wav` plus `music.wav` and `sfx.wav` when present, with a static gain to
-14 LUFS and a limiter (core settings `mix`).

## Draw, motion and sound commands (always on)

| Command | Does |
|---|---|
| `captions <video> [--list]` | Rebuilds the burned-in caption chunks and reports orphans, stranded function words, a split number and unit, brief and wide chunks (`kit/draw`). |
| `portrait <video> [--no-render] [--verbose] [--keep dir]` | A Short's portrait layout: focal layers and captions in the safe area, the subject's share of frame 0, visible action per beat, text size at phone width (gate `draw.portrait`). |
| `contrast <video> [--no-render] [--keep dir] [--json]` | Caption, label and character contrast measured on rendered stills (WCAG 4.5:1 text, 3:1 non-text), with protanopia and deuteranopia simulated (gate `draw.contrast`). |
| `motion fields\|lint\|check\|opening\|levels <video>` | Directing checks: script fields, shot lints, isolate-render checks (principal motion, simultaneity, relay), the opening, speech levels (`kit/motion`). |
| `sound <video> [--music synth\|library] [--no-music] [--sfx synth\|library] [--no-sfx] [--repick] [--dry-run]` | `audio/music.wav`, `sfx.wav`, `mix.wav`, `sound-manifest.json` and `credits.md` from the narration and the sound script (`sound/README.md`). |
| `sounds fetch\|verify\|search <words>\|show <id>\|recommend --intent <name>\|intents\|status` | The sound library: fetch into the cache (size and sha256 verified), verify, search, recommend for an intent. `status` is size-checked only; `verify` checks the hashes. |

## QA commands (`kit/qa/module.json`)

| Command | Does |
|---|---|
| `design <video>` | Static checks on the shots, no render: palette and font tokens, motion events per shot, enter and exit, one focus, safe area, captions, continuity, contact declared; warns on a theme Mascot that draws a group at `translate(x,y) scale(s)` beside its Character. |
| `qa <video> [--file f] [--at 0.6]` | Checks on the render: codec, resolution, frame rate, duration against the timeline, runtime bounds, loudness, frame 0 not empty, the ending still moves, a Short's loop seam, chapter cards readable, motion density, composition cadence, pops, label fit, contact, and contact sheets in `build/qa/`. |
| `pops <video> [--file f] [--from N]` | Pop-ins and abrupt exits only. |
| `labels <video> [--no-render]` | Label fit only: a static check from the font metrics plus a pixel check of a spot render. |
| `contact [video]` | The bike rig: hands and feet reach the pedals and grips (beds, pillows, seats, held props and wires: `contactcheck`). Held props are not measured here; with a video it lists each LiveMascot `over` prop of its shots, a WARN when it is placed from x, y, s only (it stays still while the body bobs and breathes). |
| `rigcheck [video]` | The theme's Mascot (gate `qa.rig` on `check`, warn only): renders it to markup at two idle frames whose bob and breathing differ, with the video's mascot props, and warns on anything drawn beside the Character that is not in `bodyOverlay`, `headOverlay` or the hair and not marked `Static`. |
| `framing <video> [--every N] [--from S] [--to S] [--dump]` | The framing check (gate `qa.framing` on `qa`): renders sampled frames (every `framingEvery` frames, default 3, plus every beat start and the last frame) with the probe of `src/framing.tsx`, which measures each element as it lands on screen after every camera move. Fails when a label (`Title`, `Tag`, `Note`, `data-frame="label"`) leaves title-safe, when any visible text (world text too) is cut by the picture edge or the letterbox, when a key element (the mascot, `data-frame="key"`) is cut by the left, right or top edge (the bottom may crop a medium shot), when a bounded prop (the engine library props, `data-frame="prop"` or `Framed role="prop"` on a drawing of the video: a wall clock, a lamp, a picture frame, a window) shows only partly inside the picture on any side, or when a caption leaves the frame's action-safe area. A prop wholly off the picture passes. Scenery meant to run off the frame (a wall, a floor, a rug) stays untagged or carries `data-frame="bleed"` (`Framed role="bleed"`, a library prop's `bleed` prop): the element itself is not judged, props and text inside it still are. Text is measured by its ink, not its em box. The areas come from tokens `framing` (`letterbox`, `titleSafe` 0.05, `actionSafe` 0.035). A walk-in across the frame edge and a chapter card's wipe are not judged; mark a deliberate crop `data-frame="free"` (`Framed` in `inkframe/motion`). Writes `build/qa/framing.txt`, `framing.json` and `onscreen.json` (the text ids per beat, and under `texts` every measured text box, which `readcheck` judges; `--dump`: every sample). About 10 s for 20 s of video. |
| `readcheck <video> [--json]` | Readability per beat (gate `qa.readcheck` on `qa`, after `qa.framing`, warn only), from the text boxes `framing` wrote to `build/qa/onscreen.json`: one `WARN: readcheck <scene>[<beat>] at <s>s: ...` line per finding, merged over the sampled frames of the beat, when a label, text, set text or caption (opacity `readcheck.minOpacity`, 0.45, or more) leaves the safe zone of the aspect (16:9: title-safe, captions the frame's action-safe area; 9:16: tokens `short.safeFrac`) or two texts overlap by more than `readcheck.overlapMax` (0.32) of the smaller box. Never fails; with no measured boxes it prints a note and passes. `--json`: `{verdict, warns, notes, findings}`. |
| `contactcheck <video> [--every N] [--from S] [--to S] [--dump]` | The contact and physics check (gate `qa.contact` on `qa`): renders sampled frames (every `contactEvery` frames, default 10, plus the first and the middle frame of every beat and the last frame) with the probe of `src/contactProbe.tsx`, which measures every declared contact (`data-contact` head, seat, body, rest, cover, hand, end; `data-contact-to` its anchor), anchor (`data-anchor`) and wire (`data-wire`), and judges them with `src/contactJudge.ts`: a lying head on its pillow (no air, not sunk, over it, in front, plausible scale), bodies and objects on their supports (gravity), covers across mattresses, held props touching the hand, every wire with two anchored ends. A shot source that draws a wire, cable or cord without `data-wire` or `Wire` is a warning. A video that declares nothing passes with a warning. Writes `build/qa/contact.txt` and `contact.json`. `docs/contact.md`. |
| `framereview export\|gate <video> [--file f]` | The full-resolution review (gate `qa.review` on `qa`): `export` writes three full-size frames per beat to `build/qa/fullres/` and the sheet `build/qa/review.md` (a row per beat: viewed, contact, scene logic, note); `gate` fails while the sheet is missing, belongs to another render, has an unticked row or an open FIX. `docs/contact.md`. |
| `motionqa <video> [--file f] [--samples N] [--json] [--render]` | Motion QA per beat (the core step of the `motionqa` stage, right after `render`): for every beat of `timeline.json`, N frames (tokens `motion.beatSamples`, 5) spread across the beat after the previous beat's exit tail, from `video.mp4` (else `build/picture.mp4`), at 1/8 size, grayscale, caption band masked. The max step (between consecutive samples and against the first) under `motion.beatStaticStep` is a static beat: FAIL when longer than `motion.beatStaticFailS` (3 s), else WARN; under `motion.beatLowStep` a WARN (low motion). A beat with `"hold": true` (or a reason) in `script.json` is an intended still (`HOLD`). Writes `build/qa/motion-beats.txt` (`--json`: also `.json`). With no render it says so and exits 1; `--render` draws the sampled frames as stills (one bundle, `kit/draw/stills.mjs`) instead of reading the mp4. |
| `reviewer <video> [--file f]` | The render review (the core step of the `reviewer` stage, after `qa`; not `review`, the script advisors): `build/review/report.md` and `report.json` with the verdict line `reviewer: pass\|warn\|fail`, the render file and its duration against `timeline.json`, the motion QA verdict per beat (run again when `motion-beats.json` is missing or stale), the results of `inkframe check --json` when a module provides it, and key frames (first, each scene's midpoint, last) in `build/review/frames/`. Exit 1 only when motion QA or the checks fail. |
| `fontmetrics [fonts-dir]` | Regenerates `fonts/metrics.json` of a theme after a font file changes. |

Script lint, topic, hook and loop checks, the claim scan, thumbnails and the sound checks are not
in `qa`: they are gates that kit modules register on the `check`, `voice`, `sound`, `qa` and
`publish` stages.

## Kit module commands

Each works only while its module is on (`inkframe modules`); otherwise it names the module to enable
and exits 2. Details in `kit/<module>/README.md`.

| Module | Command | Does |
|---|---|---|
| analytics | `analytics [--window N] [--kind long\|short]` | Flags the channel's own outliers from the results CSV. |
| analytics | `lessons [list \| add "<lesson>" [--video name] [--kind standing\|result]]` | Reads or appends the lessons log. |
| assets | `assets [video] [--library [word]]` | Checks the video's asset manifest, or lists what the library already has. |
| hooks | `hooks` | Lists the hook types of the project's hook bank. |
| launch | `launch new <slug> [--theme <id>] [--versus] \| check <video>` | A launch video from the template (hook, problem, reveal, three features, proof, pricing or versus, call to action), or its beat-plan check (gate `launch.beats` on `check`, warn). |
| ops | `run <kind> [...] \| <name> <prompt-file> [effort] \| kinds \| status` | Starts a headless agent run with a lock file and a log. |
| owner | `owner inbox\|pitch\|approve\|reject\|approvals\|feedback ...` | Inbox triage, pitch check and pick, approval stamps, the feedback log. |
| preview | `preview <video> [--seconds N] [--plan-only]` | Plans the opening preview, voices only those beats, mixes and renders them into `build/preview.mp4`. |
| publish | `chapters <video> [--from timeline\|srt] [--out FILE]` | Chapters from the final timings, checked against the platform's chapter rules. |
| publish | `titles <video> [--check]` | Title scaffolds around the search phrase, or a lint of the kit's title options. |
| publish | `kit <video>` | Lints the upload kit: description, hashtags, tags, pinned comment, audience. |
| publish | `credits-check <video>` | The description carries the credit block of `credits.md`. |
| reference | `reference cuts\|density\|palette\|lineweight\|metrics\|contactsheet\|pair\|measure\|compare ...` | Reference measurements and the comparison of a render against them. |
| schedule | `slots [--weeks N] [--from YYYY-MM-DD] \| shorts-for YYYY-MM-DD` | The next long-video and Shorts slots in the configured timezone (weekdays, or an interval `cadence`). |
| script | `check <video> [--fix] [--json]` | Script self-check: words, runtime estimate, structure, loops, gags, banned words; for a Short the five-part checks, and `--fix` applies the safe Short fixes. It adds the readcheck lines (`WARN: readcheck ...`, run as its own process, never a failure) once `framing` has measured a render, else a `readcheck:` note. `--json` prints `{verdict, fails, warns, notes, readcheck}`, `readcheck` repeating those warnings. |
| script | `review <video> [status \| stamp <advisor> <verdict> [--by who] [--note text] \| gate]` | Advisor verdicts tied to a hash of the narration; the voice gate. |
| shorts | `new-short <video> <slug> [--part2 <video>/<short-slug>]` | Scaffolds a native vertical Short in five parts inside a video folder; `--part2` makes the next part of a series from a winning Short. |
| shorts | `short-drafts <video> new [--count N] [--part2 ...] \| check \| pick <draft-id> <slug>` | Up to 10 Short scripts in one drafts file, checked and ranked; a picked draft becomes a Short folder. |
| shorts | `unique <video>` | Fingerprint check: not too similar to the last Shorts, distinct within the video. |
| thumbnail | `thumbcheck <video> [--out DIR]` | The three thumbnails at phone size: words, mascot, contrast, clutter, three concepts. |
| topic | `topic new\|fetch\|outlier\|hunt\|score\|gate\|rank\|seeds\|list\|mark <slug> [...]` | Topic scorecards: create, fetch free evidence, record outliers, score, gate, rank. |
| topic | `scan [--only a,b] [--verify] [--render] [--ratio N]` | Outlier scan of the channels listed in the project's channels file. |

## Voice

**Providers** (`voice` in `inkframe.config.json`; the built-in ones are defaults of the core module):

```jsonc
"voice": {
  "default": "elevenlabs",          // the project's voice
  "fallback": "edge",               // used for the whole video when a request fails for good; false = none
  "configDir": "~/.config/inkframe", // key files and the credit ledger live here, outside the repo
  "pronunciations": {"GIF": "jif"},
  "providers": {
    "elevenlabs": {"kind": "elevenlabs", "voice": "<voice id>", "model": "eleven_multilingual_v2",
                   "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "style": 0.0, "use_speaker_boost": true, "speed": 1.0},
                   "env": "ELEVENLABS_API_KEY", "keyFile": "elevenlabs.env", "ledger": "elevenlabs_usage.json",
                   "limit": 0, "lowWaterShare": 0.2, "creditsPerVideo": 0, "concurrency": 2},
    "edge":       {"kind": "edge", "voice": "en-US-AndrewNeural", "rate": "-3%"},
    "kokoro":     {"kind": "kokoro", "voice": "am_michael", "speed": 1.0, "lang": "en-us",
                   "modelDir": "~/.cache/inkframe/kokoro", "model": "kokoro-v1.0.onnx", "voices": "voices-v1.0.bin"}
  }
}
```

No voice id ships with the engine: a project sets `voice.providers.elevenlabs.voice`.
A fourth built-in provider, `placeholder` (`{"kind": "placeholder", "wps": 2.8}`), needs no key and
no network: every word is a soft tone at a fixed reading rate with exact word timings, so the
timeline, the sound step, a render and the loudness checks work before a key exists (layout,
previews, tests). It is never the channel's voice. Kokoro is
local and free; it needs the `kokoro-onnx` Python package in the engine venv (`inkframe setup --with kokoro`,
pins in `requirements-kokoro.txt`, Python 3.10 to 3.13) and the two model files in `modelDir`.

**A local override.** `inkframe.local.json` next to `inkframe.config.json` is deep-merged over it
(objects merge, arrays and scalars replace) before anything else. It is for what one machine or one
owner sets and the repository must not carry: a voice id, a provider's settings, a different default
voice. `init` and the examples list it in `.gitignore`. For example, to voice a project with
ElevenLabs on this machine only:

```jsonc
// inkframe.local.json (never committed)
{"voice": {"default": "elevenlabs", "fallback": false,
           "providers": {"elevenlabs": {"voice": "<voice id>", "model": "eleven_multilingual_v2",
             "voice_settings": {"stability": 0.4, "similarity_boost": 0.75, "style": 0.35, "use_speaker_boost": true, "speed": 1.05}}}}}
```

**Keys.** A provider that needs a key reads it from the environment variable named by `env`. When
the variable is not set, the CLI reads it from the key file (`keyFile`, relative to `configDir` or
absolute, so a project can point at a file that already exists) and passes it to the `voice` and
`credits` commands only. The file holds one line:

```
ELEVENLABS_API_KEY=<the key>
```

The owner or the assistant puts it there by hand. Inkframe never asks for a key, never prints, logs
or echoes one, and never writes one anywhere. When the key (or the voice id, or the Kokoro model) is
missing, `inkframe voice` stops before anything else and says which variable, which file and the
format; it does not fall back. `inkframe voice check` and `inkframe doctor` show the presence line.

**Adjustments.** Settings resolve in this order, later wins:

1. the provider's defaults (core module)
2. the project: `voice.providers.<name>` in `inkframe.config.json`
3. the video's profile: `profiles.<profile>.voice` (same shape as `voice`)
4. the video: `"voice": {"provider", "voice", "model", "voice_settings", "rate", "speed"}` in `script.json`
5. one beat: `{"text": "...", "voice": {"speed": 0.92, "stability": 0.6, "style": 0.4, "similarity_boost": 0.8}}`

The cache key holds the effective settings, so changing one beat re-voices only that beat. On
edge-tts a beat `speed` shifts the rate (1.1 adds 10 points); on Kokoro it sets the speed.

**Pronunciations.** `voice.pronunciations` in the project config and `pronunciations` in
`script.json` (the script wins) map a written word to its spoken form. Whole words, longest entry
first, case-sensitive. The spoken form is what the provider gets and what the cache key holds; the
timeline and the captions keep the written word.

**Retakes.** `--redo scene` or `--redo scene:beat` (beat counted from 0, repeatable, comma lists)
forces a new take of those beats and ignores the cache for them. `--force` re-voices everything.
`--dry-run` lists exactly which beats would be synthesized, their characters and the estimated
cost; it uses no network, spends nothing and writes nothing.

**Runtime.** After voicing, the real runtime is printed against the bounds of the video's profile
(`qa` settings `longMinS`, `longTargetMaxS`, `longWarnS`, `shortMinS`, `shortMaxS`). Out of range is
said plainly. The voice speed is never changed to fit a runtime.

**Fallback.** When a request fails for good (network, quota, a server error after retries) the whole
video is voiced with `voice.fallback`, into `voice/clips-<provider>-fallback/`; clips already paid
for stay in `voice/clips/`. `--no-fallback` aborts instead. `timeline.json` records it
(`tts.fallback`, `tts.channel_voice`) and `inkframe qa` warns.

## Stages and gates

Stages, in order: `check`, `voice`, `sound`, `assets`, `typecheck`, `design`, `render`, `motionqa`,
`docs`, `qa`, `reviewer`, `publish`. `motionqa` and `reviewer` are core steps of the qa module: a
static beat (motion QA) or a failing `inkframe check` (the reviewer) stops the run before `publish`.

`inkframe all <video>` runs, for each stage in the range:

1. the **before gates** of the stage (`"when": "before"`), from the modules that are on;
2. the **core step**: the command named like the stage, declared by an always-on module (`core`,
   `draw`, `motion`, `sound`, `qa`). The `render` stage also runs `stills`. A stage without such a
   command (`check`, `assets`, `publish`) has no core step and is reported as `SKIP`;
3. the **after gates** of the stage.

The always-on modules' own gates run like any other: on `check`, the core gate `core.storyboard`
(the shot list, severity fail: it blocks only on malformed storyboard data, a video without any
storyboard passes), `motion.fields`, `qa.rhythm-plan` and `qa.rig` (warn).

A failing step stops the run. A failing gate stops the run unless its `severity` is `warn`: then it
is reported as `WARN` and the run goes on. A gate that exits with anything but 0 or 1 is reported
as crashed (a failure, or a warning when its severity is `warn`). The table at the end lists every
step and gate with its result and time; the exit code is 1 when the run stopped.

A single command (`inkframe voice <video>`) runs the before gates of its stage first, when it is
that stage's core step: a failing one blocks it (exit 1). With `--dry-run` on the command line the
before gates are reported and never block. After gates run only inside `inkframe all`
(`inkframe all <video> --from qa --to qa` runs the QA step with its gates).

## What a command or gate runs with

Working directory: the engine root. Environment:

| Variable | Value |
|---|---|
| `INKFRAME_HOME` | the engine root |
| `INKFRAME_PROJECT` | the project root |
| `INKFRAME_CONFIG` | `<project>/.inkframe/resolved.json`, written before every command |
| `INKFRAME_THEME` | the absolute theme folder (the project's, or `themes/default`); a video's base theme (`script.json` `theme`, docs/CONTRACT.md section 6) is resolved from the video by every bundle and by `tools/_ctx.py` |
| `VIDEO_DIR` | the absolute video folder, when the command takes one |
| `INKFRAME_CWD` | the directory the user ran `inkframe` from (to resolve relative output paths) |
| `INKFRAME_DRY_RUN` | `1` when `--dry-run` is on the command line |

`python` in a `run` is `<engine>/.venv/bin/python`, `node` is the running Node, `tsx` is the
engine's own.

`resolved.json` holds: `engine` (the range), `version`, `home`, `project`, `name`, `themeDir`,
`paths` (absolute), `owner` (`label`, `inbox`, `feedback`), `profile`, `profiles` (raw overrides),
`voice`, `sound`, `modules` (`{name: {enabled, ...settings}}`: manifest defaults with the project's
settings merged over them) and `tokens` (the project theme deep-merged over the default). Profile
overrides are not baked into `modules`: a video names its own profile in `script.json`, so
`tools/_ctx.py` applies them per video.

## Writing a module

`kit/<name>/module.json`:

```jsonc
{
  "name": "thumbnail",                    // the folder name
  "description": "...",
  "requires": ["script"],                 // modules that must be on when this one is
  "defaults": {"maxWords": 3},            // settings: ctx().setting("thumbnail", "maxWords")
  "commands": [
    {"name": "thumbcheck", "run": ["python", "tools/thumbcheck.py"], "args": "<video> [--out DIR]", "help": "..."}
  ],
  "gates": [
    {"stage": "qa", "id": "thumbnail.phone-size", "run": ["python", "tools/thumbcheck.py", "--gate"], "severity": "warn"},
    {"stage": "voice", "id": "script.voice-gate", "run": ["python", "tools/review.py", "gate"], "when": "before"}
  ],
  "skills": ["thumbnails-and-titles"]
}
```

- `run` starts with `python`, `node` or `tsx`; paths are relative to the engine root.
- **The video argument** follows the `args` string. Starting with `<video>` (required) or `[video]`
  (optional): the first argument is the video, passed as its absolute folder. `<video>` further
  along (`"approve <video> <what>"`): the first argument that names a video folder is replaced in
  place by its absolute path. Either way `VIDEO_DIR` is set. An `args` that does not mention a video
  gets the arguments as typed.
- **A gate** gets no arguments beyond its own `run`. It reads the video from `VIDEO_DIR`
  (`ctx().video`), prints lines starting with `PASS`, `WARN` or `FAIL`, and exits 0 (pass or warn)
  or 1 (any fail). `"severity": "warn"` never blocks; `"when": "before"` runs before the core step.
- `"voiceKeys": true` on a command loads the voice provider keys into its environment.
- A tool reads everything through `tools/_ctx.py`: `ctx().setting(module, key)` (after the project's
  and the profile's overrides), `ctx().enabled(name)`, `ctx().path("data")`, `ctx().tokens()`,
  `ctx().voice()`, `ctx().owner_label`. A core tool never imports a kit tool.
- A project turns a module on with `"modules": {"thumbnail": true}` or
  `{"thumbnail": {"enabled": true, "maxWords": 2}}`; a profile overrides settings with
  `"profiles": {"shorts-only": {"thumbnail": {"maxWords": 2}}}`. `core`, `draw`, `motion`, `sound`
  and `qa` are always on. A command of a module that is off prints which module to enable and
  exits 2. Built-in names (`all`, `modules`, `doctor`, `init`, `new`, `skills`, `help`) win over a
  module command of the same name; `inkframe doctor` warns about it.

## Tests

```
npx vitest run tests/cli                      the config loader, the registry, the stage runner
.venv/bin/python -m pytest tests/tools-core   the core and qa tools (no network, no real voice)
```

The CLI tests build a throwaway engine root with tiny fake modules: `main(argv, {home, kitDir, cwd})`
takes the engine root and the kit folder as options.
