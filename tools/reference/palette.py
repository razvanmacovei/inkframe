"""Palette and tone statistics over sampled frames (reference study and render QA).

Usage:
  python tools/reference/palette.py VIDEO.mp4 [--every 3] [--swatch out.png] [--json out.json]
  python tools/reference/palette.py FRAME.png [...] [--swatch out.png] [--json out.json]
  inkframe reference palette ...

Method (identical for a reference video and our renders, so the numbers are comparable):
  1. Each frame: letterbox crop (once per video, vframes.video_letterbox), resize to 480x270
     (bilinear), drop the caption box (setting captionBox) so the caption words do not count.
  2. HSV per pixel (V = max(R,G,B)/255, S = (max-min)/max). Per frame: mean S, mean V,
     sat_share = share of pixels with S > 0.45, accent_share = share with S > 0.45 AND V > 0.45
     (the V gate drops dark navy night skies, which have a high S but read as dark, not as
     accents), luma_std = standard deviation of Rec. 709 luma (0..255), the frame's contrast.
     Lighting, on the full 480x270 frame (caption box included):
       vignette = mean luma of the four 12% corner squares / mean luma of the central 40% box
                  (1.0 = flat lighting, lower = darker corners; content dependent, so read the median),
       grain    = standard deviation of (luma - 3x3 box blur of luma) over flat pixels (Sobel
                  magnitude of the blurred luma < 12): paper grain / noise in 0..255 units.
     The summary gives median, p25, p75 over frames.
  3. Palette: a fixed stride subsample of 3000 pixels per frame, pooled, k-means with K=12 in RGB
     (k-means++ seeding with numpy seed 0, 40 Lloyd iterations). Centroids are listed by share.
  4. --swatch writes a PNG: one bar per centroid, width proportional to its share, with the hex.
A video without --every is sampled at the setting `every`. Deterministic; numpy + Pillow only.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from vframes import (caption_box, caption_mask, iter_inputs, load_font, luminance, resize,  # noqa: E402
                     sample_every, summarize)

W, H = 480, 270
K = 12
PER_FRAME = 3000
SAT_T = 0.45
VAL_T = 0.45
KEYS = ('mean_sat', 'mean_val', 'sat_share', 'accent_share', 'luma_std', 'vignette', 'grain')


def params(box) -> dict:
    return {'size': [W, H], 'k': K, 'pixels_per_frame': PER_FRAME, 'seed': 0, 'iterations': 40,
            'sat_threshold': SAT_T, 'accent_value_threshold': VAL_T, 'caption_box': list(box)}


def frame_pixels(rgb: np.ndarray, box=None) -> tuple[np.ndarray, np.ndarray]:
    a = resize(rgb, W, H)
    return a[caption_mask(H, W, box)], a


def box3(a: np.ndarray) -> np.ndarray:
    p = np.pad(a, 1, mode='edge')
    return sum(p[dy:dy + a.shape[0], dx:dx + a.shape[1]] for dy in range(3) for dx in range(3)) / 9.0


def lighting(full: np.ndarray) -> dict:
    L = luminance(full)
    h, w = L.shape
    c = int(0.12 * h)
    corners = np.concatenate([L[:c, :c].ravel(), L[:c, -c:].ravel(), L[-c:, :c].ravel(), L[-c:, -c:].ravel()])
    center = L[int(0.3 * h):int(0.7 * h), int(0.3 * w):int(0.7 * w)]
    b = box3(L)
    gy, gx = np.gradient(b)
    flat = np.hypot(gx, gy)[1:-1, 1:-1] * 4 < 12  # x4: same scale as a Sobel magnitude
    resid = (L - b)[1:-1, 1:-1][flat]
    return {'vignette': round(float(corners.mean() / max(center.mean(), 1.0)), 3),
            'grain': round(float(resid.std()) if resid.size else 0.0, 3)}


def frame_stats(px: np.ndarray) -> dict:
    f = px.astype(np.float32) / 255.0
    mx, mn = f.max(axis=1), f.min(axis=1)
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    return {'mean_sat': round(float(s.mean()), 4), 'mean_val': round(float(mx.mean()), 4),
            'sat_share': round(float((s > SAT_T).mean()), 4),
            'accent_share': round(float(((s > SAT_T) & (mx > VAL_T)).mean()), 4),
            'luma_std': round(float(luminance(px[None]).std()), 2)}


def kmeans(x: np.ndarray, k: int = K, iters: int = 40, seed: int = 0) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    x = x.astype(np.float32)
    c = [x[rng.integers(len(x))]]
    d2 = ((x - c[0]) ** 2).sum(1)
    for _ in range(1, k):
        total = d2.sum()  # 0 when the data has fewer distinct colors than k: spare centroids get no share
        c.append(x[rng.choice(len(x), p=d2 / total)] if total > 0 else c[0])
        d2 = np.minimum(d2, ((x - c[-1]) ** 2).sum(1))
    c = np.asarray(c)
    for _ in range(iters):
        lab = np.argmin(((x[:, None, :] - c[None]) ** 2).sum(2), axis=1)
        new = np.asarray([x[lab == j].mean(0) if (lab == j).any() else c[j] for j in range(k)])
        if np.allclose(new, c):
            break
        c = new
    lab = np.argmin(((x[:, None, :] - c[None]) ** 2).sum(2), axis=1)
    share = np.bincount(lab, minlength=k) / len(x)
    order = np.argsort(-share)
    return c[order], share[order]


def swatch(colors: np.ndarray, share: np.ndarray, path: str, title: str = '') -> None:
    w, h = 1200, 220
    im = Image.new('RGB', (w, h), (255, 255, 255))
    d = ImageDraw.Draw(im)
    f = load_font(14)
    d.text((8, 4), title, fill=(0, 0, 0), font=f)
    x = 0.0
    for col, s in zip(colors, share):
        x1 = x + s * w
        rgb = tuple(int(v) for v in col)
        d.rectangle((int(x), 26, int(x1), 170), fill=rgb)
        d.text((int(x) + 3, 176), '#%02x%02x%02x' % rgb, fill=(0, 0, 0), font=f)
        d.text((int(x) + 3, 196), f'{s * 100:.1f}%', fill=(80, 80, 80), font=f)
        x = x1
    im.save(path)


def frame_measure(rgb: np.ndarray, box=None) -> tuple[dict, np.ndarray]:
    """One frame: its tone and lighting stats, and its fixed-stride pixel sample for the palette."""
    px, full = frame_pixels(rgb, box)
    st = frame_stats(px)
    st.update(lighting(full))
    step = max(1, len(px) // PER_FRAME)
    return st, px[::step][:PER_FRAME]


def finish(per: list[dict], pool: list[np.ndarray], box) -> dict:
    """The result of a run from its per-frame stats and pooled pixel samples."""
    cols, share = kmeans(np.concatenate(pool))
    return {'params': params(box), 'frames': per, 'summary': {k: summarize([p[k] for p in per]) for k in KEYS},
            'palette': [{'hex': '#%02x%02x%02x' % tuple(int(v) for v in c), 'share': round(float(s), 4)}
                        for c, s in zip(cols, share)],
            '_cols': cols, '_share': share}


def measure(frames: Iterable[tuple[str, np.ndarray]], box=None) -> dict:
    """`frames` is read once, so a generator works (a list of full-size frames would not fit in memory)."""
    box = caption_box() if box is None else box
    per, pool = [], []
    for label, rgb in frames:
        st, sample = frame_measure(rgb, box)
        st['frame'] = label
        per.append(st)
        pool.append(sample)
    if not per:
        raise SystemExit('palette: no frames to measure')
    return finish(per, pool, box)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('inputs', nargs='+')
    ap.add_argument('--every', type=float, help='seconds between sampled video frames (default: the setting)')
    ap.add_argument('--swatch', help='write the palette swatch PNG here')
    ap.add_argument('--json', help='write params, per-frame stats, summary and palette here')
    ap.add_argument('--no-frames', action='store_true', help='leave per-frame stats out of the JSON')
    a = ap.parse_args(argv)
    r = measure(iter_inputs(a.inputs, a.every or sample_every()))
    if a.swatch:
        swatch(r['_cols'], r['_share'], a.swatch, f"palette: {', '.join(Path(i).name for i in a.inputs[:3])}")
    print(f"palette: {len(r['frames'])} frames")
    for k, s in r['summary'].items():
        print(f"  {k:12s} median {s['median']:7.3f}   p25 {s['p25']:7.3f}   p75 {s['p75']:7.3f}")
    print('  k-means:', '  '.join(f"{p['hex']} {p['share'] * 100:.0f}%" for p in r['palette']))
    if a.json:
        out = {k: v for k, v in r.items() if not k.startswith('_')}
        if a.no_frames:
            out.pop('frames')
        Path(a.json).write_text(json.dumps({'tool': 'palette', **out}, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
