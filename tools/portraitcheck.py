"""Portrait check: is a Short laid out for the tall frame (not a crop of 16:9)?

    python tools/portraitcheck.py <video>               (or VIDEO_DIR, as the draw module's gate)
    python tools/portraitcheck.py <video> --no-render   the static checks only
    python tools/portraitcheck.py <video> --keep <dir>  keep the probe stills in <dir>
    python tools/portraitcheck.py <video> --verbose     print the measured shares too

A long video passes untouched. For a Short (script.json "format": "short") it renders small probe
stills of frame 0 and of every beat at its first frame, 30% and 80% (kit/draw/stills.mjs, one bundle) in three
variants: the full frame, "fg" (input prop portraitProbe "fg": everything but the captions) and "bg"
(only the backgrounds). fg minus bg is what the Short puts in front of its background (the focal
layers), full minus fg is the captions. Reports, one WARN line each:

  outside      focal layers reach outside the content zone (the safe area above the caption band)
  focal-small  frame 0 shows its subject on less than firstFrameShare of the safe area
  subject-small the largest single drawing (a character, a prop: the largest connected focal shape)
               is shorter than subjectMinH of the frame height
  empty-band   a run of rows of the safe area longer than emptyMax of its height holds neither focal
               layers nor captions (the tall frame left unused; not checked on a beat's first frame)
  caption-small the caption capitals are under captionCapMin px at a 1080 px wide frame (static, from
               the caption size and the caption font's metrics)
  empty        a sampled frame shows nothing in front of the background
  captions     captions drawn outside the caption band or the safe area
  still        a beat whose focal layers neither enter, leave nor move between its first frame and
               80% (no visible action; line boil is ignored)
  text-small   a Title, Tag or Note whose size is under minTextPx at phone width (static)

The safe area comes from tokens short.safeFrac (left, right, top, bottom shares of the frame), the
content and caption zones from short.zones. Settings: the draw module (phoneWidthPx, minTextPx,
firstFrameShare, portraitScale, actionMin). Exit 0 (the gate is "warn" while the rules are
calibrated), 1 only when the probe stills cannot be rendered.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _ctx import ctx  # noqa: E402

DEFAULTS = {"phoneWidthPx": 360, "minTextPx": 9, "firstFrameShare": 0.35, "portraitScale": 0.25, "actionMin": 0.03,
            "subjectMinH": 0.28, "emptyMax": 0.2, "captionCapMin": 60}
SAFE_FRAC = {"left": 0.06, "right": 0.12, "top": 0.08, "bottom": 0.18}
# a probe pixel belongs to a layer when any channel differs by more than this (boil and antialiasing stay under it)
LEVEL = 24
# share of a layer's pixels allowed outside its zone (antialiasing, a hand that swings past the edge)
SPILL = 0.02
TEXT_TAGS = ("Title", "Tag", "Note")


# ------------------------------------------------------------------ geometry (pure, tested)
def safe_box(w: int, h: int, frac: dict | None = None) -> tuple[int, int, int, int]:
    """The safe area (x0, y0, x1, y1) of a w x h frame: the frame minus the platform UI margins."""
    f = {**SAFE_FRAC, **(frac or {})}
    return (round(w * f["left"]), round(h * f["top"]), round(w * (1 - f["right"])), round(h * (1 - f["bottom"])))


def layer_mask(a, b, level: int = LEVEL):
    """Pixels where two probe stills (H x W x 3 arrays) differ: the layer one has and the other lacks."""
    import numpy as np

    return (np.abs(a.astype(np.int16) - b.astype(np.int16)) > level).any(axis=2)


def bbox(mask, k: float = 1.0):
    """Bounding box (x0, y0, x1, y1) of a mask in frame pixels (k: probe scale), or None when empty."""
    import numpy as np

    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return None
    return (xs.min() / k, ys.min() / k, (xs.max() + 1) / k, (ys.max() + 1) / k)


def share_outside(mask, box, k: float = 1.0) -> float:
    """Share of the mask's pixels outside box (frame pixels)."""
    import numpy as np

    n = int(mask.sum())
    if n == 0:
        return 0.0
    x0, y0, x1, y1 = (int(round(v * k)) for v in box)
    inside = int(mask[max(0, y0):max(0, y1), max(0, x0):max(0, x1)].sum())
    return (n - inside) / n


def share_of_box(b, box) -> float:
    """Share of box's area covered by the box b (both x0, y0, x1, y1)."""
    w = max(0.0, min(b[2], box[2]) - max(b[0], box[0]))
    h = max(0.0, min(b[3], box[3]) - max(b[1], box[1]))
    return (w * h) / ((box[2] - box[0]) * (box[3] - box[1]))


def dilate(mask, r: int = 1):
    """The mask grown by r pixels in every direction (a square brush)."""
    import numpy as np

    out = mask.copy()
    h, w = mask.shape
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] |= mask[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
    return out


def moved_share(ma, mb, region, k: float = 1.0, r: int = 1) -> float:
    """Share of region (frame pixels) where the focal layers appeared or left between two probes:
    pixels of one mask farther than r probe pixels from the other. Line boil and antialiasing move a
    stroke by a pixel or less, so they cancel; an entrance, an exit or a move does not."""
    x0, y0, x1, y1 = (int(round(v * k)) for v in region)
    a, b = ma[y0:y1, x0:x1], mb[y0:y1, x0:x1]
    if a.size == 0:
        return 0.0
    m = (a & ~dilate(b, r)) | (b & ~dilate(a, r))
    return float(m.mean())


def largest_shape_height(mask, k: float = 1.0) -> float:
    """Height (frame pixels) of the tallest connected shape of a mask (8-connected, after a 1 px
    dilation that closes the gaps of a rough outline)."""
    import numpy as np

    m = dilate(mask, 1)
    seen = np.zeros_like(m, dtype=bool)
    h, w = m.shape
    best = 0
    for y0, x0 in zip(*np.nonzero(m)):
        if seen[y0, x0]:
            continue
        stack = [(y0, x0)]
        seen[y0, x0] = True
        lo = hi = y0
        while stack:
            y, x = stack.pop()
            lo, hi = min(lo, y), max(hi, y)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
        best = max(best, hi - lo + 1)
    return best / k


def longest_empty_run(rows_used, y0: float, y1: float, k: float = 1.0) -> float:
    """Longest run (frame pixels) of unused rows between y0 and y1; rows_used is a bool per probe row."""
    a, b = int(round(y0 * k)), int(round(y1 * k))
    best = run = 0
    for used in rows_used[a:b]:
        run = 0 if used else run + 1
        best = max(best, run)
    return best / k


def caption_band(tok: dict) -> tuple[tuple[float, float, float, float], float]:
    """The caption box (x0, y0, x1, y1) of a Short and its font size, as src/captions.ts shortCaptionBand."""
    W = ((tok.get("space") or {}).get("short") or [1080, 1920])[0]
    sh = tok.get("short") or {}
    z = (sh.get("zones") or {}).get("captions")
    if sh.get("backgrounds") != "cover" and isinstance(z, list) and len(z) == 4:
        return tuple(z), sh.get("captionSize") or (tok.get("type") or {}).get("captionShort", 74)
    b = (tok.get("space") or {}).get("shortBand") or {"top": 1280, "bottom": 1480, "left": 140, "right": 140}
    return (b["left"], b["top"], W - b["right"], b["bottom"]), (tok.get("type") or {}).get("captionShort", 74)


def caption_cap_px(tok: dict, metrics: dict, size: float) -> float:
    """Capital height of the captions in frame pixels: size x capHeight / upm of the caption font."""
    style = ((tok.get("captions") or {}).get("style") or {})
    font = (tok.get("type") or {}).get("marker" if style.get("font") == "marker" else "hand", "PatrickHand")
    f = metrics.get(font) or {}
    return size * (f.get("capHeight", 680) / f.get("upm", 1000))


# ------------------------------------------------------------------ static: text size at phone width
def small_texts(sources: dict[str, str], frame_w: int, phone_w: int, min_px: float) -> list[str]:
    """Title / Tag / Note with a literal size= under min_px once the frame is shown phone_w px wide."""
    out = []
    pat = re.compile(r"<(" + "|".join(TEXT_TAGS) + r")\b([^>]*?)\bsize=\{(\d+(?:\.\d+)?)\}")
    for name, src in sources.items():
        for m in pat.finditer(src):
            px = float(m.group(3)) * phone_w / frame_w
            if px < min_px:
                line = src.count("\n", 0, m.start()) + 1
                out.append(f"{name}:{line} <{m.group(1)} size={m.group(3)}> is {px:.1f} px at {phone_w} px phone width (min {min_px:g})")
    return out


# ------------------------------------------------------------------ probes
def probe_frames(timeline: dict) -> tuple[list[int], list[tuple[str, int, int]]]:
    """Frame 0 plus every beat at its first frame, 30% and 80%; and the (label, first, 80%) of every
    beat (the action check compares those two: entrances start at the beat's first frames)."""
    fps = timeline["fps"]
    last = max(0, round(timeline["total"] * fps) - 1)
    frames, beats = [0], []
    for sc in timeline.get("scenes", []):
        for i, b in enumerate(sc.get("beats", [])):
            f0 = min(last, round(b["start"] * fps) + 1)
            f3 = min(last, round((b["start"] + b["dur"] * 0.3) * fps))
            f8 = min(last, round((b["start"] + b["dur"] * 0.8) * fps))
            beats.append((f"{sc['id']} beat {i}", f0, f8))
            frames += [f0, f3, f8]
    return sorted(set(frames)), beats


def render_probes(c, frames: list[int], scale: float, out: Path) -> dict:
    variants = {"full": {}, "fg": {"portraitProbe": "fg"}, "bg": {"portraitProbe": "bg"}}
    cmd = ["node", str(c.home / "kit" / "draw" / "stills.mjs"), "--video", str(c.video), "--out", str(out),
           "--frames", ",".join(map(str, frames)), "--scale", str(scale), "--theme", str(c.theme_dir), "--variants", json.dumps(variants)]
    r = subprocess.run(cmd, capture_output=True, text=True, cwd=c.home)
    if r.returncode != 0:
        raise RuntimeError(f"stills failed: {(r.stderr or r.stdout).strip()[-800:]}")
    from PIL import Image
    import numpy as np

    return {(v, f): np.asarray(Image.open(out / f"{v}-{f}.png").convert("RGB")) for v in variants for f in frames}


def main(argv: list[str]) -> int:
    args, keep = [], None
    i = 0
    while i < len(argv):
        if argv[i] == "--keep":
            keep = Path(argv[i + 1]).resolve()
            i += 2
            continue
        if not argv[i].startswith("--"):
            args.append(argv[i])
        i += 1
    verbose = "--verbose" in argv
    c = ctx(args[0] if args else None)
    if c.video is None:
        print("FAIL portrait: no video (give a video folder or set VIDEO_DIR)")
        return 1
    if c.script().get("format") != "short":
        print(f"PASS portrait: {c.video.name} is not a Short")
        return 0
    tok = c.tokens()
    st = lambda k: c.setting("draw", k, DEFAULTS[k])  # noqa: E731
    W, H = (tok.get("space") or {}).get("short") or [1080, 1920]
    short = tok.get("short") or {}
    zones = short.get("zones") or {}
    safe = safe_box(W, H, short.get("safeFrac"))
    content = tuple(zones.get("content") or (safe[0], safe[1], safe[2], (tok.get("space") or {}).get("shortContentBottom", 1250)))
    captions, cap_size = caption_band(tok)
    warns: list[str] = []
    metrics_file = c.theme_dir / "fonts" / "metrics.json"
    if not metrics_file.exists():
        metrics_file = c.home / "themes" / "default" / "fonts" / "metrics.json"
    metrics = json.loads(metrics_file.read_text()) if metrics_file.exists() else {}
    cap = caption_cap_px(tok, metrics, cap_size) * 1080 / W
    if cap < st("captionCapMin"):
        warns.append(f"caption-small: caption capitals are {cap:.0f} px at a 1080 px frame (size {cap_size}; min {st('captionCapMin')} px): too small on a phone")

    shots = c.video / "shots"
    sources = {str(p.relative_to(c.video)): p.read_text() for p in sorted(shots.rglob("*.tsx"))} if shots.exists() else {}
    for s in small_texts(sources, W, st("phoneWidthPx"), st("minTextPx")):
        warns.append(f"text-small: {s}")
    if short.get("backgrounds") == "cover":
        print("PASS portrait: short.backgrounds is \"cover\" (the 16:9 backgrounds cropped; compat)")

    tl_file = c.video / "timeline.json"
    rendered = ""
    if "--no-render" not in argv and tl_file.exists():
        timeline = json.loads(tl_file.read_text())
        frames, beats = probe_frames(timeline)
        k = float(st("portraitScale"))
        try:
            if keep:
                keep.mkdir(parents=True, exist_ok=True)
                px = render_probes(c, frames, k, keep)
            else:
                with tempfile.TemporaryDirectory(prefix="inkframe-portrait-") as tmp:
                    px = render_probes(c, frames, k, Path(tmp))
        except (RuntimeError, OSError) as e:
            print(f"FAIL portrait: {e}")
            return 1
        fps = timeline["fps"]
        starts = {f0 for _, f0, _ in beats if f0 > 1}
        for f in frames:
            at = f"{f / fps:.2f}s"
            focal = layer_mask(px[("fg", f)], px[("bg", f)])
            fb = bbox(focal, k)
            if fb is None:
                warns.append(f"empty: {at} shows nothing in front of the background")
                continue
            out = share_outside(focal, content, k)
            if out > SPILL:
                warns.append(f"outside: {at} {out:.0%} of the focal layers lie outside the content zone {list(content)} (box {[round(v) for v in fb]})")
            if f == 0:
                share = share_of_box(fb, safe)
                if verbose:
                    print(f"  frame 0: subject box {[round(v) for v in fb]}, {share:.0%} of the safe area")
                if share < st("firstFrameShare"):
                    warns.append(f"focal-small: frame 0 shows its subject on {share:.0%} of the safe area (min {st('firstFrameShare'):.0%})")
            sh_h = largest_shape_height(focal, k)
            if verbose:
                print(f"  {at}: tallest shape {sh_h:.0f} px ({sh_h / H:.0%} of the frame height)")
            if sh_h < st("subjectMinH") * H:
                warns.append(f"subject-small: {at} the tallest drawing is {sh_h:.0f} px, {sh_h / H:.0%} of the frame height (min {st('subjectMinH'):.0%})")
            cap = layer_mask(px[("full", f)], px[("fg", f)])
            x0, x1 = int(round(safe[0] * k)), int(round(safe[2] * k))
            rows = (focal[:, x0:x1] | cap[:, x0:x1]).any(axis=1)
            gap = longest_empty_run(rows, safe[1], safe[3], k)
            # a beat's first frame is skipped: its entrances are still on their way in
            if f not in starts and gap > st("emptyMax") * (safe[3] - safe[1]):
                warns.append(f"empty-band: {at} {gap:.0f} px ({gap / (safe[3] - safe[1]):.0%} of the safe height) of the safe area hold nothing (max {st('emptyMax'):.0%})")
            if cap.any():
                cb = [round(v) for v in bbox(cap, k)]
                if share_outside(cap, captions, k) > SPILL or share_outside(cap, safe, k) > SPILL:
                    warns.append(f"captions: {at} captions at {cb}, outside the caption band {list(captions)} or the safe area {list(safe)}")
        for label, f0, f8 in beats:
            if f0 >= f8:
                continue
            ch = moved_share(layer_mask(px[("fg", f0)], px[("bg", f0)]), layer_mask(px[("fg", f8)], px[("bg", f8)]), content, k)
            if verbose:
                print(f"  action {label}: {ch:.2%} of the content zone between {f0 / fps:.2f}s and {f8 / fps:.2f}s")
            if ch < st("actionMin"):
                warns.append(f"still: {label} ({f0 / fps:.2f}s to {f8 / fps:.2f}s) moves {ch:.2%} of the content zone (min {st('actionMin'):.2%}): no visible action")
        rendered = f", {len(frames)} frames probed"
        if keep:
            rendered += f" (stills in {keep})"
    for w in warns:
        print(f"WARN portrait {w}")
    print(f"PASS portrait: safe {list(safe)}, content {list(content)}, captions {list(captions)}{rendered}, {len(warns)} warning(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
