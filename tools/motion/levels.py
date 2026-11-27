"""Write <video>/speech-levels.json: the per-frame level of the dry voice (audio/narration.wav).

  {"fps": 30, "frames": N, "levels": [0..1 per frame]}

A level is the RMS of the frame's samples, normalized by the `levelPercentile` percentile of the voiced
frames and clipped to 1. The rig's mouth (Character `speechLevels`) is closed below 0.09. Uses numpy and
the standard `wave` module only.
"""
from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import numpy as np

try:
    from motion.common import ctx, load_json, settings
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from motion.common import ctx, load_json, settings


def read_wav(path: Path) -> tuple[np.ndarray, int]:
    """Mono float samples in -1..1 and the sample rate (8, 16, 24 or 32-bit PCM)."""
    with wave.open(str(path), "rb") as w:
        n, ch, width, rate = w.getnframes(), w.getnchannels(), w.getsampwidth(), w.getframerate()
        raw = w.readframes(n)
    if width == 1:
        x = (np.frombuffer(raw, dtype=np.uint8).astype(np.float64) - 128) / 128
    elif width == 2:
        x = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768
    elif width == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        x = np.where(v >= 1 << 23, v - (1 << 24), v).astype(np.float64) / (1 << 23)
    elif width == 4:
        x = np.frombuffer(raw, dtype="<i4").astype(np.float64) / 2147483648
    else:
        raise ValueError(f"unsupported sample width {width}")
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    return x, rate


def levels(x: np.ndarray, rate: int, fps: int = 30, percentile: float = 95, floor: float = 1e-4) -> list[float]:
    """Per-frame levels 0..1."""
    n = int(np.ceil(len(x) * fps / rate)) if len(x) else 0
    out = np.zeros(n)
    for i in range(n):
        a, b = int(i * rate / fps), int((i + 1) * rate / fps)
        seg = x[a:b]
        out[i] = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
    voiced = out[out > floor]
    ref = float(np.percentile(voiced, percentile)) if len(voiced) else 0.0
    if ref <= floor:
        return [0.0] * n
    return [round(float(v), 4) for v in np.clip(out / ref, 0, 1)]


def main(argv: list[str]) -> int:
    c = ctx(argv[0] if argv and not argv[0].startswith("--") else None)
    if not c.video:
        raise SystemExit("usage: levels.py <video>")
    wav = c.video / "audio" / "narration.wav"
    if not wav.exists():
        raise SystemExit(f"{wav} is missing. Run: inkframe voice {c.video.name}")
    tl = load_json(c.video / "timeline.json") or {}
    fps = int(tl.get("fps") or 30)
    x, rate = read_wav(wav)
    lv = levels(x, rate, fps, float(settings(c).get("levelPercentile", 95)))
    (c.video / "speech-levels.json").write_text(json.dumps({"fps": fps, "frames": len(lv), "levels": lv}))
    voiced = sum(1 for v in lv if v >= 0.09)
    print(f"wrote speech-levels.json: {len(lv)} frames, {voiced} with the mouth open")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
