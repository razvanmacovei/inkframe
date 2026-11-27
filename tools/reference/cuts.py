"""Cut (scene change) detection and shot-length statistics for a video.

Usage:
  python tools/reference/cuts.py VIDEO [--json out.json] [--list] [--start S] [--end S]
                                       [--threshold 10] [--ratio 3]
  inkframe reference cuts VIDEO ...

Method (identical for a reference video and our renders, so the numbers are comparable):
  1. Decode every frame at the native rate, scaled by ffmpeg to 96x54 RGB (area filter, which also
     averages away grain and codec noise).
  2. d[i] = mean absolute RGB difference between frame i and frame i-1 over the pixels outside the
     caption box (setting captionBox). Without the mask every caption word change would be a cut.
  3. Frame i starts a new shot when all hold:
       d[i] >= THRESHOLD (10 on the 0..255 scale),
       d[i] >= RATIO (3) x the median of d over the 8 frames before and the 8 frames after i
              (continuous motion such as a camera push, a pan, shaking props or a walk keeps that
              median high, so it is never a cut),
       d[i] is the largest value within +-6 frames (one cut per transition).
  Typical scores on hand-drawn explainers: a hard cut 13 to 200, a big pose change of one object
  inside a held shot about 7, a slow camera push 2 to 5 per frame, jittering props 10 to 15
  sustained (rejected by the ratio). A cut to the same set with the characters re-staged scores
  about 13 and counts as a cut: it is a new image.
  4. Shots are the spans between cuts (the first starts at --start or 0, the last ends at the end).
Reports cuts, cuts per minute, mean / median / p95 / longest shot. Also prints the cut count at
0.7x and 1.5x the threshold so the sensitivity is visible. Deterministic; numpy only.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from vframes import caption_box, caption_mask, probe, video_frames  # noqa: E402

SIZE = (96, 54)
THRESHOLD = 10.0
RATIO = 3.0
WINDOW = 8
NMS = 6


def frame_diffs(video: str, start: float | None = None, end: float | None = None,
                box=None) -> tuple[np.ndarray, float]:
    """Per-frame masked mean absolute difference (d[0] = 0) and the fps."""
    fps = probe(video)['fps']
    m = caption_mask(SIZE[1], SIZE[0], box)
    d, prev = [], None
    for _, a in video_frames(video, size=SIZE, start=start, end=end):
        a = a.astype(np.int16)
        d.append(0.0 if prev is None else float(np.abs(a - prev)[m].mean()))
        prev = a
    return np.asarray(d), fps


def detect(d: np.ndarray, threshold: float = THRESHOLD, ratio: float = RATIO) -> list[int]:
    cuts = []
    n = len(d)
    for i in np.nonzero(d >= threshold)[0]:
        nb = np.concatenate([d[max(1, i - WINDOW):i], d[i + 1:i + 1 + WINDOW]])
        if nb.size and d[i] < ratio * max(np.median(nb), 0.5):
            continue
        lo, hi = max(0, i - NMS), min(n, i + NMS + 1)
        if d[i] < d[lo:hi].max():
            continue
        cuts.append(int(i))
    return cuts


def shot_stats(cuts: list[int], n_frames: int, fps: float) -> dict:
    bounds = [0] + cuts + [n_frames]
    lengths = np.diff(bounds) / fps
    lengths = lengths[lengths > 0]
    longest = int(np.argmax(lengths))
    dur = n_frames / fps
    return {'duration_s': round(dur, 2), 'cuts': len(cuts), 'shots': int(lengths.size),
            'cuts_per_min': round(len(cuts) / dur * 60, 2),
            'mean_shot_s': round(float(lengths.mean()), 2), 'median_shot_s': round(float(np.median(lengths)), 2),
            'p95_shot_s': round(float(np.percentile(lengths, 95)), 2),
            'longest_shot_s': round(float(lengths[longest]), 2),
            'longest_shot_starts_s': round(bounds[longest] / fps, 2)}


def measure(video: str, start: float | None = None, end: float | None = None,
            threshold: float = THRESHOLD, ratio: float = RATIO, box=None) -> dict:
    box = caption_box() if box is None else box
    d, fps = frame_diffs(video, start, end, box)
    cuts = detect(d, threshold, ratio)
    out = shot_stats(cuts, len(d), fps)
    out['sensitivity'] = {f'{k}x': len(detect(d, threshold * k, ratio)) for k in (0.7, 1.5)}
    out['cut_times_s'] = [round((start or 0) + c / fps, 3) for c in cuts]
    out['cut_scores'] = [round(float(d[c]), 1) for c in cuts]
    out['params'] = {'size': list(SIZE), 'threshold': threshold, 'ratio': ratio, 'window_frames': WINDOW,
                     'nms_frames': NMS, 'caption_box': list(box), 'start': start, 'end': end}
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video')
    ap.add_argument('--json')
    ap.add_argument('--list', action='store_true', help='print every cut time and score')
    ap.add_argument('--start', type=float)
    ap.add_argument('--end', type=float)
    ap.add_argument('--threshold', type=float, default=THRESHOLD)
    ap.add_argument('--ratio', type=float, default=RATIO)
    a = ap.parse_args(argv)
    r = measure(a.video, a.start, a.end, a.threshold, a.ratio)
    if a.list:
        for t, s in zip(r['cut_times_s'], r['cut_scores']):
            print(f'  cut {int(t) // 60}:{t % 60:05.2f} ({t:7.2f}s)  score {s:6.1f}')
    print(f"cuts: {r['cuts']} cuts in {r['duration_s']}s ({r['cuts_per_min']}/min), {r['shots']} shots")
    print(f"  shot length mean {r['mean_shot_s']}s  median {r['median_shot_s']}s  p95 {r['p95_shot_s']}s  "
          f"longest {r['longest_shot_s']}s (from {r['longest_shot_starts_s']}s)")
    print(f"  sensitivity: {r['sensitivity']['0.7x']} cuts at 0.7x threshold, {r['sensitivity']['1.5x']} at 1.5x")
    if a.json:
        Path(a.json).write_text(json.dumps({'tool': 'cuts', **r}, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
