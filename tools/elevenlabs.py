"""ElevenLabs text-to-speech client and the local credit ledger.

Used by tools/voice_elevenlabs.py. Run directly to see the credit state:

    inkframe credits        (python tools/elevenlabs.py credits)

The API key is read from the environment only (the variable named by the provider's "env"
setting; the CLI loads it from the provider's key file). It is never printed or written anywhere.

Credits: a key with only the Text-to-Speech scope cannot read /v1/user/subscription (401). Then the
local ledger is the source of truth: a JSON file outside the repo (the provider's "ledger" setting,
under voice.configDir). Every request adds its `character-cost` response header (or the length of
the text when the header is missing) to the ledger. The plan size is the provider's "limit"
setting (credits per billing cycle); with no limit the remaining credits are unknown and the
check before a run is skipped.
"""
from __future__ import annotations

import base64
import binascii
import datetime as dt
import json
import os
import re
import sys
import threading
import time
from pathlib import Path
from urllib.parse import quote

API = "https://api.elevenlabs.io/v1"
OUTPUT_FORMAT = "mp3_44100_128"
SAMPLE_RATE = 44100

_lock = threading.Lock()


class TTSError(Exception):
    """A request that failed for good (after retries, or not retryable)."""


VOICE_ID = re.compile(r"[A-Za-z0-9]{10,40}")
NO_REQUESTS = "the Python package 'requests' is not installed in the engine's .venv: run inkframe setup"


def valid_voice_id(voice_id) -> bool:
    """An ElevenLabs voice id: 10 to 40 letters and digits. Anything else never reaches a URL."""
    return isinstance(voice_id, str) and VOICE_ID.fullmatch(voice_id) is not None


def _requests():
    """The requests module, or a TTSError saying how to install it."""
    try:
        import requests
    except ImportError as e:
        raise TTSError(NO_REQUESTS) from e
    return requests


def has_requests() -> bool:
    try:
        _requests()
    except TTSError:
        return False
    return True


def api_key(env: str = "ELEVENLABS_API_KEY") -> str | None:
    k = os.environ.get(env, "").strip()
    return k or None


# ---------------------------------------------------------------- ledger
def _add_month(d: dt.date) -> dt.date:
    y, m = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    leap = y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)
    day = min(d.day, [31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])
    return dt.date(y, m, day)


class Ledger:
    """The local record of credits used in the current billing cycle."""

    def __init__(self, path: Path | str, limit: int = 0, today: dt.date | None = None):
        self.path = Path(path).expanduser()
        self.limit = int(limit or 0)
        self._today = today

    def today(self) -> dt.date:
        return self._today or dt.date.today()

    def load(self) -> dict:
        if self.path.exists():
            led = json.loads(self.path.read_text())
        else:
            start = self.today()
            led = {"limit": self.limit, "cycle_start": start.isoformat(), "renews": _add_month(start).isoformat(),
                   "used": 0, "history": []}
        if self.limit:
            led["limit"] = self.limit  # the config is the source of truth for the plan size
        # roll over to a new billing cycle when the renewal date has passed
        renews = dt.date.fromisoformat(led["renews"])
        rolled = False
        while self.today() >= renews:
            led.setdefault("previous_cycles", []).append(
                {"cycle_start": led["cycle_start"], "renews": led["renews"], "used": led["used"]})
            led["cycle_start"] = renews.isoformat()
            renews = _add_month(renews)
            led["renews"] = renews.isoformat()
            led["used"] = 0
            led["history"] = []
            rolled = True
        if rolled:
            self.save(led)
        return led

    def save(self, led: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(led, indent=1))
        tmp.replace(self.path)

    def record(self, cost: int, chars: int, what: str) -> None:
        with _lock:
            led = self.load()
            led["used"] += cost
            led.setdefault("history", []).append(
                {"date": self.today().isoformat(), "cost": cost, "chars": chars, "what": what})
            self.save(led)

    def remaining(self) -> int | None:
        led = self.load()
        return int(led["limit"]) - int(led["used"]) if led.get("limit") else None


def remaining_credits(ledger: Ledger, env: str = "ELEVENLABS_API_KEY") -> tuple[int | None, str]:
    """(remaining credits or None when unknown, where the number comes from)."""
    key = api_key(env)
    if key and has_requests():
        requests = _requests()
        try:
            r = requests.get(f"{API}/user/subscription", headers={"xi-api-key": key}, timeout=15)
            if r.status_code == 200:
                j = r.json()
                return int(j["character_limit"]) - int(j["character_count"]), "ElevenLabs API (/v1/user/subscription)"
        except (requests.RequestException, ValueError, KeyError):
            pass
    return ledger.remaining(), f"local ledger {ledger.path}"


# ---------------------------------------------------------------- synthesis
def _detail(r) -> tuple[str, str]:
    try:
        d = r.json().get("detail", {})
        if isinstance(d, dict):
            return str(d.get("status", "")), str(d.get("message", ""))[:200]
        return "", str(d)[:200]
    except ValueError:
        return "", r.text[:200]


def synth(text: str, voice_id: str, model: str, settings: dict, prev_text: str | None, next_text: str | None,
          label: str, ledger: Ledger, env: str = "ELEVENLABS_API_KEY", retries: int = 4) -> tuple[bytes, list[dict], int]:
    """Synthesize one line. Returns (mp3 bytes, word timings, credit cost) and records the cost."""
    requests = _requests()
    key = api_key(env)
    if not key:
        raise TTSError(f"{env} is not set")
    if not valid_voice_id(voice_id):
        raise TTSError(f"{voice_id!r} is not an ElevenLabs voice id (10 to 40 letters and digits)")
    body = {"text": text, "model_id": model, "voice_settings": settings}
    if prev_text:
        body["previous_text"] = prev_text
    if next_text:
        body["next_text"] = next_text
    url = f"{API}/text-to-speech/{quote(voice_id, safe='')}/with-timestamps"
    last = ""
    for attempt in range(retries):
        try:
            r = requests.post(url, params={"output_format": OUTPUT_FORMAT}, json=body,
                              headers={"xi-api-key": key, "Content-Type": "application/json"}, timeout=120)
        except requests.RequestException as e:
            last = f"network error: {type(e).__name__}"
        else:
            if r.status_code == 200:
                unreadable = None
                try:
                    j = r.json()
                    audio = base64.b64decode(j["audio_base64"], validate=True)
                    words = alignment_to_words(j.get("alignment") or j.get("normalized_alignment"))
                except (ValueError, KeyError, TypeError, AttributeError, IndexError, binascii.Error) as e:
                    # a 200 whose body is not the audio and its alignment (a proxy page, a cut reply):
                    # a failed request like any other, so it ends as a VoiceError and the fallback works
                    unreadable, audio, words = type(e).__name__, b"", []
                if unreadable:
                    last = f"HTTP 200 with an unreadable body ({unreadable})"
                elif len(audio) < 1000 or not words:
                    last = "empty audio or alignment"
                else:
                    hdr = r.headers.get("character-cost")
                    cost = int(hdr) if hdr and hdr.isdigit() else len(text)
                    ledger.record(cost, len(text), label)
                    return audio, words, cost
            else:
                status, msg = _detail(r)
                last = f"HTTP {r.status_code} {status} {msg}".strip()
                # auth, quota, bad request: retrying does not help
                if r.status_code in (400, 401, 402, 403, 404, 422):
                    raise TTSError(last)
        wait = 2 + attempt * 4
        print(f"  retry {attempt + 1} for {label} in {wait}s: {last}", file=sys.stderr)
        time.sleep(wait)
    raise TTSError(f"failed after {retries} attempts: {last}")


def alignment_to_words(align: dict | None) -> list[dict]:
    """Character alignment -> [{"w", "s", "e"}], like edge-tts word boundaries:
    words split on whitespace, leading and trailing punctuation removed
    ("Tonight," -> "Tonight", inner apostrophes and hyphens kept), times taken
    from the first and last letter or digit of the word."""
    if not align:
        return []
    chars = align["characters"]
    st = align["character_start_times_seconds"]
    en = align["character_end_times_seconds"]
    words, cur = [], []

    def flush():
        idx = [i for i in cur if chars[i].isalnum()]
        if idx:
            a, b = idx[0], idx[-1]
            words.append({"w": "".join(chars[a:b + 1]), "s": round(st[a], 3), "e": round(en[b], 3)})
        cur.clear()

    for i, c in enumerate(chars):
        if c.isspace():
            flush()
        else:
            cur.append(i)
    flush()
    return words


# ---------------------------------------------------------------- CLI
def print_credits() -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from _ctx import ctx
    import voice_elevenlabs as ve

    c = ctx()
    found = False
    for name, p in c.voice()["providers"].items():
        if p.get("kind") != "elevenlabs":
            continue
        found = True
        ledger = ve.ledger_of(p, c)
        rem, src = remaining_credits(ledger, p.get("env") or "ELEVENLABS_API_KEY")
        led = ledger.load()
        print(f"{name}: " + (f"{rem:,} credits remaining" if rem is not None else "remaining credits unknown") + f" (source: {src})")
        print(f"  ledger: limit {led.get('limit') or 'not set'}, used {led['used']:,}, cycle {led['cycle_start']} to {led['renews']}")
        if rem is None:
            print(f'  set "voice.providers.{name}.limit" (credits per billing cycle) to track what is left')
        per = int(p.get("creditsPerVideo") or 0)
        if rem is not None and per:
            print(f"  about {per:,} credits per video: room for about {rem // per} more this cycle")
        low = ve.low_water(p, led)
        if rem is not None and low and rem < low:
            print(f"  WARNING: fewer than {low:,} credits left. Tell {c.owner_in_sentence}: "
                  "the next video may not fit. A plan upgrade is the owner's decision, never buy one.")
        for h in led.get("history", [])[-8:]:
            print(f"    {h['date']}  {h['cost']:>6} credits  {h['chars']:>6} chars  {h['what']}")
    if not found:
        print("no ElevenLabs provider is configured (voice.providers)")


if __name__ == "__main__":
    if sys.argv[1:2] == ["credits"]:
        print_credits()
    else:
        raise SystemExit(__doc__)
