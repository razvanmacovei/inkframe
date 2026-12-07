# Inkframe contract

The interfaces every part of Inkframe agrees on. Change this file first, then the code.

## 1. What Inkframe is

A modular engine for hand-drawn explainer videos. Every frame is drawn in code (Remotion + React, SVG). No generated images, no stock footage. A **project** (a channel) uses the engine through a config file and an optional theme. The engine is brand-free: it never contains a channel name, an owner name or a project mascot (`npm run brand-gate`).

Three roles run through the whole system:

| Role | Does |
|---|---|
| **The owner** | Taste and decisions: has the ideas, picks a pitch, approves Shorts and previews, gives feedback that becomes a standing gate, owns schedule, voice, paid plans and gate exceptions. Talks only to the assistant and never has to run the engine. |
| **The assistant** (a bot or a person) | The owner's single point of contact and the engine's operator. Files the owner's ideas, links and feedback (inbox, feedback file), starts the engine runs (`ops` module), shows the owner the pitches, previews and Shorts and records the decisions (`owner` module), uploads and schedules, reports the numbers, replies to comments. |
| **The agent** (Claude Code) | Makes the video end to end inside a run the assistant started. Never uploads, never talks to the platform. |

The `owner` and `ops` modules are the assistant's interface: every owner decision reaches the engine as a file or a recorded stamp, never as a chat message the engine has to remember.

## 2. Repository layout

```
bin/inkframe          CLI launcher (runs cli/main.ts with tsx)
cli/                  TypeScript CLI: config loader, module registry, stage runner
src/                  Remotion + React (aliases: @engine and inkframe)
  Video.tsx Root.tsx index.ts types.ts theme.ts tokens.ts
  draw/               drawing system: rough primitives, rig, props, backgrounds, stage, anim
  motion/             directing primitives (track, Relay, Stagger, Gesture, Connector, ...)
  launch.tsx          launch shot helpers of the launch module (inkframe/launch)
tools/                Python tools (ported, config-driven), one folder per module where useful
  _ctx.py             the only way a tool reads config, paths and thresholds
sound/                sound library, synth, sound script, mixer, credits
kit/<module>/         module.json plus the module's skills and docs
themes/default/       the neutral default theme
skills/               generic skill templates (installed into a project by `inkframe skills sync`)
examples/             minimal (core only), showcase (everything), motion-demo (directing), themes-demo (every theme)
tests/                vitest (TS), pytest (Python), parity and golden stills
```

## 3. A project

```
<project>/
  inkframe.config.json
  theme/                 optional; falls back to themes/default
    tokens.json          deep-merged over themes/default/tokens.json
    chapter-card.json    optional override
    index.tsx            exports Mascot, and optionally ChapterCard, EndCard, Wordmark, extra props
    fonts/
  videos/<slug>/         one folder per video (section 5)
  channel/               kit data (topics, hooks, lessons, inbox, feedback); paths are configurable
```

### inkframe.config.json

```jsonc
{
  "engine": "^0.1",                 // semver range; the CLI refuses a mismatch
  "name": "My Channel",
  "theme": "./theme",               // omit to use the default theme
  "paths": {"videos": "videos", "data": "channel"},
  "owner": {"label": "The owner", "inbox": "channel/inbox/INBOX.md", "feedback": "channel/feedback/FEEDBACK.md"},   // inbox, feedback: optional (default: the owner module settings under the data path)
  "profile": "default",             // default profile for new videos; a video may set its own in script.json
  "profiles": {"default": {}},      // per-profile overrides of any module setting (thresholds, bounds), and "theme": a base theme id
  "voice": {"default": "elevenlabs", "providers": {}},   // also: "fallback", "configDir", "pronunciations" (cli/README.md, Voice)
  "sound": {"music": "library", "sfx": "library"},   // "library", "synth" or false (none)
  "modules": {                      // true/false, or an object with "enabled" plus settings
    "script": true, "hooks": true, "topic": false, "assets": true, "thumbnail": true,
    "publish": true, "shorts": true, "schedule": false, "analytics": false,
    "preview": false, "reference": false, "owner": true, "ops": false, "launch": false
  }
}
```

A top-level key that starts with `_` or `$` is a comment or a schema pointer (`"$schema"`, `"_note"`): it is accepted and ignored. Under `profiles.<p>` a key that starts with `_` is ignored too.

`core`, `draw`, `motion`, `sound` and `qa` are always on. Everything under `modules` is optional and must work alone: a project with every kit module off still renders (`examples/minimal`).

An optional `inkframe.local.json` beside it is deep-merged over the config before anything else: machine-local settings that are never committed (a voice id, provider settings).

The CLI writes the fully resolved config (defaults, module defaults, absolute paths, merged theme tokens of the project (no base theme), and the profiles as written) to `<project>/.inkframe/resolved.json` before every command and passes it to tools. Profile overrides are applied by `tools/_ctx.py`, per video, because a video may name its own profile.

**Voice.** `voice.providers.<name>` is `{kind: "elevenlabs" | "edge" | "kokoro" | "placeholder", voice, ...}` (`placeholder`: a tone per word, no network, for layout, previews and tests); the four built-in providers are defaults of the core module and no voice id ships with the engine. A provider that needs a key reads it from the environment variable named by its `env`, or from its `keyFile` (one line `NAME=<the key>`, under `voice.configDir`, default `~/.config/inkframe/`, outside the repo). The engine never asks for a key, never prints one and never writes one; a missing key stops `inkframe voice` with the how-to. `voice.fallback` names the provider that voices the whole video when a request fails for good (`false`: none). `voice.pronunciations` maps a written word to its spoken form.

## 4. Modules, commands and gates

`kit/<name>/module.json`:

```jsonc
{
  "name": "thumbnail",
  "description": "Three thumbnail concepts and the phone-size check",
  "requires": [],                         // other modules this one needs
  "defaults": {"maxWords": 3},            // settings; overridable in config.modules.<name> and in profiles
  "commands": [
    {"name": "thumbcheck", "run": ["python", "tools/thumbcheck.py"], "args": "<video>", "help": "..."}
  ],
  "gates": [
    {"stage": "qa", "id": "thumbnail.phone-size", "run": ["python", "tools/thumbcheck.py", "--gate"], "severity": "warn"}
  ],
  "skills": ["thumbnails-and-titles"]
}
```

- `run` uses `python` (the engine's `.venv`), `node` or `tsx`; paths are relative to the engine root. Every process runs with the engine root as its working directory.
- Every command and gate runs with `INKFRAME_HOME` (engine root), `INKFRAME_PROJECT` (project root), `INKFRAME_CONFIG` (path to resolved.json), `INKFRAME_THEME` (absolute theme folder), `INKFRAME_CWD` (where the user ran the command) and `VIDEO_DIR` (absolute video folder, when a video is given). A command with `"voiceKeys": true` also gets the voice provider keys (from the environment or the key files); every other command and every gate runs with the provider key variables (each provider's `env`) removed.
- **The video argument.** A video is a path, or a folder name under the project's videos path. A command whose `args` starts with `<video>` (required) or `[video]` (optional) takes it as its first argument; a command whose `args` names `<video>` further along (`"approve <video> <what>"`) takes the first argument that resolves to a video folder. The CLI sets `VIDEO_DIR` and replaces that argument with the absolute folder; every other argument is passed through untouched, in place. A command whose `args` does not mention a video gets its arguments as typed and no `VIDEO_DIR`. A gate gets no arguments beyond its own `run`: it reads the video from `VIDEO_DIR` (`ctx().video`).
- A gate prints lines starting with `PASS`, `WARN` or `FAIL` and exits 0 (pass or warn only) or 1 (any fail). A gate with `"severity": "warn"` is reported and never blocks.
- A gate may carry `"when": "before"` (default `"after"`). A **before** gate guards the stage: it runs before the stage's core step, and also when that core command is run on its own (`inkframe voice <video>`), so nothing is spent on a video that fails it. With `--dry-run` on the command line a before gate is reported and never blocks, and the gate and the command run with `INKFRAME_DRY_RUN=1`. An **after** gate runs only inside `inkframe all`.
- Core commands are declared the same way in `kit/core/module.json`, `kit/qa/module.json`, `kit/sound/module.json`, `kit/motion/module.json`.

**Stages**, in order: `check` (the script, before any money is spent), `voice`, `sound`, `assets`, `typecheck`, `design`, `render`, `motionqa` (does every beat move, section 7), `docs`, `qa`, `reviewer` (the render review read before publishing, section 7), `publish`. `inkframe all <video> [--from <stage>] [--to <stage>]` runs each stage's before gates, its core step, then its after gates. The **core step** of a stage is the command of that name declared by an always-on module (`core`, `draw`, `motion`, `sound`, `qa`); the `render` stage also runs `stills`. A stage with no such command (`check`, `assets`, `publish`, or `sound` while no module provides it) has no core step and runs its gates only. A failing step or gate stops the run, unless the gate's severity is `warn`. A core tool never imports a kit tool: kit behavior reaches a stage only through a registered gate (for example the voice gate of the `script` module is a `"when": "before"` gate on the `voice` stage).

**CLI shape:** `inkframe [--project <dir>] <command> [video] [args]`, `inkframe all <video>`, `inkframe modules` (what is on, what each provides), `inkframe doctor`, `inkframe init <dir>`, `inkframe new <slug>`, `inkframe skills sync`, `inkframe help`. A command of a module that is off prints which module to enable and exits 2. Details: `cli/README.md`.

### tools/_ctx.py

```python
from _ctx import ctx
c = ctx()                    # reads INKFRAME_CONFIG
c.project, c.home, c.video   # pathlib.Path (video may be None)
c.path("data")               # a configured project path
c.setting("thumbnail", "maxWords")   # module setting after profile overrides (the video's profile wins)
c.enabled("topic")           # is a module on
c.tokens()                   # merged theme tokens
c.owner_label                # "The owner" unless configured
```

No tool hardcodes a channel path, a name, a voice id, a threshold that differs between channels, or a "from video N" rule. Version-dependent behavior is a **profile**: `script.json` may carry `"profile": "<name>"`; otherwise the project default applies.

## 5. A video folder

| File | Written by | Notes |
|---|---|---|
| `script.json` | the agent | scenes, beats, planned visuals, and module fields |
| `timeline.json` | `inkframe voice` | start and length of every scene, beat and word |
| `shots/index.ts(x)` | the agent | `SCENES: Record<sceneId, SceneDef>`; `shots/thumbnails.tsx` exports `Thumb1..3` (optional) |
| `voice/` | `inkframe voice` | clip cache, keyed by a hash of provider, voice, settings and text |
| `audio/` | voice and sound | `narration.wav`, `music.wav`, `sfx.wav`, `mix.wav` (never committed) |
| `sound-manifest.json`, `credits.md` | `inkframe sound` | every library asset used, and the credit block (section 8) |
| `build/` | render, qa | scratch; `build/picture.mp4` is the silent render, `build/segments/<scene>-<hash>.mp4` the scene segment cache, `build/draft.mp4` the half-size draft, `build/qa/motion-beats.txt` (and `.json`) the motion QA per beat, `build/qa/onscreen.json` the text the framing probe measured (`beats`: the text ids per beat; `texts`: every sampled frame with its beat, view, safe areas and visible text boxes), `build/review/report.md` (and `report.json`, `frames/`) the render review |
| `video.mp4` | `inkframe render` | picture plus `audio/mix.wav` |

**Render and the segment cache.** `inkframe render` renders each scene's frame range of the full composition (the scene's Sequence, from its start frame to the next scene's start) to `build/segments/<scene>-<hash>.mp4` and joins them by stream copy; the frame count must equal the timeline's. The hash covers the engine `src/` and the Remotion version, the theme folder (and the video's base theme folder and id, and the default theme behind them), the scene's shot files and every file they import, the picture fields of `script.json` and `timeline.json` (audio-only fields such as `voice`, `sound`, `sfx`, `mix`, `tts` are left out, on the script, on a scene and on a beat), the slices of this scene and of the next one (whose chapter card ends this range) and the render settings. **Shot files:** a file or folder of `shots/` named after a scene id (`shots/<scene>.tsx`, `shots/<scene>/`) belongs to that scene only; every other file (`index.tsx`, shared helpers) belongs to every scene, and `shots/thumbnails.*` to none. On top of those, every file reached from them through relative imports (`./`, `../` at any depth, also outside `shots/` and outside the video folder) and `@video/` imports is part of the key, named by its path from the video folder (another scene's own file stays that scene's even when a shared file imports it); package, `@engine`, `inkframe` and `@theme` imports are covered by the engine and theme parts. The render settings are `modules.core.render` (`crf`, `jpegQuality`, `draftScale`, and `audioBitrate`, the AAC bitrate of the mux, default `192k`) after the video's profile, as for every other core setting. `--no-cache` renders every scene. The joined picture matches a single-pass render within x264 tolerance (each segment restarts the encoder): minimum per-frame PSNR 40 dB, same frame count. Every bundle is built with the persistent webpack cache off and into a temp folder that is deleted.

Aliases in every bundle and typecheck: `@engine/*` and `inkframe/*` (both `src/*`), `@video/*` (the video folder), `@theme` and `@theme/*` (the project theme, then the video's base theme, then the default), `@base-theme` and `@base-theme/*` (the base theme, else the default).

### Types (src/types.ts)

```ts
export type Sh = React.FC<{d: number}>;                       // one shot = one beat; d is its length in frames
export type ShotDef = Sh | {bg: string; C: Sh};
export type StageLayerProps = {b: (i: number, off?: number) => number; starts: number[]; d: number};
export type SceneDef = {bg?: string; shots: ShotDef[]; stage?: React.FC<StageLayerProps>; overlay?: (f: number) => Record<string, unknown>; drift?: boolean; subjects?: Record<string, [number, number, number, number]>};  // overlay: extra props for the theme Overlay at a scene frame; drift: false holds the camera still in this scene (no drift under the shots' own moves, src/drift.ts) and leaves the storyboard camera to the shots; subjects: world boxes a storyboard zoom-detail can land on
export type Word = {w: string; s: number; e: number};
export type Beat = {text: string; start: number; dur: number; words: Word[]};
export type Scene = {id: string; chapter: string; start: number; end: number; beats: Beat[]};
export type Timeline = {fps: number; total: number; audioDur: number; leadIn?: number; scenes: Scene[]; sfx?: SfxCue[]; chapterCards?: ChapterCard[]; mix?: boolean};
```

### script.json

Core fields: `title`, `format` (`long` 1920x1080 or `short` 1080x1920), `profile`, `theme` (a base theme id, section 6), `mascot` (the video's mascot props, section 6), `voice` settings, `beatGap`, `leadIn`, `endCard` (seconds), `endCardLine` (the line the theme's `EndCard` shows, long videos only), `sceneGap`, `music`, `scenes[]` with `id`, `chapter`, `beats[]`. A beat is a string or an object with `text` and `visual`.

Voice fields: `voice` on the script is `{provider?, voice?, model?, voice_settings?, rate?, speed?}` (the settings of this video, merged over the provider's). A beat may carry `voice: {speed?, stability?, style?, similarity_boost?}` for one line. Settings resolve in this order, later wins: provider defaults, project config, the video's profile (`profiles.<p>.voice`), the script, the beat. `pronunciations` on the script (`{"written": "spoken"}`) is merged over `voice.pronunciations` of the project. The spoken form goes to the provider only: `timeline.json` and the captions keep the written word. The clip cache key holds the provider, the voice, the effective settings and the spoken text, so one changed beat re-voices one beat. A Short (`format: "short"`) always loops: no lead-in, no end card, no chapter cards.

Rhythm fields (core, opt-in; `docs/pacing.md`): a beat may carry `pace` (`fast`, `normal`, `breath`, `slow`, `hold`), `pause` (seconds of silence after it, which wins over `pace`) and `reveal: true`; its `text` may carry inline marks `[breath]`, `[hold]`, `[pause]` or `[pause 0.8]`, which become silence inside the clip at that word boundary and are never spoken, captioned or counted as words. `slow` voices the beat at `rhythm.slowSpeed` times the provider's speed and adds a breath after it. The pause after a beat is the hold of its shot (a shot lasts until the next beat starts). With the core setting `rhythm.auto` on, the pause after a beat also grows to `rhythm.reveal` after a beat marked `reveal`, `rehook` or `loop_close`, to `rhythm.question` after a question and to `rhythm.prePayoff` before a `loop_close` beat, and every sentence end inside a beat gets at least `rhythm.sentenceGap`. The core settings `rhythm` (`auto`, `breath`, `hold`, `pause`, `reveal`, `question`, `prePayoff`, `sentenceGap`, `slowSpeed`, `maxPause`) can be overridden by a profile and by `rhythm` on the script. With no rhythm field and `auto` off (the default) a video times exactly as before. The voice cache key holds the spoken text without marks, so adding a mark never pays for a new take. `inkframe rhythm <video>` (qa module, gates `qa.rhythm-plan` on `check` and `qa.rhythm` on `qa`, warn only) reports words per minute overall and per window, breaths, the spread of the beat pauses, numbers per minute, short shots and, when `inkframe framing` has written `build/qa/onscreen.json`, the text labels each shot shows; the qa setting `rhythm` holds its thresholds (`strict: true` turns its warnings into failures).

Storyboard fields (core, optional; `docs/storyboard.md`): a beat may carry `storyboard`, its shot list, with every key optional. A beat without one renders and checks exactly as before.

| Key | Values | Engine use |
|---|---|---|
| `shot` | `establishing`, `wide`, `medium`, `closeup`, `insert` (`close-up` is read as `closeup`); falls back to `shot.size` | the start framing of `StoryboardCam` with a subject (`frameOn`), else planning |
| `camera` | `static`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `zoom-detail`, or `{move, on?, purpose?}` | ShotCam `hold`, `push`, `pull`, `pan`, `push` (to `on`: a `SceneDef.subjects` box or a layout zone), bounded by `pushMax` and `pushRareMax`; filmed at the scene camera in a drifting scene, by `StoryboardCam` in a `drift: false` scene |
| `characters` | `[{id? ("mascot"), pose?, expression?, position?}]`: the rig's twelve expressions, its arm and leg poses (one, or a list of one of each), `left`, `center`, `right`, `offscreen` | `LiveMascot` starts in that state unless the shot keys it or gives `x` |
| `action`, `intent` | free text | planning |
| `props`, `background` | names (the engine library's are known; others are the video's own) | planning |
| `emotion` | `calm`, `pleased`, `delighted`, `curious`, `surprised`, `worried`, `tired`, `smug` | planning |
| `transition` | `cut` (default), `dissolve` | `dissolve`: the shot fades in over the `enterExit.beatTail` overlap |

Shots read it with `useStoryboard()` (`inkframe/draw/stage`). `inkframe storyboard <video>` (or `--all-in <dir>`; gate `core.storyboard` on `check`, severity fail) fails malformed data where a storyboard is present (unknown keys, wrong types, values outside a list, with the allowed values and a suggestion) and warns on unknown props and backgrounds and on disagreements with `shot`. The storyboard is a picture field: it is part of the segment cache key.

Directing fields (motion, section 7): `lead` and `action` on a beat, and `hold` (`true` or a reason): the beat is an intended still, which motion QA reports as `HOLD` instead of failing it. Sound fields (section 8, the full sound script in `sound/README.md`): `sound` on a scene and on a beat. Kit modules own their own fields and validate them in their own gates (for example `topic`, `series`, `loop_open`, `gag`, `fingerprint`, in a Short `part`, `titles` and `reference`, and in a launch video `"launch": true` with a `launch` role on each beat, checked by the warn gate `launch.beats` of the `launch` module, whose shots draw with `inkframe/launch`); core ignores fields it does not know.

## 6. Theme

`themes/default/tokens.json` holds the palette, line weights and boil, type sizes, spacing, layout grid, timing and motion thresholds. A project theme overrides any key. `src/theme.ts` and `src/tokens.ts` read tokens from `@theme/tokens.json` merged over the default; there is one copy of the palette.

**A base theme per video.** A video may stand on one of the engine themes (`themes/<id>`, for example `survival-diorama`) with the project theme laid on top: `"theme": "<id>"` in `script.json`, or `"theme": "<id>"` in the video's profile (`profiles.<p>.theme`; the script wins). The project's default profile's `theme` is the project's base (what `inkframe brand` uses). An id that is not a folder of `themes/` is a config error (exit 2) that lists the valid ids. Without a base theme nothing changes.

- **Tokens**, later wins: `themes/default/tokens.json`, the base theme's, the project theme's, then the project's per-base section `"bases": {"<id>": {...}}` in its `tokens.json` (the section of the video's base only; `bases` itself never reaches the merged tokens).
- **Components**: each export of the project theme (`Mascot`, `ChapterCard`, `EndCard`, `Wordmark`, `Overlay`, `props`, `Avatar`, `Banner`, `Watermark`) wins when it exists, else the base theme's, else the default's. Theme files (`fonts/`, `chapter-card.json`) resolve the same way, file by file.
- **Aliases**: `@theme/*` tries project, base, default; `@base-theme` and `@base-theme/*` are the base theme (the default when there is none), so a project `Mascot` can read base tokens or wrap the base's: `import {Mascot as BaseMascot} from '@base-theme'`.
- **Everywhere**: render, draft, frame, frames, stills, studio, typecheck, the portrait and contrast probes, and every tool through `tools/_ctx.py` (`c.tokens()` is the video's layering; `c.base_theme`, `c.theme_dirs()`, `c.theme_file(rel)`). The render segment key's theme part covers the base folder and its id. `INKFRAME_THEME` stays the project theme folder and `resolved.json` `tokens` the project's tokens (no video, no base).
- **Shorts** made with `new-short` copy the parent's `theme` and `mascot` (`shorts.inheritKeys`) and may set their own.

```jsonc
// script.json
{"title": "...", "theme": "survival-diorama", "mascot": {"outfit": "parka", "colors": {"coat": "#5d6f86"}}, "scenes": [...]}
// <project>/theme/tokens.json: the project's palette over any base, plus a correction for one base
{"palette": {"red": "#c0392b"}, "bases": {"survival-diorama": {"captions": {"style": {"active": "#ffd27a"}}}}}
```

**Mascot props per video.** `script.json` `"mascot"` is an opaque object for the project theme (an outfit name, colors). The composition passes it to the theme `Mascot` as default props wherever the engine or a shot draws the Mascot (`Mascot` and `LiveMascot`, `import {Mascot} from '@theme'`, the thumbnails); props a shot passes win. Theme code reads it with `useMascotStyle()` from `inkframe/mascot` (`{}` when the video sets none, and outside a video). The engine never interprets its keys.

**Mascot rig.** Everything a theme `Mascot` draws moves with the body or is marked static: clothing goes in the Character's `bodyOverlay` (character units) or `headOverlay` (head units), a hair shape in `hair`; a drawing beside the Character that stays put on purpose is wrapped in `Static` (`inkframe/draw/rig`). `inkframe rigcheck [video]` (gate `qa.rig` on `check`, warn only) renders the Mascot at two idle frames with the video's mascot props and warns on anything else; `inkframe design` warns on a `translate(${x},${y}) scale(...)` group beside the Character in the theme source. Shots place a held or worn prop with the `LiveMascot` `over` state's `hands` and `head`.

**A Short is composed natively for 9:16, not cropped from 16:9.** Tokens `short`: `safeFrac` (the margins the platform UI covers: left 0.06, right 0.12, top 0.08, bottom 0.18 of the frame), `zones` (boxes in frame pixels: `safe`, `content` above the caption band, `title`, `subject`, `diagram` above `mascot`, the character zone of about a third of the frame height whose bottom is the ground line, and `captions`, the caption band), `captionSize` (108: capitals about 71 px, readable at 360 px phone width), and `backgrounds`: `"native"` (default) composes the Short for the tall frame (each background's portrait composition, captions in `zones.captions` at `captionSize`), `"cover"` is the compat layout (the 1920x1080 backgrounds scaled to cover the frame, captions in `space.shortBand` at `type.captionShort`, as before). Shot code uses `ZP` and `PortraitFit` from `inkframe/portrait`, or `FZ` from `inkframe/format` to compose one scene for either ratio. Caption grouping is `captions.grouping` (`"semantic"` default, `"length"` the original). The render input prop `portraitProbe` (`"bg"`: backgrounds only, `"fg"`: everything but the captions and the theme overlay, `"nocap"`: everything but the captions) exists for the portrait and contrast checks, and `stillCamera: true` holds the camera still (as an isolate render) so probe stills register pixel for pixel (`inkframe portrait <video>`, gate `draw.portrait` on `design`, warn): focal layers inside the content zone, frame 0's subject on at least `firstFrameShare` of the safe area, captions inside the band and the safe area, visible action in every beat, the tallest drawing at least `subjectMinH` (28%) of the frame height, no empty band longer than `emptyMax` (20%) of the safe height, caption capitals of at least `captionCapMin` (60 px at 1080 wide), text size at phone width. Normal renders never set it.

`theme/index.tsx` exports:

```ts
export const Mascot: React.FC<MascotProps>;        // the project's lead character, built on the engine rig
export const ChapterCard?: React.FC<ChapterCardProps>;
export const EndCard?: React.FC<EndCardProps>;
export const Wordmark?: React.FC<{size?: number}>;
export const props?: Record<string, React.FC<any>>; // extra drawn objects
export const Overlay?: React.FC<{w: number; h: number; short: boolean; [extra: string]: unknown}>; // over each scene, outside the camera drift, below the captions; extra props from SceneDef.overlay (survival-diorama: practical 0 to 1, the indoor lantern and silhouettes)
export const Avatar?: React.FC<BrandProps>;     // inkframe brand: 800x800, shown round down to 24 px
export const Banner?: React.FC<BrandProps>;     // 2560x1440; the centered 1546x423 safe area shows everywhere
export const Watermark?: React.FC<BrandProps>;  // 150x150, transparent background
```

**Brand stills.** `inkframe brand [--theme <id>] [--out DIR]` (a core command, `cli/brand.ts`) renders `Avatar`, `Banner` and `Watermark` (`BrandProps`: `{w, h, safe, parts: {Mascot, Wordmark, Backdrop?}}`) into `<data>/brand/` (`avatar.png`, `banner.png`, `watermark.png`) and check images into `<data>/brand/check/` (the avatar round at 98 and 24 px, the banner with the safe area outlined, the safe area at 390 px as a phone shows it). Each still is the project theme's export, else the base theme's, else the default theme's (`themes/default/brand.tsx`: the theme's `props.Backdrop` or the paper, the monogram of tokens `brand.name` on the avatar and the watermark, the `Wordmark` and `brand.tagline` on the banner; no name, no words). The base theme is `--theme <id>`, else the project's default profile's `theme`. Outside a project `--out` is required. Bundled like the stills: no persistent webpack cache, a temp folder that is deleted.

**Springs.** Every engine spring (`usePop`, `Pop`, `Slide`, `Word`, `Pill`, the `Show` enter presets of `enterPose`) reads tokens `motion.spring` through one helper (`springAt` and `springConfig` in `inkframe/draw/anim`, resolution in `src/spring.ts`): `damping`, `stiffness` and `mass` are the base (what `usePop` and `Pop` use), and `presets` holds named partial configs laid over the base: `pop`, `slide`, `word`, `pill`, `enterPop`, `enterGrow`, `enterRise`, `enterSlide`, `enterSwing`. The defaults are the numbers the engine always used (base 11, 170, 0.7; `slide` damping 14, `word` 9, `pill` 10; the enter presets stiffness 120 with damping 12, 14, 15, `enterGrow` 10 at stiffness 100, `enterSwing` 9 at 110), so a theme that sets none renders exactly as before. Higher damping or mass, or lower stiffness, is calmer; lower damping or higher stiffness is snappier. Every value must be a positive number (damping up to 200, stiffness up to 2000, mass up to 50) and every key known: the CLI stops with a config error naming the key (`cli/config.ts`), and `tools/_ctx.py` `motion_token_errors` checks the same for the Python tools. `usePop(d, 14)` (an explicit damping) still works.

```jsonc
// <project>/theme/tokens.json: calmer pops and slides
{"motion": {"spring": {"damping": 16, "presets": {"slide": {"damping": 20, "mass": 0.9}}}}}
```

Theme hooks in the composition, each a no-op at the default tokens: `captions.style` (`font` "hand" or "marker", `fill`, `active`, `stroke`, `strokeWidth`, `uppercase`, `activeLift`, `box` {fill, opacity, radius, padX, padY, border?, borderWidth?} or null, `shadow`; the caption fit measures the chosen font and case), the camera drift `timing.driftZoom` [min, max] and `timing.driftPan` [x, y] (equal zooms and pan [0, 0]: a still camera), and the optional `Overlay` slot.

**Contrast** (`inkframe contrast <video>`, gate `draw.contrast` on `qa`, warn; `tools/contrast.py`). Measured with the WCAG 2 contrast ratio on rendered probe stills (every beat at 85%, `stillCamera`, in the variants full, fg and one isolate render per declared layer): the caption glyph colors (`captions.style` fill and active) against the pixels right around the glyphs, at least `contrastText` (4.5:1); every layer declared with role `information` (a label) against the ring of pixels around it, at least 4.5:1; every layer with role `actor` (the mascot) by its outer edge against its surroundings, at least `contrastNonText` (3:1, WCAG 1.4.11); and, under simulated protanopia and deuteranopia, the highlighted caption word against its backing and against the rest of the caption (`contrastColorblind`, 3:1, advisory). A static token check in pytest (`tests/tools-core/test_contrast.py`) fails any theme whose caption fill or active color is under 4.5:1 on its backing (the box over the paper, else a stroke of 3 px or more, else the paper) or whose line and skin are both under 3:1 on the paper.

The engine never names a project's mascot. Generic names: `Mascot`, `LiveMascot`, token `mascotScale`. Tools that look for the mascot in shot source use the tag list `tokens.mascot.tags` (default `["Mascot", "LiveMascot"]`).

## 7. Motion (directing)

New primitives live in `src/motion/` and are exported from `inkframe/motion`. `src/draw/motion.tsx` keeps working.

- A beat may carry `lead: {id, takeover: "wipe"|"transform"|"replace"|"reframe"|"contact", demotes?: string, hold?: string}`: the one pictured subject of that beat. `hold` is a reason that lets a lead stay longer than the relay bound (5.4 s).
- A beat may carry `holds: [{reason, from?, until}]` (seconds from the beat start): declared rests that bridge the principal-motion gap check.
- A beat may carry `hook: true`: the opening check runs on it as on the first 3 s.
- A beat may carry `shot: {size, move?, mascot?}`: its shot in film grammar. `size` is `establishing`, `wide`, `medium`, `closeup` or `insert`; `move` is `cut`, `pan`, `push`, `pull` or `hold`; `mascot: false` marks a shot without the mascot (an establishing or insert shot). Validated by `motion.fields`. Shots are filmed with `ShotCam` (`inkframe/motion`, `src/motion/shot.tsx`): a start framing and a list of moves (`cut`, `pan`, `push`, `pull`, `hold`) inside world `bounds`; `frameOn(subject, size, {third, picture, headroom})` gives the framing that puts a subject on a third line with headroom. No shot needs the mascot.
- **Framing.** Every element carries a role for the framing check (`inkframe framing`, gate `qa.framing` on `qa`): `label` (the engine's `Title`, `Tag`, `Note`; inside title-safe at every sampled frame), `key` (the mascot; never cut by the left, right or top edge of the picture), `prop` (a bounded drawn object: every engine library prop, and any drawing of a video tagged `data-frame="prop"` or `Framed role="prop"`, such as a wall clock, a lamp, a picture frame, a window; never shown cut by any edge of the picture or the letterbox, wholly off it is fine), `caption` (inside the frame's action-safe area), `set` or none (text never shown cut by the picture edge or the letterbox; untagged drawings are not judged), `bleed` (scenery meant to run off the frame: a wall, a floor, a rug, a library prop with `bleed` in a shot that crops it on purpose; the element is not judged, props and text inside it still are), `free` (not judged, nor anything inside it: a walk-in, a chapter card's wipe, a deliberate crop). The render input prop `framingProbe: true` (src/framing.tsx) measures them; normal renders never set it. Theme tokens `framing`: `letterbox` (the bars of the theme's Overlay, frame pixels), `titleSafe`, `actionSafe`, `minOpacity`, `tolerance`.
- **Readcheck** (`inkframe readcheck <video> [--json]`, `tools/readcheck.py`, a core tool of the `qa` module; gate `qa.readcheck` on `qa` after `qa.framing`, severity warn): reads the text boxes of `build/qa/onscreen.json` (`texts`, written by `inkframe framing`; no second measurement) and WARNS, per beat, when a label, text, set text or caption at opacity `readcheck.minOpacity` (0.45) or more reaches outside the safe zone of the video's aspect (16:9: title-safe for text, the frame's action-safe area for captions; 9:16: the platform safe area of tokens `short.safeFrac`) or when two text boxes of one frame overlap by more than `readcheck.overlapMax` (0.32) of the smaller box. It never fails. `inkframe check` (the `script` module) runs it as a separate process and adds the same lines to its warnings, and `check --json` lists them again under `readcheck`; with no measured boxes yet it adds a note only. Settings: the qa setting `readcheck`, overridable per profile.
- A beat may carry `action: {kind: "physical"|"visual", meaning, before, change, hold_exit, sound?}` (the action card).
- A stage or shot layer may declare `motion={{id, role: "actor"|"prop"|"information", reason: string}}`; only such layers earn principal-motion credit. `id` is unique in the video.
- The render input prop `isolate: "<layer id>"` draws that declared layer alone (every other element hidden; boil, blink, breathing, parallax and camera frozen). Normal renders never set it.
- Checks are gates of the `motion` module on the `design` and `qa` stages. New checks ship with `"severity": "warn"` until calibrated.
- **Motion QA per beat** (`inkframe motionqa <video> [--file f] [--samples N] [--json] [--render]`, `tools/motionqa.py`, the core step of the `motionqa` stage): for every beat of `timeline.json`, `motion.beatSamples` frames (5) spread from the end of the previous beat's exit tail (`enterExit.beatTail`) to the next beat, from `video.mp4` (else `build/picture.mp4`) at 1/8 size, grayscale, the caption band masked (the `inkframe qa` metric). The beat's max step is the largest difference between consecutive samples and against the first. Under `motion.beatStaticStep` (1.0) the beat is static: FAIL when it is longer than `motion.beatStaticFailS` (3 s), else WARN; under `motion.beatLowStep` (2.5) it is low motion, a WARN; a beat with `"hold"` is `HOLD`. Writes `build/qa/motion-beats.txt` (one row per beat: id, time range, max step, verdict) and with `--json` `motion-beats.json`. No render: a clear message and exit 1; `--render` draws the sampled frames as stills with one bundle (`kit/draw/stills.mjs`) instead.
- **The reviewer** (`inkframe reviewer <video> [--file f]`, `tools/renderreview.py`, the core step of the `reviewer` stage; not `inkframe review`, which stamps the script advisors): writes `build/review/report.md` and `report.json`, first line `reviewer: pass|warn|fail`: the render file and its duration against `timeline.json` (WARN beyond the qa setting `durationToleranceS`), the motion QA verdict per beat (measured again when `motion-beats.json` is missing or older than the render, `timeline.json` or `script.json`), the results of the command named `check` of an enabled module run with `--json` (the script module's `inkframe check`; skipped when it is off, so no kit tool is imported), and key frames in `build/review/frames/` (the first frame, each scene's midpoint, the last frame). It fails (exit 1) only when motion QA or the checks fail.

## 8. Sound

- The library is not in git. `sound/library.lock.json` lists every asset (id, kind, category, tags, roles, author, source url, path, bytes, sha256, license block). `inkframe sounds fetch` downloads into `~/.cache/inkframe/sounds/` (override: `INKFRAME_SOUND_CACHE`), verifies size and sha256, and fails closed.
- A scene may carry `sound: {bed?, music?}`; a beat may carry `sound: [{cue, at, db?}]` or `"cut"` (a motivated silence). Cues name a library asset id, a library role (resolved by `recommend`), or a synth kind.
- `inkframe sound <video>` writes `audio/music.wav`, `audio/sfx.wav`, `audio/mix.wav` (narration + beds + sfx + music, ducked under the voice, -14 LUFS, true peak under -1 dBTP), `sound-manifest.json` and `credits.md`.
- Every used asset whose license requires attribution must appear in `credits.md`; the `publish` module fails a kit whose description lacks that block.
- **Who plays the audio.** The mixer sets `"mix": true` in `timeline.json` when it writes `audio/mix.wav` (`inkframe voice` writes a fresh timeline without it, `inkframe clean` removes it). With the flag the composition plays `mix.wav` alone; without it, `narration.wav` plus `music.wav` and `sfx.wav` when present. The final render is always a silent picture (`--muted`) muxed with `audio/mix.wav` (or the fallback mix of `inkframe mux`), so the flag only changes Studio and stills.
- `sound.music` and `sound.sfx` are `library`, `synth` or `false` (none) per project, per profile or per video. The full sound script (cues, roles, beds, cuts) is in `sound/README.md`. Re-running `inkframe sound` and `inkframe mux` swaps the audio without rendering frames again.

## 9. Rules for everyone working in this repo

- No em dashes in any text.
- Brand-free (`npm run brand-gate` must pass).
- No generated images, no downloaded visuals. Audio assets only through `sound/` with a recorded license.
- Tests accompany code: vitest for TypeScript, pytest for Python.
- Never commit audio, video, `node_modules` or secrets.
