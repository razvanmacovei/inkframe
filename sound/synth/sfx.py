"""Synthesized sound effects: pure numpy, nothing downloaded, no license to track.

    python sound/synth/sfx.py list
    python sound/synth/sfx.py <kind> <out.wav> [--take N]

Every kind has a default level, a placement rule and an alignment (the KINDS table below).
  db         default level: the loudest 50 ms of the effect, in dB relative to the level of
             the voice while it speaks (0 would be as loud as the voice)
  placement  "overlap": may sit on the voice.  "pause": only in a voice-free gap; the mixer
             moves it to the nearest gap or drops it with a warning
  align      "onset": the first transient lands on the trigger time
             "peak": the loudest point lands on the trigger time (swells and whooshes)
`take` changes the sound a little (pitch, length, noise) so a kind that repeats does not sound
stamped. The same kind, take and seed always give the same samples.
"""
import hashlib
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import dsp  # noqa: E402

SR = dsp.SR


def _rng(kind, take, seed):
    digest = hashlib.sha256(f"sfx:{kind}:{take}:{seed}".encode()).digest()
    return np.random.default_rng(int.from_bytes(digest[:8], "big"))


def _t(seconds):
    return np.arange(int(seconds * SR)) / SR


def _env(n, attack, release):
    """A squared attack ramp of `attack` seconds, then an exponential decay."""
    a = min(n, int(attack * SR))
    e = np.ones(n)
    if a:
        e[:a] = np.linspace(0, 1, a) ** 2
    e[a:] = np.exp(-np.linspace(0, release, n - a))
    return e


def _onepole(x, cut):
    """One-pole lowpass with a per-sample cutoff in Hz (array or scalar). Short sounds only."""
    cut = np.broadcast_to(np.asarray(cut, dtype=float), x.shape)
    a = np.exp(-2 * np.pi * cut / SR)
    y = np.empty_like(x)
    s = 0.0
    for i in range(len(x)):
        s = (1 - a[i]) * x[i] + a[i] * s
        y[i] = s
    return y


def _band(noise, lo, hi):
    return _onepole(noise, hi) - _onepole(noise, lo)


def _sweep(f):
    """A sine whose frequency follows the array f (Hz)."""
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def _v(rng, amount):
    """A take-dependent factor around 1."""
    return 1.0 + amount * (rng.random() * 2 - 1)


# the kinds ported from the first synthesizer ----------------------------------------------------
def whoosh(rng, length=0.5, up=False):
    n = int(length * _v(rng, 0.12) * SR)
    t = np.linspace(0, 1, n)
    noise = rng.standard_normal(n)
    sweep = (300 + 2600 * (t if up else np.sin(np.pi * t))) * _v(rng, 0.15)  # the filter opens and closes as it passes
    band = _onepole(noise, sweep) - _onepole(noise, sweep * 0.25)
    shape = np.sin(np.pi * t) ** 1.6 if not up else t ** 1.5 * (1 - t) ** 0.4
    return band * shape


def whoosh_up(rng):
    return whoosh(rng, 0.45, up=True)


def swish(rng):
    return whoosh(rng, 0.26)


def pop(rng):
    t = _t(0.11)
    f = (260 + 720 * np.exp(-t * 55)) * _v(rng, 0.08)  # a quick pitch drop: a cork, not a cartoon boing
    return _sweep(f) * _env(len(t), 0.002, 7) + 0.25 * rng.standard_normal(len(t)) * _env(len(t), 0.0005, 60)


def tick(rng):
    t = _t(0.035)
    return (np.sin(2 * np.pi * 2900 * _v(rng, 0.06) * t) * 0.6 + 0.4 * rng.standard_normal(len(t))) * _env(len(t), 0.0003, 14)


def blip(rng):
    t = _t(0.08)
    return np.sin(2 * np.pi * 1320 * _v(rng, 0.05) * t) * _env(len(t), 0.003, 6)


def thud(rng):
    t = _t(0.32)
    f = (55 + 70 * np.exp(-t * 30)) * _v(rng, 0.08)
    body = _sweep(f) * _env(len(t), 0.003, 9)
    knock = _onepole(rng.standard_normal(len(t)), 900) * _env(len(t), 0.001, 40) * 3
    return body + knock


def _bell(t, freq, partials):
    out = np.zeros(len(t))
    for ratio, amp, dec in partials:
        out += amp * np.sin(2 * np.pi * freq * ratio * t) * np.exp(-t * dec)
    return out


def ding(rng):
    t = _t(1.1)
    return _bell(t, 1046.5 * _v(rng, 0.03), ((1, 1, 3.2), (2.76, 0.4, 5.5), (5.4, 0.18, 9), (8.9, 0.06, 14))) * _env(len(t), 0.002, 0)


def sting(rng):
    """Two soft music-box notes a fourth apart (G5 then C6), about 1.1 s."""
    t = _t(1.2)
    out = np.zeros(len(t))
    for start, freq, amp in ((0.0, 783.99, 0.9), (0.22, 1046.5, 1.0)):
        m = t >= start
        note = np.zeros(len(t))
        note[m] = _bell(t[m] - start, freq, ((1, 1, 4.0), (2.76, 0.3, 7), (5.4, 0.1, 11)))
        out += amp * note
    return out * _env(len(t), 0.002, 0)


# the added kinds ------------------------------------------------------------------------------
def click(rng):
    """A mouse or switch click: a tiny bright snap with a body."""
    t = _t(0.03)
    return (0.7 * rng.standard_normal(len(t)) * _env(len(t), 0.0002, 40) + 0.5 * np.sin(2 * np.pi * 1800 * _v(rng, 0.1) * t) * _env(len(t), 0.0005, 18))


def tap(rng):
    """A fingertip or a prop put down on a table: short, woody, soft."""
    t = _t(0.09)
    f = (190 + 120 * np.exp(-t * 80)) * _v(rng, 0.1)
    return _sweep(f) * _env(len(t), 0.001, 9) + 0.35 * _onepole(rng.standard_normal(len(t)), 1800) * _env(len(t), 0.0005, 45)


def slide(rng):
    """Something slides across the page: filtered noise with a steady pull, about 0.35 s."""
    n = int(0.35 * _v(rng, 0.1) * SR)
    u = np.linspace(0, 1, n)
    band = _band(rng.standard_normal(n), 500, 1400 + 1600 * u)
    return band * np.sin(np.pi * u) ** 0.7 * (0.75 + 0.25 * np.sin(2 * np.pi * 9 * u))


def rise(rng):
    """A short rising tone, for something that goes up or grows."""
    t = _t(0.5)
    u = t / t[-1]
    f = (320 * 2 ** (1.6 * u)) * _v(rng, 0.05)
    return (_sweep(f) + 0.3 * _sweep(2 * f)) * np.sin(np.pi * u) ** 0.8 * (0.4 + 0.6 * u)


def fall(rng):
    """A short falling tone, for something that drops or shrinks."""
    t = _t(0.55)
    u = t / t[-1]
    f = (900 * 2 ** (-1.7 * u)) * _v(rng, 0.05)
    return (_sweep(f) + 0.25 * _sweep(2 * f)) * np.sin(np.pi * u) ** 0.8 * (1.0 - 0.6 * u)


def boing(rng):
    """A spring: a pitch that wobbles and settles."""
    t = _t(0.6)
    base = 210 * _v(rng, 0.1)
    f = base * (1 + 0.5 * np.exp(-t * 5) * np.sin(2 * np.pi * 13 * t)) + 160 * np.exp(-t * 20)
    return (_sweep(f) + 0.35 * _sweep(2.01 * f)) * _env(len(t), 0.003, 5)


def sparkle(rng):
    """A handful of small high bells scattered over half a second."""
    t = _t(0.75)
    out = np.zeros(len(t))
    for k in range(6):
        start = 0.06 * k + 0.03 * rng.random()
        m = t >= start
        freq = 1900 * 2 ** (rng.integers(0, 9) / 6.0)
        out[m] += (0.9 - 0.08 * k) * _bell(t[m] - start, freq, ((1, 1, 9), (2.76, 0.3, 14)))
    return out * _env(len(t), 0.001, 0)


def paper(rng):
    """A sheet handled or a page turned: bright crackling noise in two short moves."""
    n = int(0.42 * _v(rng, 0.1) * SR)
    u = np.linspace(0, 1, n)
    noise = rng.standard_normal(n)
    crackle = noise * (rng.random(n) > 0.6)
    body = noise - _onepole(noise, 2200)  # keep the top
    shape = np.exp(-((u - 0.2) / 0.11) ** 2) + 0.8 * np.exp(-((u - 0.62) / 0.16) ** 2)
    return (0.6 * body + 0.5 * (crackle - _onepole(crackle, 3000))) * shape


def scribble(rng):
    """A pencil on paper: four quick strokes of scratchy noise."""
    n = int(0.6 * SR)
    u = np.linspace(0, 1, n)
    strokes = np.abs(np.sin(2 * np.pi * (3.5 + rng.random()) * u)) ** 1.5
    band = _band(rng.standard_normal(n), 900, 5200)
    return band * strokes * np.sin(np.pi * u) ** 0.5


def thump(rng):
    """A soft landing: lower and rounder than thud, no knock."""
    t = _t(0.28)
    f = (48 + 55 * np.exp(-t * 26)) * _v(rng, 0.08)
    return _sweep(f) * _env(len(t), 0.004, 8) + 0.5 * _onepole(rng.standard_normal(len(t)), 300) * _env(len(t), 0.002, 30)


def snap(rng):
    """A finger snap: a sharp bright crack with a short room."""
    t = _t(0.12)
    noise = rng.standard_normal(len(t))
    crack = (noise - _onepole(noise, 1500)) * _env(len(t), 0.0003, 30)
    return crack + 0.4 * np.sin(2 * np.pi * 2300 * _v(rng, 0.08) * t) * _env(len(t), 0.0005, 20)


def buzz(rng):
    """A phone vibration or a wrong answer: two short low buzzes."""
    t = _t(0.42)
    f = 155 * _v(rng, 0.06)
    saw = 2 * ((f * t) % 1.0) - 1
    gate = ((t < 0.16) | ((t > 0.22) & (t < 0.4))).astype(float)
    k = int(0.004 * SR)
    gate = np.convolve(gate, np.ones(k) / k, mode="same")
    return _onepole(saw, 1400) * gate


def step(rng):
    """One footstep: a soft heel thump and a little grit."""
    t = _t(0.16)
    f = (80 + 60 * np.exp(-t * 45)) * _v(rng, 0.12)
    return _sweep(f) * _env(len(t), 0.002, 10) + 0.4 * _band(rng.standard_normal(len(t)), 300, 2500) * _env(len(t), 0.003, 22)


def drop(rng):
    """A water drop: a short sine that jumps up as it closes."""
    t = _t(0.14)
    f = (520 + 900 * (t / t[-1]) ** 2.2) * _v(rng, 0.1)
    return _sweep(f) * np.sin(np.pi * np.clip(t / t[-1], 0, 1)) ** 0.6 * np.exp(-t * 9)


def coin(rng):
    """A coin: two high metallic pings close together."""
    t = _t(0.5)
    out = np.zeros(len(t))
    for start, freq in ((0.0, 2637.0), (0.055, 3520.0)):
        m = t >= start
        out[m] += _bell(t[m] - start, freq * _v(rng, 0.02), ((1, 1, 9), (1.48, 0.5, 12), (2.9, 0.25, 18)))
    return out * _env(len(t), 0.0005, 0)


# the launch kinds -----------------------------------------------------------------------------
# Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.
# The cue set of its synthesizer (marker, keystroke, riser, sub_drop, radar_ping, glitch, shutter), rewritten
# here on the engine's own filters and seeded generator; the cues it shares with the kinds above are not repeated.
def marker(rng):
    """One felt-tip or highlighter stroke: soft bright noise, a single smooth pass."""
    n = int(0.28 * _v(rng, 0.12) * SR)
    u = np.linspace(0, 1, n)
    felt = _band(rng.standard_normal(n), 1600 * _v(rng, 0.1), 6200)
    return felt * np.sin(np.pi * u) ** 0.7 * (0.85 + 0.15 * np.sin(2 * np.pi * 5 * u))


def keystroke(rng):
    """One key of a keyboard: a short clacky noise burst on a low thock."""
    t = _t(0.055)
    burst = _band(rng.standard_normal(len(t)), 900, 5500) * _env(len(t), 0.0002, 9)
    thock = 0.3 * np.sin(2 * np.pi * 920 * _v(rng, 0.08) * t) * _env(len(t), 0.0003, 7.5)
    return burst + thock


def riser(rng):
    """A build toward a reveal: a tone that climbs about two octaves, shimmer opening under it."""
    n = int(0.85 * _v(rng, 0.06) * SR)
    u = np.linspace(0, 1, n)
    f = 140 * _v(rng, 0.05) * 4.2 ** (u ** 1.7)
    shimmer = _band(rng.standard_normal(n), 400, 4500) * u ** 2.2 * 0.35
    return (0.55 * _sweep(f) + shimmer) * u ** 1.6 * (1 - u) ** 0.12


def sub_drop(rng):
    """A deep cinematic boom: a sub tone falling to about 44 Hz with a soft punch, saturated a little."""
    t = _t(0.58)
    f = (44 + 125 * np.exp(-t * 19)) * _v(rng, 0.05)
    punch = 0.25 * rng.standard_normal(len(t)) * _env(len(t), 0.0005, 49)
    return np.tanh(1.35 * (_sweep(f) * np.exp(-t * 6.2) + punch))


def radar_ping(rng):
    """A sonar or radar ping: one pure tone with a long clean tail."""
    t = _t(0.52)
    return np.sin(2 * np.pi * 1480 * _v(rng, 0.03) * t) * np.exp(-t * 7.5) * (1 - np.exp(-t * 250))


def glitch(rng):
    """A digital glitch: a stuttering square wave whose pitch jumps, cut into short slices."""
    t = _t(0.14 * _v(rng, 0.1))
    f = 320 + 900 * ((t * 37 * _v(rng, 0.15)) % 1)
    sq = np.sign(_sweep(f))
    gate = (rng.random(len(t) // 240 + 1) > 0.25).repeat(240)[: len(t)].astype(float)
    k = int(0.002 * SR)
    gate = np.convolve(gate, np.ones(k) / k, mode="same")
    return _onepole(sq, 5000) * gate * np.exp(-t * 18)


def shutter(rng):
    """A camera shutter: two close mechanical clicks, open then close."""
    t = _t(0.12)
    gap = int(0.042 * _v(rng, 0.1) * SR)
    c1 = rng.standard_normal(len(t)) * np.exp(-t * 160)
    c2 = np.zeros(len(t))
    c2[gap:] = (rng.standard_normal(len(t)) * np.exp(-t * 180))[: len(t) - gap]
    return _band(c1 + 0.8 * c2, 600, 7000)


# name: (generator, default dB, placement, align, description)
KINDS = {
    "sting": (sting, -11, "pause", "onset", "two soft music-box notes: a signature mark"),
    "whoosh": (whoosh, -20, "overlap", "peak", "a soft pass of air, about half a second"),
    "whoosh-up": (whoosh_up, -20, "overlap", "peak", "a whoosh that opens upward and stops"),
    "swish": (swish, -20, "overlap", "peak", "a short quick whoosh"),
    "pop": (pop, -11, "overlap", "onset", "a cork pop for something appearing"),
    "tick": (tick, -20, "overlap", "onset", "one small tick"),
    "blip": (blip, -12, "overlap", "onset", "a short pure tone"),
    "thud": (thud, -13, "pause", "onset", "a heavy hit with a knock"),
    "ding": (ding, -6, "pause", "onset", "a bell for the answer"),
    "click": (click, -20, "overlap", "onset", "a switch or mouse click"),
    "tap": (tap, -14, "overlap", "onset", "a prop put down, a fingertip on wood"),
    "slide": (slide, -18, "overlap", "peak", "something slides across the page"),
    "rise": (rise, -14, "overlap", "peak", "a short rising tone"),
    "fall": (fall, -14, "overlap", "onset", "a short falling tone"),
    "boing": (boing, -10, "pause", "onset", "a spring wobble for a comic beat"),
    "sparkle": (sparkle, -12, "pause", "onset", "small high bells for a bright idea"),
    "paper": (paper, -17, "overlap", "peak", "a sheet handled or a page turned"),
    "scribble": (scribble, -20, "overlap", "onset", "a pencil drawing or erasing"),
    "thump": (thump, -10, "pause", "onset", "a soft round landing"),
    "snap": (snap, -18, "overlap", "onset", "a finger snap"),
    "buzz": (buzz, -12, "pause", "onset", "a phone buzz or a wrong answer"),
    "step": (step, -16, "overlap", "onset", "one footstep"),
    "drop": (drop, -12, "overlap", "onset", "a water drop"),
    "coin": (coin, -13, "overlap", "onset", "a coin ping"),
    "marker": (marker, -20, "overlap", "peak", "one felt-tip or highlighter stroke"),
    "keystroke": (keystroke, -20, "overlap", "onset", "one key of a keyboard, for typing"),
    "riser": (riser, -16, "overlap", "peak", "a climbing build into a reveal"),
    "sub-drop": (sub_drop, -10, "pause", "onset", "a deep boom for a big number or a launch"),
    "radar-ping": (radar_ping, -14, "overlap", "onset", "a sonar ping for a scan or a found item"),
    "glitch": (glitch, -18, "overlap", "onset", "a short digital stutter"),
    "shutter": (shutter, -16, "overlap", "onset", "a camera shutter for a snapshot"),
}


def render(kind, take=0, seed=0):
    """One effect as a mono float array, peak normalized to 1.0."""
    if kind not in KINDS:
        raise KeyError(f"unknown synth kind '{kind}' (have: {', '.join(KINDS)})")
    x = KINDS[kind][0](_rng(kind, take, seed))
    x = dsp.fade(x, 0.0, min(0.01, len(x) / SR / 4))  # never end on a step
    return x / (dsp.peak(x) or 1.0)


def trigger_index(kind, x):
    """The sample of x that should land on the cue's trigger time."""
    return dsp.peak_index(x) if KINDS[kind][3] == "peak" else dsp.onset_index(x)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["list"] or not argv:
        for name, (_, db, placement, align, text) in KINDS.items():
            print(f"{name:<10} {db:>4} dB  {placement:<8} {align:<6} {text}")
        return 0
    take = int(argv[argv.index("--take") + 1]) if "--take" in argv else 0
    dsp.write_wav(argv[1], render(argv[0], take) * dsp.lin(-6))
    print(f"wrote {argv[1]} ({argv[0]}, take {take})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
