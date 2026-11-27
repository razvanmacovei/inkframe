"""Voice providers: the ElevenLabs alignment and ledger, per-beat settings, the Kokoro word timing. No network."""
import datetime as dt
import json

import numpy as np
import pytest

import elevenlabs as el
import voice_base
import voice_edge
import voice_elevenlabs as ve
import voice_kokoro as vk

EL = {"kind": "elevenlabs", "name": "elevenlabs", "voice": "TestVoiceId0123", "model": "m2", "env": "TEST_EL_KEY",
      "voice_settings": {"stability": 0.5, "speed": 1.0}}


def test_alignment_to_words_strips_punctuation_and_keeps_inner_marks():
    text = "Tonight, it's a well-known 9 pm."
    align = {"characters": list(text), "character_start_times_seconds": [i * 0.1 for i in range(len(text))],
             "character_end_times_seconds": [i * 0.1 + 0.1 for i in range(len(text))]}
    words = el.alignment_to_words(align)
    assert [w["w"] for w in words] == ["Tonight", "it's", "a", "well-known", "9", "pm"]
    assert words[0] == {"w": "Tonight", "s": 0.0, "e": 0.7}
    assert el.alignment_to_words(None) == []


def test_ledger_counts_and_rolls_over(tmp_path):
    led = el.Ledger(tmp_path / "usage.json", limit=1000, today=dt.date(2030, 1, 31))
    assert led.remaining() == 1000 and not (tmp_path / "usage.json").exists()   # reading writes nothing
    led.record(120, 300, "demo/cold_00")
    assert led.remaining() == 880
    data = json.loads((tmp_path / "usage.json").read_text())
    assert data["cycle_start"] == "2030-01-31" and data["renews"] == "2030-02-28" and data["history"][0]["what"] == "demo/cold_00"
    later = el.Ledger(tmp_path / "usage.json", limit=1000, today=dt.date(2030, 3, 1))
    assert later.remaining() == 1000
    rolled = json.loads((tmp_path / "usage.json").read_text())
    assert rolled["previous_cycles"][0]["used"] == 120 and rolled["used"] == 0


def test_ledger_without_a_limit_does_not_know_what_is_left(tmp_path):
    assert el.Ledger(tmp_path / "u.json").remaining() is None


def test_elevenlabs_check_explains_a_missing_key_without_asking_for_it(monkeypatch, tmp_path):
    monkeypatch.delenv("TEST_EL_KEY", raising=False)
    why = ve.check({**EL, "keyFile": str(tmp_path / "el.env")})
    assert "TEST_EL_KEY is not set" in why and f"{tmp_path / 'el.env'}" in why
    assert "TEST_EL_KEY=<the key>" in why and "by hand" in why and "never asks for a key" in why
    monkeypatch.setenv("TEST_EL_KEY", "sk-secret-value")
    assert ve.check(EL) is None
    assert "voice id" in ve.check({**EL, "voice": ""})
    assert "edge-tts voice" in ve.check({**EL, "voice": "en-US-AndrewNeural"})
    status = "\n".join(ve.status({**EL, "ledger": str(tmp_path / "u.json")}))
    assert "present" in status and "sk-secret-value" not in status


def test_elevenlabs_budget(monkeypatch, tmp_path):
    s = {**EL, "ledger": str(tmp_path / "u.json"), "limit": 1000, "lowWaterShare": 0.2}
    monkeypatch.delenv("TEST_EL_KEY", raising=False)
    assert ve.precheck(500, s, "The owner") == []
    with pytest.raises(voice_base.OutOfBudget) as e:
        ve.precheck(1500, s, "The owner")
    assert "NOT ENOUGH" in e.value.lines[0] and any("The owner decides" in line for line in e.value.lines)
    assert "RUNNING LOW" in ve.precheck(900, s, "The owner")[0]
    assert "unknown" in ve.precheck(900, {**s, "limit": 0, "ledger": str(tmp_path / "none.json")}, "The owner")[0]


def test_cache_keys_hold_the_effective_settings():
    base = ve.key("Hello.", EL)
    assert base == ve.key("Hello.", dict(EL))
    slow = voice_base.beat_settings(ve, EL, {"speed": 0.9, "pitch": 3})
    assert slow["voice_settings"] == {"stability": 0.5, "speed": 0.9}      # only the allowed keys
    assert EL["voice_settings"]["speed"] == 1.0                               # the video's settings are untouched
    assert ve.key("Hello.", slow) != base
    assert ve.key("Hello!", EL) != base and ve.key("Hello.", {**EL, "voice": "OTHER"}) != base
    assert voice_base.beat_settings(ve, EL, {}) is EL


def test_per_beat_speed_on_the_other_providers():
    assert voice_edge.beat_settings({"voice": "v", "rate": "-3%"}, {"speed": 1.1})["rate"] == "+7%"
    assert voice_edge.beat_settings({"voice": "v"}, {"speed": 0.9})["rate"] == "-10%"
    assert voice_edge.beat_settings({"voice": "v", "rate": "-3%"}, {"style": 0.4})["rate"] == "-3%"
    assert vk.beat_settings({"voice": "v", "speed": 1.0}, {"speed": 1.2})["speed"] == 1.2
    assert vk.key("Hi.", {"voice": "v", "speed": 1.0}) != vk.key("Hi.", {"voice": "v", "speed": 1.2})


def test_kokoro_reports_a_missing_model_clearly(tmp_path):
    why = vk.check({"voice": "v", "modelDir": str(tmp_path)})
    assert why and ("kokoro-onnx is not installed" in why or "model file missing" in why)


def _speech(sr, *parts):
    """Noise bursts (seconds of speech) separated by silences (negative seconds)."""
    rng = np.random.default_rng(3)
    return np.concatenate([np.zeros(int(-p * sr)) if p < 0 else rng.uniform(-0.3, 0.3, int(p * sr)) for p in parts]).astype(np.float32)


def test_kokoro_word_timing_follows_the_silences():
    sr = vk.SR
    a = _speech(sr, 0.8, -0.3, 1.2)
    segs = vk.segments(a, sr)
    assert len(segs) == 2 and segs[0][1] == pytest.approx(0.8, abs=0.05) and segs[1][0] == pytest.approx(1.1, abs=0.05)
    words = vk.word_times("Hello there, my good friend.", a, sr)
    assert [w["w"] for w in words] == ["Hello", "there", "my", "good", "friend"]
    assert words[1]["e"] <= 0.85 and words[2]["s"] >= 1.05          # the comma falls in the silence
    assert all(x["e"] <= y["s"] + 1e-6 for x, y in zip(words, words[1:]))
    # more phrases than silences: one span, words spread by length
    flat = vk.word_times("One, two, three.", _speech(sr, 1.0), sr)
    assert [w["w"] for w in flat] == ["One", "two", "three"] and flat[-1]["e"] == pytest.approx(1.0, abs=0.05)


def test_kokoro_trim_and_wav_bytes():
    sr = vk.SR
    a = _speech(sr, -0.5, 0.4, -0.5)
    cut = vk.trim(a, sr)
    assert 0.4 <= len(cut) / sr <= 0.5
    data = vk.wav_bytes(cut, sr)
    assert data[:4] == b"RIFF" and len(data) == 44 + 2 * len(cut)


# ------------------------------------------------------------------ requests guard, voice id, bad bodies
class _Resp:
    def __init__(self, status=200, body=None, text="", headers=None):
        self.status_code, self._body, self.text, self.headers = status, body, text, headers or {}

    def json(self):
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


def _fake_requests(monkeypatch, responses):
    import types
    calls = []
    mod = types.SimpleNamespace(RequestException=OSError)

    def post(url, **kw):
        calls.append(url)
        return responses.pop(0)
    mod.post = post
    monkeypatch.setattr(el, "_requests", lambda: mod)
    monkeypatch.setattr(el.time, "sleep", lambda s: None)
    return calls


def test_a_missing_requests_package_is_reported_by_check_and_synth(monkeypatch, tmp_path):
    monkeypatch.setenv("TEST_EL_KEY", "k")
    monkeypatch.setattr(el, "has_requests", lambda: False)
    assert "requests" in ve.check(EL) and "inkframe setup" in ve.check(EL)
    def boom():
        raise el.TTSError(el.NO_REQUESTS)
    monkeypatch.setattr(el, "_requests", boom)
    with pytest.raises(voice_base.VoiceError, match="requests"):
        ve.synthesize("Hi.", {**EL, "ledger": str(tmp_path / "u.json")})


@pytest.mark.parametrize("bad", ["../../user", "abc", "a/b?x=1#frag0000", "VOICE ID 123456", "x" * 41, 12345678901])
def test_a_voice_id_that_is_not_letters_and_digits_never_reaches_a_url(monkeypatch, tmp_path, bad):
    monkeypatch.setenv("TEST_EL_KEY", "k")
    calls = _fake_requests(monkeypatch, [])
    assert "not an ElevenLabs voice id" in ve.check({**EL, "voice": bad})
    with pytest.raises(voice_base.VoiceError, match="not an ElevenLabs voice id"):
        ve.synthesize("Hi.", {**EL, "voice": bad, "ledger": str(tmp_path / "u.json")})
    assert calls == []


@pytest.mark.parametrize("resp", [
    _Resp(200, ValueError("not json"), text="<html>proxy</html>"),
    _Resp(200, {"no_audio": True}),
    _Resp(200, {"audio_base64": "!!!not base64!!!"}),
    _Resp(200, ["a", "list"]),
])
def test_a_200_with_a_bad_body_is_a_voice_error_so_the_fallback_runs(monkeypatch, tmp_path, resp):
    monkeypatch.setenv("TEST_EL_KEY", "k")
    calls = _fake_requests(monkeypatch, [resp, resp])
    with pytest.raises(el.TTSError, match="unreadable body"):
        el.synth("Hi.", "TestVoiceId0123", "m", {}, None, None, "x", el.Ledger(tmp_path / "u.json"), "TEST_EL_KEY", retries=2)
    assert len(calls) == 2 and calls[0].endswith("/text-to-speech/TestVoiceId0123/with-timestamps")
