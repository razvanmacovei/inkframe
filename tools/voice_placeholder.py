"""Placeholder voice provider: no network, no key, no cost. Every word is a short soft tone at a
fixed reading rate, with exact word timings, so the timeline, the sound step, a render and the QA
loudness checks behave as with a real voice. For layout, previews before a key exists, and tests.
A placeholder narration is never the channel's voice: inkframe qa warns like any non-default voice.

Settings: "wps" (words per second, default 2.8), "pitch" (Hz, default 180), "level" (dBFS of the
tone, default -16), "speed" (a beat's speed scales the rate). Interface: tools/voice_base.py.
"""
from __future__ import annotations

import io
import math
import re
import struct
import wave

from voice_base import Clip

EXT = "wav"
SR = 24000
CONCURRENCY = 4


def _f(settings: dict, name: str, default: float) -> float:
    try:
        return float(settings.get(name, default))
    except (TypeError, ValueError):
        return default


def key(text: str, settings: dict) -> str:
    knobs = [_f(settings, "wps", 2.8), _f(settings, "pitch", 180), _f(settings, "level", -16), _f(settings, "speed", 1.0)]
    return f"placeholder|{settings.get('voice') or 'tone'}|{knobs}|{text}"


def describe(settings: dict) -> dict:
    return {"engine": "placeholder", "voice": settings.get("voice") or "tone", "wps": _f(settings, "wps", 2.8)}


def check(settings: dict) -> str | None:
    return None


def estimate(chars: int, settings: dict) -> str:
    return "free (placeholder tones, no voice)"


def status(settings: dict) -> list[str]:
    return ["needs no key and no network: a soft tone per word (layout, previews, tests)"]


def words_of(text: str) -> list[str]:
    return re.findall(r"\S+", text)


def synthesize(text: str, settings: dict, *, prev=None, next=None, label: str = "") -> Clip:
    rate = _f(settings, "wps", 2.8) * _f(settings, "speed", 1.0)
    pitch, amp = _f(settings, "pitch", 180), 10 ** (_f(settings, "level", -16) / 20)
    per = 1.0 / max(rate, 0.1)
    head, tail = 0.08, 0.2
    words, samples = [], []
    t = head
    for i, w in enumerate(words_of(text)):
        tone = per * 0.78
        words.append({"w": w, "s": round(t, 3), "e": round(t + tone, 3)})
        t += per
    total = t + tail
    n = int(total * SR)
    buf = [0.0] * n
    for k, wd in enumerate(words):
        a, b = int(wd["s"] * SR), int(wd["e"] * SR)
        f = pitch * (1 + 0.06 * (k % 3))
        for j in range(a, min(b, n)):
            x = (j - a) / max(1, b - a)
            env = math.sin(math.pi * x)  # a soft swell, no clicks
            buf[j] = amp * env * (0.7 * math.sin(2 * math.pi * f * j / SR) + 0.3 * math.sin(4 * math.pi * f * j / SR))
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, v)) * 32767)) for v in buf))
    return Clip(out.getvalue(), words)
