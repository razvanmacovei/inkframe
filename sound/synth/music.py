"""Synthesized background music: pure numpy, written here, so there is no license to track and
no Content ID claim to answer.

    python sound/synth/music.py moods
    python sound/synth/music.py <seconds> <out.wav> [--mood calm] [--seed 0]

Five moods, each with its own chords, tempo and texture:
  calm     slow pad, sparse music-box notes                      one chord every 8 s
  curious  light pad, a plucked figure that keeps asking          100 bpm
  tense    a low drone, a slow double pulse, a few glassy notes  one chord every 6 s
  warm     a fuller pad, a gentle bass and soft plucked quarters  75 bpm
  playful  bass on one and three, chord stabs off the beat,       120 bpm
           a marimba line on top

render() takes the scenes' moods as segments and crossfades from one mood to the next, so a
change of mood between two scenes is a smooth turn, not a cut. Optional stingers (a short rising
figure in the current chord) and motivated silences (the music dips to nothing and returns) are
part of the same call. The same inputs and seed always give the same samples.
"""
import hashlib
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import dsp  # noqa: E402

SR = dsp.SR
TARGET_RMS_DB = -20.0  # every mood is brought to the same working level before the crossfades


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def _rng(*parts):
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode()).digest()
    return np.random.default_rng(int.from_bytes(digest[:8], "big"))


# timbres: each returns a stereo array (n, 2) ------------------------------------------------------
def _t(seconds):
    return np.arange(int(seconds * SR)) / SR


def _pan(x, pan):
    """Equal-power pan of a mono array, pan 0 (left) to 1 (right)."""
    return np.stack([x * np.cos(pan * np.pi / 2), x * np.sin(pan * np.pi / 2)], axis=1) * np.sqrt(2)


def _swell(t, dur, attack, release):
    return np.minimum(1.0, t / attack) * np.clip((dur - t) / release, 0.0, 1.0)


def pad(f, dur, warm=False):
    """Two slightly detuned sines per ear with a slow swell: the bed of a chord."""
    t = _t(dur)
    env = _swell(t, dur, 2.5, 2.5)
    left = np.sin(2 * np.pi * f * 0.998 * t) + 0.25 * np.sin(2 * np.pi * f * 2 * t)
    right = np.sin(2 * np.pi * f * 1.002 * t) + 0.25 * np.sin(2 * np.pi * f * 2 * t + 0.3)
    if warm:
        left += 0.12 * np.sin(2 * np.pi * f * 3 * t)
        right += 0.12 * np.sin(2 * np.pi * f * 3 * t + 0.5)
    return np.stack([left * env, right * env], axis=1)


def drone(f, dur):
    """A low held tone with its fifth, beating slowly."""
    t = _t(dur)
    env = _swell(t, dur, 3.0, 3.0)
    left = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * (f * 1.5 + 0.35) * t)
    right = np.sin(2 * np.pi * (f + 0.4) * t) + 0.5 * np.sin(2 * np.pi * f * 1.5 * t)
    return np.stack([left * env, right * env], axis=1)


def box(f, dur=2.5):
    """A music-box note."""
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 6)) * np.exp(-t * 2.2) * np.minimum(1, t / 0.004)


def pluck(f, dur=0.7):
    """A marimba-like pluck."""
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + 0.35 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t * 18)) * np.minimum(1, t / 0.003)


def nylon(f, dur=1.6):
    """A soft plucked string."""
    t = _t(dur)
    x = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in ((1, 1, 3), (2, 0.4, 5), (3, 0.18, 8), (4, 0.08, 11)))
    return x * np.minimum(1, t / 0.006)


def bass(f, dur=1.3):
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 2 * t)) * np.minimum(1, t / 0.02) * np.exp(-t * 2.6)


def stab(f, dur=0.4):
    """A short soft organ-like note for an off-beat chord."""
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2 * t) + 0.2 * np.sin(2 * np.pi * f * 3 * t)) * np.minimum(1, t / 0.008) * np.exp(-t * 10)


def glass(f, dur=3.0):
    t = _t(dur)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 1.6) + 0.3 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 3)) * np.minimum(1, t / 0.01)


def pulse(f, dur=0.5):
    t = _t(dur)
    return np.sin(2 * np.pi * (f + 25 * np.exp(-t * 30)) * t) * np.minimum(1, t / 0.004) * np.exp(-t * 9)


TIMBRES = {"pad": pad, "warmpad": lambda f, d: pad(f, d, warm=True), "drone": drone, "box": box, "pluck": pluck,
           "nylon": nylon, "bass": bass, "stab": stab, "glass": glass, "pulse": pulse}
STEREO = {"pad", "warmpad", "drone"}  # sustained for a whole chord, already stereo
NOTE_SECONDS = {"box": 2.5, "pluck": 0.7, "nylon": 1.6, "bass": 1.3, "stab": 0.4, "glass": 3.0, "pulse": 0.5}


# moods: an event is (time in the bar, midi note, timbre, amplitude, pan) -------------------------
def _root(chord):
    return chord[0] - 12 if chord[0] >= 43 else chord[0]


def _calm(rng, chord, bar):
    ev = [(0.0, m, "pad", 0.05, 0.5) for m in chord]
    for s in range(4):
        if rng.random() < 0.55:
            ev.append((s * bar / 4 + rng.random() * 0.2, chord[rng.integers(0, 4)] + 24, "box", 0.06, 0.3 + 0.4 * rng.random()))
    return ev


def _curious(rng, chord, bar):
    ev = [(0.0, m, "pad", 0.028, 0.5) for m in chord] + [(0.0, _root(chord), "bass", 0.07, 0.5)]
    eighth = bar / 16
    order = [0, 1, 2, 3, 2, 1, 2, 3]
    for i in range(16):
        if i % 8 == 7 or rng.random() < 0.28:  # leave air: the figure asks, it does not chatter
            continue
        note = chord[order[i % 8]] + 12 + (2 if i % 8 == 6 else 0)  # the step up at the end is the question
        ev.append((i * eighth, note, "pluck", 0.05 + 0.015 * (i % 4 == 0), 0.35 + 0.3 * (i % 2)))
    return ev


def _tense(rng, chord, bar):
    ev = [(0.0, _root(chord) - 12 if _root(chord) > 40 else _root(chord), "drone", 0.09, 0.5)] + [(0.0, m, "pad", 0.02, 0.5) for m in chord[1:]]
    for k in range(int(bar / 1.5)):
        ev += [(k * 1.5, 31, "pulse", 0.1, 0.5), (k * 1.5 + 0.28, 31, "pulse", 0.065, 0.5)]
        if rng.random() < 0.3:
            ev.append((k * 1.5 + 0.75 + 0.3 * rng.random(), chord[rng.integers(1, len(chord))] + 24 + int(rng.integers(0, 2)), "glass", 0.035, 0.2 + 0.6 * rng.random()))
    return ev


def _warm(rng, chord, bar):
    ev = [(0.0, m, "warmpad", 0.05, 0.5) for m in chord] + [(0.0, _root(chord), "bass", 0.08, 0.5), (bar / 2, _root(chord) + 7, "bass", 0.06, 0.5)]
    quarter = bar / 8
    for i in range(8):
        if rng.random() < 0.8:
            ev.append((i * quarter + 0.02 * rng.random(), chord[(i * 2 + int(rng.integers(0, 2))) % len(chord)] + 12, "nylon", 0.05, 0.3 + 0.4 * rng.random()))
    return ev


def _playful(rng, chord, bar):
    beat = bar / 4
    root = _root(chord)
    ev = [(0.0, root, "bass", 0.09, 0.5), (2 * beat, root + 7, "bass", 0.08, 0.5)]
    for b in (1, 3):
        ev += [(b * beat, m + 12, "stab", 0.03, 0.42 + 0.16 * (j % 2)) for j, m in enumerate(chord[1:])]
    scale = sorted({m % 12 for m in chord} | {(chord[0] + 2) % 12})
    for i in range(8):
        if rng.random() < 0.6:
            pc = scale[int(rng.integers(0, len(scale)))]
            ev.append((i * beat / 2, 72 + pc, "pluck", 0.055, 0.3 + 0.4 * rng.random()))
    return ev


MOODS = {
    # name: seconds per chord, chords (midi notes), events, description
    "calm": {"bar": 8.0, "chords": [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 52, 59]], "events": _calm, "tail": 2.0,
             "help": "slow pad, sparse music-box notes"},
    "curious": {"bar": 4.8, "chords": [[50, 53, 57, 60], [43, 50, 53, 59], [45, 52, 55, 60], [41, 48, 52, 57]], "events": _curious, "tail": 2.0,
                "help": "light pad and a plucked figure that keeps asking, 100 bpm"},
    "tense": {"bar": 6.0, "chords": [[45, 52, 59, 60], [41, 48, 52, 59], [38, 50, 53, 59], [40, 52, 56, 62]], "events": _tense, "tail": 3.0,
              "help": "low drone, slow double pulse, a few glassy notes"},
    "warm": {"bar": 6.4, "chords": [[41, 48, 52, 57], [38, 50, 53, 57], [34, 50, 53, 57], [36, 48, 53, 58]], "events": _warm, "tail": 2.0,
             "help": "fuller pad, gentle bass, soft plucked quarters, 75 bpm"},
    "playful": {"bar": 2.0, "chords": [[48, 52, 55, 57], [41, 53, 57, 62], [43, 50, 53, 59], [48, 52, 55, 57]], "events": _playful, "tail": 0.0,
                "help": "bass on one and three, off-beat stabs, a marimba line, 120 bpm"},
}


def _tone(cache, timbre, note, dur):
    key = (timbre, note, round(dur, 4))
    if key not in cache:
        cache[key] = TIMBRES[timbre](midi(note), dur)
    return cache[key]


def render_mood(mood, t0, t1, seed, anchor):
    """One mood from t0 to t1 (seconds) as stereo, at its working level, with no fades. Bars
    are counted from `anchor` (the segment start); the bar before t0 is included so its
    sustained notes are already sounding when the window opens."""
    spec = MOODS[mood]
    buf = np.zeros((int(round((t1 - t0) * SR)), 2))
    cache = {}
    bar = spec["bar"]
    for k in range(int(np.floor((t0 - anchor) / bar)) - 1, int(np.ceil((t1 - anchor) / bar))):
        chord = spec["chords"][k % len(spec["chords"])]
        rng = _rng("music", seed, mood, round(anchor, 3), k)
        for off, note, timbre, amp, pan in spec["events"](rng, chord, bar):
            x = _tone(cache, timbre, note, bar + spec["tail"] if timbre in STEREO else NOTE_SECONDS[timbre])
            clip = x * amp if timbre in STEREO else _pan(x, pan) * amp
            dsp.place(buf, clip, int(round((anchor + k * bar + off - t0) * SR)))
    level = dsp.active_level_db(buf)
    return buf * dsp.lin(TARGET_RMS_DB - level) if level > -100 else buf


def merge_segments(segments):
    """Sort, drop empty ones and join neighbours that share a mood."""
    out = []
    for s in sorted((dict(s) for s in segments if s["end"] > s["start"]), key=lambda s: s["start"]):
        if out and out[-1]["mood"] == s["mood"] and s["start"] - out[-1]["end"] < 1e-6:
            out[-1]["end"] = s["end"]
        else:
            out.append(s)
    return out


def chord_at(segments, t):
    """(mood, chord) sounding at time t, or (None, None) when the music is off there."""
    for s in merge_segments(segments):
        if s["mood"] and s["start"] <= t < s["end"]:
            spec = MOODS[s["mood"]]
            k = int((t - s["start"]) // spec["bar"])
            return s["mood"], spec["chords"][k % len(spec["chords"])]
    return None, None


def stinger(chord, kind="reveal"):
    """A short figure in the given chord, stereo, peak 1.0: "reveal" climbs three notes,
    "payoff" climbs four and holds the top."""
    chord = chord or MOODS["calm"]["chords"][0]
    notes = [chord[1] + 24, chord[2] + 24, chord[3] + 24] if kind == "reveal" else [chord[0] + 24, chord[1] + 24, chord[2] + 24, chord[0] + 36]
    step = 0.09 if kind == "reveal" else 0.12
    n = int((step * len(notes) + 2.2) * SR)
    buf = np.zeros((n, 2))
    for i, note in enumerate(notes):
        dsp.place(buf, _pan(box(midi(note), 2.0), 0.4 + 0.2 * (i % 2)) * (0.7 + 0.1 * i), int(i * step * SR))
    buf = dsp.fade(buf, 0.0, 0.3)
    return buf / (dsp.peak(buf) or 1.0)


def render(segments, total, seed=0, stingers=(), silences=(), xfade=2.5, fade_in=2.0, fade_out=3.0):
    """The music track for a video: stereo float array of `total` seconds.

    segments  [{"start", "end", "mood"}] in seconds; mood None (or a missing stretch) is silence
    stingers  [{"t", "kind": "reveal" | "payoff", "db"?}] short figures in the chord at that time
    silences  [(start, end, fade_out, fade_in)] motivated silences: the music dips to nothing
    xfade     seconds of crossfade where the mood changes
    """
    n = int(round(total * SR))
    out = np.zeros((n, 2))
    segs = merge_segments(segments)
    for s in segs:
        if not s["mood"]:
            continue
        if s["mood"] not in MOODS:
            raise KeyError(f"unknown music mood '{s['mood']}' (have: {', '.join(MOODS)})")
        a = max(0.0, s["start"] - xfade / 2)
        b = min(total, s["end"] + xfade / 2)
        if b <= a:
            continue
        part = render_mood(s["mood"], a, b, seed, anchor=s["start"])
        part = dsp.fade(part, 0.0 if a == 0.0 else min(xfade, b - a), 0.0 if b >= total else min(xfade, b - a), equal_power=True)
        dsp.place(out, part, int(round(a * SR)))
    for st in stingers:
        _, chord = chord_at(segs, st["t"])
        clip = stinger(chord, st.get("kind", "reveal")) * dsp.lin(st.get("db", -14.0))
        dsp.place(out, clip, int(round(st["t"] * SR)))
    if silences:
        out *= dsp.cut_gain(n, silences)[:, None]
    out = dsp.fade(out, fade_in, fade_out)
    top = dsp.peak(out)
    return out * (0.9 / top) if top > 0.9 else out


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0] == "moods":
        for name, spec in MOODS.items():
            print(f"{name:<8} {spec['help']}")
        return 0
    mood = argv[argv.index("--mood") + 1] if "--mood" in argv else "calm"
    seed = int(argv[argv.index("--seed") + 1]) if "--seed" in argv else 0
    seconds = float(argv[0])
    dsp.write_wav(argv[1], render([{"start": 0.0, "end": seconds, "mood": mood}], seconds, seed))
    print(f"wrote {argv[1]} ({seconds:g} s, {mood}, seed {seed})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
