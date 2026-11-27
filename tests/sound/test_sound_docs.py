"""The README is part of the contract: it must list what exists and its example must work."""
import json
import re

import beds
import library
import mix
import music
import sfx
import soundscript as ss
from conftest import ROOT

README = (ROOT / "sound" / "README.md").read_text(encoding="utf-8")
OWNED = [ROOT / "sound", ROOT / "kit" / "sound", ROOT / "tests" / "sound"]


def test_every_intent_synth_kind_setting_and_command_is_documented():
    profiles = library.load_profiles()
    for channel in library.CHANNELS:
        for name in profiles[channel]:
            assert f"| `{name}` |" in README, f"intent {name} is not in the README"
    for name in sfx.KINDS:
        assert f"| `{name}` |" in README, f"synth kind {name} is not in the README"
    for name in beds.KINDS:
        assert f"`synth:{name}`" in README
    for name in music.MOODS:
        assert f"| `{name}` |" in README
    for name in ss.DEFAULTS:
        assert f"| `{name}` |" in README, f"setting {name} is not in the README"
    for cmd in ("fetch", "verify", "search", "show", "recommend", "intents", "status"):
        assert f"inkframe sounds {cmd}" in README


def worked_example():
    block = README.split("### A worked example", 1)[1].split("```json", 1)[1].split("```", 1)[0]
    return json.loads(block)


def test_the_worked_example_is_a_valid_four_beat_scene_and_does_what_the_text_says():
    scene = worked_example()
    assert len(scene["beats"]) == 4
    plan = ss.parse({"scenes": [scene]})
    lock, profiles = library.load_lock(), library.load_profiles()
    t, beats = 0.5, []
    for b in scene["beats"]:                       # 0.3 s words, 0.1 s apart, 0.9 s between beats
        words = []
        for w in b["text"].split():
            words.append({"w": w, "s": round(t, 3), "e": round(t + 0.3, 3)})
            t += 0.4
        beats.append({"start": words[0]["s"], "dur": round(t - words[0]["s"], 3), "words": words})
        t += 0.9
    timeline = {"total": t + 2.0, "scenes": [{"id": scene["id"], "start": 0.5, "end": t, "beats": beats}]}
    assert ss.check_timeline(plan, timeline) == ([], [])
    resolver = mix.Resolver(lock, profiles, {"music": "library", "sfx": "library"}, dict(ss.DEFAULTS), seed=1)
    music_segs, bed_segs, cues, cuts = mix.build_plan(plan, timeline, resolver, dict(ss.DEFAULTS), timeline["total"])
    placed, dropped, warnings = ss.place_cues(cues, timeline)
    by = {c["name"]: c for c in placed}
    steps = [c for c in placed if c["name"] == "walk"]
    assert [c["t"] for c in steps] == [beats[0]["words"][3]["s"], beats[0]["words"][5]["s"]] and steps[0]["asset"] != steps[1]["asset"]
    assert "creak" in lock["by_id"][by["door"]["asset"]]["tags"] and by["door"]["t"] > beats[1]["words"][-1]["e"]
    assert by["thump"]["source"] == "synth" and cuts[0]["name"] == "the empty plate" and cuts[0]["start"] == beats[2]["words"][0]["s"]
    assert "gag" in by and [d["name"] for d in dropped] == ["animal"]
    assert music_segs[0]["source"] == "library" and "curious" in lock["by_id"][music_segs[0]["asset"]]["moods"]
    assert lock["by_id"][bed_segs[0]["asset"]]["category"] == "indoor-appliance-ambience"
    assert not resolver.gaps


def test_no_long_dash_and_no_audio_in_the_sound_folders():
    dashes = {chr(c) for c in (0x2014, 0x2013, 0x2012, 0x2015)}
    for base in OWNED:
        for f in base.rglob("*"):
            if f.is_file() and "__pycache__" not in f.parts:
                assert f.suffix.lower() not in (".wav", ".mp3", ".ogg", ".flac"), f"audio in the repo: {f}"
                if f.suffix in (".py", ".md", ".json"):
                    assert not dashes & set(f.read_text(encoding="utf-8")), f"long dash in {f}"


def test_the_readme_numbers_match_the_lock():
    lock = library.load_lock()
    assert f"{lock['totals']['assets']} files" in README and lock["source"]["commit"] in README
    assert re.search(r"\| CC0 1\.0 \| 825 \|", README) and re.search(r"\| CC BY 4\.0 \| 59 \|", README) and re.search(r"\| CC BY 3\.0 \| 6 \|", README)
