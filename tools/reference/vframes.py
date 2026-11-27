"""Shared frame source, masks and settings of the reference tools (density, palette, lineweight,
cuts, contactsheet, pair).

Not a CLI. Frames come either from image files or from a video sampled with ffmpeg. Video frames
are piped from ffmpeg as raw RGB (no temp files to clean up). Sampling is deterministic: with
`every=E` the ffmpeg `fps=1/E:round=up` filter emits frame k = the first input frame at
t >= k * E seconds (k = 0, 1, ...), the same pixels as `ffmpeg -ss k*E -frames:v 1` (the default
round=near is about E/2 early).

Also holds the two masks every tool shares, so a reference video and our render are measured with
the same geometry:
  caption box  where the word captions sit, as fractions of the frame (x0, y0, x1, y1). It is the
               setting `captionBox` of the reference module, read when a tool runs (caption_box()),
               never at import. A project without burned-in captions sets it to null.
  letterbox    near-black bars at the frame edges (row/column mean luma < 16 and std < 6), decided
               ONCE per video (per-side minimum over 12 evenly spaced frames, so a dark night shot
               or a fade to black is never cropped) and cropped from every frame of that video
               before measuring. Loose image files are never cropped.
Needs numpy and Pillow; ffmpeg and ffprobe only when a video is read.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Iterator

import numpy as np
from PIL import Image, ImageFont

# Appended, never inserted first: the tool names here (cuts, metrics, compare, run, ...) are
# generic and must not shadow a module of the same name elsewhere on the path.
for _p in (Path(__file__).resolve().parent, Path(__file__).resolve().parent.parent):
    if str(_p) not in sys.path:
        sys.path.append(str(_p))
from _ctx import ctx  # noqa: E402

MODULE = 'reference'
VIDEO_EXT = {'.mp4', '.mov', '.mkv', '.webm', '.m4v'}
NO_BOX = (0.0, 0.0, 0.0, 0.0)
FONTS = {
    False: ('/System/Library/Fonts/Supplemental/Arial.ttf', '/System/Library/Fonts/Helvetica.ttc',
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
            '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
            '/usr/share/fonts/TTF/DejaVuSans.ttf', 'C:/Windows/Fonts/arial.ttf'),
    True: ('/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/System/Library/Fonts/Helvetica.ttc',
           '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
           '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
           '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf'),
}


# ----------------------------------------------------------------------------- settings
def setting(key: str):
    """A setting of the reference module (manifest default, project config, profile)."""
    return ctx().setting(MODULE, key)


def caption_box() -> tuple[float, float, float, float]:
    """The caption box (x0, y0, x1, y1) as fractions of the frame, from the setting `captionBox`.
    An empty or null setting means the video has no captions: nothing is masked."""
    raw = setting('captionBox')
    if not raw:
        return NO_BOX
    ok = (isinstance(raw, (list, tuple)) and len(raw) == 4
          and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in raw))
    if not ok or not (0 <= raw[0] <= raw[2] <= 1 and 0 <= raw[1] <= raw[3] <= 1):
        raise SystemExit(f'reference.captionBox must be [x0, y0, x1, y1] as fractions of the frame, got {raw!r}')
    return tuple(float(v) for v in raw)


def sample_every() -> float:
    """Seconds between sampled video frames, from the setting `every`."""
    return float(setting('every'))


def reference_dir() -> Path:
    """The folder that holds the reference videos and their metrics (setting `dir`, under the data path)."""
    return ctx().data(setting('dir'))


def find_input(arg: str | Path) -> Path:
    """Resolve an input file: an absolute path, else as given, else under the project, else under
    the reference folder. A path found nowhere is returned as given, for the caller to report."""
    p = Path(arg).expanduser()
    if p.is_absolute() or p.exists():
        return p
    for base in (ctx().project, reference_dir()):
        if (base / p).exists():
            return base / p
    return p


def load_font(size: int, bold: bool = False):
    """The first common system font that exists, else Pillow's built-in font."""
    for p in FONTS[bold]:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size)
    except TypeError:  # Pillow before 10.1 has one fixed size
        return ImageFont.load_default()


# ----------------------------------------------------------------------------- frames
def probe(video: str | Path) -> dict:
    """Width, height, fps and duration of the first video stream."""
    out = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
         'stream=width,height,r_frame_rate:format=duration', '-of', 'json', str(video)],
        check=True, capture_output=True, text=True).stdout
    d = json.loads(out)
    s = d['streams'][0]
    num, den = s['r_frame_rate'].split('/')
    return {'width': int(s['width']), 'height': int(s['height']),
            'fps': float(num) / float(den), 'duration': float(d['format']['duration'])}


def video_frames(video: str | Path, every: float | None = None, size: tuple[int, int] | None = None,
                 gray: bool = False, start: float | None = None,
                 end: float | None = None) -> Iterator[tuple[float, np.ndarray]]:
    """Yield (t_seconds, frame) from ffmpeg. every=None means every frame at the native rate.

    size=(w, h) scales with ffmpeg (area filter, deterministic). gray=True yields HxW uint8 luma,
    otherwise HxWx3 uint8 RGB."""
    info = probe(video)
    w, h = size or (info['width'], info['height'])
    filters = []
    if every:
        filters.append(f'fps=1/{every}:round=up')  # round=up: frame k is the first frame at t >= k*every
    if size:
        filters.append(f'scale={w}:{h}:flags=area')
    cmd = ['ffmpeg', '-v', 'error', '-nostdin']
    if start:
        cmd += ['-ss', str(start)]
    cmd += ['-i', str(video)]
    if end:
        cmd += ['-t', str(end - (start or 0))]
    if filters:
        cmd += ['-vf', ','.join(filters)]
    pix = 'gray' if gray else 'rgb24'
    ch = 1 if gray else 3
    cmd += ['-an', '-f', 'rawvideo', '-pix_fmt', pix, '-']
    step = every or 1.0 / info['fps']
    nbytes = w * h * ch
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    try:
        k = 0
        while True:
            buf = proc.stdout.read(nbytes)
            if len(buf) < nbytes:
                break
            a = np.frombuffer(buf, np.uint8)
            a = a.reshape(h, w) if gray else a.reshape(h, w, 3)
            yield (start or 0) + k * step, a
            k += 1
    finally:
        if proc.poll() is None:
            proc.kill()  # consumer stopped early: no broken-pipe noise from ffmpeg
        proc.stdout.close()
        proc.wait()


def frame_at(video: str | Path, t: float, info: dict | None = None) -> np.ndarray | None:
    """The RGB frame at t seconds (ffmpeg input seek), or None when there is no frame there."""
    info = info or probe(video)
    w, h = info['width'], info['height']
    buf = subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-ss', f'{t:.3f}', '-i', str(video), '-frames:v', '1',
                          '-an', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(buf, np.uint8).reshape(h, w, 3) if len(buf) == w * h * 3 else None


def iter_inputs(paths: list[str], every: float | None, start: float | None = None,
                end: float | None = None) -> Iterator[tuple[str, np.ndarray]]:
    """Yield (label, RGB uint8 array) for image files and/or videos (videos need `every`;
    `start` and `end` limit the sampled range of a video)."""
    for p in paths:
        path = Path(p)
        if path.suffix.lower() in VIDEO_EXT:
            if not every:
                raise SystemExit(f'{p}: a video needs --every SECONDS')
            top, bottom, left, right = video_letterbox(path)
            for t, a in video_frames(path, every=every, start=start, end=end):
                yield f'{path.name}@{t:.1f}s', a[top:a.shape[0] - bottom, left:a.shape[1] - right]
        else:
            yield path.name, np.asarray(Image.open(path).convert('RGB'))


def video_letterbox(video: str | Path, samples: int = 12) -> tuple[int, int, int, int]:
    """(top, bottom, left, right) bar sizes common to `samples` evenly spaced frames (per-side minimum)."""
    info = probe(video)
    frames = (frame_at(video, info['duration'] * (k + 0.5) / samples, info) for k in range(samples))
    bars = [letterbox_bars(f) for f in frames if f is not None]
    return tuple(min(b[i] for b in bars) for i in range(4)) if bars else (0, 0, 0, 0)


def letterbox_bars(a: np.ndarray) -> tuple[int, int, int, int]:
    """Near-black bars of one frame (only when at least 2% of the dimension). Use per video only."""
    luma = luminance(a)
    h, w = luma.shape

    def bar(lines: np.ndarray, n: int) -> int:
        k = 0
        while k < n // 3 and lines[k].mean() < 16 and lines[k].std() < 6:
            k += 1
        return k if k >= 0.02 * n else 0

    return bar(luma, h), bar(luma[::-1], h), bar(luma.T, w), bar(luma.T[::-1], w)


# ----------------------------------------------------------------------------- pixels
def resize(a: np.ndarray, w: int, h: int) -> np.ndarray:
    if a.shape[1] == w and a.shape[0] == h:
        return a
    return np.asarray(Image.fromarray(a).resize((w, h), Image.BILINEAR))


def luminance(a: np.ndarray) -> np.ndarray:
    """Rec. 709 luma as float32 0..255."""
    a = a.astype(np.float32)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def caption_mask(h: int, w: int, box=None) -> np.ndarray:
    """Boolean HxW, True where pixels are measured (outside the caption box).
    box=None reads the configured box; a tool that measures many frames passes it in."""
    m = np.ones((h, w), bool)
    x0, y0, x1, y1 = caption_box() if box is None else box
    m[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = False
    return m


def label_components(mask: np.ndarray) -> tuple[np.ndarray, int]:
    """4-connected component labeling of a boolean mask, numpy only.

    Union-find with min-hooking over all 4-neighbour edges plus pointer jumping, repeated until
    every edge joins equal roots. Returns (labels HxW int32 with 0 = background, count)."""
    h, w = mask.shape
    n = h * w
    idx = np.arange(n, dtype=np.int64).reshape(h, w)
    hm = mask[:, :-1] & mask[:, 1:]
    vm = mask[:-1, :] & mask[1:, :]
    u = np.concatenate([idx[:, :-1][hm], idx[:-1, :][vm]])
    v = np.concatenate([idx[:, 1:][hm], idx[1:, :][vm]])
    p = np.arange(n, dtype=np.int64)
    while True:
        pu, pv = p[u], p[v]
        diff = pu != pv
        if not diff.any():
            break
        pu, pv = pu[diff], pv[diff]
        np.minimum.at(p, np.maximum(pu, pv), np.minimum(pu, pv))
        while True:
            pp = p[p]
            if np.array_equal(pp, p):
                break
            p = pp
    roots = p.reshape(h, w)
    out = np.zeros((h, w), np.int32)
    r = roots[mask]
    uniq, inv = np.unique(r, return_inverse=True)
    out[mask] = inv.astype(np.int32) + 1
    return out, len(uniq)


def summarize(values: list[float]) -> dict:
    if not values:
        return {'n': 0}
    a = np.asarray(values, float)
    return {'n': int(a.size), 'median': float(np.median(a)), 'p25': float(np.percentile(a, 25)),
            'p75': float(np.percentile(a, 75)), 'mean': float(a.mean()),
            'min': float(a.min()), 'max': float(a.max())}
