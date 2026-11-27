# preview

A short opening preview for the owner before the full production spend: the first seconds, voiced and drawn, approved or sent back before the rest of the script is voiced.

Requires the `owner` module (the approval is an owner stamp).

## Commands and gates

| Command | What it does |
|---|---|
| `inkframe preview <video> [--seconds N]` | Plans the preview: which beats fall inside the window, their words and characters, the estimated voice credits. Writes `<video>/build/preview-plan.json`. |

| Gate | Stage | When | Severity | What it blocks |
|---|---|---|---|---|
| `preview.approved` | `voice` | before | fail | The full voice until `inkframe owner approve <video> preview` was recorded for the current opening. A rejection blocks too, with the owner's note. |

The plan carries a hash of the title and the narration of the preview beats, and the approval stores it. Editing the opening after the approval voids it; edits to the rest of the script do not. A Short has no separate preview and passes. A dry run is never blocked.

## The flow

1. The agent runs `inkframe preview <video>`.
2. The same command produces the preview clip from the plan (see Hand-off): `build/preview.mp4`.
3. The assistant shows it to the owner and records the answer: `inkframe owner approve <video> preview`, or `inkframe owner reject <video> preview --note "why"`.
4. `inkframe voice <video>` now passes the gate.

## Hand-off

`inkframe preview <video>` plans the preview, then makes the clip through the engine's own commands:

1. **Partial voice.** `inkframe voice <video> --beats <beat_ids>` with `INKFRAME_PREVIEW=1`, which is how this gate knows the call is the preview itself and lets it through (the other voice gates, such as the script review, still run). The beats are voiced into `<video>/build/preview/`, a cut of the video (its script cut to those beats, no end card, `shots/` linked) whose `voice/cache` is the video's cache: the full voice later pays nothing for them, and the video's own `timeline.json` and narration are never touched.
2. **Sound.** `inkframe sound <video>/build/preview`: the sound step on that range.
3. **Render.** `inkframe render <video>/build/preview`, then the result is copied to `<video>/build/preview.mp4`.

It ends by printing what the owner must do next (`inkframe owner approve <video> preview`). `--plan-only` stops after the plan. Until the stamp exists, the full `voice` stage stays blocked.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `seconds` | `20` | The preview window. |
| `wordsPerSecond` | `0` | Reading rate for the estimate; `0` means the `script` module's rate (default 3.1). |
| `creditsPerCharacter` | `1.0` | Voice credits per character, for the estimate. |
| `plan` | `"build/preview-plan.json"` | Where the plan is written, inside the video folder. |
| `approval` | `"preview"` | The name of the approval stamp. |

## Turning it off

`"preview": false` under `modules` (the default). The voice stage is then not gated by a preview.
