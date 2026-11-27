"""Outline stroke width at 1080p (reference study and render QA).

Usage:
  python tools/reference/lineweight.py FRAME.png [...] [--json out.json] [--per-frame]
  python tools/reference/lineweight.py VIDEO.mp4 [--every 10] [--json out.json]
  inkframe reference lineweight ...

Method (identical for a reference video and our renders, so the numbers are comparable):
  1. Letterbox crop (once per video, vframes.video_letterbox), resize to 1080 px high (bilinear;
     a 1080p frame is untouched).
  2. Luma L (Rec. 709), Gaussian blur radius 1 px (Pillow) so grain and codec noise do not make
     1 px dark specks. Local background B = maximum of L over a 21x21 window (lines are thinner
     than the window, so B is the paper or wall around them).
  3. A pixel is dark when L < DARK_RATIO (0.6) x B and B - L >= MIN_DROP (35): clearly darker than
     its own surroundings, whatever the scene brightness (night scenes have dark walls but still
     darker outlines). Pixels in the caption box (setting captionBox) never count.
  4. Runs: every horizontal and every vertical run of dark pixels that is bounded by non-dark pixels
     at both ends (runs touching the frame border or the caption box are dropped). A horizontal run
     crosses a vertical-ish line, a vertical run crosses a horizontal-ish line.
  5. Stroke width = median of the runs of MIN_RUN (2) to MAX_RUN - 1 (11) px; longer runs are
     filled dark shapes, not lines, and 1 px runs are noise or hairline texture. Also reports
     p25 / p75 and the most common run length (mode).
  Diagonal lines read wider by up to 1.41x; anti-aliasing and codec blur add about 1 px. The numbers
  are comparable between videos measured with this tool, not exact SVG stroke widths.
A video without --every is sampled at the setting `every`. Deterministic; numpy + Pillow only.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from PIL import Image, ImageFilter

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from vframes import (caption_box, caption_mask, iter_inputs, luminance, resize,  # noqa: E402
                     sample_every, summarize)

HEIGHT = 1080
WIN = 21
DARK_RATIO = 0.6
MIN_DROP = 35.0
MIN_RUN = 2
MAX_RUN = 12
BLUR = 1.0


def params(box) -> dict:
    return {'height': HEIGHT, 'blur_radius': BLUR, 'bg_window': WIN, 'min_run_px': MIN_RUN,
            'dark_ratio': DARK_RATIO, 'min_drop': MIN_DROP, 'max_run_px': MAX_RUN, 'caption_box': list(box)}


def max_filter(a: np.ndarray, k: int) -> np.ndarray:
    r = k // 2
    p = np.pad(a, r, mode='edge')
    p = sliding_window_view(p, k, axis=0).max(axis=-1)
    return sliding_window_view(p, k, axis=1).max(axis=-1)


def run_lengths(dark: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Lengths of dark runs along axis 1 bounded by valid non-dark pixels on both sides."""
    h, w = dark.shape
    stop = ~valid  # runs touching an invalid pixel are dropped
    pad_d = np.zeros((h, w + 2), bool)
    pad_d[:, 1:-1] = dark
    pad_s = np.ones((h, w + 2), bool)
    pad_s[:, 1:-1] = stop
    diff = np.diff(pad_d.astype(np.int8), axis=1)
    rs, cs = np.nonzero(diff == 1)   # run starts at column cs (in original coords)
    re, ce = np.nonzero(diff == -1)  # run ends before column ce
    # starts and ends come in the same row-major order, one end per start
    lengths = ce - cs
    left_ok = ~pad_s[rs, cs]          # pixel before the run (padded index cs = original cs-1)
    right_ok = ~pad_s[re, ce + 1]     # pixel after the run
    return lengths[left_ok & right_ok]  # dark pixels are always valid, so a run never contains a stop


def measure(rgb: np.ndarray, box=None) -> tuple[dict, np.ndarray]:
    """One frame: its stats and its line runs (2 to 11 px), which a caller pools over frames."""
    a = rgb
    if a.shape[0] != HEIGHT:
        a = resize(a, round(a.shape[1] * HEIGHT / a.shape[0]), HEIGHT)
    L = luminance(a)
    L = np.asarray(Image.fromarray(np.clip(L, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(BLUR)),
                   dtype=np.float32)
    B = max_filter(L, WIN)
    dark = (L < DARK_RATIO * B) & (B - L >= MIN_DROP)
    valid = caption_mask(*L.shape, box)
    dark &= valid
    runs = np.concatenate([run_lengths(dark, valid), run_lengths(dark.T, valid.T)])
    short = runs[(runs >= MIN_RUN) & (runs < MAX_RUN)]
    out = {'runs': int(short.size), 'dark_share': round(float(dark.mean()), 4)}
    if short.size:
        out.update({'median_px': float(np.median(short)), 'p25_px': float(np.percentile(short, 25)),
                    'p75_px': float(np.percentile(short, 75)),
                    'mode_px': int(np.argmax(np.bincount(short)))})
    return out, short


def pooled(runs: list[np.ndarray]) -> dict:
    """Stats over the line runs of all frames together ({} when no frame has a line)."""
    allr = np.concatenate(runs) if runs else np.array([], int)
    if not allr.size:
        return {}
    return {'runs': int(allr.size), 'median_px': float(np.median(allr)),
            'p25_px': float(np.percentile(allr, 25)), 'p75_px': float(np.percentile(allr, 75)),
            'mode_px': int(np.argmax(np.bincount(allr))),
            'hist_2_11': np.bincount(allr, minlength=MAX_RUN)[MIN_RUN:MAX_RUN].tolist()}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('inputs', nargs='+')
    ap.add_argument('--every', type=float, help='seconds between sampled video frames (default: the setting)')
    ap.add_argument('--json')
    ap.add_argument('--per-frame', action='store_true')
    a = ap.parse_args(argv)
    box = caption_box()
    frames, runs = [], []
    for label, rgb in iter_inputs(a.inputs, a.every or sample_every()):
        m, short = measure(rgb, box)
        m['frame'] = label
        frames.append(m)
        runs.append(short)
        if a.per_frame and 'median_px' in m:
            print(f"{label:28s} runs {m['runs']:6d}  median {m['median_px']:4.1f}  mode {m['mode_px']:2d}  "
                  f"p25 {m['p25_px']:4.1f}  p75 {m['p75_px']:4.1f}")
    pooled_stats = pooled(runs)
    per_frame_median = summarize([f['median_px'] for f in frames if 'median_px' in f])
    print(f'lineweight: {len(frames)} frames at {HEIGHT}p')
    if pooled_stats:
        print(f"  pooled runs {pooled_stats['runs']}: median {pooled_stats['median_px']} px, mode "
              f"{pooled_stats['mode_px']} px, p25 {pooled_stats['p25_px']}, p75 {pooled_stats['p75_px']}")
        print(f"  per-frame median: median {per_frame_median['median']}  p25 {per_frame_median['p25']}  "
              f"p75 {per_frame_median['p75']}")
        print(f"  run histogram 2..11 px: {pooled_stats['hist_2_11']}")
    if a.json:
        Path(a.json).write_text(json.dumps({'tool': 'lineweight', 'params': params(box), 'pooled': pooled_stats,
                                            'per_frame_median': per_frame_median, 'frames': frames}, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
