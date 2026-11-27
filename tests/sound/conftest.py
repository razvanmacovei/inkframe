"""Shared fixtures for the sound tests. Nothing here touches the network."""
import hashlib
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
for p in (ROOT / "sound", ROOT / "sound" / "synth", ROOT / "sound" / "tools", ROOT / "tools"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))


def fake_bytes(name, n=2048):
    """Deterministic stand-in bytes for a library file."""
    seed = hashlib.sha256(name.encode()).digest()
    return (seed * (n // len(seed) + 1))[:n]


def catalog_asset(aid, kind="sfx", category="ui-feedback", license_id="CC0-1.0", **over):
    data = fake_bytes(aid)
    required = license_id != "CC0-1.0"
    a = {
        "id": aid, "title": aid.replace("-", " ").title(), "kind": kind, "category": category,
        "tags": ["click", chr(0x53CD) + chr(0x9988)], "author": "Some Author", "source_id": "pack",
        "source_url": "https://example.org/pack", "path": f"audio/pack/{aid}.ogg",
        "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "duration": 0.25,
        "license": {
            "id": license_id, "url": "https://example.org/license", "attribution_required": required,
            "attribution": f"Pack {chr(0x2014)} Some Author ({license_id}). Original audio unchanged.",
            "commercial_use": True, "redistribution": True, "modifications_allowed": True,
        },
        "roles": ["diagram-feedback"], "style_hints": ["B1"],
    }
    a.update(over)
    return a


@pytest.fixture
def catalog():
    music = catalog_asset(
        "bgm-test-track", kind="music", category="warm", license_id="CC-BY-4.0", roles=["warm-bed"],
        tags=["warm", "calm"], source_url="https://example.org/music?isrc=USABC1234567",
        official_metadata={"bpm": "82", "feel": "Bright, Calming, Relaxed"}, duration=120.0)
    music["license"]["attribution"] = ('"Test Track" Some Composer (example.org)\nLicensed under Creative Commons: By Attribution 4.0 License\n'
                                       "Source: https://example.org/music?isrc=USABC1234567\nLibrary copy: original MP3 unchanged. Disclose edits.")
    return {"verified_at": "2026-01-01", "assets": [
        catalog_asset("pack-click-001"),
        catalog_asset("pack-click-002", tags=["select"]),
        catalog_asset("pack-swish-1", kind="transition", category="whoosh", roles=["motion-transition"], tags=["swish"]),
        catalog_asset("pack-jingle-1", kind="stinger", category="musical-stinger", roles=["musical-payoff"], tags=["pizzicato"]),
        catalog_asset("pack-rain-loop", category="weather-rain", roles=["environment-bed"], tags=["weather-rain"], duration=20.0, loopable_from_source=True),
        catalog_asset("pack-rimshot", category="comedy-percussion", roles=["comic-reaction", "comic-punctuation"], license_id="CC-BY-3.0", tags=["comedy-percussion"]),
        music,
    ]}


@pytest.fixture
def lock(catalog):
    import build_lock

    built = build_lock.build(catalog, expected=None)
    built["by_id"] = {a["id"]: a for a in built["assets"]}
    return built


@pytest.fixture
def downloader():
    """A stand-in for the HTTP download: writes the expected bytes, or wrong ones on request."""
    class Fake:
        def __init__(self):
            self.calls = []
            self.corrupt = set()
            self.truncate = set()

        def __call__(self, url, dest):
            self.calls.append(url)
            aid = Path(url).stem
            data = fake_bytes(aid)
            if aid in self.corrupt:
                data = bytes([data[0] ^ 1]) + data[1:]
            if aid in self.truncate:
                data = data[:100]
            Path(dest).write_bytes(data)

    return Fake()


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """No test may download: the real downloader is replaced by one that fails."""
    import library

    def refuse(url, dest, session=None, max_bytes=None):
        raise AssertionError(f"a test tried to download {url}")

    monkeypatch.setattr(library, "http_download", refuse)


def make_video(folder, script_scenes=None, top=None):
    """A small synthetic video: a tone-burst 'voice' with word timings, two scenes, four beats.
    Returns the timeline. Words are 0.32 s long, 0.08 s apart; beats are 1.2 s apart."""
    import json

    import numpy as np

    import dsp

    sr = dsp.SR
    texts = ["one two three four five", "six seven eight nine ten", "red green blue pink gold", "ant bee cat dog eel"]
    voice = np.zeros(int(24 * sr))
    t, beats = 0.4, []
    for bi, text in enumerate(texts):
        words, start = [], t
        for w in text.split():
            i0, i1 = int(t * sr), int((t + 0.32) * sr)
            tt = np.arange(i1 - i0) / sr
            voice[i0:i1] += 0.5 * np.sin(2 * np.pi * (140 + 20 * bi) * tt) * np.hanning(i1 - i0) * (1 + 0.3 * np.sin(2 * np.pi * 700 * tt))
            words.append({"w": w, "s": round(t, 3), "e": round(t + 0.32, 3)})
            t += 0.4
        beats.append({"text": text, "start": round(start, 3), "dur": round(t - start, 3), "words": words})
        t += 1.2
    folder = Path(folder)
    dsp.write_wav(folder / "audio" / "narration.wav", voice[: int((t + 0.5) * sr)], sr)
    timeline = {"fps": 30, "total": round(t + 1.5, 3), "audioDur": round(t + 0.5, 3), "leadIn": 0.4, "scenes": [
        {"id": "one", "chapter": "A", "start": 0.4, "end": beats[1]["start"] + beats[1]["dur"], "beats": beats[:2]},
        {"id": "two", "chapter": "B", "start": beats[2]["start"], "end": t, "beats": beats[2:]}]}
    (folder / "timeline.json").write_text(json.dumps(timeline, indent=1))
    scenes = script_scenes or [
        {"id": "one", "chapter": "A", "sound": {"music": "warm", "bed": "synth:room"}, "beats": [
            {"text": texts[0], "sound": [{"cue": "transition"}, {"cue": "reveal", "at": "word:3"}]},
            {"text": texts[1], "sound": [{"cue": "ding", "at": "after"}]}]},
        {"id": "two", "chapter": "B", "sound": {"music": "tense"}, "beats": [
            {"text": texts[2], "sound": "cut"},
            {"text": texts[3], "sound": [{"cue": "reveal"}, {"cue": "gag", "at": "after"}]}]}]
    script = {"title": "A test video", "scenes": scenes}
    if top is not None:
        script["sound"] = top
    (folder / "script.json").write_text(json.dumps(script, indent=1))
    return timeline
