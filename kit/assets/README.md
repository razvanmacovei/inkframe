# assets

The asset manifest: what a video needs drawn, listed before any shot, reused from the library first. Every asset is drawn in code; a manifest never names a downloaded or generated image.

## Commands and gates

| Command | What it does |
|---|---|
| `inkframe assets <video>` | Checks the video's manifest against the library. |
| `inkframe assets --library [word]` | Lists what can be reused: components of the drawing library and the theme, mascot poses, backgrounds, and the kits of other videos. |

| Gate | Stage | Severity | What it checks |
|---|---|---|---|
| `assets.manifest` | `assets` | fail | The manifest exists, every row resolves, the sets are real places. |

## The manifest

`<video>/assets.md`:

```
| Kind | Name | Source | Used in | Notes |
|---|---|---|---|---|
| mascot-pose | surprised / point | library | open | |
| prop | Lamp | library | open | |
| prop | Corridor | kit:first-video | mid | |
| prop | Teapot | new | end | reusable |

## Sets
| Set | Scenes | Layers | Props | Notes |
|---|---|---|---|---|
| workshop | open, end | wall, window, floor | bench, vise, lamp, shelf | |
```

Source is `library` (an export of `src/draw`, of the theme, a mascot expression, arm or leg pose, or a background), `kit:<video>` (an export of that video's kit file; the folder name or a prefix of it) or `new`. A `new` row that the library already has is a WARN; once shots exist, a `new` row that no shot defines or uses is a FAIL. A Short without a manifest passes.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `manifest` | `"assets.md"` | The manifest file in the video folder. |
| `required` | `true` | A missing or empty manifest fails (false: a warning). |
| `kinds` | `["mascot-pose", "prop", "background", "character", "effect", "text"]` | The values of the Kind column. A kind ending in `pose` is checked against the mascot's poses. |
| `kitFile` | `"shots/kit.tsx"` | Where a video keeps its reusable components. |
| `sets` | `{required: true, minLayers: 3, minProps: 4, flatBackgrounds: [...]}` | The `## Sets` table: each set has enough depth layers and environment props, is not a flat background, and every scene's `set` in `script.json` has a row. |

## Turning it off

`"assets": false` under `modules`. The `assets` stage then has nothing to run.
