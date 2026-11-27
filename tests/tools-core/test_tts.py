"""tools/tts.py with a fake provider: cache keys, per-beat settings, pronunciations, retakes, the timeline."""
import io
import json
import shutil
import wave

import pytest

import tts
import voice_base

needs_ffmpeg = pytest.mark.skipif(not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="ffmpeg is not installed")


class Fake:
    """A voice provider that needs no network: each word lasts 0.3 s, starting 0.1 s into the clip."""
    EXT, SR, CONCURRENCY = "wav", 24000, 1

    def __init__(self):
        self.calls = []

    def key(self, text, settings):
        knobs = {k: settings[k] for k in voice_base.BEAT_KEYS if k in settings}
        return f"fake|{settings.get('voice')}|{json.dumps(knobs, sort_keys=True)}|{text}"

    def describe(self, settings):
        return {"engine": "fake", "voice": settings.get("voice")}

    def check(self, settings):
        return None

    def estimate(self, chars, settings):
        return f"{chars} fake credits"

    def synthesize(self, text, settings, *, prev=None, next=None, label=""):
        self.calls.append(text)
        words = [w.strip(".,?!") for w in text.split()]
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(self.SR)
            w.writeframes(b"\x10\x00" * int(self.SR * (0.2 + 0.3 * len(words))))
        return voice_base.Clip(buf.getvalue(), [{"w": x, "s": 0.1 + 0.3 * i, "e": 0.35 + 0.3 * i} for i, x in enumerate(words)], cost=len(text))


SCRIPT = {"title": "T", "format": "long", "scenes": [
    {"id": "cold", "chapter": "The question", "beats": ["One two three.", {"text": "A GIF moves.", "visual": "a gif"}]},
    {"id": "end", "chapter": "The long answer is right here", "beats": ["Four five.", "Six seven eight nine."]}]}
CONFIG = {"voice": {"default": "fake", "fallback": False, "providers": {"fake": {"kind": "fake", "voice": "v1"}}, "pronunciations": {"GIF": "jif"}}}


@pytest.fixture
def studio(project, monkeypatch):
    """(run, fake, video, save): a project whose default voice is the fake provider."""
    fake = Fake()
    monkeypatch.setattr(voice_base, "get", lambda kind: fake)
    _, video = project(CONFIG, script=SCRIPT)

    def save(script):
        (video / "script.json").write_text(json.dumps(script))

    def run(*args):
        fake.calls.clear()
        tts.main([str(video), *args])
        return list(fake.calls)

    return run, fake, video, save


# ------------------------------------------------------------------ pure pieces
def test_cache_key_hash_is_stable_and_short():
    assert tts.khash("edge|v|-3%|Hello.") == tts.khash("edge|v|-3%|Hello.")
    assert tts.khash("edge|v|-3%|Hello.") != tts.khash("edge|v|-2%|Hello.")
    assert len(tts.khash("x")) == 24


def test_flatten_reads_strings_objects_and_beat_overrides():
    script = {"scenes": [{"id": "a", "beats": ["One.", {"text": "Two.", "voice": {"speed": 0.9}}, {"text": "Three.", "voice": "loud"}]}]}
    assert tts.flatten(script) == [{"sid": "a", "i": 0, "text": "One.", "voice": {}}, {"sid": "a", "i": 1, "text": "Two.", "voice": {"speed": 0.9}},
                                   {"sid": "a", "i": 2, "text": "Three.", "voice": {}}]


def test_speak_replaces_whole_words_longest_first():
    table = {"GIF": "jif", "2.6 metres": "two point six metres", "$21.99": "twenty-one ninety-nine"}
    spoken, segs = tts.speak("A GIF is 2.6 metres, GIFs are not, and costs $21.99.", table)
    assert spoken == "A jif is two point six metres, GIFs are not, and costs twenty-one ninety-nine."
    assert "".join(w for w, _ in segs) == "A GIF is 2.6 metres, GIFs are not, and costs $21.99."
    assert tts.speak("Nothing here.", table) == ("Nothing here.", [("Nothing here.", "Nothing here.")])
    assert tts.speak("Plain.", {}) == ("Plain.", [("Plain.", "Plain.")])


def test_remap_words_gives_the_written_words_the_spoken_timing():
    text = "It costs $21.99 today."
    spoken, segs = tts.speak(text, {"$21.99": "twenty-one ninety-nine"})
    words = [{"w": w, "s": i * 0.5, "e": i * 0.5 + 0.4} for i, w in enumerate(["It", "costs", "twenty-one", "ninety-nine", "today"])]
    out = tts.remap_words(segs, words)
    assert [w["w"] for w in out] == ["It", "costs", "21.99", "today"]
    assert out[2]["s"] == 1.0 and out[2]["e"] == 1.9            # the span of both spoken words
    assert out[3] == words[4]
    # two written words spoken as one keep a share of its time each
    _, segs2 = tts.speak("See 2.6 metres now.", {"2.6 metres": "eight-and-a-half-feet"})
    w2 = [{"w": w, "s": i * 1.0, "e": i * 1.0 + 0.8} for i, w in enumerate(["See", "eight-and-a-half-feet", "now"])]
    out2 = tts.remap_words(segs2, w2)
    assert [w["w"] for w in out2] == ["See", "2.6", "metres", "now"]
    assert out2[1]["s"] == 1.0 and out2[2]["e"] == pytest.approx(1.8) and out2[1]["e"] == pytest.approx(out2[2]["s"])
    # nothing replaced: the provider's words are returned untouched
    same = [{"w": "Hi", "s": 0, "e": 1}]
    assert tts.remap_words([("Hi.", "Hi.")], same) is same


def test_pick_provider_and_the_default_voice_flag():
    cfg = {"default": "main", "providers": {"main": {"kind": "elevenlabs", "voice": "A", "voice_settings": {"speed": 1.0, "style": 0.2}},
                                            "free": {"kind": "edge", "voice": "E", "rate": "-3%"}}}
    name, s, is_default = tts.pick_provider({}, cfg)
    assert (name, s["voice"], is_default, s["name"]) == ("main", "A", True, "main")
    # the script's fields merge over the provider it names (or the default when it names none)
    name, s, is_default = tts.pick_provider({"voice": {"voice_settings": {"speed": 1.1}}}, cfg)
    assert s["voice_settings"] == {"speed": 1.1, "style": 0.2} and is_default
    name, s, is_default = tts.pick_provider({"voice": {"voice": "B"}}, cfg)
    assert s["voice"] == "B" and not is_default
    # the flat form, and --provider: the script's voice id is not sent to another provider
    name, s, is_default = tts.pick_provider({"provider": "main", "voice": "B", "voice_settings": {"speed": 0.9}}, cfg, override="free")
    assert (name, s["voice"], s["rate"], is_default) == ("free", "E", "-3%", False)
    with pytest.raises(SystemExit, match='unknown voice provider "nope"'):
        tts.pick_provider({}, cfg, override="nope")


def test_timing_defaults_and_shorts():
    core = {"beatGap": 0.22, "sceneGap": 0.95, "leadIn": 0.4, "endCard": 4.5, "short": {"sceneGap": 0.5, "leadIn": 0, "endCard": 0}, "clipHead": 0.05, "clipTail": 0.16}
    long = tts.timing({}, core)
    assert (long["beatGap"], long["sceneGap"], long["leadIn"], long["endCard"], long["chapterCards"]) == (0.22, 0.95, 0.4, 4.5, True)
    short = tts.timing({"format": "short"}, core)
    assert (short["sceneGap"], short["leadIn"], short["endCard"], short["chapterCards"]) == (0.5, 0.0, 0.0, False)
    assert tts.timing({"beatGap": 0.15, "endCard": 2}, core)["beatGap"] == 0.15
    assert tts.timing({"format": "short", "leadIn": 0.2}, core)["leadIn"] == 0.2


def test_assemble_builds_the_timeline_from_clip_lengths():
    scenes = [{"id": "a", "chapter": "A", "beats": ["One two.", "Three."]}, {"id": "b", "chapter": "The long answer is right here", "beats": ["Four."]}]
    clip = {("a", 0): {"dur": 1.0, "words": [{"w": "One", "s": 0.05, "e": 0.4}, {"w": "two", "s": 0.5, "e": 0.84}]},
            ("a", 1): {"dur": 0.6, "words": [{"w": "Three", "s": 0.05, "e": 0.44}]},
            ("b", 0): {"dur": 0.5, "words": [{"w": "Four", "s": 0.05, "e": 0.34}]}}
    t = {"beatGap": 0.2, "sceneGap": 0.95, "leadIn": 0.4, "endCard": 4.5, "chapterCards": True}
    a = tts.assemble(scenes, clip, t, None)
    sa, sb = a["scenes"]
    assert sa["start"] == 0.4 and sa["beats"][0] == {"text": "One two.", "start": 0.4, "dur": 1.0,
                                                     "words": [{"w": "One", "s": 0.45, "e": 0.8}, {"w": "two", "s": 0.9, "e": 1.24}]}
    assert sa["beats"][1]["start"] == pytest.approx(1.6)                       # 0.4 + 1.0 + beat gap
    card = 0.3 * 6 + 1.2                                                       # six words
    gap = card - 0.45
    assert sa["end"] == sb["start"] == pytest.approx(2.2 + gap, abs=1e-3)
    assert a["chapterCards"] == [{"sceneId": "b", "title": "The long answer is right here", "index": 1, "start": 2.2, "duration": pytest.approx(card)}]
    assert a["end"] == pytest.approx(sb["start"] + 0.5 + 0.95)                 # the last scene ends on the scene gap
    assert a["parts"] == [("silence", 0.4), ("clip", "a", 0), ("silence", 0.2), ("clip", "a", 1), ("silence", pytest.approx(gap)), ("clip", "b", 0), ("silence", 0.95)]
    # a Short: no lead-in silence, no chapter cards
    s = tts.assemble(scenes, clip, {**t, "leadIn": 0.0, "sceneGap": 0.5, "chapterCards": False}, None)
    assert s["chapterCards"] == [] and s["parts"][0] == ("clip", "a", 0) and s["scenes"][0]["start"] == 0.0
    assert s["scenes"][1]["start"] == pytest.approx(1.0 + 0.2 + 0.6 + 0.5)


def test_trim_points_and_redo_parsing():
    assert tts.trim_points([{"s": 0.3, "e": 0.6}, {"s": 0.7, "e": 1.2}], 0.05, 0.16) == (0.25, pytest.approx(1.36))
    assert tts.trim_points([{"s": 0.02, "e": 0.6}], 0.05, 0.16)[0] == 0.0
    assert tts.parse_redo(["cold:1", "end"], SCRIPT) == {("cold", 1), ("end", None)}
    assert tts.parse_redo(["cold:0,end:1"], SCRIPT) == {("cold", 0), ("end", 1)}
    with pytest.raises(SystemExit, match='no scene "nope"'):
        tts.parse_redo(["nope"], SCRIPT)
    with pytest.raises(SystemExit, match="beats 0 to 1"):
        tts.parse_redo(["cold:5"], SCRIPT)


def test_runtime_report_against_the_profile_bounds():
    qa = {"longMinS": 420, "longTargetMaxS": 540, "longWarnS": 570, "shortMinS": 20, "shortMaxS": 35}
    assert tts.runtime_report(372.0, False, qa, "default")[0] == "under"
    level, line = tts.runtime_report(372.0, False, qa, "tight")
    assert "6:12" in line and "UNDER the 7:00 minimum" in line and 'profile "tight"' in line and "never changed" in line
    assert tts.runtime_report(480.0, False, qa, "default")[0] == "ok"
    assert tts.runtime_report(555.0, False, qa, "default")[0] == "note"
    assert tts.runtime_report(600.0, False, qa, "default")[0] == "over"
    assert tts.runtime_report(41.0, True, qa, "default")[0] == "over" and tts.runtime_report(25.0, True, qa, "default")[0] == "ok"
    assert tts.runtime_report(100.0, False, {**qa, "longMinS": 60, "longWarnS": 900, "longTargetMaxS": 800}, "deep")[0] == "ok"


# ------------------------------------------------------------------ the whole voice step, fake provider
def test_dry_run_lists_beats_characters_and_cost_and_writes_nothing(studio, capsys):
    run, fake, video, _ = studio
    assert run("--dry-run") == []
    out = capsys.readouterr().out
    assert "4 to synthesize (57 characters, estimated cost: 57 fake credits)" in out
    assert "would synthesize cold_01 (12 characters): A jif moves." in out            # the spoken form
    assert "nothing spent" in out
    assert sorted(p.name for p in video.iterdir()) == ["script.json"]


@needs_ffmpeg
def test_voice_writes_narration_and_a_timeline_with_the_written_words(studio, capsys):
    run, fake, video, _ = studio
    assert run() == ["One two three.", "A jif moves.", "Four five.", "Six seven eight nine."]
    out = capsys.readouterr()
    assert "UNDER the 7:00 minimum" in out.err                                          # runtime against the bounds, said plainly
    tl = json.loads((video / "timeline.json").read_text())
    assert set(tl) == {"fps", "total", "audioDur", "leadIn", "tts", "scenes", "chapterCards"}
    assert tl["tts"] == {"engine": "fake", "voice": "v1", "provider": "fake", "fallback": False, "channel_voice": True}
    assert tl["leadIn"] == 0.4 and tl["scenes"][0]["start"] == 0.4
    beat = tl["scenes"][0]["beats"][1]
    assert beat["text"] == "A GIF moves." and [w["w"] for w in beat["words"]] == ["A", "GIF", "moves"]   # captions keep the written word
    assert tl["chapterCards"][0]["sceneId"] == "end" and tl["chapterCards"][0]["duration"] == pytest.approx(0.3 * 6 + 1.2)
    assert tl["total"] == pytest.approx(tl["scenes"][-1]["end"] + 4.5)
    assert abs(tl["audioDur"] - tl["scenes"][-1]["end"]) < 0.05
    assert (video / "audio" / "narration.wav").exists()
    assert not (video / "audio" / "music.wav").exists() and not (video / "audio" / "sfx.wav").exists()
    assert len(list((video / "voice" / "cache").glob("*.txt"))) == 4
    assert run() == []                                                                  # everything is in place


@needs_ffmpeg
def test_a_beat_override_revoices_only_that_beat(studio):
    run, fake, video, save = studio
    run()
    script = json.loads(json.dumps(SCRIPT))
    script["scenes"][1]["beats"][0] = {"text": "Four five.", "voice": {"speed": 0.9}}
    save(script)
    assert run() == ["Four five."]
    assert "0.9" in (video / "voice" / "clips" / "end_00.txt").read_text()
    save(SCRIPT)                                                                        # back to the old settings: the cache still has that take
    assert run() == []


@needs_ffmpeg
def test_moving_and_reordering_beats_costs_nothing(studio):
    run, fake, video, save = studio
    run()
    moved = {"title": "T", "format": "long", "scenes": [
        {"id": "cold", "chapter": "The question", "beats": ["Six seven eight nine.", "One two three."]},
        {"id": "mid", "chapter": "New", "beats": [{"text": "A GIF moves."}, "Four five.", "A new line."]}]}
    save(moved)
    assert run() == ["A new line."]
    tl = json.loads((video / "timeline.json").read_text())
    assert [b["text"] for sc in tl["scenes"] for b in sc["beats"]] == ["Six seven eight nine.", "One two three.", "A GIF moves.", "Four five.", "A new line."]


@needs_ffmpeg
def test_redo_forces_a_new_take_of_the_named_beats(studio, capsys):
    run, fake, video, _ = studio
    run()
    assert run("--redo", "cold:1") == ["A jif moves."]
    assert sorted(run("--redo", "end")) == ["Four five.", "Six seven eight nine."]
    assert sorted(run("--redo", "cold:0", "--redo", "end:1")) == ["One two three.", "Six seven eight nine."]
    capsys.readouterr()
    assert run("--redo", "end:0", "--dry-run") == []
    assert "would synthesize end_00 (10 characters)" in capsys.readouterr().out
    assert len(run("--force")) == 4


@needs_ffmpeg
def test_a_pronunciation_change_revoices_only_the_lines_it_touches(studio):
    run, fake, video, save = studio
    run()
    save({**SCRIPT, "pronunciations": {"GIF": "gif", "nine": "niner"}})                # the script's table wins over the project's
    assert sorted(run()) == ["A gif moves.", "Six seven eight niner."]
    tl = json.loads((video / "timeline.json").read_text())
    assert [w["w"] for w in tl["scenes"][1]["beats"][1]["words"]] == ["Six", "seven", "eight", "nine"]


def test_a_provider_that_is_not_set_up_stops_before_anything_else(project, monkeypatch, capsys):
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    _, video = project({"voice": {"default": "elevenlabs", "configDir": str(video_dir := "/nonexistent/inkframe-test")}}, script=SCRIPT)
    with pytest.raises(SystemExit) as e:
        tts.main([str(video)])
    assert e.value.code == 1
    err = capsys.readouterr().err
    assert "IS NOT SET UP" in err and "ELEVENLABS_API_KEY=<the key>" in err and f"{video_dir}/elevenlabs.env" in err
    assert sorted(p.name for p in video.iterdir()) == ["script.json"]                  # no fallback, nothing written


def test_voice_check_reports_every_provider(project, monkeypatch, capsys):
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    project({"voice": {"default": "edge", "configDir": "/nonexistent/inkframe-test"}})
    with pytest.raises(SystemExit) as e:
        tts.main(["check"])
    out = capsys.readouterr().out
    assert e.value.code == 0                                                            # the default provider (edge) is ready
    assert "edge (default)" in out and "key ELEVENLABS_API_KEY: MISSING" in out and "kokoro" in out


# ------------------------------------------------------------------ F7 fixes
@pytest.mark.parametrize("text, spoken, written", [
    ("A GIF's loop.", "A jif's loop.", ["A", "GIF's", "loop"]),
    ("A GIF-based loop.", "A jif-based loop.", ["A", "GIF-based", "loop"]),
    ("A loop (GIF) here.", "A loop (jif) here.", ["A", "loop", "GIF", "here"]),
    ("It is a GIF.", "It is a jif.", ["It", "is", "a", "GIF"]),
    ("Many GIFs, no GIFT.", "Many GIFs, no GIFT.", ["Many", "GIFs", "no", "GIFT"]),
])
def test_a_pronunciation_inside_a_token_keeps_one_caption_word_per_token(text, spoken, written):
    said, segs = tts.speak(text, {"GIF": "jif"})
    assert said == spoken
    assert "".join(w for w, _ in segs) == text
    # the provider returns one word per spoken token; captions get one word per written token
    words = [{"w": tts._bare(w), "s": i * 0.5, "e": i * 0.5 + 0.4} for i, w in enumerate(said.split())]
    out = tts.remap_words(segs, words)
    assert len(out) == len(text.split())
    assert [w["w"] for w in out] == written


def test_concat_lines_escape_quotes():
    assert tts.concat_line(tts.Path("/a/it's/x.wav")) == "file '/a/it'\\''s/x.wav'\n"


@needs_ffmpeg
def test_whitespace_only_beats_stop_the_run(studio):
    run, fake, video, save = studio
    script = json.loads(json.dumps(SCRIPT))
    script["scenes"][1]["beats"][1] = "   "
    save(script)
    with pytest.raises(SystemExit, match="end:1"):
        run()
    assert fake.calls == []


@needs_ffmpeg
def test_trimmed_wavs_follow_head_tail_and_rate(studio, project, monkeypatch):
    run, fake, video, _ = studio
    run()
    wav = video / "build" / "wav" / "clips" / "cold_00.wav"
    before = tts.dur(wav)
    key0 = wav.with_suffix(".key").read_text()
    # a new head/tail (same clips, so mtimes say nothing) re-trims
    t = tts.timing(SCRIPT, {"clipHead": 0.0, "clipTail": 0.16})
    prepared = tts.prepare(tts.flatten(SCRIPT), fake, {"voice": "v1"}, {"GIF": "jif"})
    tts.build_timeline(video, SCRIPT, prepared, video / "voice" / "clips", fake.SR, t, {}, 30, {"provider": "fake", "engine": "fake", "voice": "v1", "fallback": False})
    assert wav.with_suffix(".key").read_text() != key0
    assert tts.dur(wav) == pytest.approx(before - 0.05, abs=0.01)


@needs_ffmpeg
def test_a_new_narration_drops_a_mix_made_from_another(studio):
    run, fake, video, save = studio
    run()
    mix = video / "audio" / "mix.wav"
    shutil.copy(video / "audio" / "narration.wav", mix)
    manifest = {"inputs": {"narration_sha256": tts.file_sha256(video / "audio" / "narration.wav")}}
    (video / "sound-manifest.json").write_text(json.dumps(manifest))
    run()                                     # same narration: the mix stays
    assert mix.exists()
    script = json.loads(json.dumps(SCRIPT))
    script["scenes"][1]["beats"][0] = "Four five six."
    save(script)
    run()                                     # a new narration: the stale mix goes
    assert not mix.exists()
