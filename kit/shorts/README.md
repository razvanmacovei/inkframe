# shorts

Native vertical Shorts: five-part scaffolding, batch drafts, series parts, and the anti-template fingerprint that keeps them from becoming a template.

A Short is always native: built for vertical (1080x1920), its own fact, its own first frame and first line, the last frame looping into the first. Never a cut-down.

## Commands

| Command | What it does |
|---|---|
| `inkframe new-short <video> <slug>` | Creates `<video>/shorts/<slug>/` with a `script.json` that copies the parent's voice settings (reused lines hit the parent's clip cache), laid out in the five parts (cold open, setting, three escalation steps, snap, loop; `kit/script/README.md`) with three title options to write, and an empty `shots/index.tsx`. |
| `inkframe new-short <video> <slug> --part2 <video>/<short-slug>` | The next part of a series after a Short that did well: the winner's title, options and beats are copied in as `"reference"` (the example to follow, never voiced) and the new Short carries `"series": {"of": "<root>", "part": N}`. A Part 3 made from a Part 2 points at the same root. |
| `inkframe short-drafts <video> new [--count N] [--part2 <video>/<short-slug>]` | Writes `<video>/shorts/drafts.json`: N five-part Short scripts (at most `batchMax`, default 10) to write in one session, the same character and setting, a different situation each. Never overwrites. |
| `inkframe short-drafts <video> check` | The five-part checks of `inkframe check` on every draft, ranked by failures; exit 0 when at least one draft passes. |
| `inkframe short-drafts <video> pick <draft-id> <slug>` | Makes a draft a Short folder (as `new-short`, with the draft's title, options and beats) and marks it picked. |
| `inkframe unique <video-or-short>` | The fingerprint check, the distinctness of the video's Shorts, and their metadata rules. |

## Gates

| Gate | Stage | When | Severity | What it checks |
|---|---|---|---|---|
| `shorts.fingerprint` | `check` | before | fail | A Short's `script.json` records a fingerprint. |
| `shorts.unique` | `publish` | after | fail | Not too similar to the last N other Shorts; the Shorts of one video differ in hook type, fact rows, first line and first frame; each has a description that follows the description rules. |

## The fingerprint

```json
"fingerprint": {"hook": "contrarian", "gag": "wrong-tool", "drawings": ["zipper", "slider", "tiny-wedge"]}
```

Two Shorts are too similar when two of the three match: the same hook, the same gag, or overlapping drawings. Between parts of one series the drawings do not count (a series keeps its character and setting on purpose); the same hook and the same gag still fail. The hook type itself is validated by the `hooks` module. Shorts are compared in production order (video folders sorted by name, then Short folders); a folder with a `SUPERSEDED.md` note is skipped.

`<video>/shorts/metadata.md` holds each Short's texts under a heading that names its folder (or `NN. Title` for a folder `NN-slug`), with the paste-as-is description in the first fenced block.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `dir` | `"shorts"` | The folder inside a video that holds its Shorts. |
| `metadata` | `"metadata.md"` | The texts of a video's Shorts, inside that folder. |
| `drafts` | `"drafts.json"` | The batch drafts file, inside that folder. |
| `batchMax` | `10` | The most drafts one `short-drafts new` writes. |
| `compareLast` | `10` | How many other Shorts a fingerprint is compared with. |
| `distinct` | `true` | Check the Shorts of one video against each other. |
| `hashtagsMax` | `2` | Hashtags in a Short's description. |
| `gagTypes` | ten gag types | Allowed values of `fingerprint.gag`. An empty list accepts any. |
| `genericDrawings` | `["mascot"]` | Drawings that do not count as looking the same. |
| `similarity` | `{minShared: 2, jaccardWithShared: 0.4, jaccard: 0.5}` | Drawings overlap when they share `minShared` with that overlap ratio, or reach the plain ratio. |
| `inheritKeys` | `["profile", "voice", "provider", "model", "voice_settings", "rate", "beatGap", "theme", "mascot"]` | Keys copied from the parent's `script.json` when `new-short` scaffolds a Short (a key the parent lacks is not written). `theme` and `mascot` give the Short the parent's base theme and mascot props; the Short may set its own afterwards. A Short made before these keys were listed keeps what it has. |

## Turning it off

`"shorts": false` under `modules`.
