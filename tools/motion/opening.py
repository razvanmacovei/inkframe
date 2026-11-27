"""Opening check (gate motion.opening, stage qa): in the first `openingS` seconds, and in every beat
marked `hook: true`, the picture changes inside the focal region.

Frames are read from the render (video.mp4, else build/picture.mp4) in grayscale at `openingWidth` px
wide (theirs: 320), values 0..1, the caption band masked. For each sample t of the window, against the
window's first frame: the mean difference inside the focal region, the share of its pixels that changed
by more than `changedDelta`, and the mean difference outside it. The best sample must reach
`openingMeanMin` and `openingChangedMin` inside, with outside at most `openingOutsideMaxRatio` of inside
(theirs: 0.012, 0.025, 35 %). The focal region is `focalBox` (fractions x0, y0, x1, y1 of the frame).
A hook beat that starts under a chapter card is measured from the end of the card.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import numpy as np

try:
    from motion.common import Report, beats_of, ctx, load_json, settings
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from motion.common import Report, beats_of, ctx, load_json, settings


def region_stats(f0: np.ndarray, f1: np.ndarray, box: tuple[float, float, float, float], changed_delta: float, mask_from: float = 1.0) -> dict:
    """Inside and outside change of frame f1 against f0 (2-D arrays 0..1). `mask_from`: rows from this
    share of the height down are ignored (the caption band)."""
    h, w = f0.shape
    rows = int(round(h * mask_from))
    d = np.abs(f1[:rows] - f0[:rows])
    x0, y0, x1, y1 = int(box[0] * w), int(box[1] * h), int(box[2] * w), min(rows, int(box[3] * h))
    inside = np.zeros_like(d, dtype=bool)
    inside[y0:y1, x0:x1] = True
    di = d[inside]
    do = d[~inside]
    mi = float(di.mean()) if di.size else 0.0
    mo = float(do.mean()) if do.size else 0.0
    return {"inside_mean": mi, "changed": float((di > changed_delta).mean()) if di.size else 0.0, "outside_mean": mo,
            "outside_ratio": (mo / mi) if mi > 0 else (0.0 if mo == 0 else float("inf"))}


def judge(stats: list[dict], s: dict) -> tuple[bool, dict]:
    """Pick the sample with the most change inside; it passes when all three bounds hold."""
    if not stats:
        return False, {}
    best = max(stats, key=lambda x: x["inside_mean"])
    ok = (best["inside_mean"] >= float(s.get("openingMeanMin", 0.012)) and best["changed"] >= float(s.get("openingChangedMin", 0.025))
          and best["outside_ratio"] <= float(s.get("openingOutsideMaxRatio", 0.35)))
    return ok, best


def gray_frames(mp4: Path, start: float, dur: float, width: int, fps: float) -> list[np.ndarray]:
    probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(mp4)],
                           capture_output=True, text=True, check=True).stdout.strip().split(",")
    W, H = int(probe[0]), int(probe[1])
    h = int(round(H * width / W / 2)) * 2
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(mp4),
                          "-vf", f"fps={fps:g},scale={width}:{h},format=gray", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    n = width * h
    return [np.frombuffer(raw[i:i + n], dtype=np.uint8).reshape(h, width).astype(np.float64) / 255 for i in range(0, len(raw) - n + 1, n)]


def check(video: Path, s: dict, tokens: dict) -> Report:
    rep = Report("motion.opening")
    mp4 = video / "video.mp4"
    if not mp4.exists():
        mp4 = video / "build" / "picture.mp4"
    if not mp4.exists():
        rep.warn("no render (video.mp4 or build/picture.mp4): run inkframe render first")
        return rep
    script = load_json(video / "script.json") or {}
    tl = load_json(video / "timeline.json") or {"scenes": []}
    short = script.get("format") == "short"
    space = tokens.get("space") or {}
    H = (space.get("short") or [1080, 1920])[1] if short else (space.get("frame") or [1920, 1080])[1]
    cut = space.get("shortContentBottom", 1250) if short else space.get("captionTop", 880)
    mask_from = float(cut) / float(H)
    box = tuple(s.get("focalBox", [0.2, 0.12, 0.8, 0.82]))
    win = float(s.get("openingS", 3.0))
    windows = [("opening", 0.0)]
    for sid, i, b in beats_of(script):
        if b.get("hook") is True:
            sc = next((x for x in tl["scenes"] if x["id"] == sid), None)
            if sc and i < len(sc["beats"]):
                windows.append((f"hook {sid}[{i}]", sc["beats"][i]["start"]))
    try:
        import cards  # core tool: where the chapter cards play
        cards_iv = cards.card_intervals(tl, cards.rules()) if not short and tl["scenes"] else []
    except Exception:  # noqa: BLE001
        cards_iv = []
    for name, t0 in windows:
        # a hook right after a chapter card is measured from the moment the card is gone
        t0 = max([t0] + [b for a, b in cards_iv if a <= t0 < b])
        fr_ = gray_frames(mp4, t0, win, int(s.get("openingWidth", 320)), float(s.get("openingSampleFps", 10)))
        if len(fr_) < 2:
            rep.warn(f"{name}: could not read frames at {t0:.1f}s")
            continue
        stats = [region_stats(fr_[0], f, box, float(s.get("changedDelta", 0.08)), mask_from) for f in fr_[1:]]
        ok, best = judge(stats, s)
        msg = (f"{name} ({t0:.1f}s + {win:g}s): focal change {best['inside_mean']:.3f} (min {s.get('openingMeanMin', 0.012)}), "
               f"changed {best['changed']:.1%} (min {float(s.get('openingChangedMin', 0.025)):.1%}), outside {best['outside_ratio']:.0%} of inside "
               f"(max {float(s.get('openingOutsideMaxRatio', 0.35)):.0%})")
        (rep.ok if ok else rep.fail)(msg)
    return rep


def main(argv: list[str]) -> int:
    c = ctx(argv[0] if argv and not argv[0].startswith("--") else None)
    if not c.video:
        raise SystemExit("usage: opening.py <video>")
    return check(c.video, settings(c), c.tokens()).print()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
