import json
import shutil

import numpy as np
import pytest

import credits
import dsp
import gate
import library
import mix
import soundscript as ss
from conftest import make_video

needs_ffmpeg = pytest.mark.skipif(not dsp.have_ffmpeg(), reason="ffmpeg is not installed")
QUIET = dict(log=lambda *_: None)
SYNTH = {"music": "synth", "sfx": "synth"}


# where the audio comes from ---------------------------------------------------------------------
def test_mode_precedence_flag_script_profile_project_default():
    r = mix.resolve_modes
    assert r(None, {}, None, None) == {"music": "library", "sfx": "library"}
    assert r(None, {}, None, {"music": "synth", "sfx": "synth"}) == SYNTH
    assert r(None, {}, {"music": "library"}, {"music": "synth", "sfx": "synth"}) == {"music": "library", "sfx": "synth"}
    assert r(None, {"music": "synth"}, {"music": "library"}, {"music": "library"})["music"] == "synth"
    assert r({"music": "library"}, {"music": "synth"}, {"music": "synth"}, {"music": "synth"})["music"] == "library"
    assert r({"music": False}, {"music": "synth"}, None, None)["music"] is False          # --no-music
    assert r(None, {"sfx": False}, {"sfx": "library"}, None)["sfx"] is False
    assert r(None, {}, {"music": "loud"}, {"music": "synth"})["music"] == "synth"         # a bad value is skipped


def test_settings_come_from_the_module_and_ignore_unknown_keys():
    cfg = mix.settings_from({"musicUnderDb": 24, "enabled": True, "nonsense": 1})
    assert cfg["musicUnderDb"] == 24 and cfg["lufs"] == -14.0 and "nonsense" not in cfg and "enabled" not in cfg
    manifest = json.loads((mix.HERE.parent / "kit" / "sound" / "module.json").read_text())
    assert manifest["defaults"] == ss.DEFAULTS
    assert {c["name"] for c in manifest["commands"]} == {"sound", "sounds"}
    assert {(g["stage"], g["id"]) for g in manifest["gates"]} == {("sound", "sound.script"), ("qa", "sound.mix")}


# resolving names --------------------------------------------------------------------------------
def resolver(modes=None, previous=None, seed=0, **cfg):
    modes = {"music": "library", "sfx": "library", **(modes or {})}
    return mix.Resolver(library.load_lock(), library.load_profiles(), modes, {**ss.DEFAULTS, **cfg}, seed, previous)


def cue(name, i=0, **over):
    lock, profiles = library.load_lock(), library.load_profiles()
    how, target = ss.classify_cue(name, lock, profiles)
    return {"name": name, "how": how, "target": target, "synth": None, "tags": [], "db": None, "where": f"cue {i}", "scene": "s", "beat": i, "index": 0, **over}


def test_a_repeated_intent_takes_different_files_then_wraps():
    r = resolver()
    picks = [r.cue(cue("reveal", i))["asset"] for i in range(6)]
    assert len(set(picks[:4])) == 4 and picks[4] == picks[0] and picks[5] == picks[1]     # varyTakes is 4
    best = [a["id"] for _, a in library.recommend("reveal", n=4)["candidates"]]
    assert picks[:4] == best
    assert resolver(varyTakes=1).cue(cue("reveal"))["asset"] == best[0]


def test_recorded_choices_make_a_rerun_stable():
    first = resolver()
    for i in range(3):
        first.cue(cue("reveal", i))
    again = resolver(previous=first.choices)
    assert again.cue(cue("reveal", 2))["asset"] == first.choices["s/2/0:reveal:"]         # asked alone, same file as before
    assert resolver().cue(cue("reveal", 2))["asset"] != first.choices["s/2/0:reveal:"]    # without the record it would differ
    stale = resolver(previous={"s/0/0:reveal:": "not-in-the-lock"})
    assert stale.cue(cue("reveal", 0))["asset"] == first.choices["s/0/0:reveal:"]


def test_top_level_cues_keep_their_own_choices():
    script = {"scenes": [], "sound": {"cues": [{"cue": "reveal", "t": 1.0}, {"cue": "reveal", "t": 5.0}]}}
    cues = ss.parse(script)["cues"]
    first = resolver()
    picks = [first.cue(c)["asset"] for c in cues]
    assert picks[0] != picks[1] and len(first.choices) == 2
    again = resolver(previous=first.choices)
    assert [again.cue(c)["asset"] for c in cues] == picks


def test_the_mood_of_a_scene_never_depends_on_the_music_mode():
    lock, profiles = library.load_lock(), library.load_profiles()
    spec = lambda name: dict(zip(("how", "target"), ss.classify_music(name, lock, profiles)), name=name)  # noqa: E731
    assert mix.spec_mood(spec("bgm-classic-horror-1"), lock, profiles, "calm") == "curious"
    assert mix.spec_mood(spec("epic"), lock, profiles, "calm") == "tense" and mix.spec_mood(spec("synth:warm"), lock, profiles, "calm") == "warm"
    assert mix.spec_mood(None, lock, profiles, "calm") == "calm"
    scene = {"id": "a", "sound": {"music": "bgm-classic-horror-1"}, "beats": [{"text": "x", "sound": ["stinger"]}]}
    timeline = {"total": 9.0, "scenes": [{"id": "a", "start": 1.0, "end": 3.0, "beats": [{"start": 1.0, "dur": 1.0, "words": [{"w": "x", "s": 1.0, "e": 1.5}]}]}]}
    moods = set()
    for music_mode in ("library", "synth", False):
        r = resolver({"music": music_mode})
        _, _, cues, _ = mix.build_plan(ss.parse({"scenes": [scene]}), timeline, r, dict(ss.DEFAULTS), 9.0)
        moods.add(cues[0]["mood"])
    assert moods == {"curious"}


def test_a_gap_is_reported_and_nothing_is_substituted():
    r = resolver()
    lock, profiles = library.load_lock(), library.load_profiles()
    how, target = ss.classify_bed("room", lock, profiles)
    assert r.bed({"name": "room", "how": how, "target": target, "db": 0, "tags": []}, "s") is None
    assert r.gaps[0]["intent"] == "room" and "nothing substituted" in r.warnings[0]
    assert r.cue(cue("animal", tags=["giraffe"])) is None and "no library sound for 'animal'" in r.warnings[1]


def test_synth_mode_uses_stand_ins_and_varies_takes():
    r = resolver({"sfx": "synth"})
    a, b = r.cue(cue("reveal", 0)), r.cue(cue("reveal", 1))
    assert (a["source"], a["kind"], a["take"], b["take"]) == ("synth", "pop", 0, 1)
    assert a["db"] == library.load_profiles()["cues"]["reveal"]["db"] and a["intent"] == "reveal"
    assert r.cue(cue("comic-cut")) is None and "no synth stand-in" in r.warnings[-1]
    assert r.cue(cue("kenney-interface-bong-001")) is None and "give the cue a \"synth\" stand-in" in r.warnings[-1]
    assert r.cue(cue("kenney-interface-bong-001", synth="ding"))["kind"] == "ding"
    assert r.cue(cue("comic-cut", synth="snap"))["kind"] == "snap"
    lib = resolver()
    assert lib.cue(cue("ding"))["source"] == "synth"                                      # an explicit synth kind is always synth
    assert lib.cue(cue("kenney-interface-bong-001"))["asset"] == "kenney-interface-bong-001"
    assert resolver({"sfx": False}).cue(cue("ding")) is None


def test_music_resolution():
    lock, profiles = library.load_lock(), library.load_profiles()
    spec = lambda name: dict(zip(("how", "target"), ss.classify_music(name, lock, profiles)), name=name, db=0, tags=[])  # noqa: E731
    assert resolver({"music": "synth"}).music(spec("warm")) == {"source": "synth", "mood": "warm", "name": "warm"}
    assert resolver({"music": "synth"}).music(spec("epic"))["mood"] == "tense"
    assert resolver({"music": False}).music(spec("warm")) is None
    lib = resolver(seed=1).music(spec("warm"))
    assert lib["source"] == "library" and "warm-bed" in lock["by_id"][lib["asset"]]["roles"]
    assert resolver(seed=1).music(spec("warm")) == lib                                    # the same video picks the same track
    assert len({resolver(seed=s).music(spec("warm"))["asset"] for s in range(12)}) > 1    # other videos may get another
    assert resolver(seed=5, previous={"music:warm": lib["asset"]}).music(spec("warm"))["asset"] == lib["asset"]
    assert resolver().music(spec("bgm-easy-lemon"))["asset"] == "bgm-easy-lemon"
    swapped = resolver({"music": "synth"})
    assert swapped.music(spec("bgm-easy-lemon"))["source"] == "synth" and "music runs as synth" in swapped.warnings[0]
    assert resolver().music(spec("synth:playful")) == {"source": "synth", "mood": "playful", "name": "synth:playful"}


# the whole mix, synthesized (no library, no network) ---------------------------------------------
@pytest.fixture(scope="module")
def mixed(tmp_path_factory):
    if not dsp.have_ffmpeg():
        pytest.skip("ffmpeg is not installed")
    video = tmp_path_factory.mktemp("video")
    make_video(video)
    manifest = mix.run(video, SYNTH, **QUIET)
    return video, manifest


@needs_ffmpeg
def test_the_mix_lands_on_the_loudness_target(mixed):
    video, manifest = mixed
    m = dsp.measure(video / "audio" / "mix.wav")                    # measured again on the file on disk
    assert m["lufs"] == pytest.approx(-14.0, abs=0.5)
    assert m["true_peak"] <= -1.0
    assert manifest["loudness"]["lufs"] == m["lufs"] and manifest["loudness"]["mono_loss_db"] < 1.0
    for name in ("music.wav", "sfx.wav", "mix.wav"):
        x, sr = dsp.read_wav(video / "audio" / name)
        assert sr == dsp.SR and x.shape == (int(round(manifest["inputs"]["total"] * dsp.SR)), 2)


@needs_ffmpeg
def test_the_manifest_records_every_cue_and_the_credits_are_empty(mixed):
    video, manifest = mixed
    assert manifest["modes"] == SYNTH and manifest["assets"] == [] and manifest["credits"] == {"required": False, "assets": [], "sha256": credits.digest(""), "text": ""}
    assert (video / "credits.md").read_text() == ""
    assert [c["cue"] for c in manifest["cues"]] == ["transition", "reveal", "ding", "reveal", "gag"]
    assert [c["kind"] for c in manifest["cues"]] == ["whoosh", "pop", "ding", "pop", "boing"]
    assert [c["take"] for c in manifest["cues"] if c["kind"] == "pop"] == [0, 1]           # a repeated cue varies
    assert all(c["source"] == "synth" and "gain_db" in c and "t" in c for c in manifest["cues"])
    assert manifest["synth"] == {"music": ["tense", "warm"], "beds": ["room"], "cues": {"boing": 1, "ding": 1, "pop": 2, "whoosh": 1}}
    assert [m["mood"] for m in manifest["music"]] == ["warm", "tense"] and manifest["cuts"][0]["scene"] == "two"
    timeline = json.loads((video / "timeline.json").read_text())
    assert timeline["sfx"] == [{"kind": c["cue"], "t": c["t"], "db": c["db"]} for c in manifest["cues"]]
    assert timeline["mix"] is True  # the composition plays mix.wav alone


@needs_ffmpeg
def test_cue_transients_land_on_their_trigger_times(mixed):
    video, manifest = mixed
    fx, _ = dsp.read_wav(video / "audio" / "sfx.wav")
    timeline = json.loads((video / "timeline.json").read_text())
    reveal = next(c for c in manifest["cues"] if c["cue"] == "reveal")
    assert reveal["t"] == timeline["scenes"][0]["beats"][0]["words"][3]["s"]                # word:3
    i = int(reveal["t"] * dsp.SR)
    assert dsp.peak(fx[i - 2400:i - 240]) < 1e-4 and dsp.peak(fx[i:i + 2400]) > 0.005      # silent before, sounding after
    ding = next(c for c in manifest["cues"] if c["cue"] == "ding")
    speech = ss.speech_intervals(timeline)
    assert ss.voice_free(speech, ding["t"] - 0.02, ding["t"] + 0.25)                       # a pause-only cue sits in a pause


@needs_ffmpeg
def test_music_ducks_under_the_voice_and_the_cut_is_silent(mixed):
    video, manifest = mixed
    bus, _ = dsp.read_wav(video / "audio" / "music.wav")
    cut = manifest["cuts"][0]
    assert dsp.peak(bus[int((cut["start"] + 0.05) * dsp.SR):int(cut["end"] * dsp.SR)]) < 2e-4
    words = json.loads((video / "timeline.json").read_text())["scenes"][0]["beats"][0]["words"]
    under = dsp.to_db(dsp.rms(bus[int(words[1]["s"] * dsp.SR):int(words[3]["e"] * dsp.SR)]))
    speech = manifest["inputs"]["speech_level_db"]
    assert under == pytest.approx(speech - manifest["settings"]["musicUnderDb"], abs=5.0)   # music and bed together, about 20 dB under
    assert under < speech - 12


@needs_ffmpeg
def test_a_rerun_gives_the_same_bytes(mixed, tmp_path):
    video, manifest = mixed
    copy = tmp_path / video.name
    shutil.copytree(video, copy)
    before = {n: library.sha256_file(copy / "audio" / n) for n in ("music.wav", "sfx.wav", "mix.wav")}
    text = (copy / "sound-manifest.json").read_text()
    mix.run(copy, SYNTH, **QUIET)
    assert {n: library.sha256_file(copy / "audio" / n) for n in before} == before
    assert (copy / "sound-manifest.json").read_text() == text


@needs_ffmpeg
def test_swapping_the_music_touches_nothing_else(mixed, tmp_path):
    video, manifest = mixed
    copy = tmp_path / video.name
    shutil.copytree(video, copy)
    sfx_before, music_before = library.sha256_file(copy / "audio" / "sfx.wav"), library.sha256_file(copy / "audio" / "music.wav")
    swapped = mix.run(copy, {"music": False, "sfx": "synth"}, **QUIET)               # --no-music
    assert library.sha256_file(copy / "audio" / "sfx.wav") == sfx_before
    assert swapped["cues"] == manifest["cues"] and swapped["choices"] == manifest["choices"] and swapped["beds"] == manifest["beds"]
    assert library.sha256_file(copy / "audio" / "music.wav") != music_before and swapped["music"] == []
    assert dsp.measure(copy / "audio" / "mix.wav")["lufs"] == pytest.approx(-14.0, abs=0.5)


@needs_ffmpeg
def test_the_qa_gate_passes_and_catches_a_stale_mix_and_wrong_credits(mixed, tmp_path):
    video, manifest = mixed
    lines = gate.gate_mix(video, ss.DEFAULTS)
    assert [level for level, _ in lines] == ["PASS"] * 4 + ["WARN"] * len(manifest["warnings"]), lines
    copy = tmp_path / video.name
    shutil.copytree(video, copy)
    (copy / "credits.md").write_text("Music by somebody\n")
    assert any(level == "FAIL" and "credits.md does not match" in text for level, text in gate.gate_mix(copy, ss.DEFAULTS))
    (copy / "credits.md").unlink()
    assert any(level == "FAIL" and "credits.md is missing" in text for level, text in gate.gate_mix(copy, ss.DEFAULTS))
    x, sr = dsp.read_wav(copy / "audio" / "narration.wav")
    dsp.write_wav(copy / "audio" / "narration.wav", x * 0.9, sr)
    assert any(level == "FAIL" and "narration changed" in text for level, text in gate.gate_mix(copy, ss.DEFAULTS))
    quiet = lambda path: {"lufs": -19.0, "true_peak": -0.2, "lra": 3.0}  # noqa: E731
    fails = [text for level, text in gate.gate_mix(video, ss.DEFAULTS, measure=quiet) if level == "FAIL"]
    assert any("loudness -19.0 LUFS" in t for t in fails) and any("true peak -0.2 dBTP" in t for t in fails)
    assert gate.gate_mix(tmp_path, ss.DEFAULTS)[0][0] == "FAIL"


def test_the_script_gate(tmp_path):
    make_video(tmp_path)
    lines = gate.gate_script(tmp_path)
    assert lines == [("PASS", "sound.script: 5 cue(s), 1 cut(s), 1 bed(s), the sound script is valid")]
    script = json.loads((tmp_path / "script.json").read_text())
    script["scenes"][0]["beats"][0]["sound"] = [{"cue": "revael"}, {"cue": "pop", "at": "later"}]
    (tmp_path / "script.json").write_text(json.dumps(script))
    lines = gate.gate_script(tmp_path)
    assert [level for level, _ in lines] == ["FAIL", "FAIL"] and "unknown cue 'revael'" in lines[0][1]
    script["scenes"][0]["beats"] = script["scenes"][0]["beats"][:1]
    script["scenes"][0]["beats"][0]["sound"] = ["pop"]
    (tmp_path / "script.json").write_text(json.dumps(script))
    assert any(level == "FAIL" and "run the voice step again" in text for level, text in gate.gate_script(tmp_path))
    assert gate.gate_script(tmp_path / "nowhere") == [("FAIL", "sound.script: script.json is missing")]


def test_a_bad_script_or_missing_narration_stops_the_mixer(tmp_path):
    make_video(tmp_path, top={"music": "spotify"})
    with pytest.raises(ss.ScriptError, match="sound.music"):
        mix.run(tmp_path, SYNTH, **QUIET)
    make_video(tmp_path)
    (tmp_path / "audio" / "narration.wav").unlink()
    with pytest.raises(mix.MixError, match="narration.wav is missing"):
        mix.run(tmp_path, SYNTH, **QUIET)
    assert not (tmp_path / "audio" / "mix.wav").exists()


# with the real library (skipped when the cache does not hold the files) ---------------------------
LIB_IDS = ["bgm-easy-lemon", "kenney-interface-bong-001", "antoine-nature-nature-sounds-pack-stream-streamandbirds03"]


def cached(ids):
    lock = library.load_lock()
    try:
        return all(library.check_file(lock["by_id"][i]) == "ok" for i in ids)
    except library.LibraryError:
        return False


@needs_ffmpeg
def test_library_assets_are_credited_and_a_missing_attribution_fails(tmp_path, monkeypatch):
    if not cached(LIB_IDS):
        pytest.skip("the library files for this test are not in the cache")
    scenes = [{"id": "one", "sound": {"music": "bgm-easy-lemon", "bed": LIB_IDS[2]}, "beats": [
        {"text": "a", "sound": [{"cue": LIB_IDS[1], "at": "word:1"}]}, {"text": "b"}]},
        {"id": "two", "beats": [{"text": "c", "sound": [{"cue": LIB_IDS[1], "at": "word:2"}]}, {"text": "d"}]}]
    make_video(tmp_path, scenes)
    manifest = mix.run(tmp_path, {"music": "library", "sfx": "library"}, **QUIET)
    lock = library.load_lock()
    text = (tmp_path / "credits.md").read_text()
    assert manifest["credits"]["required"] and manifest["credits"]["assets"] == sorted([LIB_IDS[0], LIB_IDS[2]])
    for aid in (LIB_IDS[0], LIB_IDS[2]):
        assert lock["by_id"][aid]["license"]["attribution"] in text
    assert text.startswith(credits.HEADER) and text.rstrip().endswith(credits.CHANGES) and text == manifest["credits"]["text"]
    by_id = {a["id"]: a for a in manifest["assets"]}
    assert by_id[LIB_IDS[0]]["roles"] == ["music"] and by_id[LIB_IDS[0]]["isrc"] and by_id[LIB_IDS[1]]["uses"] == 2 and by_id[LIB_IDS[1]]["license"] == "CC0-1.0"
    assert manifest["music"][0]["scenes"] == ["one", "two"]                                 # the music carries over to the next scene
    assert all(level != "FAIL" for level, _ in gate.gate_mix(tmp_path, ss.DEFAULTS))
    m = dsp.measure(tmp_path / "audio" / "mix.wav")
    assert m["lufs"] == pytest.approx(-14.0, abs=0.5) and m["true_peak"] <= -1.0
    sfx_hash = library.sha256_file(tmp_path / "audio" / "sfx.wav")
    swapped = mix.run(tmp_path, {"music": "synth", "sfx": "library"}, **QUIET)              # --music synth after a claim
    assert library.sha256_file(tmp_path / "audio" / "sfx.wav") == sfx_hash and swapped["cues"] == manifest["cues"]
    assert swapped["credits"]["assets"] == [LIB_IDS[2]] and "Kevin MacLeod" not in (tmp_path / "credits.md").read_text()
    monkeypatch.setitem(lock["by_id"][LIB_IDS[2]]["license"], "attribution", "")
    with pytest.raises(mix.MixError, match="requires attribution but the lock has no attribution text"):
        mix.run(tmp_path, {"music": "synth", "sfx": "library"}, **QUIET)


@needs_ffmpeg
def test_the_same_file_too_often_is_a_warning(tmp_path):
    if not cached(LIB_IDS[1:2]):
        pytest.skip("the library files for this test are not in the cache")
    beat = lambda: {"text": "x", "sound": [{"cue": LIB_IDS[1], "at": "word:0"}, {"cue": LIB_IDS[1], "at": "word:3"}]}  # noqa: E731
    make_video(tmp_path, [{"id": "one", "beats": [beat(), beat()]}, {"id": "two", "beats": [beat(), {"text": "y"}]}])
    manifest = mix.run(tmp_path, {"music": False, "sfx": "library"}, **QUIET)
    assert any("plays 6 times (more than 3)" in w for w in manifest["warnings"])


def test_a_video_argument_that_is_not_a_folder_is_an_error(tmp_path, capsys, monkeypatch):
    monkeypatch.setenv("VIDEO_DIR", str(tmp_path))               # never silently replaced by VIDEO_DIR
    assert mix.main([str(tmp_path / "no-such-video")]) == 1
    assert "is not a video folder" in capsys.readouterr().err
