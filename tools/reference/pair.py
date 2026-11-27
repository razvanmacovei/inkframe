"""A side-by-side still pair for review: the reference on the left, ours on the right.

Usage:
  python tools/reference/pair.py OURS OURS_SECONDS REFERENCE REF_SECONDS OUT.png [LABEL]
  inkframe reference pair OURS OURS_SECONDS REFERENCE REF_SECONDS OUT.png [LABEL]

OURS and REFERENCE are each a video (the still is taken at the given second) or an image (its
seconds argument is ignored, pass 0). A path that does not exist as given is looked up under the
project and then under the reference folder (setting `dir`, under the data path), so a bare file
name such as ref.mp4 finds the reference video. Each still is scaled to 960 px wide and cropped
to 960x540; LABEL is printed above the pair.

The pair is a working document for the people making the video. It holds a frame of somebody
else's video, so it never goes into a video and is never published.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from vframes import VIDEO_EXT, find_input, frame_at, load_font  # noqa: E402

W, H = 960, 540
HEADER = 80
BACKGROUND = (17, 17, 17)


def still(path: Path, seconds: str) -> tuple[Image.Image, str]:
    """(the still, its time note) of a video at `seconds`, or of an image (no time note)."""
    if not path.is_file():
        raise SystemExit(f'pair: no file {path}')
    if path.suffix.lower() not in VIDEO_EXT:
        return Image.open(path).convert('RGB'), ''
    t = float(seconds)
    frame = frame_at(path, t)
    if frame is None:
        raise SystemExit(f'pair: no frame at {t:g} s in {path}')
    return Image.fromarray(frame), f'{t:g} s'


def centered(d: ImageDraw.ImageDraw, x: float, y: float, text: str, font, fill) -> None:
    """Text centered on x with its top at y (measured, so it also works with Pillow's built-in font)."""
    d.text((x - d.textlength(text, font=font) / 2, y), text, fill=fill, font=font)


def compose(reference: Image.Image, ours: Image.Image, ref_note: str = '', ours_note: str = '',
            label: str = '') -> Image.Image:
    """The pair image: two 960x540 halves under a header that names them."""
    pair = Image.new('RGB', (2 * W, H + HEADER), BACKGROUND)
    d = ImageDraw.Draw(pair)
    title = load_font(30)
    for i, (im, name, note) in enumerate(((reference, 'REFERENCE', ref_note), (ours, 'OURS', ours_note))):
        im = im.convert('RGB').resize((W, max(1, int(im.height * W / im.width))))
        pair.paste(im.crop((0, 0, W, min(H, im.height))), (i * W, HEADER))
        centered(d, i * W + W / 2, 34, f'{name}  {note}'.strip(), title, 'white')
    if label:
        centered(d, W, 8, label, load_font(16), (200, 200, 200))
    return pair


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('ours', help='our video or image')
    ap.add_argument('ours_seconds')
    ap.add_argument('reference', help='the reference video or image')
    ap.add_argument('ref_seconds')
    ap.add_argument('out', help='the PNG to write')
    ap.add_argument('label', nargs='?', default='')
    a = ap.parse_args(argv)
    ours, ours_note = still(find_input(a.ours), a.ours_seconds)
    ref, ref_note = still(find_input(a.reference), a.ref_seconds)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    compose(ref, ours, ref_note, ours_note, a.label).save(out)
    print(out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
