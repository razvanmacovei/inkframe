"""Label fit check: every Pill / PillS label must sit fully inside its pill.

Usage:
  inkframe labels <video> [--out DIR] [--no-render]
      Check every <Pill> and <PillS> in the video's shots/*.tsx.
  python tools/textfit.py --labels "TEXT" ["TEXT" ...] --png out.png [--size 64] [--maxW N]
      Proof mode: spot-render the given strings and pixel-check them.

Two independent checks:
 1. Static, from the font files (the theme's fonts/metrics.json and src/draw/label-rules.json, the
    same numbers Pill and PillS use at render time): FAIL when a label cannot fit maxW even shrunk
    and on two lines; WARN when it had to shrink or wrap, when a literal x/y puts the pill past the
    frame edge, or when a Pill reaches under the captions of a long video.
 2. Ground truth, from pixels: renders every label (the Labels still in src/proof-index.tsx) on
    the theme's cream color and looks for white letter pixels near the background or the ink
    outline (closer than 16 px sideways or 3 px above/below), that is letters outside the pill, over
    its outline, or crammed against its ends. Any hit is a FAIL. This does not trust the formula: it
    checks what the browser actually drew with the real, loaded font.
Exit code 1 on FAIL.
"""
from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import preflight  # noqa: E402
from _ctx import ctx  # noqa: E402

CLEAR_X, CLEAR_Y = 16, 3  # px of fill every letter keeps from the pill outline: sideways, and above/below
FM: dict = {}     # glyph metrics of the marker font (load())
RULES: dict = {}  # label sizing rules shared with src/draw/text.ts (load())
def _hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# the label background: palette.cream of the theme (load() reads the project's); the default theme's until then
CREAM = _hex_rgb(json.loads((Path(__file__).resolve().parent.parent / "themes" / "default" / "tokens.json").read_text())["palette"]["cream"])


def metrics_file(c) -> Path:
    """fonts/metrics.json of the project theme, else of the default theme."""
    for d in (c.theme_dir, c.home / "themes" / "default"):
        f = Path(d) / "fonts" / "metrics.json"
        if f.exists():
            return f
    raise SystemExit("label check: no fonts/metrics.json in the theme or in themes/default (inkframe fontmetrics writes it)")


def load(c=None) -> None:
    """Read the font metrics, the label rules and the background color for the current theme."""
    global CREAM
    c = c or ctx()
    tokens = c.tokens()
    marker = (tokens.get("type") or {}).get("marker")
    all_fonts = json.loads(metrics_file(c).read_text())
    fonts = {k: v for k, v in all_fonts.items() if isinstance(v, dict)}
    if marker not in fonts:
        raise SystemExit(f'label check: fonts/metrics.json has no font "{marker}" (tokens type.marker); it has {", ".join(fonts)}')
    rules = c.home / "src" / "draw" / "label-rules.json"
    if not rules.exists():
        raise SystemExit(f"label check: {rules} is missing")
    FM.clear()
    FM.update(fonts[marker])
    RULES.clear()
    RULES.update(json.loads(rules.read_text()))
    cream = (tokens.get("palette") or {}).get("cream")
    if cream:
        CREAM = _hex_rgb(str(cream))


# ---------------------------------------------------------------- mirror of src/draw/text.ts
def _run(text, kern):
    x, left, right = 0.0, math.inf, -math.inf
    chars = list(text)
    for i, ch in enumerate(chars):
        adv, x0, x1 = FM["chars"].get(ch, FM["chars"]["M"])
        if x1 > x0:
            left, right = min(left, x + x0), max(right, x + x1)
        x += adv
        if kern and i + 1 < len(chars):
            x += FM["kern"].get(ch + chars[i + 1], 0)
    return (0.0, 0.0) if left == math.inf else (left, right)


def measure(text, size):
    a, b = _run(text, True), _run(text, False)
    k = size / FM["upm"]
    return (max(a[1], b[1]) - min(a[0], b[0])) * k


def layout(lines, size, kind):
    R = RULES[kind]
    h1 = size * R["hRatio"]
    pad = h1 / 2 + R["sw"] / 2 + R["amp"] + R["margin"] * size
    w = max(measure(l, size) for l in lines) + 2 * pad
    h = h1 + size * R["lineGap"] * (len(lines) - 1)
    return {"size": size, "w": w, "h": h, "lines": lines, "shrunk": False, "wrapped": len(lines) > 1, "overflow": False}


def split_two(text, size):
    words = text.split(" ")
    if len(words) < 2:
        return None
    return min(([" ".join(words[:i]), " ".join(words[i:])] for i in range(1, len(words))),
               key=lambda p: max(measure(p[0], size), measure(p[1], size)))


def fit_pill(text, size, kind="pill", max_w=None):
    R = RULES[kind]
    limit = max_w or R["maxW"]
    step = max(1, size * 0.02)
    s = size
    while s >= size * R["shrinkFloor1"] - 1e-6:
        L = layout([text], s, kind)
        if L["w"] <= limit:
            return {**L, "shrunk": s < size}
        s -= step
    two = split_two(text, size)
    if two:
        s = size
        while s >= size * R["minScale"] - 1e-6:
            L = layout(two, s, kind)
            if L["w"] <= limit:
                return {**L, "shrunk": s < size}
            s -= step
    return {**layout(two or [text], size * R["minScale"], kind), "shrunk": True, "overflow": True}


# ---------------------------------------------------------------- extraction from shots
TAG = re.compile(r"<(PillS|Pill)\b(.*?)/>", re.S)


def attr(body, name):
    m = re.search(rf"\b{name}=(?:\"([^\"]*)\"|'([^']*)'|\{{\s*(?:\"([^\"]*)\"|'([^']*)'|(-?[\d.]+))\s*\}})", body)
    if not m:
        return None
    return next(g for g in m.groups() if g is not None)


def extract(video):
    out, dynamic = [], []
    for f in sorted((video / "shots").glob("*.tsx")):
        src = f.read_text(errors="ignore")
        for m in TAG.finditer(src):
            kind = "pillS" if m.group(1) == "PillS" else "pill"
            body = m.group(2)
            line = src.count("\n", 0, m.start()) + 1
            text = attr(body, "text")
            if text is None:
                dynamic.append(f"{f.name}:{line}")
                continue
            num = lambda n, d=None: float(attr(body, n)) if attr(body, n) is not None and re.fullmatch(r"-?[\d.]+", attr(body, n)) else d
            out.append({"where": f"{f.name}:{line}", "file": f.name, "kind": kind, "text": text,
                        "size": num("size", 60 if kind == "pill" else None), "x": num("x"), "y": num("y"),
                        "rot": num("rot", -2 if kind == "pill" else -3), "maxW": num("maxW")})
    return out, dynamic


# ---------------------------------------------------------------- spot render + pixel check
def render_labels(specs, png, home: Path):
    if not (home / "src" / "proof-index.tsx").exists():
        raise SystemExit(f"label spot render: {home / 'src' / 'proof-index.tsx'} is missing (use --no-render for the static check only)")
    png.parent.mkdir(parents=True, exist_ok=True)
    empty = png.parent / ".empty-public"
    pf = png.parent / "labels-props.json"
    props = {"labels": [{k: v for k, v in s.items() if k in ("text", "size", "kind", "rot", "maxW") and v is not None} for s in specs]}
    try:  # the scratch folder and the props file go on every path, a failed or interrupted render too
        empty.mkdir(exist_ok=True)
        pf.write_text(json.dumps(props))
        r = subprocess.run([str(home / "node_modules" / ".bin" / "remotion"), "still", "src/proof-index.tsx", "Labels", str(png), f"--props={pf}",
                            f"--public-dir={empty}", "--log=error", "--bundle-cache=false"], cwd=home, capture_output=True, text=True)
    except OSError as e:
        raise SystemExit(f"label spot render could not start: {e}") from e
    finally:
        shutil.rmtree(empty, ignore_errors=True)
        pf.unlink(missing_ok=True)
    if r.returncode != 0:
        raise SystemExit(f"label spot render failed:\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}")


def row_spans(specs):
    """Vertical span of every row in the Labels still (mirror of rows() in proof-index.tsx)."""
    y, spans = 70.0, []
    for s in specs:
        L = fit_pill(s["text"], s["size"], s.get("kind", "pill"), s.get("maxW"))
        extra = abs(math.sin(math.radians(s.get("rot") or 0))) * L["w"]
        spans.append((y, y + L["h"] + extra))
        y += L["h"] + extra + 70
    return spans


def pixel_check(png, specs):
    import numpy as np
    probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                                "stream=width,height", "-of", "json", str(png)]))["streams"][0]
    w, h = probe["width"], probe["height"]
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(png), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
    img = np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(int)
    white = (img.min(axis=2) >= 235)
    cream = (np.abs(img - np.array(CREAM)).max(axis=2) <= 10)
    # pill text has no outline of its own, so a letter that sits properly inside its pill
    # touches only the red fill. White next to the cream background = letters outside the
    # pill; white next to ink = letters running over the pill's outline.
    ink = (img.max(axis=2) <= 70)
    edge = cream | ink
    # letters must also keep CLEAR_X px of red to their sides and CLEAR_Y above and below,
    # or they read as crammed against the ends (the overflow bug is horizontal)
    near = edge.copy()
    for d in range(1, CLEAR_X + 1):  # separable rectangular dilation
        near |= np.roll(edge, d, 1) | np.roll(edge, -d, 1)
    rows_ = near.copy()
    for d in range(1, CLEAR_Y + 1):
        near |= np.roll(rows_, d, 0) | np.roll(rows_, -d, 0)
    bad = white & near
    ys, xs = np.nonzero(bad)
    hits = {}
    spans = row_spans(specs)
    for y in ys:
        for i, (a, b) in enumerate(spans):
            if a - 35 <= y <= b + 35:
                hits[i] = hits.get(i, 0) + 1
                break
    return hits, int(bad.sum())


# ---------------------------------------------------------------- main
def main(argv):
    fails, warns = [], []
    c = ctx(None if "--labels" in argv or not argv or argv[0].startswith("--") else argv[0])
    load(c)
    if "--labels" in argv:
        i = argv.index("--labels") + 1
        texts = []
        while i < len(argv) and not argv[i].startswith("--"):
            texts.append(argv[i])
            i += 1
        size = float(argv[argv.index("--size") + 1]) if "--size" in argv else 64
        max_w = float(argv[argv.index("--maxW") + 1]) if "--maxW" in argv else None
        png = Path(argv[argv.index("--png") + 1]).resolve()
        specs = [{"text": t, "size": size, "kind": "pill", "rot": -2, "maxW": max_w, "where": "cli", "file": "cli"} for t in texts]
        video, out = None, png.parent
    else:
        if not argv or argv[0].startswith("--"):
            raise SystemExit(__doc__)
        video = Path(argv[0]).resolve()
        out = Path(argv[argv.index("--out") + 1]).resolve() if "--out" in argv else video / "build/qa"
        specs, dynamic = extract(video)
        for d in dynamic:
            warns.append(f"{d}: label text is not a literal string, it cannot be checked statically (check it by eye)")
        png = out / "labels.png"

    F = dict(RULES["frame"])
    short = False
    if video is not None and (video / "script.json").exists():
        short = json.loads((video / "script.json").read_text()).get("format") == "short"
    if short:  # vertical Short: its captions sit elsewhere, so only the edge check applies
        sw, sh = (c.tokens().get("space") or {}).get("short") or [1080, 1920]
        F.update(w=sw, h=sh)
    for s in specs:
        if s["size"] is None:
            warns.append(f"{s['where']}: no literal size, skipped")
            continue
        L = fit_pill(s["text"], s["size"], s["kind"], s.get("maxW"))
        tag = f"{s['where']}: '{s['text']}' at {s['size']:g}px"
        if L["overflow"]:
            fails.append(f"{tag} cannot fit {s.get('maxW') or RULES[s['kind']]['maxW']:g}px even shrunk and on 2 lines: "
                         "shorten it or use Card")
        elif L["wrapped"]:
            warns.append(f"{tag} wrapped to 2 lines at {L['size']:.0f}px: check it still reads in one glance")
        elif L["shrunk"]:
            warns.append(f"{tag} shrunk to {L['size']:.0f}px to fit")
        if s.get("x") is not None:
            th = math.radians(s.get("rot") or 0)
            half_w = L["w"] / 2 * abs(math.cos(th)) + L["h"] / 2 * abs(math.sin(th))
            if s["x"] - half_w < F["edge"] or s["x"] + half_w > F["w"] - F["edge"]:
                warns.append(f"{tag} pill spans x {s['x'] - half_w:.0f} to {s['x'] + half_w:.0f}: past the {F['w']} px "
                             "frame edge (unless a parent group moves it; in a Short pass maxW={960})")
        if not short and s.get("y") is not None and s["kind"] == "pill" and s["file"] not in ("kit.tsx", "thumbnails.tsx", "cli"):
            th = math.radians(s.get("rot") or 0)
            half_h = L["h"] / 2 * abs(math.cos(th)) + L["w"] / 2 * abs(math.sin(th))
            if s["y"] + half_h > F["captionTop"]:
                warns.append(f"{tag} reaches y {s['y'] + half_h:.0f}, under the captions (keep it above {F['captionTop']})")
        s["_L"] = L

    print(f"labels: {len(specs)} checked statically")

    # unique labels for the spot render, so a video with 40 pills stays one small PNG
    seen, uniq = set(), []
    for s in specs:
        key = (s["text"], s["size"], s["kind"], s.get("maxW"))
        if s["size"] is not None and key not in seen:
            seen.add(key)
            uniq.append(s)
    if uniq and "--no-render" not in argv:
        preflight.need_ffmpeg("label spot render (--no-render for the static check only)")
        render_labels(uniq, png, c.home)
        hits, n = pixel_check(png, uniq)
        for i, c in sorted(hits.items()):
            fails.append(f"{uniq[i]['where']}: '{uniq[i]['text']}' has {c} letter pixels outside its pill or closer than {CLEAR_X}px (sideways) or {CLEAR_Y}px (above/below) to its outline in the spot render")
        if n and not hits:
            fails.append(f"{n} letter pixels outside a pill in the spot render (row unknown)")
        print(f"  spot render: {png} ({len(uniq)} labels), pixel check {'FAIL' if n else 'ok'}")

    for w in warns:
        print("WARN:", w)
    for f in fails:
        print("FAIL:", f)
    print("labels:", "FAIL" if fails else ("PASS with warnings" if warns else "PASS"))
    return fails, warns


if __name__ == "__main__":
    f, _ = main(sys.argv[1:])
    sys.exit(1 if f else 0)
