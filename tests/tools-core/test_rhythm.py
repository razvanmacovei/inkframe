"""Rhythm: beat pace and pause, inline marks, auto holds, the voice step with pauses, the rhythm check."""
import io
import json
import shutil
import wave

import pytest

import kitlib
import pacing
import rhythm
import tts
import voice_base
from test_tts import CONFIG, Fake

needs_ffmpeg = pytest.mark.skipif(not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="ffmpeg is not installed")
R = pacing.RHYTHM_DEFAULTS
AUTO = {**R, "auto": True, "sentenceGap": 0.4}


# ------------------------------------------------------------------ marks
def test_strip_marks_removes_marks_and_records_where_they_were():
    assert pacing.strip_marks("Eleven are not.") == ("Eleven are not.", [])
    clean, marks = pacing.strip_marks("Twelve doors open. [breath] Eleven are not. [pause 1.2] Then [hold], the roof.")
    assert clean == "Twelve doors open. Eleven are not. Then, the roof."
    assert marks == [(3, "breath"), (6, 1.2), (7, "hold")]
    assert pacing.strip_marks("[pause=0.5s] Go.")[1] == [(0, 0.5)]
    assert pacing.strip_marks("A — [breath] b.")[1] == [(1, "breath")]                   # a bare dash is not a word
    assert kitlib.n_words("One [breath] two.") == 2


def test_marks_never_reach_the_voice_and_plain_beats_are_unchanged():
    script = {"scenes": [{"id": "a", "beats": ["One. [breath] Two.", {"text": "Three.", "pace": "slow"}, "Four."]}]}
    rows = tts.flatten(script)
    assert rows[0] == {"sid": "a", "i": 0, "text": "One. Two.", "voice": {}, "raw": "One. [breath] Two."}
    assert rows[1]["pace"] == "slow" and rows[2] == {"sid": "a", "i": 2, "text": "Four.", "voice": {}}


# ------------------------------------------------------------------ gaps
def test_gap_after_follows_pause_then_pace_then_auto():
    beats = [{"text": "A.", "pause": 2.0}, {"text": "B.", "pace": "hold"}, {"text": "C.", "pace": "breath"},
             {"text": "D.", "pace": "fast", "reveal": True}, {"text": "E?"}, {"text": "F.", "rehook": True}, {"text": "G."},
             {"text": "H.", "loop_close": "q"}, "I.", {"text": "J.", "pause": 9}]
    base = 0.22
    off = pacing.scene_gaps(beats, base, R)
    assert off[:3] == [2.0, pytest.approx(base + 1.4), pytest.approx(base + 0.6)]
    assert off[3:] == [base] * 6                                                             # auto off: the old fixed gap
    on = pacing.scene_gaps(beats, base, {**R, "auto": True})
    assert on[3] == base                                                                     # fast wins over the reveal
    assert on[4] == 0.6 and on[5] == 0.9 and on[6] == 0.5 and on[7] == 0.9 and on[8] == base
    assert pacing.gap_after(beats, 9, base, R) == 4.0                                        # never over maxPause
    assert pacing.end_hold(beats, R) == 4.0 and pacing.end_hold(["x"], R) == 0.0


def test_inner_pauses_from_marks_and_sentence_floor():
    words = [{"s": 0.0, "e": 0.3}, {"s": 0.35, "e": 0.6}, {"s": 0.65, "e": 0.9}, {"s": 1.2, "e": 1.5}]
    text = "One two. [pause 0.7] Three. Four."
    assert pacing.inner_pauses(text, words, R) == [(1, 0.7)]
    # auto: "Three." ends a sentence with a 0.3 s natural gap, padded to the 0.4 s floor
    assert pacing.inner_pauses(text, words, AUTO) == [(1, 0.7), (2, 0.1)]
    assert pacing.inner_pauses("One two three four. [breath]", words, R) == []                # a mark after the last word: no inner pause


def test_place_pauses_and_splice_silence(tmp_path):
    words = [{"w": "a", "s": 0.1, "e": 0.4}, {"w": "b", "s": 0.6, "e": 0.9}, {"w": "c", "s": 1.0, "e": 1.2}]
    out, cuts = tts.place_pauses(words, [(0, 0.5)])
    assert cuts == [(0.5, 0.5)] and [w["s"] for w in out] == [0.1, 1.1, 1.5]
    p = tmp_path / "x.wav"
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(1000)
        w.writeframes(b"\x01\x00" * 1000)
    tts.splice_silence(p, [(0.5, 0.25)])
    with wave.open(str(p), "rb") as w:
        assert w.getnframes() == 1250
        data = w.readframes(1250)
    assert data[1000:1002] == b"\x00\x00" and data[1498:1500] == b"\x00\x00" and data[1500:1502] == b"\x01\x00"


def test_assemble_uses_per_beat_gaps_and_end_hold():
    scenes = [{"id": "a", "chapter": "A", "beats": ["One.", "Two.", "Three."], "gaps": [1.0, 0.2], "endHold": 3.0}]
    clip = {("a", i): {"dur": 1.0, "words": [{"w": "x", "s": 0.05, "e": 0.5}]} for i in range(3)}
    t = {"beatGap": 0.2, "sceneGap": 0.95, "leadIn": 0.0, "endCard": 0, "chapterCards": False}
    a = tts.assemble(scenes, clip, t, None)
    assert [b["start"] for b in a["scenes"][0]["beats"]] == [0.0, 2.0, 3.2]
    assert a["end"] == pytest.approx(4.2 + 3.0)


def test_estimates_follow_the_rhythm():
    plain = {"scenes": [{"id": "a", "chapter": "A", "beats": ["one two three", "four five six"]}]}
    marked = {"scenes": [{"id": "a", "chapter": "A", "beats": [{"text": "one two [pause 1] three", "pace": "hold"}, "four five six"]}]}
    t = pacing.timing(plain, {})
    a, b = kitlib.estimate_seconds(plain, 3.0, timing=t), kitlib.estimate_seconds(marked, 3.0, timing=pacing.timing(marked, {}))
    assert b - a == pytest.approx(1.0 + 1.4)
    assert kitlib.beat_times(marked, 3.0)[1][3] == pytest.approx(0.4 + 1.0 + 1.0 + 0.22 + 1.4)


def test_slow_pace_is_a_speed_factor_on_the_provider_speed():
    el = {"kind": "elevenlabs", "voice_settings": {"speed": 1.05}}
    assert tts.pace_override({"pace": "slow", "voice": {}}, el, R) == {"speed": round(1.05 * 0.92, 3)}
    assert tts.pace_override({"pace": "slow", "voice": {"speed": 1.0}}, el, R) == {"speed": 1.0}
    assert tts.pace_override({"pace": "slow", "voice": {}}, {"kind": "edge", "rate": "-3%"}, R) == {"speed": 0.92}
    assert tts.pace_override({"voice": {}}, el, R) == {}


# ------------------------------------------------------------------ the voice step
@pytest.fixture
def studio(project, monkeypatch):
    fake = Fake()
    monkeypatch.setattr(voice_base, "get", lambda kind: fake)
    script = {"title": "T", "format": "long", "scenes": [
        {"id": "a", "chapter": "Start", "beats": [{"text": "One two. [pause 1] Three four.", "pace": "hold"}, "Five six."]},
        {"id": "b", "chapter": "End", "beats": ["Seven eight."]}]}
    _, video = project(CONFIG, script=script)
    return fake, video


@needs_ffmpeg
def test_voice_puts_the_pauses_into_the_narration_and_the_timeline(studio):
    fake, video = studio
    tts.main([str(video)])
    assert fake.calls == ["One two. Three four.", "Five six.", "Seven eight."]           # the mark is never spoken
    tl = json.loads((video / "timeline.json").read_text())
    b0, b1 = tl["scenes"][0]["beats"]
    assert b0["text"] == "One two. Three four." and [w["w"] for w in b0["words"]] == ["One", "two", "Three", "four"]
    w = b0["words"]
    assert w[2]["s"] - w[1]["e"] == pytest.approx(1.05, abs=0.01)                        # the natural 0.05 s plus the mark
    assert b0["dur"] == pytest.approx(1.36 + 1.0, abs=0.02)                              # the clip grew by the pause
    assert b1["start"] - (b0["start"] + b0["dur"]) == pytest.approx(0.22 + 1.4, abs=1e-3)  # hold after the beat
    assert abs(tl["audioDur"] - tl["scenes"][-1]["end"]) < 0.05


# ------------------------------------------------------------------ the check
def test_check_script_flags_bad_fields_dense_beats_no_slow_moment_and_fast_voice():
    s = rhythm.DEFAULTS
    script = {"scenes": [{"id": "a", "beats": [{"text": "It costs 40 dollars, 12 hours and two thousand calories.", "pace": "slowly"},
                                               {"text": "Go [wait].", "pause": -1}]},
                         {"id": "b", "beats": [{"text": "Calm.", "pace": "hold"}]}, {"id": "c", "beats": ["Plain.", "Again."]}]}
    found = rhythm.check_script(script, s, R, voice_speed=1.05)
    bad = [m for lvl, m in found if lvl == "bad"]
    assert any('pace "slowly"' in m for m in bad) and any("pause -1" in m for m in bad) and any("[wait]" in m for m in bad)
    assert any("scene c: no planned slow moment" in m for m in bad) and not any("scene b" in m for m in bad)
    assert any("a[0] says 3 numbers" in m for m in bad) and any("voice speed 1.05" in m for m in bad)
    assert rhythm.numbers_in("forty-six people, forty six tents and 3 dogs") == 3


def _timeline(gaps, words_per_beat=10, wdur=0.25):
    beats, now = [], 0.4
    for g in gaps + [0]:
        ws = []
        for k in range(words_per_beat):
            ws.append({"w": "w", "s": round(now, 3), "e": round(now + wdur, 3)})
            now += wdur + 0.05
        beats.append({"text": " ".join(["word"] * words_per_beat), "start": ws[0]["s"], "dur": now - ws[0]["s"], "words": ws})
        now += g
    return {"fps": 30, "total": now + 4.5, "scenes": [{"id": "a", "start": 0.4, "end": now, "beats": beats}]}


def test_check_timeline_flags_a_rushed_uniform_narration_and_passes_a_breathing_one():
    s = {**rhythm.DEFAULTS, "maxNoBreathS": 20}
    rushed, m = rhythm.check_timeline(_timeline([0.3] * 30, wdur=0.2), None, s)
    bad = " | ".join(msg for lvl, msg in rushed if lvl == "bad")
    assert m["wpm"] > 185 and "rushed" in bad and "every beat pause is the same" in bad and "no breath" in bad
    calm, m2 = rhythm.check_timeline(_timeline([0.4, 1.2, 0.5, 2.0] * 8, wdur=0.29), None, s)
    assert [msg for lvl, msg in calm if lvl == "bad"] == [] and 130 <= m2["wpm"] <= 165
    busy, _ = rhythm.check_timeline(_timeline([0.4, 1.2] * 3), None, s, {"beats": {"a[0]": ["A", "B", "C"]}})
    assert any("show more than 2 text labels" in msg for lvl, msg in busy if lvl == "bad")
    assert rhythm.lines_of([("bad", "x")], True) == ["FAIL rhythm: x"] and rhythm.lines_of([("ok", "y")], True) == ["PASS rhythm: y"]


def test_voice_speed_reads_the_scripts_own_voice_settings():
    class Ctx:
        def voice(self):
            return {"default": "el", "providers": {"el": {"kind": "elevenlabs", "voice": "v", "voice_settings": {"speed": 1.05}}}}

    c = Ctx()
    assert rhythm.voice_speed(c) == 1.05                                                 # the project's provider setting
    assert rhythm.voice_speed(c, {"scenes": []}) == 1.05                                 # a script that sets nothing
    assert rhythm.voice_speed(c, {"voice": {"voice_settings": {"speed": 1.0}}}) == 1.0   # the video's own voice wins
    assert rhythm.voice_speed(c, {"voice": {"provider": "other"}}) is None              # unknown provider: nothing to say
