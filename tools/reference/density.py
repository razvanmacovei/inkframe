"""Drawn-element density: how much is drawn in each frame (reference study and render QA).

Usage:
  python tools/reference/density.py FRAME.png [FRAME2.png ...] [--json out.json]
  python tools/reference/density.py VIDEO.mp4 [--every 3] [--json out.json] [--per-frame]
  inkframe reference density ...

Method (identical for a reference video and our renders, so the numbers are comparable):
  1. Crop letterbox bars (decided once per video, vframes.video_letterbox), resize to 960x540.
  2. Gaussian blur, radius 1.5 px (Pillow), so paper grain, film noise and codec noise do not form
     edges or regions.
  3. Edges: Sobel gradient magnitude per RGB channel on the blurred image, maximum over the three
     channels (so a red shape on a teal one is an edge even at equal brightness). A pixel is an
     edge when that magnitude is >= EDGE_T (Sobel units, 4x the per-pixel step).
  4. The caption box (setting captionBox) is excluded from every count and acts as a barrier for
     regions.
  5. regions = 4-connected components of non-edge pixels outside the caption box with an area of
     MIN_AREA (30 px) up to MAX_FRAC (20%) of the frame. Each is a patch of flat drawing enclosed by
     edges: a can, a shelf front, a face, a window pane. Big backgrounds (> 20%) and specks
     (< 30 px) are not elements.
  6. edge_density = edge pixels / measured pixels.
  7. colors = number of quantized colors (blurred RGB, 8 levels per channel) that each cover more
     than 0.2% of the measured pixels.
Prints the per-frame values (--per-frame) and median, p25, p75 over the frames. With --json, writes
{"params": ..., "frames": [...], "summary": {...}}. A video without --every is sampled at the
setting `every`. Deterministic; numpy + Pillow only.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from vframes import (caption_box, caption_mask, iter_inputs, label_components, resize,  # noqa: E402
                     sample_every, summarize)

W, H = 960, 540
BLUR = 1.5
EDGE_T = 48.0
MIN_AREA = 30
MAX_FRAC = 0.20
COLOR_LEVELS = 8
COLOR_MIN_SHARE = 0.002
KEYS = ('regions', 'edge_density', 'colors')


def params(box) -> dict:
    return {'size': [W, H], 'blur_radius': BLUR, 'edge_threshold_sobel': EDGE_T, 'min_area_px': MIN_AREA,
            'max_area_frac': MAX_FRAC, 'color_levels_per_channel': COLOR_LEVELS,
            'color_min_share': COLOR_MIN_SHARE, 'caption_box': list(box), 'connectivity': 4}


def sobel_mag(ch: np.ndarray) -> np.ndarray:
    p = np.pad(ch, 1, mode='edge')
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return np.hypot(gx, gy)


def prepare(rgb: np.ndarray) -> np.ndarray:
    """960x540, blur. Returns float32 HxWx3. (Letterbox bars are cropped per video by iter_inputs.)"""
    a = resize(rgb, W, H)
    a = Image.fromarray(a).filter(ImageFilter.GaussianBlur(BLUR))
    return np.asarray(a).astype(np.float32)


def measure(rgb: np.ndarray, return_maps: bool = False, box=None) -> dict:
    a = prepare(rgb)
    mag = np.max(np.stack([sobel_mag(a[..., c]) for c in range(3)]), axis=0)
    edge = mag >= EDGE_T
    meas = caption_mask(H, W, box)
    n_meas = int(meas.sum())
    labels, n = label_components(~edge & meas)
    areas = np.bincount(labels.ravel(), minlength=n + 1)[1:]
    keep = (areas >= MIN_AREA) & (areas <= MAX_FRAC * W * H)
    q = (a.astype(np.int32) * COLOR_LEVELS // 256)
    code = (q[..., 0] * COLOR_LEVELS + q[..., 1]) * COLOR_LEVELS + q[..., 2]
    counts = np.bincount(code[meas], minlength=COLOR_LEVELS ** 3)
    out = {'regions': int(keep.sum()),
           'edge_density': round(float((edge & meas).sum()) / n_meas, 4),
           'colors': int((counts > COLOR_MIN_SHARE * n_meas).sum())}
    if return_maps:
        out['_labels'] = labels
        out['_keep'] = np.concatenate([[False], keep])
        out['_edge'] = edge
    return out


def summary(frames: list[dict]) -> dict:
    """Median, p25, p75 (and more) of every per-frame value."""
    return {k: summarize([f[k] for f in frames]) for k in KEYS}


def debug_png(rgb: np.ndarray, path: str, box=None) -> None:
    """Kept regions in random colors over the edges, for checking what is counted."""
    r = measure(rgb, return_maps=True, box=box)
    rng = np.random.default_rng(0)
    pal = rng.integers(60, 255, size=(r['_labels'].max() + 1, 3), dtype=np.uint8)
    img = np.where(r['_keep'][r['_labels']][..., None], pal[r['_labels']], 0).astype(np.uint8)
    img[r['_edge']] = 255
    Image.fromarray(img).save(path)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('inputs', nargs='+', help='image files and/or videos')
    ap.add_argument('--every', type=float, help='seconds between sampled video frames (default: the setting)')
    ap.add_argument('--json', help='write params, per-frame values and summary here')
    ap.add_argument('--per-frame', action='store_true', help='print every frame')
    ap.add_argument('--debug-dir', help='write a region map PNG per frame here (for calibration)')
    a = ap.parse_args(argv)

    box = caption_box()
    frames = []
    for label, rgb in iter_inputs(a.inputs, a.every or sample_every()):
        m = measure(rgb, box=box)
        m['frame'] = label
        frames.append(m)
        if a.debug_dir:
            Path(a.debug_dir).mkdir(parents=True, exist_ok=True)
            debug_png(rgb, str(Path(a.debug_dir) / (Path(label.replace('@', '_')).stem + '_regions.png')), box)
        if a.per_frame:
            print(f"{label:28s} regions {m['regions']:5d}  edges {m['edge_density']:.3f}  colors {m['colors']:3d}")
    s = summary(frames)
    print(f'density: {len(frames)} frames')
    for k, v in s.items():
        if v['n']:
            print(f"  {k:13s} median {v['median']:8.3f}   p25 {v['p25']:8.3f}   p75 {v['p75']:8.3f}")
    if a.json:
        Path(a.json).write_text(json.dumps({'tool': 'density', 'params': params(box), 'frames': frames,
                                            'summary': s}, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
