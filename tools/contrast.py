"""Contrast check: is every caption, label and character readable against what is actually behind it?

    python tools/contrast.py <video>               (or VIDEO_DIR, as the draw module's gate)
    python tools/contrast.py <video> --no-render   the token checks only
    python tools/contrast.py <video> --keep <dir>  keep the probe stills in <dir>
    python tools/contrast.py <video> --json        one JSON line with every measured ratio

Measured with the WCAG 2 contrast ratio, (L1 + 0.05) / (L2 + 0.05) of relative luminances:

  captions   the caption glyph colors (tokens captions.style fill and active) against the pixels right
             around the glyphs on rendered frames (the stroke, the caption box or the picture, whatever
             the viewer sees there): at least contrastText (4.5:1, WCAG 1.4.3)
  labels     every layer declared with role "information" (motion={{id, role, reason}}): its glyph
             pixels against the ring of pixels around it: at least contrastText
  characters every layer declared with role "actor" (the mascot): its outer edge (outline or fill)
             against the ring of pixels around it: at least contrastNonText (3:1, WCAG 1.4.11)
  colorblind the highlighted caption word against the rest, and the caption against its backing,
             under simulated protanopia and deuteranopia (Machado 2009, full severity): pairs under
             contrastColorblind (3:1) are reported
  tokens     static: caption fill and active against their backing (the box over the paper, else a
             stroke of 3 px or more, else the paper) and the line or skin against the paper

Probe stills (kit/draw/stills.mjs, one bundle): every beat at 85%, in three variants of the same frame
with the camera held (input prop stillCamera): "full", "fg" (portraitProbe "nocap": no captions, the
overlay kept) and, per declared layer,
"iso_<id>" (the layer alone, transparent around it). Settings: the draw module (contrastScale,
contrastText, contrastNonText, contrastColorblind). Exit 0 (the gate is "warn"), 1 only when the probe
stills cannot be rendered.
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

DEFAULTS = {"contrastScale": 0.5, "contrastText": 4.5, "contrastNonText": 3.0, "contrastColorblind": 3.0}
LEVEL = 24  # a probe pixel is caption when full and fg differ by more than this on any channel
GLYPH_DIST = 60  # a caption pixel is glyph colored when it is this close (RGB distance) to fill or active

# Machado, Oliveira, Fernandes (2009), severity 1.0, applied to linear RGB
CVD = {
    "protanopia": ((0.152286, 1.052583, -0.204868), (0.114503, 0.786281, 0.099216), (-0.003882, -0.048116, 1.051998)),
    "deuteranopia": ((0.367322, 0.860646, -0.227968), (0.280085, 0.672501, 0.047413), (-0.011820, 0.042940, 0.968881)),
}


# ------------------------------------------------------------------ color (pure, tested)
def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _lin(c: float) -> float:
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _unlin(v: float) -> float:
    v = min(1.0, max(0.0, v))
    return 255 * (12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)


def luminance(rgb) -> float:
    """WCAG relative luminance of an (r, g, b) 0..255 color or a hex string."""
    r, g, b = hex_rgb(rgb) if isinstance(rgb, str) else rgb
    return 0.2126 * _lin(r) + 0.7152 * _lin(g) + 0.0722 * _lin(b)


def ratio(a, b) -> float:
    """WCAG contrast ratio of two colors (hex or rgb), 1..21."""
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def simulate(rgb, kind: str) -> tuple[int, int, int]:
    """The color as seen with full protanopia or deuteranopia."""
    r, g, b = hex_rgb(rgb) if isinstance(rgb, str) else rgb
    lin = (_lin(r), _lin(g), _lin(b))
    m = CVD[kind]
    return tuple(round(_unlin(sum(m[i][j] * lin[j] for j in range(3)))) for i in range(3))  # type: ignore[return-value]


def over(top: str, bottom: str, alpha: float) -> tuple[int, int, int]:
    """`top` at `alpha` laid over `bottom` (both hex)."""
    t, b = hex_rgb(top), hex_rgb(bottom)
    return tuple(round(t[i] * alpha + b[i] * (1 - alpha)) for i in range(3))  # type: ignore[return-value]


# ------------------------------------------------------------------ tokens
def caption_look(tok: dict) -> dict:
    """The caption look as src/captions.ts captionLook resolves it."""
    s = (tok.get("captions") or {}).get("style") or {}
    p = tok.get("palette") or {}
    sw = s.get("strokeWidth")
    return {
        "fill": s.get("fill") or p.get("white", "#ffffff"),
        "active": s.get("active") or p.get("yellow", "#ffd23f"),
        "stroke": s.get("stroke") or p.get("ink", "#1d1b22"),
        "strokeWidth": sw if isinstance(sw, (int, float)) else (tok.get("line") or {}).get("captionStroke", 14),
        "box": s.get("box") if isinstance(s.get("box"), dict) else None,
        "activeCue": "underline" if (tok.get("captions") or {}).get("activeCue") == "underline" else "none",
    }


def caption_backing(tok: dict):
    """What a caption glyph sits on by the tokens alone: the box over the paper, a stroke of 3 px or
    more, else the paper. Returns (color, what)."""
    look = caption_look(tok)
    paper = (tok.get("palette") or {}).get("paper", "#ffffff")
    if look["box"]:
        b = look["box"]
        return over(b.get("fill", "#000000"), paper, float(b.get("opacity", 1))), "box"
    if look["strokeWidth"] >= 3:
        return hex_rgb(look["stroke"]), "stroke"
    return hex_rgb(paper), "paper"


def token_checks(tok: dict, text_min: float = 4.5, nontext_min: float = 3.0, cb_min: float = 3.0) -> list[dict]:
    """The static pairs: [{name, ratio, min, ok, hard}]. `hard` pairs fail the token test; the
    colorblind pairs are advisory."""
    look = caption_look(tok)
    p = tok.get("palette") or {}
    back, what = caption_backing(tok)
    out = []
    for k in ("fill", "active"):
        r = ratio(look[k], back)
        out.append({"name": f"caption {k} on its {what}", "ratio": r, "min": text_min, "ok": r >= text_min, "hard": True})
    paper = p.get("paper", "#ffffff")
    r = max(ratio(p.get("ink", "#000000"), paper), ratio(p.get("skin", "#ffffff"), paper))
    out.append({"name": "line or skin on the paper", "ratio": r, "min": nontext_min, "ok": r >= nontext_min, "hard": True})
    for kind in CVD:
        r = ratio(simulate(look["active"], kind), simulate(look["fill"], kind))
        # with a non-hue cue (captions.activeCue) the spoken word does not rely on color (WCAG 1.4.1)
        cue = look.get("activeCue", "none") != "none"
        name = f"highlighted word vs the rest ({kind})" + (f", plus the {look['activeCue']} cue" if cue else "")
        out.append({"name": name, "ratio": r, "min": cb_min, "ok": cue or r >= cb_min, "hard": False})
        r = ratio(simulate(look["active"], kind), simulate(back, kind))
        out.append({"name": f"highlighted word on its {what} ({kind})", "ratio": r, "min": text_min, "ok": r >= text_min, "hard": False})
    return out


# ------------------------------------------------------------------ pixels
def lum_array(img):
    """Relative luminance per pixel of an H x W x 3 uint8 array."""
    import numpy as np

    c = img[..., :3].astype(np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return c @ np.array([0.2126, 0.7152, 0.0722])


def dilate(mask, r: int = 1):
    """The mask grown by r pixels in every direction (a square brush)."""
    out = mask.copy()
    h, w = mask.shape
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] |= mask[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
    return out


def ring(mask, r0: int, r1: int):
    """Pixels between r0 and r1 away from the mask."""
    return dilate(mask, r1) & ~dilate(mask, r0)


def caption_ratio(full, fg, color: str, region=None):
    """Contrast of one caption color against the pixels right around its glyphs, or None when no glyph
    of that color is on screen. full/fg: the frame with and without captions (H x W x 3 uint8)."""
    import numpy as np

    diff = (np.abs(full.astype(np.int16) - fg.astype(np.int16)) > LEVEL).any(axis=2)
    if region is not None:
        x0, y0, x1, y1 = region
        keep = np.zeros_like(diff)
        keep[y0:y1, x0:x1] = True
        diff &= keep
    c = np.array(hex_rgb(color), dtype=np.int16)
    # a glyph may match the picture behind it (white on a white sky inside a dark box): it still counts
    # when it lies within the drawn caption (its stroke or box differ from the frame without captions)
    glyph = dilate(diff, 3) & (np.abs(full[..., :3].astype(np.int16) - c).sum(axis=2) < GLYPH_DIST)
    if region is not None:
        glyph &= keep
    if glyph.sum() < 12:
        return None
    around = ring(glyph, 1, 3) & ~glyph
    if around.sum() < 12:
        return None
    lb = float(np.median(lum_array(full)[around]))
    lg = luminance(hex_rgb(color))
    return (max(lg, lb) + 0.05) / (min(lg, lb) + 0.05)


def layer_ratio(iso_rgba, full, text: bool, r0: int = 3, r1: int = 7):
    """Contrast of a declared layer against what surrounds it on the full frame. iso_rgba: the layer
    alone (H x W x 4). Non-text: the layer's outer edge (its outline or its fill) against the ring
    around it, medians. Text: the 80th percentile of the glyph pixels' contrast against the ring."""
    import numpy as np

    alpha = iso_rgba[..., 3] > 160
    if alpha.sum() < 20:
        return None
    around = ring(alpha, r0, r1)
    # the ring must not fall on the layer itself where boil or bob moved it between the probes
    if around.sum() < 20:
        return None
    lb = float(np.median(lum_array(full)[around]))
    li = lum_array(iso_rgba)
    if text:
        lg = li[alpha]
        ys, xs = np.nonzero(alpha)
        cover = alpha.sum() / max(1, (ys.max() - ys.min() + 1) * (xs.max() - xs.min() + 1))
        # a tag or plate fills its box; bare lettering covers a small share of it
        backed = backing_split(lg) if cover >= 0.5 else None
        if backed is not None:
            # a label on its own tag or plate: its glyphs against that backing
            lglyph, lback = backed
            return (max(lglyph, lback) + 0.05) / (min(lglyph, lback) + 0.05)
        rs = (np.maximum(lg, lb) + 0.05) / (np.minimum(lg, lb) + 0.05)
        return float(np.percentile(rs, 80))
    edge = alpha & ~_erode(alpha, 2)
    le = float(np.median(li[edge]))
    return (max(le, lb) + 0.05) / (min(le, lb) + 0.05)


def backing_split(lum, share: float = 0.6):
    """(glyph, backing) median luminances when one tone covers at least `share` of a label's pixels
    (the label carries its own tag or plate), else None. Split by Otsu's threshold."""
    import numpy as np

    v = np.sort(np.asarray(lum, dtype=np.float64).ravel())
    if v.size < 40 or v[-1] - v[0] < 0.02:
        return None
    hist, edges = np.histogram(v, bins=64)
    w = np.cumsum(hist)
    m = np.cumsum(hist * (edges[:-1] + edges[1:]) / 2)
    total, mt = w[-1], m[-1]
    w1 = total - w
    with np.errstate(divide="ignore", invalid="ignore"):
        between = (mt * w / total - m) ** 2 / (w * w1)
    k = int(np.nanargmax(np.where((w > 0) & (w1 > 0), between, np.nan)))
    t = edges[k + 1]
    lo, hi = v[v <= t], v[v > t]
    big, small = (lo, hi) if lo.size >= hi.size else (hi, lo)
    if big.size < share * v.size or small.size < 0.03 * v.size:
        return None
    return float(np.median(small)), float(np.median(big))


def _erode(mask, r: int):
    return ~dilate(~mask, r)


# ------------------------------------------------------------------ probes
MOTION = re.compile(r"motion=\{\{([^}]*)\}\}")
KV = re.compile(r"(\w+)\s*:\s*(?:'([^']*)'|\"([^\"]*)\")")


def declared(sources: str) -> list[tuple[str, str]]:
    """(id, role) of every layer declared with motion={{...}} whose role is actor or information."""
    out = []
    for m in MOTION.finditer(sources):
        d = {k: a or b for k, a, b in KV.findall(m.group(1))}
        if d.get("id") and d.get("role") in ("actor", "information") and re.match(r"^[A-Za-z0-9_-]+$", d["id"]):
            if (d["id"], d["role"]) not in out:
                out.append((d["id"], d["role"]))
    return out


def shot_sources(video: Path) -> str:
    """The video's shot files, and the files they import by a relative path (one level)."""
    texts = []
    shots = video / "shots"
    for p in sorted(shots.rglob("*.ts*")) if shots.exists() else []:
        t = p.read_text(errors="ignore")
        texts.append(t)
        for rel in re.findall(r"from\s+'(\.[^']+)'", t):
            for ext in ("", ".tsx", ".ts"):
                q = (p.parent / (rel + ext)).resolve()
                if q.is_file():
                    texts.append(q.read_text(errors="ignore"))
                    break
    return "\n".join(texts)


def probe_frames(timeline: dict) -> list[int]:
    fps = timeline["fps"]
    last = max(0, round(timeline["total"] * fps) - 1)
    return sorted({min(last, round((b["start"] + b["dur"] * 0.85) * fps)) for sc in timeline.get("scenes", []) for b in sc.get("beats", [])})


def caption_region(tok: dict, short: bool, k: float) -> tuple[int, int, int, int]:
    """Where captions are drawn, in probe pixels."""
    if short:
        sh = tok.get("short") or {}
        z = (sh.get("zones") or {}).get("captions")
        if isinstance(z, list) and len(z) == 4:
            box = z
        else:
            b = (tok.get("space") or {}).get("shortBand") or {"top": 1280, "bottom": 1480, "left": 140, "right": 140}
            box = [b["left"], b["top"], 1080 - b["right"], b["bottom"]]
        x0, y0, x1, y1 = box
        return int(x0 * k) - 20, int(y0 * k) - 20, int(x1 * k) + 20, int(y1 * k) + 20
    W, H = (tok.get("space") or {}).get("frame") or [1920, 1080]
    return 0, int((H - 260) * k), int(W * k), int(H * k)


def render_probes(c, frames: list[int], layers: list[tuple[str, str]], scale: float, out: Path) -> dict:
    # "nocap": the frame without its captions but with the theme's overlay (fg drops both)
    variants = {"full": {"stillCamera": True}, "fg": {"portraitProbe": "nocap", "stillCamera": True}}
    for lid, _ in layers:
        variants[f"iso_{lid}"] = {"isolate": lid}
    cmd = ["node", str(c.home / "kit" / "draw" / "stills.mjs"), "--video", str(c.video), "--out", str(out),
           "--frames", ",".join(map(str, frames)), "--scale", str(scale), "--theme", str(c.theme_dir), "--variants", json.dumps(variants)]
    r = subprocess.run(cmd, capture_output=True, text=True, cwd=c.home)
    if r.returncode != 0:
        raise RuntimeError(f"stills failed: {(r.stderr or r.stdout).strip()[-800:]}")
    from PIL import Image
    import numpy as np

    px = {}
    for v in variants:
        for f in frames:
            im = Image.open(out / f"{v}-{f}.png")
            px[(v, f)] = np.asarray(im.convert("RGBA" if v.startswith("iso_") else "RGB"))
    return px


def measure(c, tok: dict, frames: list[int], layers: list[tuple[str, str]], px: dict, k: float) -> dict:
    short = c.script().get("format") == "short"
    look = caption_look(tok)
    region = caption_region(tok, short, k)
    res: dict = {"captions": {}, "layers": {}, "colorblind": {}}
    for key in ("fill", "active"):
        vals = [caption_ratio(px[("full", f)], px[("fg", f)], look[key], region) for f in frames]
        vals = [v for v in vals if v is not None]
        if vals:
            res["captions"][key] = min(vals)
    for kind in CVD:
        vals = []
        for f in frames:
            full = px[("full", f)]
            sim = _simulate_img(full, kind)
            col = "#%02x%02x%02x" % simulate(look["active"], kind)
            ref = px[("fg", f)]
            v = caption_ratio(sim, _simulate_img(ref, kind), col, region)
            if v is not None:
                vals.append(v)
        if vals:
            res["colorblind"][kind] = min(vals)
    for lid, role in layers:
        vals = [layer_ratio(px[(f"iso_{lid}", f)], px[("full", f)], role == "information") for f in frames]
        vals = [v for v in vals if v is not None]
        if vals:
            res["layers"][lid] = {"role": role, "ratio": min(vals)}
    return res


def _simulate_img(img, kind: str):
    import numpy as np

    c = img[..., :3].astype(np.float64) / 255
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    s = np.clip(lin @ np.array(CVD[kind]).T, 0, 1)
    srgb = np.where(s <= 0.0031308, 12.92 * s, 1.055 * s ** (1 / 2.4) - 0.055)
    return np.round(srgb * 255).astype(np.uint8)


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
    c = ctx(args[0] if args else None)
    if c.video is None:
        print("FAIL contrast: no video (give a video folder or set VIDEO_DIR)")
        return 1
    tok = c.tokens()
    st = lambda key: float(c.setting("draw", key, DEFAULTS[key]))  # noqa: E731
    tmin, nmin, cbmin = st("contrastText"), st("contrastNonText"), st("contrastColorblind")
    lines: list[str] = []
    report: dict = {"tokens": token_checks(tok, tmin, nmin, cbmin)}
    for t in report["tokens"]:
        lines.append(f"{'PASS' if t['ok'] else 'WARN'} contrast tokens: {t['name']} {t['ratio']:.2f}:1 (min {t['min']}:1)")
    tl_file = c.video / "timeline.json"
    if "--no-render" not in argv and tl_file.exists():
        timeline = json.loads(tl_file.read_text())
        frames = probe_frames(timeline)
        layers = declared(shot_sources(c.video))
        k = st("contrastScale")
        try:
            if keep:
                keep.mkdir(parents=True, exist_ok=True)
                px = render_probes(c, frames, layers, k, keep)
            else:
                with tempfile.TemporaryDirectory(prefix="inkframe-contrast-") as tmp:
                    px = render_probes(c, frames, layers, k, Path(tmp))
        except (RuntimeError, OSError) as e:
            print(f"FAIL contrast: {e}")
            return 1
        m = measure(c, tok, frames, layers, px, k)
        report["rendered"] = m
        for key, v in m["captions"].items():
            lines.append(f"{'PASS' if v >= tmin else 'WARN'} contrast captions: {key} glyphs {v:.2f}:1 against what is around them (min {tmin}:1)")
        for kind, v in m["colorblind"].items():
            lines.append(f"{'PASS' if v >= tmin else 'WARN'} contrast colorblind: highlighted caption word {v:.2f}:1 under {kind} (min {tmin}:1)")
        for lid, d in m["layers"].items():
            need = tmin if d["role"] == "information" else nmin
            what = "label" if d["role"] == "information" else "character"
            lines.append(f"{'PASS' if d['ratio'] >= need else 'WARN'} contrast {what} {lid}: {d['ratio']:.2f}:1 against its surroundings (min {need}:1)")
    if "--json" in argv:
        print(json.dumps(report, default=float))
        return 0
    for ln in lines:
        print(ln)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
