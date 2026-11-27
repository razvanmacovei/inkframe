"""Contact sheets of a video: one frame every N seconds, tiled with the timestamp burned in.

Usage:
  python tools/reference/contactsheet.py VIDEO --out DIR [--every 3] [--cols 6] [--rows 5]
                                         [--tile 320x180] [--prefix sheet]
                                         [--frames DIR --frames-every 30] [--start S --end S]
  inkframe reference contactsheet VIDEO --out DIR ...

Writes DIR/sheet_01.jpg, sheet_02.jpg, ... (cols x rows tiles each, quality 85). Tile k shows the
frame at t = k * every (ffmpeg fps=1/every sampling, see vframes.py) with "m:ss (s)" in its top
left corner. With --frames, also saves full resolution PNGs every --frames-every seconds
(named f_<seconds>s.png) for close study. --start/--end limit the time range (for 2 fps strips
of a stretch, e.g. --every 0.5 --start 0 --end 60 --cols 10 --rows 12 --tile 192x108).
Without --every the setting `every` is used. Deterministic: same video, same sheets.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from vframes import load_font, sample_every, video_frames  # noqa: E402


def stamp(t: float, every: float) -> str:
    """The timestamp burned into a tile: "m:ss (s)", with tenths when sampling faster than 1 fps."""
    return f'{int(t) // 60}:{int(t) % 60:02d} ({t:.1f}s)' if every < 1 else f'{int(t) // 60}:{int(t) % 60:02d} ({t:.0f}s)'


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video')
    ap.add_argument('--out', required=True)
    ap.add_argument('--every', type=float, help='seconds between tiles (default: the setting)')
    ap.add_argument('--cols', type=int, default=6)
    ap.add_argument('--rows', type=int, default=5)
    ap.add_argument('--tile', default='320x180')
    ap.add_argument('--prefix', default='sheet')
    ap.add_argument('--frames', help='also save full-resolution PNGs into this directory')
    ap.add_argument('--frames-every', type=float, default=30.0)
    ap.add_argument('--start', type=float)
    ap.add_argument('--end', type=float)
    a = ap.parse_args(argv)

    every = a.every or sample_every()
    tw, th = (int(x) for x in a.tile.split('x'))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    fdir = Path(a.frames) if a.frames else None
    if fdir:
        fdir.mkdir(parents=True, exist_ok=True)
    per = a.cols * a.rows
    size = max(12, th // 10)
    f = load_font(size, bold=True)
    tiles: list[Image.Image] = []
    sheets = 0

    def flush():
        nonlocal tiles, sheets
        if not tiles:
            return
        sheets += 1
        sheet = Image.new('RGB', (a.cols * tw, a.rows * th), (20, 20, 20))
        for i, t in enumerate(tiles):
            sheet.paste(t, ((i % a.cols) * tw, (i // a.cols) * th))
        sheet.save(out / f'{a.prefix}_{sheets:02d}.jpg', quality=85)
        tiles = []

    n = 0
    for t, frame in video_frames(a.video, every=every, start=a.start, end=a.end):
        n += 1
        if fdir and abs(t / a.frames_every - round(t / a.frames_every)) < 1e-6:
            Image.fromarray(frame).save(fdir / f'f_{int(round(t)):04d}s.png')
        im = Image.fromarray(frame).resize((tw, th), Image.BILINEAR)
        d = ImageDraw.Draw(im)
        label = stamp(t, every)
        d.rectangle((0, 0, d.textlength(label, font=f) + 8, size + 6), fill=(0, 0, 0))
        d.text((4, 2), label, fill=(255, 255, 0), font=f)
        tiles.append(im)
        if len(tiles) == per:
            flush()
    flush()
    print(f'contactsheet: {n} frames every {every:g}s -> {sheets} sheets in {out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
