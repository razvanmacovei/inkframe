"""Readcheck: can every text of a beat be read? WARN only, never FAIL.

    python tools/readcheck.py <video>           the report (or VIDEO_DIR)
    python tools/readcheck.py <video> --json    {verdict, warns, notes, beats}
    python tools/readcheck.py --gate            the qa-stage gate `qa.readcheck` (exit 0 always)

`inkframe check` (tools/scriptcheck.py) adds the same WARN lines to its report and its --json.

Reads the text boxes the framing probe measured on the render (`inkframe framing`, the gate
`qa.framing`: build/qa/onscreen.json, key "texts": every sampled frame with its beat, its view, its
safe areas and every visible label, text, set text and caption with its ink box and opacity). No
second measurement: without that file the readcheck has nothing to judge and says so in a note.
For every beat, one WARN line per finding:

  safe      a text box reaches outside the safe zone of the aspect: on 16:9 title-safe for labels and
            texts and the frame's action-safe area for captions (the framing tokens), on 9:16 the
            platform safe area (tokens short.safeFrac, the same box as `inkframe portrait`)
  overlap   two text boxes of one frame overlap by more than overlapMax (0.32) of the smaller box

Text under minOpacity (0.45, a fade or a dissolve) and text wholly off the frame are not judged.
Settings: the qa module setting "readcheck" (overlapMax, minOpacity), overridable by a profile.
Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _ctx import ctx  # noqa: E402
from portraitcheck import safe_box  # noqa: E402

DEFAULTS = {"overlapMax": 0.32, "minOpacity": 0.45}
SOURCE = Path("build") / "qa" / "onscreen.json"


# ------------------------------------------------------------------ geometry (pure, tested)
def overlap_share(a, b) -> float:
    """The intersection of two boxes (x0, y0, x1, y1) as a share of the smaller box (0 when apart)."""
    iw = min(a[2], b[2]) - max(a[0], b[0])
    ih = min(a[3], b[3]) - max(a[1], b[1])
    if iw <= 0 or ih <= 0:
        return 0.0
    small = min(max(1e-6, (a[2] - a[0]) * (a[3] - a[1])), max(1e-6, (b[2] - b[0]) * (b[3] - b[1])))
    return min(1.0, iw * ih / small)


def outside(box, zone, tol: float = 2.0) -> list[tuple[str, int]]:
    """The sides of `zone` that `box` crosses, with the overshoot in pixels ([] when inside)."""
    over = [("left", zone[0] - box[0]), ("right", box[2] - zone[2]), ("top", zone[1] - box[1]), ("bottom", box[3] - zone[3])]
    return [(side, round(px)) for side, px in over if px > tol]


def _visible(box, w: float, h: float) -> bool:
    return box[0] < w and box[2] > 0 and box[1] < h and box[3] > 0


def zones(sample: dict, short: bool, safe_frac: dict | None) -> tuple[str, tuple, tuple]:
    """(aspect name, zone for labels and texts, zone for captions) of one sample."""
    w, h = sample.get("view") or (1920, 1080)
    if short:
        z = safe_box(int(w), int(h), safe_frac)
        return "9:16", z, z
    return "16:9", tuple(sample.get("title") or (0, 0, w, h)), tuple(sample.get("captionSafe") or (0, 0, w, h))


def judge(texts: list[dict], short: bool, safe_frac: dict | None = None, overlap_max: float = 0.32,
          min_opacity: float = 0.45) -> list[dict]:
    """The findings of the measured samples, merged per beat: one entry per (beat, kind, texts) with the
    number of sampled frames, the first frame and the worst value. Kinds: "safe" and "overlap"."""
    found: dict[tuple, dict] = {}

    def add(key: tuple, frame: int, value: float, detail: str, base: dict):
        f = found.get(key)
        if f is None:
            found[key] = {**base, "frames": 1, "frame": frame, "worst": value, "detail": detail}
        else:
            f["frames"] += 1
            if value > f["worst"]:
                f["worst"], f["detail"] = value, detail

    for s in texts:
        w, h = s.get("view") or (1920, 1080)
        aspect, zone, cap_zone = zones(s, short, safe_frac)
        tol = float(s.get("tolerance", 2))
        items = [it for it in s.get("items") or [] if float(it.get("o", 1)) >= min_opacity and _visible(it["box"], w, h)]
        for it in items:
            sides = outside(it["box"], cap_zone if it.get("role") == "caption" else zone, tol)
            if sides:
                add((s["beat"], "safe", it.get("role"), it.get("id")), s["frame"], max(px for _, px in sides),
                    ", ".join(f"{side} by {px} px" for side, px in sides),
                    {"beat": s["beat"], "kind": "safe", "aspect": aspect, "role": it.get("role"), "ids": [it.get("id")]})
        for i, a in enumerate(items):
            for b in items[i + 1:]:
                share = overlap_share(a["box"], b["box"])
                if share > overlap_max:
                    ids = sorted([str(a.get("id")), str(b.get("id"))])
                    add((s["beat"], "overlap", *ids), s["frame"], share, f"{share:.0%} of the smaller box",
                        {"beat": s["beat"], "kind": "overlap", "aspect": aspect, "ids": ids})
    return sorted(found.values(), key=lambda f: (f["frame"], f["kind"]))


def message(f: dict, fps: float = 30.0) -> str:
    """One WARN line of a finding."""
    where = f"readcheck {f['beat']} at {f['frame'] / fps:.2f}s"
    n = f"in {f['frames']} sampled frame{'s' if f['frames'] != 1 else ''}"
    if f["kind"] == "safe":
        return (f"{where}: {f['role']} \"{f['ids'][0]}\" leaves the {f['aspect']} safe zone ({f['detail']}) {n}: "
                "move it in, or shorten or shrink it")
    a, b = f["ids"]
    return f"{where}: text \"{a}\" and \"{b}\" overlap by {f['detail']} {n}: give each its own space or show them one after the other"


# ------------------------------------------------------------------ the video
def results(video: Path, c=None) -> tuple[list[str], list[str], list[dict]]:
    """(warns, notes, findings) of a video, from build/qa/onscreen.json. Never a failure."""
    c = c or ctx(video)
    video = Path(video)
    data = None
    try:
        data = json.loads((video / SOURCE).read_text())
    except (OSError, json.JSONDecodeError):
        pass
    texts = data.get("texts") if isinstance(data, dict) else None
    if not isinstance(texts, list):
        return [], [f"readcheck: no measured text boxes yet ({SOURCE} with \"texts\"; inkframe framing <video> writes it)"], []
    s = {**DEFAULTS, **(c.setting("qa", "readcheck") or {})}
    try:
        script = json.loads((video / "script.json").read_text())
    except (OSError, json.JSONDecodeError):
        script = {}
    short = isinstance(script, dict) and script.get("format") == "short"
    safe_frac = (c.tokens().get("short") or {}).get("safeFrac")
    fps = 30.0
    try:
        fps = float(json.loads((video / "timeline.json").read_text()).get("fps") or 30)
    except (OSError, json.JSONDecodeError, AttributeError):
        pass
    findings = judge(texts, short, safe_frac, float(s["overlapMax"]), float(s["minOpacity"]))
    beats = len({t.get("beat") for t in texts})
    notes = [f"readcheck: {len(texts)} sampled frames over {beats} beats, {len(findings)} finding(s) "
             f"(safe zone {'9:16' if short else '16:9'}, overlap over {float(s['overlapMax']):.0%})"]
    src = video / SOURCE
    newer = [p.name for p in (video / "script.json", video / "timeline.json") if p.exists() and p.stat().st_mtime > src.stat().st_mtime]
    if newer:
        notes.append(f"readcheck: {SOURCE} is older than {', '.join(newer)}; run inkframe framing again for fresh boxes")
    return [message(f, fps) for f in findings], notes, findings


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    flags = {a for a in argv if a.startswith("--")}
    import kitlib  # core helper (tools/kitlib.py), not a kit tool

    video, _ = kitlib.find_video([a for a in argv if not a.startswith("--")], ctx().path("videos"))
    if video is None:
        if "--gate" in flags:
            print("WARN: readcheck: no video given (VIDEO_DIR)")
            return 0
        print(__doc__.strip(), file=sys.stderr)
        return 2
    warns, notes, findings = results(video)
    if "--json" in flags:
        print(json.dumps({"verdict": "warn" if warns else "pass", "warns": warns, "notes": notes, "findings": findings}))
        return 0
    for n in notes:
        print(n)
    for w in warns:
        print("WARN:", w)
    if not warns:
        print("PASS: readcheck")
    return 0


if __name__ == "__main__":
    sys.exit(main())
