"""Synthesized ambience beds: shaped noise, pure numpy, no license to track.

    python sound/synth/beds.py list
    python sound/synth/beds.py <kind> <seconds> <out.wav>

Kinds: wind, rain, room, hum. A bed is built as a 24 second stereo loop of shaped noise, tiled
with crossfades, and given a slow level drift so the repeat is not heard. The same kind, length
and seed always give the same samples.
"""
import hashlib
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import dsp  # noqa: E402

SR = dsp.SR
LOOP = 24.0


def _rng(*parts):
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode()).digest()
    return np.random.default_rng(int.from_bytes(digest[:8], "big"))


def _shaped(rng, n, response):
    """White noise given a spectrum: response(frequencies in Hz) is the gain per frequency."""
    spec = np.fft.rfft(rng.standard_normal(n))
    return np.fft.irfft(spec * response(np.fft.rfftfreq(n, 1 / SR)), n)


def _wide(rng, n, response, side=0.6):
    """Stereo shaped noise with a shared middle, so summing to mono loses little."""
    mid = _shaped(rng, n, response)
    return np.stack([mid + side * _shaped(rng, n, response) for _ in range(2)], axis=1)


def _drift(rng, n, rate, depth):
    """A slow random level curve around 1 (a few sines with random phase)."""
    t = np.arange(n) / SR
    g = sum(np.sin(2 * np.pi * rate * (0.5 + rng.random()) * t + rng.random() * 6.28) for _ in range(3)) / 3
    return 1.0 + depth * g


def _band(lo, hi, order=2):
    return lambda f: 1.0 / np.sqrt((1 + (lo / np.maximum(f, 1e-3)) ** (2 * order)) * (1 + (f / hi) ** (2 * order)))


def wind(rng, n):
    base = _wide(rng, n, _band(120, 700))
    gust = _drift(rng, n, 0.11, 0.55)
    return base * gust[:, None]


def rain(rng, n):
    hiss = _wide(rng, n, _band(1500, 9000, 1))
    drops = np.zeros((n, 2))
    k = int(0.004 * SR)
    shape = np.exp(-np.arange(k) / (0.0008 * SR))
    for _ in range(int(n / SR * 22)):  # scattered close drops
        i = int(rng.integers(0, n - k))
        pan = rng.random()
        hit = shape * rng.standard_normal(k) * (0.5 + rng.random())
        drops[i:i + k, 0] += hit * (1 - pan)
        drops[i:i + k, 1] += hit * pan
    return hiss + 0.5 * drops


def room(rng, n):
    """A quiet neutral room: low, dull air with almost no movement."""
    return _wide(rng, n, _band(40, 420)) * _drift(rng, n, 0.05, 0.08)[:, None]


def hum(rng, n):
    """An appliance or a machine: mains harmonics over a little low noise."""
    t = np.arange(n) / SR
    tone = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in ((50, 1.0, 0.0), (100, 0.5, 0.7), (150, 0.22, 1.9), (200, 0.08, 0.4)))
    air = _wide(rng, n, _band(60, 600))
    return 0.25 * tone[:, None] * _drift(rng, n, 0.07, 0.06)[:, None] + air / (dsp.rms(air) or 1.0) * 0.05


KINDS = {
    "wind": (wind, "outdoor wind with slow gusts"),
    "rain": (rain, "steady rain with close drops"),
    "room": (room, "a quiet neutral room tone"),
    "hum": (hum, "an appliance or machine hum"),
}


def render(kind, seconds, seed=0):
    """`seconds` of a bed as stereo, at an active level of -20 dBFS."""
    if kind not in KINDS:
        raise KeyError(f"unknown synth bed '{kind}' (have: {', '.join(KINDS)})")
    n = int(round(seconds * SR))
    rng = _rng("bed", kind, seed)
    loop = KINDS[kind][0](rng, int(LOOP * SR) if kind != "hum" else int(LOOP * SR) // 960 * 960)
    x = dsp.loop_to(loop, n, 2.0) * _drift(rng, n, 0.031, 0.12)[:, None]
    level = dsp.active_level_db(x)
    return x * dsp.lin(-20.0 - level) if level > -100 else x


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0] == "list":
        for name, (_, text) in KINDS.items():
            print(f"{name:<6} {text}")
        return 0
    dsp.write_wav(argv[2], render(argv[0], float(argv[1])))
    print(f"wrote {argv[2]} ({argv[0]}, {argv[1]} s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
