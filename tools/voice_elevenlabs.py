"""ElevenLabs voice provider. Settings: "voice" (the voice_id), "model", "voice_settings", "env"
(the variable that holds the key), "ledger" (the local credit ledger, under voice.configDir),
"limit" (credits per billing cycle), "lowWaterShare", "creditsPerVideo".
Interface: tools/voice_base.py; client and ledger: tools/elevenlabs.py."""
from __future__ import annotations

import json
from pathlib import Path

import elevenlabs as el
from voice_base import Clip, OutOfBudget, VoiceError

EXT = "mp3"
SR = el.SAMPLE_RATE
CONCURRENCY = 2  # well inside the concurrency limit of the smallest paid plan
DEFAULT_ENV = "ELEVENLABS_API_KEY"


def ledger_of(settings: dict, c=None) -> el.Ledger:
    p = Path(str(settings.get("ledger") or "elevenlabs_usage.json")).expanduser()
    if not p.is_absolute():
        if c is None:
            from _ctx import ctx
            c = ctx()
        p = Path(c.voice()["configDir"]) / p
    return el.Ledger(p, int(settings.get("limit") or 0))


def low_water(settings: dict, led: dict) -> int:
    """Warn below this many credits: "lowWater", else "lowWaterShare" of the plan."""
    if settings.get("lowWater"):
        return int(settings["lowWater"])
    return int(float(settings.get("lowWaterShare") or 0) * int(led.get("limit") or 0))


def key(text: str, settings: dict) -> str:
    return (f"elevenlabs|{settings.get('voice')}|{settings.get('model')}|"
            f"{json.dumps(settings.get('voice_settings') or {}, sort_keys=True)}|{text}")


def describe(settings: dict) -> dict:
    return {"engine": "elevenlabs", "voice": settings.get("voice"), "model": settings.get("model"),
            "settings": settings.get("voice_settings") or {}}


def key_file(settings: dict, c=None) -> Path:
    p = Path(str(settings.get("keyFile") or "elevenlabs.env")).expanduser()
    if p.is_absolute():
        return p
    if c is None:
        from _ctx import ctx
        c = ctx()
    return Path(c.voice()["configDir"]) / p


def check(settings: dict) -> str | None:
    env = settings.get("env") or DEFAULT_ENV
    name = settings.get("name") or "elevenlabs"
    if not el.api_key(env):
        return "\n".join([
            f"{env} is not set, so the voice provider '{name}' cannot be used.",
            f"Put the key in the environment, or in the key file {key_file(settings)} as one line:",
            f"    {env}=<the key>",
            "The owner or the assistant puts it there by hand. Inkframe never asks for a key, never prints one",
            f'and never writes one. Another file: "voice.providers.{name}.keyFile" in inkframe.config.json.'])
    if not el.has_requests():
        return el.NO_REQUESTS
    if not settings.get("voice"):
        return (f'no ElevenLabs voice id is configured: set "voice.providers.{name}.voice" in inkframe.config.json '
                '(or "voice": {"voice": "<id>"} in script.json)')
    if str(settings["voice"]).endswith("Neural"):
        return f'"{settings["voice"]}" is an edge-tts voice, not an ElevenLabs voice id (use the edge provider)'
    if not el.valid_voice_id(settings["voice"]):
        return f'"{settings["voice"]}" is not an ElevenLabs voice id (10 to 40 letters and digits): check "voice.providers.{name}.voice"'
    return None


def beat_settings(settings: dict, override: dict) -> dict:
    return {**settings, "voice_settings": {**(settings.get("voice_settings") or {}), **override}}


def estimate(chars: int, settings: dict) -> str:
    return f"up to {chars:,} credits (one per character at most; the real cost is often lower)"


def status(settings: dict) -> list[str]:
    env = settings.get("env") or DEFAULT_ENV
    present = bool(el.api_key(env))
    out = [f"key {env}: " + ("present" if present else f"MISSING (environment, or one line {env}=<the key> in {key_file(settings)})"),
           "voice id: " + (str(settings.get("voice")) if settings.get("voice") else "NOT SET")]
    rem, src = el.remaining_credits(ledger_of(settings), env)
    out.append("credits left: " + (f"{rem:,}" if rem is not None else "unknown") + f" ({src})")
    return out


def precheck(chars: int, settings: dict, owner: str) -> list[str]:
    ledger = ledger_of(settings)
    rem, src = el.remaining_credits(ledger, settings.get("env") or DEFAULT_ENV)
    if rem is None:
        return [f"ElevenLabs: remaining credits unknown ({src} has no limit): no check before this run."]
    print(f"ElevenLabs: {chars:,} characters to synthesize (upper bound for the credit cost). Remaining: {rem:,} ({src}).")
    if chars > rem:
        raise OutOfBudget([f"NOT ENOUGH ELEVENLABS CREDITS: need up to {chars:,}, have {rem:,}.",
                           "Nothing was generated and nothing was spent.",
                           f"{owner} decides: a bigger plan, waiting for the renewal date (inkframe credits),",
                           "a shorter script, or another voice provider for this video."])
    low = low_water(settings, ledger.load())
    if low and rem - chars < low:
        per = int(settings.get("creditsPerVideo") or 0)
        return [f"CREDITS RUNNING LOW: after this run about {rem - chars:,} credits will be left (under {low:,}).",
                f"{owner} should know now." + (f" One video needs about {per:,} credits." if per else ""),
                "A plan upgrade is the owner's decision."]
    return []


def synthesize(text: str, settings: dict, *, prev=None, next=None, label: str = "") -> Clip:
    try:
        audio, words, cost = el.synth(text, settings["voice"], settings.get("model") or "eleven_multilingual_v2",
                                      settings.get("voice_settings") or {}, prev, next, label, ledger_of(settings),
                                      settings.get("env") or DEFAULT_ENV)
    except el.TTSError as e:
        raise VoiceError(str(e)) from e
    return Clip(audio, words, cost)
