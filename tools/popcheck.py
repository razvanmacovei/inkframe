"""Pop-in and abrupt-exit check on a render: `inkframe pops <video> [--file f] [--from N]`.

Every element must enter with motion and leave with motion. A thing that appears or vanishes from
one frame to the next shows up as a one-frame spike in the frame-to-frame difference. This tool
decodes the render at full frame rate, grayscale at 1/8 size, with the caption band masked, and
measures

  step[t]  = mean absolute difference between frame t and frame t-1 (0..255 levels)
  base[t]  = median of the steps in t-8..t+8 without t-1..t+1 (the local motion: drift, boil, moves)

A spike is step >= spikeAbs and step >= spikeRatio * max(base, floor), inside a run of at most
maxRun frames above runShare * spikeAbs: a change that is big, sudden (one or two frames) and not
part of a smooth motion. An entrance or exit animated over three or more frames is motion, not a
pop. Chapter cards, the end card and the last frames of a Short (the loop seam) are excepted. A
spike within 2 frames of a beat start is reported as a hard cut between beats, anything else as a
pop-in or an abrupt exit inside a beat.

Thresholds: the "pops" block of the theme tokens. A partial render (a sample clip) can be checked
with `--file build/sample.mp4 --from <first frame>`. Writes build/qa/pops.txt. Exit code 1 when
spikes remain.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cards  # noqa: E402
from _ctx import ctx  # noqa: E402

DEFAULTS = {"spikeAbs": 5.0, "spikeRatio": 3.0, "floor": 1.0, "maxRun": 2, "runShare": 0.6}


def frame_geometry(tokens: dict, short: bool) -> tuple[int, int, int]:
    """(width, height, first masked row) of the composition: the caption band and below is masked."""
    space = tokens.get("space") or {}
    w, h = (space.get("short") or [1080, 1920]) if short else (space.get("frame") or [1920, 1080])
    cut = space.get("shortContentBottom", 1250) if short else space.get("captionTop", 880)
    return int(w), int(h), int(cut)


def find_spikes(steps, beat_frames, excepted, fps: float, p: dict, offset: int = 0) -> list[dict]:
    """The spikes in a list of frame-to-frame steps (steps[0] is unused). Pure: no file access."""
    import numpy as np
    st = np.asarray(steps, dtype=float)
    bf = np.asarray(beat_frames)
    abs_, ratio, floor = float(p["spikeAbs"]), float(p["spikeRatio"]), float(p["floor"])
    max_run, share = int(p["maxRun"]), float(p["runShare"])
    spikes = []
    for t in range(1, len(st)):
        x = st[t]
        if x < abs_:
            continue
        lo, hi = max(1, t - 8), min(len(st), t + 9)
        around = [st[k] for k in range(lo, hi) if abs(k - t) > 1]
        base = float(np.median(around)) if around else 0.0
        if x < ratio * max(base, floor):
            continue
        # a change spread over maxRun + 1 or more frames is an animated entrance or exit, not a pop
        lo_r, hi_r = t, t
        while lo_r - 1 >= 1 and st[lo_r - 1] >= abs_ * share:
            lo_r -= 1
        while hi_r + 1 < len(st) and st[hi_r + 1] >= abs_ * share:
            hi_r += 1
        if hi_r - lo_r + 1 > max_run:
            continue
        sec = (t + offset) / fps
        if any(a <= sec <= b for a, b in excepted):
            continue
        near = int(np.min(np.abs(bf - (t + offset)))) if len(bf) else 99
        spikes.append({"t": sec, "step": float(x), "base": base, "kind": "hard cut between beats" if near <= 2 else "pop-in or abrupt exit"})
    return spikes


def excepted_intervals(timeline: dict, short: bool, card_rules: dict | None = None) -> list[tuple[float, float]]:
    """Where a sudden change is by design: chapter cards and the end card, or a Short's loop seam."""
    if short:
        return [(timeline["total"] - 0.7, timeline["total"] + 1)]
    out = [(a - 0.2, b + 0.2) for a, b in cards.card_intervals(timeline, card_rules)]
    out.append((timeline["scenes"][-1]["end"] - 0.1, timeline["total"] + 1))
    return out


def analyse(video: Path, name: str = "video.mp4", offset: int = 0, c=None) -> dict:
    import numpy as np
    c = c or ctx(video)
    tokens = c.tokens()
    p = {**DEFAULTS, **{k: v for k, v in (tokens.get("pops") or {}).items() if not k.startswith("_")}}
    script = json.loads((video / "script.json").read_text())
    tl = json.loads((video / "timeline.json").read_text())
    short = script.get("format") == "short"
    W, H, cut_y = frame_geometry(tokens, short)
    sw, sh, cut = W // 8, H // 8, cut_y // 8
    fps = float(tl.get("fps") or 30)
    mp4 = Path(name) if Path(name).is_absolute() else video / name
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(mp4), "-vf", f"scale={sw}:{sh},format=gray", "-f", "rawvideo", "-"],
                            stdout=subprocess.PIPE)
    n1, steps, prev = sw * sh, [0.0], None
    while True:
        buf = proc.stdout.read(n1)
        if len(buf) < n1:
            break
        fr = np.frombuffer(buf, dtype=np.uint8).reshape(sh, sw)[:cut].astype(np.int16)
        if prev is not None:
            steps.append(float(np.abs(fr - prev).mean()))
        prev = fr
    proc.wait()
    if len(steps) < 2:
        raise SystemExit(f"popcheck: could not read frames from {mp4}")
    beat_frames = [round(b["start"] * fps) for s in tl["scenes"] for b in s["beats"]]
    spikes = find_spikes(steps, beat_frames, excepted_intervals(tl, short, cards.rules(c)), fps, p, offset)
    return {"steps": steps, "spikes": spikes, "frames": len(steps), "median": float(np.median(steps)), "params": p}


def main(argv: list[str]) -> int:
    if not argv or argv[0].startswith("--"):
        raise SystemExit(__doc__)
    video = Path(argv[0]).resolve()
    name = argv[argv.index("--file") + 1] if "--file" in argv else "video.mp4"
    # --from N: the file is a partial render starting at frame N (inkframe render --frames=N-M)
    offset = int(argv[argv.index("--from") + 1]) if "--from" in argv else 0
    r = analyse(video, name, offset)
    sp, p = r["spikes"], r["params"]
    cuts = sum(1 for s in sp if s["kind"].startswith("hard"))
    lines = [f"pops: {len(sp)} spikes in {r['frames']} frames ({cuts} hard cuts between beats, {len(sp) - cuts} pop-ins or abrupt exits); "
             f"median step {r['median']:.2f}, spike = step >= {p['spikeAbs']} and >= {p['spikeRatio']}x the local motion"]
    for s in sp[:400]:
        t = s["t"]
        lines.append(f"  {int(t // 60)}:{t % 60:05.2f}  step {s['step']:5.1f}  local {s['base']:4.1f}  {s['kind']}")
    out = video / "build/qa"
    out.mkdir(parents=True, exist_ok=True)
    (out / "pops.txt").write_text("\n".join(lines) + "\n")
    print(lines[0])
    for line in lines[1:13]:
        print(line)
    if len(lines) > 13:
        print(f"  ... {len(lines) - 13} more in build/qa/pops.txt")
    for s in sp:
        t = s["t"]
        print(f"FAIL: {s['kind']} at {int(t // 60)}:{t % 60:05.2f} (step {s['step']:.1f} vs local {s['base']:.1f}): enter and exit with motion (Show presets)")
    return 1 if sp else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
