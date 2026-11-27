# thumbnail

Three thumbnail concepts, checked the way a viewer meets them: at phone size.

## Commands and gates

| Command | What it does |
|---|---|
| `inkframe thumbcheck <video> [--out DIR]` | Checks the source and the three stills, and writes the previews to `<video>/build/qa/thumbs` (or DIR). Look at them. |

| Gate | Stage | Severity | Note |
|---|---|---|---|
| `thumbnail.phone-size` | `qa` | warn | Runs before the thumbnails are final, so it only reports. |
| `thumbnail.check` | `publish` | fail | The same check, blocking. |

Needs `ffmpeg` and numpy for the pixel checks. A Short passes (it has no thumbnail).

## What it expects

`<video>/shots/thumbnails.tsx` exporting `Thumb1`, `Thumb2`, `Thumb3`; the three stills in the video folder; and, in the upload kit, a `## Titles` list and this table:

```
## Thumbnail concepts
| File | Concept | Big subject | Emotion | Words | What it says that the title does not |
|---|---|---|---|---|---|
| `thumbnail.png` | ... | ... | ... | ... | ... |
```

The mascot is found through the tag list of the theme tokens (`mascot.tags`, default `Mascot` and `LiveMascot`) and its size from `character.headCenterY` and `character.headRadius`.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `files` | `["thumbnail", "thumbnail-alt1", "thumbnail-alt2"]` | The stills (`.png`), in the order of `Thumb1..3`. |
| `source` | `"shots/thumbnails.tsx"` | Where the thumbnails are drawn. |
| `kitFile` | `"upload-kit.md"` | Where the titles and the concepts table live. |
| `phone` | `[168, 94]` | The phone-size preview. |
| `preview` | `[320, 180]` | The larger preview, checked for contrast too. |
| `canvas` | `[1920, 1080]` | The canvas the thumbnail is drawn on. |
| `maxWords` | `3` | Words per thumbnail, pill included. |
| `pillMaxWords` | `2` | Words in a pill (a warning). |
| `textTags` | `["Big", "PillS"]` | Components whose `text` counts as thumbnail words. |
| `pillTags` | `["PillS"]` | The ones that are pills. |
| `plainChars` | capitals, digits, `?!.,'` | A regular expression every text must match, so no glyph renders broken. |
| `bigMin`, `bigFail` | `150`, `120` | Text size on the canvas: a warning under the first, a FAIL under the second. |
| `requireMascot` | `true` | Each thumbnail draws the mascot with an expression. |
| `strongExpressions` | a list | Expressions that pass. |
| `mildExpressions` | `["happy", "curious"]` | Pass with a warning. |
| `mascotAreaMin`, `mascotAreaTarget` | `0.45`, `0.60` | Share of the frame the mascot's box covers. |
| `mascotBox` | `{halfWidth: 110, hairAbove: 30}` | The mascot's box at scale 1; `top` and `headRadius` override what the tokens give. |
| `contrastMin`, `stdMin` | `140`, `35` | Luminance spread and standard deviation. |
| `edgeMax` | `0.32` | Share of strong edges at phone size (a warning above it). |
| `diffMin`, `diffWarn` | `30`, `45` | Mean color difference between two thumbnails. |
| `conceptsTable` | `true` | Check the Thumbnail concepts table. |
| `noTitleWords` | `true` | No thumbnail word repeats a content word of the first three titles. |
| `signatureTags` | `[]` | A component every thumbnail must draw (a series signature). Off when empty. |
| `requireNumber`, `numberTags` | `false`, timer props | Every thumbnail carries a number or one of these props. |
| `warmMin`, `coolMax` | `0.0`, `1.0` | Share of warm saturated and of cool pixels in the outer ring. Off at these values. |

## Turning it off

`"thumbnail": false` under `modules`.
