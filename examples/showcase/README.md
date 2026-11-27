# Showcase

Everything the engine can do, on the neutral default theme: every kit module on, a one-minute video
("How Does a Pencil Write?") and its native 9:16 Short, library music with a credit block, the
placeholder voice so it runs without a key, semantic captions, chapter and end cards, three
thumbnails and the upload kit.

```
cd examples/showcase
../../bin/inkframe sounds fetch                          # once: the sound effects (about 95 MB)
../../bin/inkframe sounds fetch --ids bgm-morning bgm-easy-lemon   # the two music tracks it uses
../../bin/inkframe all how-a-pencil-writes               # check to publish: video.mp4, captions, credits
../../bin/inkframe all how-a-pencil-writes/shorts/01-no-ink
```

The first run of `all` takes a while: the `motion` module's isolate checks render every declared
layer on its own (about 15 minutes for this video). `inkframe all <video> --to render` stops before
them; `inkframe draft <video>` is a half-size render in under a minute.

## What each part shows

| Part | Where | What to look at |
|---|---|---|
| **The relaxed profile** | `inkframe.config.json`, `profiles.showcase` | A channel's real bounds are 7 to 9 minutes (`script.long`, `qa.long*`). This profile lowers only lengths, never a gate's severity: runtime 1:00 to 2:00, 150 to 330 words, 3 to 6 sections, 3 builds, a 12 s preview. The video names nothing: the project's `"profile": "showcase"` applies. |
| **Placeholder voice** | `voice` in the config | A soft tone per word at 2.8 words a second, with exact word timings, so the timeline, the mix, the render and the loudness checks all work offline. See "A real voice" below. |
| **topic** | `channel/topics/`, `channel/video-ideas.md` | The scorecard carries real evidence from a live `inkframe topic fetch` (autocomplete, search results; raw data in `channel/topics/raw/`). It scores 13/100 with no qualifying outlier, so the topic gate does not pass on evidence: the video goes ahead through the documented way around it, an **exception row** in `video-ideas.md` with those numbers, and the gate says so with its one WARN. |
| **hooks** | `channel/hooks/HOOK_BANK.md`, `"hook_type"` | An example bank of hook types; the video and the Short name one each. |
| **script** | `script.json`, `script-review.md` | Loops opened and paid off (`title`, `mission`, `line`, `hard`), stakes and promise in the hook, gags, a re-hook, a tease, sets and enters per scene. The review stamps are **example stamps** recorded with `inkframe review ... stamp ... --by "the agent"`; a real channel runs the advisor skills. Any narration edit voids them. |
| **preview + owner** | `status.json`, `inkframe preview` | `inkframe preview` voiced the first 3 beats into `build/preview/`, mixed and rendered them to `build/preview.mp4`. The **example approval** in `status.json` was recorded with `inkframe owner approve how-a-pencil-writes preview`; it is tied to the opening's text. |
| **motion** | `shots/*.tsx`, `lead` and `action` in `script.json` | One `Lead` per beat in a `Relay`, a physical action card driven by `track` with a squash on contact (`mark`), a `Gesture` timed to the beat, `Stagger`, `Connector`, a camera move with a `purpose` and `landsOn` (`core`, `paper`), `SetCam` framings through each drawn set. |
| **The segment cache** | `shots/<scene>.tsx` | One file per scene: editing `shots/core.tsx` re-renders only the `core` segment (`inkframe render` says what changed). `kit.tsx` and `index.tsx` are shared by every scene. |
| **assets** | `assets.md`, `shots/kit.tsx` | The manifest of every drawing (library first, then this video's kit) and the three sets with their layers and props. |
| **sound** | `"sound"` in `script.json` | Library music per scene (`bgm-morning`, then `bgm-easy-lemon`, both CC BY 4.0, so `credits.md` carries their attribution), library cues by intent (`action`, `transition`, `payoff`, `erase`). |
| **captions** | `captions.srt`, the render | The default theme groups captions by meaning (`captions.grouping: "semantic"`); the `.srt` is made from the same chunks the picture shows. |
| **thumbnail** | `shots/thumbnails.tsx`, `build/qa/thumbs/` | Three concepts, the mascot's face with a strong emotion, at most three words that do not repeat a title word; checked at phone size. |
| **publish** | `upload-kit.md` | Titles with the search phrase, the thumbnail concepts table, the description with the chapters and the credit block, tags, the pinned comment, the audience line and the publish slot. |
| **schedule** | `upload-kit.md`, `Publish:`, `modules.schedule` | A slot on one of the long-video days (Mon or Fri, 18:00 UTC by default). The config gives each long video one Short (`shortDays`: Tue after a Monday video, Sat after a Friday one); the default plans two or three. |
| **shorts** | `shorts/01-no-ink/`, `shorts/metadata.md` | A native vertical Short with its own fingerprint (hook, gag, drawings), facts, first line and loop, laid out with the portrait zones of `inkframe/portrait`. Its first line reuses the long video's line, so it costs nothing to voice. The owner's Shorts approval is recorded in `status.json`. |
| **analytics, reference, ops** | | On, and they never block: there are no results, references or runs in an example. `inkframe analytics`, `inkframe reference ...` and `inkframe run ... --dry` work on them. |

## A real voice

The repository keeps the placeholder voice, so a fresh clone runs offline. To voice it with
ElevenLabs on your machine, put the voice in an untracked `inkframe.local.json` next to the config
(it is deep-merged over `inkframe.config.json` and listed in `.gitignore`):

```jsonc
{"voice": {"default": "elevenlabs", "fallback": false,
           "providers": {"elevenlabs": {"voice": "<your voice id>", "model": "eleven_multilingual_v2",
             "voice_settings": {"stability": 0.4, "similarity_boost": 0.75, "style": 0.35, "use_speaker_boost": true, "speed": 1.05}}}}}
```

and put the key in `~/.config/inkframe/elevenlabs.env` as one line `ELEVENLABS_API_KEY=<the key>`.
`inkframe voice check --live` proves the key with one tiny request; `inkframe voice
how-a-pencil-writes --dry-run` shows what the video would cost (about 900 characters). The runtime
changes with a real voice: the voice step prints it against the profile's bounds.

## What is not committed

The voice clips, the timeline, the audio, the render, the captions, the chapters, the credit block
and the thumbnails are regenerated by `inkframe all` (see `.gitignore`). Only what a person writes
is in git: the config, the scripts, the shots, the manifests, the upload kit and the stamps.
