"""Thumbnail check at phone size: three different concepts, one big subject, the mascot with a
strong emotion, few words.

Usage (or through the CLI: inkframe thumbcheck <video> [--out DIR]):
  python tools/thumbcheck.py <video> [--out DIR]
      needs the three stills (setting thumbnail.files, default thumbnail.png, thumbnail-alt1.png,
      thumbnail-alt2.png) and their source (thumbnail.source, default shots/thumbnails.tsx, exporting
      Thumb1..3). Writes the phone-size previews, the larger previews and a row of the three into
      DIR (default <video>/build/qa/thumbs): LOOK AT THEM.
  python tools/thumbcheck.py --gate
      the gates `thumbnail.phone-size` (qa stage, a warning) and `thumbnail.check` (publish stage)

Checks (every number is a setting of the `thumbnail` module, kit/thumbnail/README.md):
  words      the words of the text tags (textTags) of each Thumb: at most maxWords; a pill of at most
             pillMaxWords; plain characters only (plainChars), so no glyph renders broken
  text size  the smallest big text: at least bigMin on the full canvas; FAIL under bigFail
  mascot     each thumbnail draws the mascot (the tags of tokens.mascot.tags) with an expression from
             strongExpressions (mildExpressions pass with a WARN); its bounding box covers at least
             mascotAreaMin of the frame (target mascotAreaTarget), placed directly in the frame (not
             inside a transformed group) so its size can be measured
  title      no thumbnail word repeats a content word of the first three titles of the upload kit
             (the thumbnail adds to the title, never repeats it)
  contrast   luminance spread (5th to 95th percentile) at phone size and at the larger preview size
             at least contrastMin, standard deviation at least stdMin
  clutter    share of strong edges at phone size under edgeMax (a busy thumbnail turns to noise)
  different  mean color difference between any two of the three at least diffMin: three concepts,
             not three variations of one layout
  concepts   the "Thumbnail concepts" table of the upload kit: three rows, three different concepts,
             an emotion each, few words, a line on what it says that the title does not
Optional, off by default (a channel's own packaging system): signatureTags (a component every
thumbnail must draw), requireNumber (a number or a timer prop), warmMin / coolMax (the share of warm
saturated and of cool pixels in the outer ring of the preview).
Needs ffmpeg and numpy for the pixel checks.
"""
from __future__ import annotations

import itertools
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

SMALLW = {"a", "an", "and", "or", "of", "the", "to", "in", "on", "at", "for", "by", "but", "is", "it", "we", "do", "does",
          "you", "your", "what", "why", "how", "when", "with", "are", "can", "this", "that", "not", "its", "it's"}


def settings(c) -> dict:
    """The thumbnail settings plus what the theme tokens say about the mascot."""
    m = dict(c.module("thumbnail"))
    tok = c.tokens() or {}
    ch = tok.get("character") or {}
    box = m.get("mascotBox") or {}
    hair = float(box.get("hairAbove", 30))
    head_r = float(ch.get("headRadius", 96))
    m["_tags"] = list(dict.fromkeys(((tok.get("mascot") or {}).get("tags") or ["Mascot", "LiveMascot"]) + ["Character"]))
    m["_box"] = {"halfWidth": float(box.get("halfWidth", 110)), "top": float(box.get("top") or (-float(ch.get("headCenterY", -300)) + head_r + hair)),
                 "headRadius": float(box.get("headRadius") or (head_r + hair))}
    return m


def tag_re(tags: list[str]) -> str:
    return "(?:" + "|".join(re.escape(t) for t in tags) + ")"


def thumb_blocks(tsx: str) -> dict[str, str]:
    out = {}
    for b in re.split(r"(?=export const Thumb\d)", tsx):
        m = re.match(r"export const (Thumb\d)", b)
        if m:
            out[m.group(1)] = b
    return out


def texts_of(block: str, tags: list[str]) -> list[str]:
    return re.findall(rf"<{tag_re(tags)}\b[^>]*?\btext=\"([^\"]*)\"", block) if tags else []


def kit_titles(kit_md: str) -> list[str]:
    """The first 3 options of the Titles section of the upload kit (the test set)."""
    return [t for t, _ in kitlib.kit_titles(kit_md)][:3]


def words(t: str) -> set:
    return {w for w in re.findall(r"[a-z0-9']+", t.lower()) if w not in SMALLW and len(w) > 2}


def same_word(a: str, b: str) -> bool:
    return a == b or ((a.startswith(b) or b.startswith(a)) and abs(len(a) - len(b)) <= 3 and min(len(a), len(b)) >= 4)


def mascot_area(block: str, tags: list[str], box: dict, canvas=(1920, 1080)) -> tuple[float | None, str]:
    """Largest share of the canvas covered by a mascot tag's bounding box, or (None, reason)."""
    best, why = None, "no mascot tag"
    for m in re.finditer(rf"<{tag_re(tags)}\b([^>]*?)/?>", block):
        before = block[: m.start()]
        depth = len(re.findall(r"<g\b[^>]*[^/]>", before)) - len(re.findall(r"</g>", before))
        if depth > 0:
            why = "the mascot is inside a <g> group: place it directly in the frame so its size can be measured"
            continue
        a = m.group(1)

        def num(k, d=None):
            hit = re.search(rf"\b{k}=\{{(-?[\d.]+)\}}", a)
            return float(hit.group(1)) if hit else d
        x, y, sc = num("x"), num("y"), num("s", 1.0)
        if x is None or y is None:
            why = "the mascot needs literal x={..} and y={..} for the area check"
            continue
        if re.search(r"\bheadOnly\b", a):
            r = box["headRadius"] * sc
            x0, x1, y0, y1 = x - r, x + r, y - r, y + r
        else:
            x0, x1, y0, y1 = x - box["halfWidth"] * sc, x + box["halfWidth"] * sc, y - box["top"] * sc, y
        w = max(0.0, min(canvas[0], x1) - max(0, x0))
        h = max(0.0, min(canvas[1], y1) - max(0, y0))
        area = w * h / (canvas[0] * canvas[1])
        best = area if best is None else max(best, area)
    return best, why


def code_checks(tsx: str, titles: list[str], m: dict) -> tuple[list[str], list[str]]:
    """(fails, warns) from the thumbnail source alone."""
    fails, warns = [], []
    blocks = thumb_blocks(tsx)
    files = m.get("files") or []
    text_tags, pill_tags = m.get("textTags") or [], m.get("pillTags") or []
    big_tags = [t for t in text_tags if t not in pill_tags]
    plain = re.compile(m["plainChars"]) if m.get("plainChars") else None
    strong, mild = set(m.get("strongExpressions") or []), set(m.get("mildExpressions") or [])
    tags, canvas = m["_tags"], tuple(m.get("canvas") or (1920, 1080))
    if m.get("noTitleWords") and len(titles) < 3:
        fails.append("the upload kit has no Titles section with 3 titles yet: write the titles before the thumbnails "
                     "(no thumbnail word may repeat them)")
    tw = set().union(*[words(t) for t in titles]) if titles else set()
    for n, name in enumerate(files, 1):
        b = blocks.get(f"Thumb{n}")
        if b is None:
            fails.append(f"Thumb{n} not found in the thumbnail source")
            continue
        texts, pills = texts_of(b, text_tags), texts_of(b, pill_tags)
        label = f"{name} ({' / '.join(texts) or 'no text'})"
        nw = sum(len(t.split()) for t in texts)
        if m.get("maxWords") and nw > m["maxWords"]:
            fails.append(f"{label}: {nw} words, at most {m['maxWords']} (pill included): one short punch reads on a phone")
        for t in pills:
            if m.get("pillMaxWords") and len(t.split()) > m["pillMaxWords"]:
                warns.append(f"{name}: pill '{t}' has {len(t.split())} words, want {m['pillMaxWords']} or fewer")
        for t in texts:
            if plain and not plain.match(t):
                fails.append(f"{name}: '{t}' has characters outside the plain set (broken glyph risk)")
        sizes = [int(x) for x in re.findall(rf"<{tag_re(big_tags)}\b[^>]*?\bsize=\{{(\d+)\}}", b)] if big_tags else []
        if sizes and m.get("bigFail") and min(sizes) < m["bigFail"]:
            fails.append(f"{label}: text size {min(sizes)} is unreadable at phone size (min {m.get('bigMin')}, fail under {m['bigFail']})")
        elif sizes and m.get("bigMin") and min(sizes) < m["bigMin"]:
            warns.append(f"{label}: text size {min(sizes)}, aim for {m['bigMin']} or more")
        if m.get("noTitleWords"):
            shared = sorted({w for w in words(" ".join(texts)) for t in tw if same_word(w, t)})
            if shared:
                fails.append(f"{name}: repeats title word(s) {shared} (the thumbnail adds to the titles, never repeats them)")
        if m.get("requireMascot"):
            exprs = re.findall(rf"<{tag_re(tags)}\b[^>]*?\bexpr=\"([a-z]+)\"", b)
            if not exprs:
                fails.append(f"{name}: no mascot (or character) with an expression: the thumbnail needs a strong emotion")
            elif strong and not any(e in strong for e in exprs):
                fails.append(f"{name}: the expression {exprs} is not a strong emotion ({', '.join(sorted(strong - mild))})")
            elif mild and all(e in mild for e in exprs):
                warns.append(f"{name}: the mascot is {exprs[0]}: a stronger emotion reads better at phone size")
            if m.get("mascotAreaMin"):
                area, why = mascot_area(b, tags, m["_box"], canvas)
                if area is None:
                    fails.append(f"{name}: mascot area not measurable: {why}")
                elif area < m["mascotAreaMin"]:
                    fails.append(f"{name}: the mascot covers {area:.0%} of the frame, need {m['mascotAreaMin']:.0%} "
                                 f"(target {m.get('mascotAreaTarget', 0):.0%}): big and tightly cropped")
                elif m.get("mascotAreaTarget") and area < m["mascotAreaTarget"]:
                    warns.append(f"{name}: the mascot covers {area:.0%} of the frame, target {m['mascotAreaTarget']:.0%}")
        sig = m.get("signatureTags") or []
        if sig and not re.search(rf"<(?:[A-Z][A-Za-z]*)?{tag_re(sig)}[A-Za-z]*\b", b):
            fails.append(f"{name}: none of the signature elements ({', '.join(sig)}) is drawn: the series signature")
        if m.get("requireNumber"):
            num_tags = m.get("numberTags") or []
            has_prop = bool(num_tags and re.search(rf"<(?:[A-Z][A-Za-z]*)?{tag_re(num_tags)}[A-Za-z]*\b", b))
            if not (has_prop or any(re.search(r"\d", t) for t in texts)):
                fails.append(f"{name}: no concrete number or timer (digits in the words, or one of: {', '.join(num_tags)})")
    return fails, warns


def concept_checks(kit_md: str, max_words: int) -> tuple[list[str], list[str]]:
    """(fails, warns) for the Thumbnail concepts table: | file | concept | big subject | emotion | words | what it adds |."""
    fails, warns = [], []
    sec = kitlib.md_section(kit_md, "Thumbnail concepts") or ""
    rows = [r for r in kitlib.table_rows(sec, header=True) if len(r) >= 6 and r[0].strip("`").startswith("thumbnail")]
    if len(rows) != 3 or any(not all(x for x in r[:6]) for r in rows):
        return ["the upload kit's Thumbnail concepts table needs 3 filled rows (file, concept, big subject, the mascot's emotion, "
                "words, what it says that the title does not)"], warns
    if len({r[1].lower() for r in rows}) < 3:
        fails.append("Thumbnail concepts: two rows share a concept (three different concepts, not variations)")
    if len({r[3].lower() for r in rows}) < 2:
        warns.append("Thumbnail concepts: the same emotion on all three; vary it so the test teaches something")
    for r in rows:
        if max_words and len(r[4].replace('"', "").split()) > max_words:
            fails.append(f"Thumbnail concepts: {r[0]} lists {r[4]} (more than {max_words} words)")
    return fails, warns


# ----------------------------------------------------------------------------- pixels
def luma_stats(a) -> tuple[float, float, float]:
    """(spread between the 5th and 95th percentile, standard deviation, share of strong edges) of an RGB array."""
    import numpy as np
    y = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    gx, gy = np.abs(np.diff(y, axis=1))[:-1, :], np.abs(np.diff(y, axis=0))[:, :-1]
    return float(np.percentile(y, 95) - np.percentile(y, 5)), float(y.std()), float(((gx > 40) | (gy > 40)).mean())


def ring_warmth(a) -> tuple[float, float]:
    """(warm saturated share, cool share) of the outer ring (12 % on each side) of a preview."""
    import numpy as np
    hh, ww = a.shape[:2]
    my, mx = max(1, int(hh * 0.12)), max(1, int(ww * 0.12))
    mask = np.zeros((hh, ww), bool)
    mask[:my, :] = mask[-my:, :] = True
    mask[:, :mx] = mask[:, -mx:] = True
    px = a[mask] / 255.0
    hi, lo = px.max(1), px.min(1)
    sat = np.where(hi > 0, (hi - lo) / np.maximum(hi, 1e-6), 0)
    d = np.maximum(hi - lo, 1e-6)
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    hue = np.where(hi == r, ((g - b) / d) % 6, np.where(hi == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    warm = ((hue <= 65) | (hue >= 320)) & (sat >= 0.45) & (hi >= 0.45)
    cool = (hue >= 195) & (hue <= 300) & (sat >= 0.2)
    return float(warm.mean()), float(cool.mean())


def difference(a, b) -> float:
    import numpy as np
    return float(np.abs(a - b).mean())


def judge_pixels(name: str, phone, larger, m: dict) -> tuple[list[str], list[str], list[str]]:
    """(fails, warns, notes) for one thumbnail from its phone-size and larger previews (RGB float arrays)."""
    fails, warns, notes = [], [], []
    spread, std, edges = luma_stats(phone)
    notes.append(f"{name}: contrast {spread:.0f}, std {std:.0f}, edges {edges:.3f}")
    if spread < m["contrastMin"] or std < m["stdMin"]:
        fails.append(f"{name}: low contrast at phone size (spread {spread:.0f}, need {m['contrastMin']}; std {std:.0f}, need {m['stdMin']})")
    if m.get("edgeMax") and edges > m["edgeMax"]:
        warns.append(f"{name}: busy at phone size (edges {edges:.2f}, over {m['edgeMax']}): fewer elements, one big subject")
    if m.get("warmMin") or (m.get("coolMax") is not None and m["coolMax"] < 1):
        warm, cool = ring_warmth(phone)
        notes.append(f"{name}: background warm {warm:.2f}, cool {cool:.2f}")
        if m.get("warmMin") and warm < m["warmMin"]:
            fails.append(f"{name}: background not warm and saturated enough (warm share {warm:.2f}, need {m['warmMin']})")
        if m.get("coolMax") is not None and cool > m["coolMax"]:
            fails.append(f"{name}: background is {cool:.0%} cool colors (at most {m['coolMax']:.0%})")
    if larger is not None:
        sp2, std2, _ = luma_stats(larger)
        notes.append(f"{name}: contrast at the larger preview {sp2:.0f}, std {std2:.0f}")
        if sp2 < m["contrastMin"] or std2 < m["stdMin"]:
            fails.append(f"{name}: low contrast at the larger preview (spread {sp2:.0f}, need {m['contrastMin']}; std {std2:.0f}, need {m['stdMin']})")
    return fails, warns, notes


def judge_pairs(ims: dict, m: dict) -> tuple[list[str], list[str], list[str]]:
    fails, warns, notes = [], [], []
    for a, b in itertools.combinations(ims, 2):
        d = difference(ims[a], ims[b])
        notes.append(f"difference {a} vs {b}: {d:.0f}")
        if d < m["diffMin"]:
            fails.append(f"{a} and {b} differ by {d:.0f} (need {m['diffMin']}): variations of one design, not different concepts")
        elif m.get("diffWarn") and d < m["diffWarn"]:
            warns.append(f"{a} and {b} differ by only {d:.0f}: make the concepts more different (scene, color, emotion)")
    return fails, warns, notes


def small(png: Path, out_png: Path, w: int, h: int):
    import numpy as np
    vf = f"scale={w}:{h}:flags=area"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(png), "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True, check=True).stdout
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(png), "-vf", vf, str(out_png)], check=True)
    return np.frombuffer(raw, dtype=np.uint8).reshape(h, w, 3).astype(float)


def pixel_checks(video: Path, out: Path, m: dict) -> tuple[list[str], list[str], list[str]]:
    fails, warns, notes, ims = [], [], [], {}
    (w, h), (w2, h2) = m.get("phone") or (168, 94), m.get("preview") or (320, 180)
    out.mkdir(parents=True, exist_ok=True)
    for name in m.get("files") or []:
        p = video / f"{name}.png"
        if not p.is_file():
            fails.append(f"{name}.png not found (render the stills first)")
            continue
        try:
            phone = small(p, out / f"{name}-mobile.png", w, h)
            larger = small(p, out / f"{name}-{w2}.png", w2, h2)
        except (OSError, subprocess.CalledProcessError, ValueError) as e:
            fails.append(f"{name}.png could not be read with ffmpeg ({type(e).__name__})")
            continue
        f, wn, n = judge_pixels(name, phone, larger, m)
        fails += f
        warns += wn
        notes += n
        ims[name] = phone
    f, wn, n = judge_pairs(ims, m)
    if len(ims) == 3:
        try:
            subprocess.run(["ffmpeg", "-v", "error", "-y"] + sum([["-i", str(out / f"{k}-mobile.png")] for k in ims], [])
                           + ["-filter_complex", "[0][1][2]hstack=3", str(out / "row-mobile.png")], check=True)
        except (OSError, subprocess.CalledProcessError):
            pass
    return fails + f, warns + wn, notes + n


def run(video: Path, out: Path | None = None) -> tuple[list[str], list[str], list[str]]:
    video = Path(video).resolve()
    c = ctx(video)
    m = settings(c)
    src = video / (m.get("source") or "shots/thumbnails.tsx")
    kit = video / (m.get("kitFile") or "upload-kit.md")
    kit_md = kit.read_text() if kit.is_file() else ""
    if not src.is_file():
        fails, warns = [f"{m.get('source')} not found"], []
    else:
        fails, warns = code_checks(src.read_text(errors="ignore"), kit_titles(kit_md), m)
    pf, pw, notes = pixel_checks(video, out or video / "build" / "qa" / "thumbs", m)
    fails += pf
    warns += pw
    if m.get("conceptsTable"):
        cf, cw = concept_checks(kit_md, m.get("maxWords") or 0)
        fails += cf
        warns += cw
    return fails, warns, notes


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in ("-h", "--help"):
        print(__doc__.strip())
        return 0
    out_arg = kitlib.opt(argv, "--out")
    video, _ = kitlib.find_video([a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] != "--out")],
                                 ctx().path("videos"))
    if video is None:
        if "--gate" in argv:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if kitlib.is_short(kitlib.load_json(video / "script.json", {}) or {}):
        return kitlib.emit([], [], "a Short has no thumbnails to check")
    out = kitlib.in_project(ctx().project, out_arg) if out_arg else video / "build" / "qa" / "thumbs"
    fails, warns, notes = run(video, out)
    for n in notes:
        print("  " + n)
    print(f"  previews: {out}/*-mobile.png and row-mobile.png: look at them")
    return kitlib.emit(fails, warns, "thumbnails at phone size")


if __name__ == "__main__":
    sys.exit(main())
