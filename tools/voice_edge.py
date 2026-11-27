"""edge-tts voice provider (free, unofficial endpoint). Settings: "voice" (for example
en-US-AndrewNeural) and "rate" (for example "-3%"). Interface: tools/voice_base.py."""
from __future__ import annotations

import asyncio
import importlib.util
import sys
import time

from voice_base import Clip, VoiceError

EXT = "mp3"
SR = 24000
CONCURRENCY = 3
RETRIES = 6


def key(text: str, settings: dict) -> str:
    return f"edge|{settings.get('voice')}|{settings.get('rate', '+0%')}|{text}"


def describe(settings: dict) -> dict:
    return {"engine": "edge", "voice": settings.get("voice"), "rate": settings.get("rate", "+0%")}


def check(settings: dict) -> str | None:
    if not settings.get("voice"):
        return "the edge provider has no voice set"
    if importlib.util.find_spec("edge_tts") is None:
        return "the Python package edge-tts is not installed (inkframe setup)"
    return None


def beat_settings(settings: dict, override: dict) -> dict:
    """edge-tts only has a rate: a beat "speed" of 1.1 adds 10 points to the configured rate."""
    if "speed" not in override:
        return settings
    base = float(str(settings.get("rate", "+0%")).rstrip("%") or 0)
    return {**settings, "rate": f"{round(base + (float(override['speed']) - 1) * 100):+d}%"}


def estimate(chars: int, settings: dict) -> str:
    return "free"


def status(settings: dict) -> list[str]:
    return ["needs no key (free, unofficial endpoint, needs the network)",
            "python package edge-tts: " + ("installed" if importlib.util.find_spec("edge_tts") else "MISSING (inkframe setup)")]


async def _once(text: str, settings: dict) -> Clip:
    import edge_tts

    com = edge_tts.Communicate(text, settings["voice"], rate=settings.get("rate", "+0%"), boundary="WordBoundary")
    audio, words = bytearray(), []
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            audio += chunk["data"]
        elif chunk["type"] == "WordBoundary":
            words.append({"w": chunk["text"], "s": chunk["offset"] / 1e7, "e": (chunk["offset"] + chunk["duration"]) / 1e7})
    if len(audio) < 1000 or not words:
        raise RuntimeError("empty audio")
    return Clip(bytes(audio), words)


def synthesize(text: str, settings: dict, *, prev=None, next=None, label: str = "", retries: int = RETRIES) -> Clip:
    last = ""
    for attempt in range(retries):
        try:
            return asyncio.run(_once(text, settings))
        except Exception as e:  # noqa: BLE001  (network hiccups of an unofficial endpoint)
            last = f"{type(e).__name__}: {e}"
            print(f"  retry {attempt + 1} for {label}: {last}", file=sys.stderr)
            time.sleep(2 + attempt * 3)
    raise VoiceError(f"edge-tts failed after {retries} attempts: {last}")
