"""Build the pixel-quest fonts from the theme's own bitmap glyphs (../glyphs.ts): no third-party font.

    python themes/pixel-quest/fonts/build.py      writes hand.ttf and marker.ttf next to this file

hand.ttf ("PixelQuest") draws every lit pixel of the 5 x 7 glyphs as one square; marker.ttf
("PixelQuestBlock") is the bold cut: every lit pixel is also drawn one pixel to its right. One pixel
is 125 font units (upm 1000), so a font size of 64 px gives pixels of exactly 8 px. Lower case maps
to the capitals. Pure standard library: a minimal TrueType writer (head, hhea, maxp, OS/2, hmtx,
cmap format 4, loca, glyf, name, post). After a change run tools/fontmetrics.py on this folder.
"""
from __future__ import annotations

import re
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
UPM = 1000
PX = 125
ASC = 1000
DESC = -250


def load_glyphs() -> dict[str, list[str]]:
    src = (HERE.parent / "glyphs.ts").read_text()
    out: dict[str, list[str]] = {}
    for m in re.finditer(r"""^\s*(?:'(.)'|"(.)"|([A-Z0-9])):\s*'([.#|]+)',""", src, re.M):
        ch = m.group(1) or m.group(2) or m.group(3)
        out[ch] = m.group(4).split("|")
    return out


def rects(rows: list[str], bold: bool) -> list[tuple[int, int, int, int]]:
    """Runs of lit pixels per row as rectangles (x0, y0, x1, y1) in font units, baseline at the bottom row."""
    out = []
    n = len(rows)
    for r, row in enumerate(rows):
        lit = [c == "#" for c in row] + [False]
        if bold:
            lit = [lit[i] or (i > 0 and lit[i - 1]) for i in range(len(lit))]
        x = 0
        while x < len(lit):
            if lit[x]:
                x1 = x
                while x1 < len(lit) and lit[x1]:
                    x1 += 1
                y0 = (n - 1 - r) * PX
                out.append((x * PX, y0, x1 * PX, y0 + PX))
                x = x1
            else:
                x += 1
    return out


def glyf_entry(rs: list[tuple[int, int, int, int]]) -> tuple[bytes, tuple[int, int, int, int], int]:
    """A simple glyph of rectangle contours (clockwise), its bounds and its point count."""
    if not rs:
        return b"", (0, 0, 0, 0), 0
    xs = [v for r in rs for v in (r[0], r[2])]
    ys = [v for r in rs for v in (r[1], r[3])]
    bb = (min(xs), min(ys), max(xs), max(ys))
    ends, flags, coords = [], [], []
    for i, (x0, y0, x1, y1) in enumerate(rs):
        coords += [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]  # clockwise in y-up font space
        ends.append(4 * (i + 1) - 1)
    flags = [1] * len(coords)
    data = struct.pack(">hhhhh", len(rs), *bb)
    data += b"".join(struct.pack(">H", e) for e in ends)
    data += struct.pack(">H", 0)  # no instructions
    data += bytes(flags)
    px = py = 0
    xd = b""
    yd = b""
    for x, y in coords:
        xd += struct.pack(">h", x - px)
        yd += struct.pack(">h", y - py)
        px, py = x, y
    data += xd + yd
    if len(data) % 2:
        data += b"\0"
    return data, bb, len(coords)


def checksum(b: bytes) -> int:
    b += b"\0" * ((4 - len(b) % 4) % 4)
    return sum(struct.unpack(f">{len(b) // 4}I", b)) & 0xFFFFFFFF


def name_table(family: str, sub: str = "Regular") -> bytes:
    ps = family.replace(" ", "") + "-" + sub
    recs = {1: family, 2: sub, 3: ps + ";1.0", 4: family + " " + sub, 5: "Version 1.0", 6: ps}
    strings = b""
    entries = b""
    for nid, text in recs.items():
        s = text.encode("utf-16-be")
        entries += struct.pack(">HHHHHH", 3, 1, 0x409, nid, len(s), len(strings))
        strings += s
    return struct.pack(">HHH", 0, len(recs), 6 + 12 * len(recs)) + entries + strings


def cmap_table(mapping: dict[int, int]) -> bytes:
    """A format 4 subtable (one segment per code point), listed for Unicode BMP and for Windows."""
    segs = [(c, mapping[c]) for c in sorted(mapping)] + [(0xFFFF, 0)]
    n = len(segs)
    search = 2 ** (n.bit_length() - 1) * 2
    if search > n * 2:
        search //= 2
    selector = (search // 2).bit_length() - 1
    ends = b"".join(struct.pack(">H", c) for c, _ in segs)
    starts = ends
    deltas = b"".join(struct.pack(">H", (g - c) % 0x10000) for c, g in segs)
    ranges = b"\0\0" * n
    body = ends + b"\0\0" + starts + deltas + ranges
    length = 14 + len(body)
    sub = struct.pack(">HHHHHHH", 4, length, 0, n * 2, search, selector, n * 2 - search) + body
    return struct.pack(">HH", 0, 2) + struct.pack(">HHI", 0, 3, 20) + struct.pack(">HHI", 3, 1, 20) + sub


def build(family: str, bold: bool, out: Path) -> None:
    glyphs = load_glyphs()
    order = sorted(glyphs)
    adv = (6 + (1 if bold else 0)) * PX
    notdef = [(PX, 0, 5 * PX, 7 * PX)]
    entries = [glyf_entry(notdef), (b"", (0, 0, 0, 0), 0)] + [glyf_entry(rects(glyphs[c], bold)) for c in order]
    mapping = {0x20: 1, 0xA0: 1}
    for i, c in enumerate(order):
        mapping[ord(c)] = i + 2
        if c.isalpha():
            mapping[ord(c.lower())] = i + 2
    glyf = b""
    loca = []
    for data, _, _ in entries:
        loca.append(len(glyf))
        glyf += data
    loca.append(len(glyf))
    n = len(entries)
    bbs = [bb for _, bb, cnt in entries if cnt]
    xmin, ymin = min(b[0] for b in bbs), min(b[1] for b in bbs)
    xmax, ymax = max(b[2] for b in bbs), max(b[3] for b in bbs)
    max_pts = max(cnt for _, _, cnt in entries)
    max_ctr = max(cnt // 4 for _, _, cnt in entries)
    tables: dict[str, bytes] = {}
    tables["head"] = struct.pack(">IIIIHHqqhhhhHHhhh", 0x00010000, 0x00010000, 0, 0x5F0F3CF5, 0x000B, UPM, 0, 0, xmin, ymin, xmax, ymax, 0x01 if bold else 0, 8, 2, 1, 0)
    tables["hhea"] = struct.pack(">IhhhHhhhhhhhhhhhH", 0x00010000, ASC, DESC, 0, adv, 0, 0, xmax, 1, 0, 0, 0, 0, 0, 0, 0, n)
    tables["maxp"] = struct.pack(">IHHHHHHHHHHHHHH", 0x00010000, n, max_pts, max_ctr, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)
    tables["OS/2"] = struct.pack(
        ">HhHHHhhhhhhhhhhh10sIIII4sHHHhhhHHIIhhHHH",
        4, adv, 700 if bold else 400, 5, 0,
        PX * 5, PX * 5, 0, PX, PX * 5, PX * 5, 0, PX * 4, PX, PX * 4, 0,
        bytes(10), 1, 0, 0, 0, b"NONE", 0x20 if bold else 0x40, 0x20, 0x7E,
        ASC, DESC, 0, ASC, -DESC, 1, 0, PX * 7, PX * 7, 0, 0x20, 1,
    )
    tables["hmtx"] = b"".join(struct.pack(">Hh", adv, bb[0] if cnt else 0) for _, bb, cnt in entries)
    tables["cmap"] = cmap_table(mapping)
    tables["loca"] = b"".join(struct.pack(">I", o) for o in loca)
    tables["glyf"] = glyf
    tables["name"] = name_table(family, "Bold" if bold else "Regular")
    tables["post"] = struct.pack(">IIhhIIIII", 0x00030000, 0, -PX, PX, 1, 0, 0, 0, 0)
    tags = sorted(tables)
    nt = len(tags)
    sr = 2 ** (nt.bit_length() - 1) * 16
    header = struct.pack(">IHHHH", 0x00010000, nt, sr, (sr // 16).bit_length() - 1, nt * 16 - sr)
    off = 12 + 16 * nt
    direc = b""
    body = b""
    head_off = 0
    for t in tags:
        data = tables[t]
        if t == "head":
            head_off = off
        direc += struct.pack(">4sIII", t.encode(), checksum(data), off, len(data))
        pad = data + b"\0" * ((4 - len(data) % 4) % 4)
        body += pad
        off += len(pad)
    font = bytearray(header + direc + body)
    adj = (0xB1B0AFBA - checksum(bytes(font))) & 0xFFFFFFFF
    struct.pack_into(">I", font, head_off + 8, adj)
    out.write_bytes(bytes(font))
    print(f"wrote {out.name}: {family}, {n} glyphs, {len(font)} bytes")


if __name__ == "__main__":
    build("PixelQuest", False, HERE / "hand.ttf")
    build("PixelQuestBlock", True, HERE / "marker.ttf")
