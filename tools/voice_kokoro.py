"""Kokoro voice provider: local and free (the kokoro-onnx package and its model files).

Settings: "voice" (for example am_michael), "speed", "lang", "modelDir", "model", "voices".
Interface: tools/voice_base.py.

Kokoro gives no word timings. They are estimated: the clip is split into phrases at its silences,
the phrases are matched to the punctuation phrases of the text, and the words inside a phrase share
its time in proportion to their length (good to about 0.1 s, enough for word-by-word captions).
"""
from __future__ import annotations

import importlib.util
import io
import re
import threading
import wave
from pathlib import Path

from voice_base import Clip, VoiceError

EXT = "wav"
SR = 24000
CONCURRENCY = 1
_model = None
_lock = threading.Lock()


def model_files(settings: dict) -> tuple[Path, Path]:
    d = Path(str(settings.get("modelDir") or "~/.cache/inkframe/kokoro")).expanduser()
    return d / str(settings.get("model") or "kokoro-v1.0.onnx"), d / str(settings.get("voices") or "voices-v1.0.bin")


def key(text: str, settings: dict) -> str:
    return f"kokoro|{settings.get('voice')}|{settings.get('speed', 1.0)}|{settings.get('lang', 'en-us')}|{text}"


def describe(settings: dict) -> dict:
    return {"engine": "kokoro", "voice": settings.get("voice"), "speed": settings.get("speed", 1.0)}


def check(settings: dict) -> str | None:
    if not settings.get("voice"):
        return "the kokoro provider has no voice set"
    if importlib.util.find_spec("kokoro_onnx") is None:
        return "the Python package kokoro-onnx is not installed in the engine venv (.venv/bin/pip install kokoro-onnx)"
    missing = [str(f) for f in model_files(settings) if not f.exists()]
    if missing:
        return "Kokoro model file missing: " + ", ".join(missing) + ' (set "modelDir" on the provider, or download the model there)'
    return None


def beat_settings(settings: dict, override: dict) -> dict:
    return {**settings, "speed": override["speed"]} if "speed" in override else settings


def estimate(chars: int, settings: dict) -> str:
    return "free (local)"


def status(settings: dict) -> list[str]:
    out = ["needs no key (local model)",
           "python package kokoro-onnx: " + ("installed" if importlib.util.find_spec("kokoro_onnx") else "MISSING (.venv/bin/pip install kokoro-onnx)")]
    return out + [f"model file {f}: " + ("present" if f.exists() else "MISSING") for f in model_files(settings)]


def _kokoro(settings: dict):
    global _model
    with _lock:
        if _model is None:
            from kokoro_onnx import Kokoro
            model, voices = model_files(settings)
            _model = Kokoro(str(model), str(voices))
        return _model


def trim(a, sr: int = SR, floor: float = 0.008):
    """Cut the silence around the speech, keeping 20 ms before and 60 ms after."""
    import numpy as np
    idx = np.where(np.abs(a) > floor)[0]
    return a[max(0, idx[0] - int(0.02 * sr)): idx[-1] + int(0.06 * sr)] if len(idx) else a


def segments(a, sr: int = SR, min_sil: float = 0.12) -> list[list[float]]:
    """Voiced stretches of the clip as [start, end] in seconds, split at silences of `min_sil` or more."""
    import numpy as np
    hop = sr // 100
    e = np.array([np.sqrt(np.mean(a[i:i + hop] ** 2)) for i in range(0, len(a), hop)])
    if not len(e):
        return []
    thr = max(0.006, np.percentile(e, 60) * 0.12)
    voiced = e > thr
    segs, start, sil = [], None, 0
    for i, v in enumerate(voiced):
        if v:
            if start is None:
                start = i
            sil = 0
        elif start is not None:
            sil += 1
            if sil >= int(min_sil * 100):
                segs.append([start / 100, (i - sil + 1) / 100])
                start, sil = None, 0
    if start is not None:
        segs.append([start / 100, len(voiced) / 100])
    return segs


def word_times(text: str, a, sr: int = SR) -> list[dict]:
    """Estimated word timings: [{"w", "s", "e"}] in seconds from the start of the clip."""
    import numpy as np
    phrases = [p.strip() for p in re.split(r"(?<=[.,?!:;])\s+", text) if p.strip()]
    segs = segments(a, sr) or [[0, len(a) / sr]]
    # merge the closest segments until the counts match (or give up and use one span)
    while len(segs) > len(phrases):
        gaps = [segs[i + 1][0] - segs[i][1] for i in range(len(segs) - 1)]
        j = int(np.argmin(gaps))
        segs[j] = [segs[j][0], segs[j + 1][1]]
        del segs[j + 1]
    if len(segs) < len(phrases):
        segs, phrases = [[segs[0][0], segs[-1][1]]], [text]
    out = []
    for ph, (s0, s1) in zip(phrases, segs):
        ws = ph.split()
        weights = [len(re.sub(r"[^A-Za-z0-9$]", "", w)) + 1.5 for w in ws]
        tot, t = sum(weights), s0
        for w, k in zip(ws, weights):
            d = (s1 - s0) * k / tot
            out.append({"w": w.strip(".,?!:;\"'()"), "s": round(t, 3), "e": round(t + d, 3)})
            t += d
    return [w for w in out if w["w"]]


def wav_bytes(a, sr: int = SR) -> bytes:
    import numpy as np
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def synthesize(text: str, settings: dict, *, prev=None, next=None, label: str = "") -> Clip:
    try:
        a, sr = _kokoro(settings).create(text, voice=settings["voice"],
                                         speed=float(settings.get("speed", 1.0)), lang=settings.get("lang", "en-us"))
    except Exception as e:  # noqa: BLE001  (a model or runtime error is final for this run)
        raise VoiceError(f"Kokoro could not synthesize {label}: {type(e).__name__}: {e}") from e
    a = trim(a, sr)
    words = word_times(text, a, sr)
    if not len(a) or not words:
        raise VoiceError(f"Kokoro returned empty audio for {label}")
    return Clip(wav_bytes(a, sr), words)
