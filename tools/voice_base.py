"""Voice providers behind one interface.

A provider is a module `voice_<kind>.py` with:

    EXT                               the audio file extension it produces ("mp3" or "wav")
    SR                                its sample rate
    CONCURRENCY                       how many requests may run at once (settings["concurrency"] wins)
    key(text, settings) -> str        the cache key of a line: provider, voice, settings and text
    describe(settings) -> dict        what goes into timeline.json "tts"
    check(settings) -> str | None     why the provider cannot run right now (no key, no model, no
                                      package), or None when it is ready. No network.
    synthesize(text, settings, *, prev=None, next=None, label="") -> Clip
                                      the audio of one line and its word timings; raises VoiceError
                                      when the request failed for good
    precheck(chars, settings, owner) -> list[str]    optional: called once before any request with the
                                      characters about to be sent. Returns warning lines, or raises
                                      OutOfBudget when they do not fit.
    beat_settings(settings, override) -> dict        optional: the settings of one line, given the beat's
                                      "voice" override (speed, stability, style, similarity_boost)
    estimate(chars, settings) -> str                 optional: what `chars` characters would cost
    status(settings) -> list[str]                    optional: key or model presence, credits left

`settings` is the provider's entry of the voice config (ctx().voice()["providers"][name]) with the
video's own voice fields merged over it. Word timings are [{"w", "s", "e"}] in seconds from the
start of the clip.
"""
from __future__ import annotations

import importlib
from dataclasses import dataclass, field

KINDS = ("elevenlabs", "edge", "kokoro", "placeholder")
BEAT_KEYS = ("speed", "stability", "style", "similarity_boost")  # what one beat may override


class VoiceError(Exception):
    """A request that failed for good (after retries, or not retryable)."""


class OutOfBudget(Exception):
    """The lines to synthesize do not fit the remaining credits. `lines` is the message to show."""

    def __init__(self, lines):
        super().__init__(lines[0] if lines else "out of budget")
        self.lines = list(lines)


@dataclass
class Clip:
    audio: bytes
    words: list = field(default_factory=list)
    cost: int = 0


def get(kind: str):
    """The provider module of a kind."""
    if kind not in KINDS:
        raise SystemExit(f'unknown voice provider kind "{kind}" (known: {", ".join(KINDS)})')
    return importlib.import_module(f"voice_{kind}")


def beat_settings(mod, settings: dict, override: dict | None) -> dict:
    """The settings of one line: the video's settings with the beat's "voice" override applied."""
    override = {k: v for k, v in (override or {}).items() if k in BEAT_KEYS}
    if not override:
        return settings
    if hasattr(mod, "beat_settings"):
        return mod.beat_settings(settings, override)
    return {**settings, **override}
