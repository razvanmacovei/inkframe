# reference

Measures a reference video and our own render with the same method, so the numbers can be compared: cut cadence, how much is drawn in a frame, palette and tone, outline width. It also makes contact sheets and side-by-side stills for review. Nothing here copies a frame into a video: the reference is measured, never reused.

The tools live in `tools/reference/` and need numpy and Pillow, plus `ffmpeg` and `ffprobe` on the PATH whenever a video is read.

## Commands

All of them run through `inkframe reference <subcommand> ...` (or `python tools/reference/run.py <subcommand> ...`). Each measurement tool also runs on its own (`python tools/reference/cuts.py --help`).

| Subcommand | What it does |
| --- | --- |
| `measure VIDEO.mp4 [--out FILE.json] [--every N] [--start S] [--end S]` | Cuts, density, palette and line weight of one video in one summary JSON. Default output: next to the video, `<stem>.metrics.json`. |
| `compare OURS.json REFERENCE.json [--tolerance T]` | A table of every metric both summaries have: ours, the reference, the ratio, `ok` or `off`. A report: it always exits 0. |
| `cuts VIDEO [--json F] [--list] [--start S] [--end S] [--threshold 10] [--ratio 3]` | Cut detection and shot lengths. |
| `density INPUT... [--every N] [--json F] [--per-frame] [--debug-dir DIR]` | Regions, edge density and color count per frame. |
| `palette INPUT... [--every N] [--swatch F.png] [--json F] [--no-frames]` | Saturation, value, accent share, contrast, vignette, grain, and a 12 color palette. |
| `lineweight INPUT... [--every N] [--json F] [--per-frame]` | Outline stroke width at 1080p. |
| `contactsheet VIDEO --out DIR [--every N] [--cols 6] [--rows 5] [--tile 320x180] [--frames DIR]` | Tiled frames with the timestamp burned in. |
| `pair OURS OURS_SECONDS REFERENCE REF_SECONDS OUT.png [LABEL]` | One image, the reference on the left and ours on the right, each a video frame or an image. |
| `metrics --labels shots.csv --out F.json [--density F] [--palette F] [--lineweight F] [--cuts F]` | Splits the per-frame values by shot type, from a hand-labelled CSV (`t`, `type`). |

`INPUT` is one or more images, or videos sampled every `--every` seconds.

**Paths.** The CLI runs every tool from the engine folder, not from where you typed the command. So `measure`, `compare` and `pair` look for an input that does not exist as given under the project, then under the reference folder: `inkframe reference measure ref.mp4` finds `<data>/references/ref.mp4`. Outputs are written exactly where you say, so give `--out`, `--json` and `OUT.png` as absolute paths (the default output of `measure` already sits next to the video). The single tools (`cuts`, `density`, ...) take their paths as given.

A typical round:

```
inkframe reference measure ref.mp4                      # writes <data>/references/ref.metrics.json
inkframe reference measure videos/demo/video.mp4        # writes videos/demo/video.metrics.json
inkframe reference compare videos/demo/video.metrics.json ref.metrics.json
```

Then set `target` to `ref.metrics.json` and the qa stage reports the same comparison for every video.

## The gate

`reference.match` runs in the `qa` stage with severity `warn`. It measures `<video>/video.mp4`, compares it with the `target` summary and prints one `WARN` line per metric that is off by more than `tolerance`. It never fails a run: it informs. With no `target` it prints `PASS: no reference target set`; with no `video.mp4` it warns and passes. Our summary is kept in `<video>/build/reference-metrics.json` and reused while it is newer than the video and the settings are unchanged.

## Settings

Set them under `modules.reference` in `inkframe.config.json` (which also turns the module on), or per profile:

```json
"modules": {"reference": {"enabled": true, "target": "ref.metrics.json", "tolerance": 0.3}}
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `dir` | `"references"` | The reference folder, under the project's data path. |
| `captionBox` | `[0.22, 0.74, 0.78, 0.93]` | Where the word captions sit, `[x0, y0, x1, y1]` as fractions of the frame. Every measurement leaves this box out. `null` for videos without burned-in captions. |
| `every` | `3` | Seconds between sampled frames, when a command gets no `--every`. |
| `target` | `""` | The metrics JSON the gate compares against: a file name under the reference folder, or an absolute path. Empty means no target. |
| `tolerance` | `0.25` | The largest relative difference, `abs(ours - reference) / abs(reference)`, that still counts as `ok`. |

## Data files

Everything sits in `<data>/<dir>/` (by default `channel/references/` in the project):

- the reference videos you measure (`ref.mp4`, any name). They are somebody else's work: keep them local and never commit them.
- the summaries `measure` writes (`ref.metrics.json`). `target` names one of them. These are plain numbers and can be committed.

A summary looks like this:

```json
{"video": "ref.mp4", "every": 3, "caption_box": [0.22, 0.74, 0.78, 0.93],
 "cuts": {"cuts_per_min": 14.2, "mean_shot_s": 4.2, "median_shot_s": 3.1, "p95_shot_s": 10.4, "longest_shot_s": 18.0},
 "density": {"regions": 62, "edge_density": 0.081, "colors": 21},
 "palette": {"mean_sat": 0.31, "mean_val": 0.72, "accent_share": 0.06, "luma_std": 48.2,
             "colors": [{"hex": "#e9dcc3", "share": 0.31}]},
 "lineweight": {"median_px": 4, "mode_px": 3}}
```

Density and palette values are medians over the sampled frames; the line weight is taken over the line runs of all frames together. `compare` uses every number both files have. It skips the color list, and `every` and `caption_box`, which say how the video was measured; when those two differ between the files it says so, because then the numbers are less comparable.

## Method

The constants below define the measurement. They are not settings: change one and old and new numbers stop being comparable.

- **Frames.** A video is sampled with ffmpeg `fps=1/every:round=up`, so frame k is the first frame at or after `k * every` seconds. Near-black letterbox bars are found once per video (the per-side minimum over 12 evenly spaced frames, so a dark shot is never cropped) and cut from every frame. Loose images are never cropped.
- **Caption box.** The `captionBox` area is left out of every count, so changing caption words are not cuts, edges, colors or lines.
- **Cuts.** Every frame at the native rate, scaled to 96x54. `d[i]` is the mean absolute RGB difference to the frame before. Frame i starts a shot when `d[i] >= 10`, `d[i] >= 3 x` the median of `d` over the 8 frames before and after (sustained motion keeps that median high, so a pan or a shaking prop is not a cut), and `d[i]` is the largest value within 6 frames either side (one cut per transition). Reported: cuts per minute, mean, median, 95th percentile and longest shot.
- **Density.** Resize to 960x540, Gaussian blur radius 1.5. An edge is a pixel whose Sobel magnitude, the maximum over the three color channels, is at least 48. `regions` counts the 4-connected patches of non-edge pixels with an area from 30 px to 20% of the frame: flat drawn shapes enclosed by lines. `edge_density` is the share of edge pixels. `colors` counts the quantized colors (8 levels per channel) that each cover more than 0.2% of the frame.
- **Palette.** Resize to 480x270. Per frame: mean saturation, mean value, `sat_share` (saturation over 0.45), `accent_share` (saturation and value both over 0.45), `luma_std` (contrast), `vignette` (corner luma over center luma) and `grain` (noise on flat areas). The palette is k-means with 12 clusters over 3000 pixels per frame (k-means++ seeding, numpy seed 0, 40 iterations), listed by share.
- **Line weight.** Resize to 1080 px high, luma, Gaussian blur radius 1. A pixel is dark when its luma is under 0.6 of the brightest luma in the 21x21 window around it and at least 35 below it. The stroke width is the median length of the horizontal and vertical dark runs of 2 to 11 px that are closed at both ends; longer runs are filled shapes. Diagonals read up to 1.41 times wider and anti-aliasing adds about 1 px, so the value compares videos, it is not an exact stroke width.

All of it is deterministic: the same video gives the same numbers.

## Turning it off

Set `"reference": false` under `modules` in `inkframe.config.json` (or `"enabled": false` in its object): the gate no longer runs, `inkframe reference` answers that the module is off, and nothing else in the engine depends on either. To keep the tools and silence only the gate, leave `target` empty.
