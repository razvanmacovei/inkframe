import copy

import pytest

import library
import soundscript as ss


def script(beat_sound=None, scene_sound=None, top=None):
    s = {"scenes": [{"id": "a", "beats": [{"text": "x", "sound": beat_sound} if beat_sound is not None else "x"]}]}
    if scene_sound is not None:
        s["scenes"][0]["sound"] = scene_sound
    if top is not None:
        s["sound"] = top
    return s


def errors_of(s):
    with pytest.raises(ss.ScriptError) as e:
        ss.parse(s)
    return e.value.errors


def test_a_script_with_no_sound_fields_is_valid():
    plan = ss.parse({"scenes": [{"id": "a", "beats": ["plain text", {"text": "object"}]}]})
    assert plan["modes"] == {} and plan["scenes"][0]["music"] is None and plan["scenes"][0]["beats"][0] == {"cut": None, "cues": []}


def test_every_cue_form_is_read():
    plan = ss.parse(script(["reveal", {"cue": "synth:pop", "at": "word:2", "db": -15, "priority": "high"},
                            {"cue": "asset:kenney-interface-bong-001", "at": 0.5}, {"cue": "intent:door", "at": "after", "synth": "thud", "tags": ["creak"]}]))
    cues = plan["scenes"][0]["beats"][0]["cues"]
    assert [(c["how"], c["target"]) for c in cues] == [("intent", "reveal"), ("synth", "pop"), ("asset", "kenney-interface-bong-001"), ("intent", "door")]
    assert cues[0]["at"] == "before" and cues[0]["priority"] == "normal" and cues[1]["db"] == -15 and cues[3]["synth"] == "thud"
    assert cues[1]["where"] == "scenes[0] 'a' beats[0].sound[1]"


def test_bare_names_resolve_asset_then_intent_then_synth():
    lock, profiles = library.load_lock(), library.load_profiles()
    assert ss.classify_cue("kenney-interface-bong-001", lock, profiles) == ("asset", "kenney-interface-bong-001")
    assert ss.classify_cue("reveal", lock, profiles) == ("intent", "reveal")
    assert ss.classify_cue("ding", lock, profiles) == ("synth", "ding")
    assert ss.classify_cue("stinger", lock, profiles) == ("synth", "stinger")
    assert ss.classify_cue("prop-handoff", lock, profiles) == ("intent", "handoff")  # an alias
    ids, intents = set(lock["by_id"]), set(profiles["cues"]) | set(profiles["beds"]) | set(profiles["music"]) | set(profiles["aliases"])
    assert not (ids & intents) and not (ids & set(ss.synth_cue_kinds()))
    for name in intents & set(ss.synth_cue_kinds()):  # a name that is both: the intent wins and stands in as that same synth kind
        assert library.find_intent(name, "cues", profiles)[2]["synth"] == name, name


def test_cut_forms():
    assert ss.parse(script("cut"))["scenes"][0]["beats"][0]["cut"] == {"name": "a[0]", "out": None, "in": None}
    b = ss.parse(script({"cut": {"name": "the stop", "out": 0.1, "in": 1.5}, "cues": ["pop"]}))["scenes"][0]["beats"][0]
    assert b["cut"] == {"name": "the stop", "out": 0.1, "in": 1.5} and len(b["cues"]) == 1


def test_scene_and_top_level_fields():
    plan = ss.parse(script(scene_sound={"music": {"music": "warm", "db": -3}, "bed": {"bed": "rain", "tags": ["loop"]}},
                           top={"music": "synth", "sfx": False, "mood": "curious", "cues": [{"cue": "ding", "t": 3.5}]}))
    scene = plan["scenes"][0]
    assert (scene["music"]["how"], scene["music"]["target"], scene["music"]["db"]) == ("intent", "warm", -3)
    assert (scene["bed"]["how"], scene["bed"]["target"], scene["bed"]["tags"]) == ("intent", "rain", ["loop"])
    assert plan["modes"] == {"music": "synth", "sfx": False} and plan["mood"]["target"] == "curious" and plan["cues"][0]["t"] == 3.5
    assert ss.parse(script(scene_sound={"music": False, "bed": "synth:wind"}))["scenes"][0]["music"] is False
    assert ss.parse(dict(script(), music=False))["modes"] == {"music": False}
    assert ss.parse(script(scene_sound={"music": "bgm-easy-lemon"}))["scenes"][0]["music"]["how"] == "asset"
    assert ss.parse(script(scene_sound={"music": "tension"}))["scenes"][0]["music"]["target"] == "tense"


@pytest.mark.parametrize("bad, text", [
    (script(["revael"]), "unknown cue 'revael'"),
    (script(["revael"]), "Did you mean: reveal"),
    (script(["warm"]), "'warm' is a music intent, not a cue: put it in the scene's sound.music"),
    (script(["rain"]), "'rain' is a bed intent"),
    (script(["bgm-easy-lemon"]), "is a music track"),
    (script([{"cue": "pop", "at": "sometime"}]), '"at" is "before", "after", "word:N" or a number'),
    (script([{"cue": "pop", "at": "word:x"}]), '"at" is'),
    (script([{"cue": "pop", "db": "loud"}]), '"db" is a number'),
    (script([{"cue": "pop", "priority": "urgent"}]), '"priority" is low, normal or high'),
    (script([{"cue": "pop", "synth": "kazoo"}]), '"synth" names a synth kind'),
    (script([{"cue": "pop", "volume": 3}]), "unknown key volume"),
    (script([{"at": "before"}]), 'a cue is a name or an object with "cue"'),
    (script("loud"), '"cut", a list of cues, or an object with cut and cues'),
    (script({"cut": {"speed": 2}}), "cut: true, or an object with name, out and in"),
    (script(scene_sound={"music": "jazzy"}), "unknown music 'jazzy'"),
    (script(scene_sound={"music": "kenney-interface-bong-001"}), "is not a music track"),
    (script(scene_sound={"music": "synth:angry"}), "unknown synth mood 'angry'"),
    (script(scene_sound={"bed": "ocean"}), "unknown bed 'ocean'"),
    (script(scene_sound={"bed": "synth:lava"}), "unknown synth bed 'lava'"),
    (script(scene_sound={"ambience": "rain"}), "unknown key ambience"),
    (script(top={"music": "spotify"}), 'sound.music: "library", "synth" or false'),
    (script(top={"cues": [{"cue": "pop"}]}), 'a top-level cue needs "t"'),
    (script(top={"volume": 1}), "sound: unknown key volume"),
])
def test_schema_errors_are_clear(bad, text):
    errs = errors_of(bad)
    assert any(text in e for e in errs), errs


def test_all_errors_are_reported_with_their_place():
    errs = errors_of(script([{"cue": "nope"}, {"cue": "pop", "at": "never"}], scene_sound={"bed": "ocean"}))
    assert len(errs) == 3
    assert errs[0].startswith("scenes[0] 'a'.sound.bed:") and errs[1].startswith("scenes[0] 'a' beats[0].sound[0]:")


# timing -----------------------------------------------------------------------------------------
def timeline():
    """Two beats. Words: 1.0-1.3, 1.35-1.7, 1.75-2.0 | pause | 3.0-3.4, 3.45-3.9."""
    w = lambda s, e: {"w": "w", "s": s, "e": e}  # noqa: E731
    return {"total": 6.0, "scenes": [{"id": "a", "start": 1.0, "end": 3.9, "beats": [
        {"start": 1.0, "dur": 1.0, "words": [w(1.0, 1.3), w(1.35, 1.7), w(1.75, 2.0)]},
        {"start": 3.0, "dur": 0.9, "words": [w(3.0, 3.4), w(3.45, 3.9)]}]}]}


def cue(t, placement="overlap", priority="normal", name="x"):
    return {"t": t, "placement": placement, "priority": priority, "name": name, "where": f"cue {name}"}


def test_pause_detection_from_word_timings():
    speech = ss.speech_intervals(timeline())
    assert speech[0] == (1.0, 1.3) and len(speech) == 5
    assert ss.voice_free(speech, 2.0, 3.0) and not ss.voice_free(speech, 1.9, 2.2)
    assert ss.voice_free(speech, 1.3, 1.35) and ss.voice_free(speech, 0.0, 1.0)
    assert ss.nearest_gap(speech, 1.5, 0.25, 6.0, 1.2) == pytest.approx(2.03)  # the pause after "2.0"
    assert ss.nearest_gap(speech, 1.1, 0.25, 6.0, 1.2) == pytest.approx(0.72)   # a window that ends just before the first word
    assert ss.nearest_gap(speech, 1.5, 0.25, 6.0, 0.2) is None                  # nothing near enough
    assert ss.nearest_gap(speech, 1.5, 2.0, 6.0, 5.0) == pytest.approx(3.93)    # only the tail is long enough


def test_word_anchoring_and_at_values():
    beat = timeline()["scenes"][0]["beats"][1]
    at = lambda v, placement="overlap": ss.trigger_time({"at": v}, beat, 2.0, placement)  # noqa: E731
    assert at("before") == 3.0                                  # on the first word
    assert at("before", "pause") == pytest.approx(2.88)         # just before it
    assert ss.trigger_time({"at": "before"}, beat, 2.95, "pause") == pytest.approx(2.98)  # never into the previous beat
    assert at("after") == pytest.approx(3.95)
    assert at("word:1") == 3.45 and at("word:9") == 3.45        # past the end: the last word
    assert at(0.2) == pytest.approx(3.2) and at(-0.5) == pytest.approx(2.5)


def test_a_pause_only_cue_moves_out_of_speech_or_is_dropped():
    placed, dropped, warnings = ss.place_cues([cue(1.5, "pause", name="hit")], timeline())
    assert placed[0]["t"] == pytest.approx(2.03) and placed[0]["moved"] and placed[0]["requested_t"] == 1.5
    assert "moved from 1.50s to the pause at 2.03s" in warnings[0] and not dropped
    placed, dropped, warnings = ss.place_cues([cue(1.5, "pause", name="hit")], timeline(), {"pauseMoveMax": 0.2})
    assert not placed and dropped[0]["reason"] == "no voice-free pause" and "dropped" in warnings[0]
    placed, dropped, warnings = ss.place_cues([cue(1.5, "pause", "high", name="hit")], timeline(), {"pauseMoveMax": 0.2})
    assert placed[0]["t"] == 1.5 and not placed[0]["moved"] and "kept on the voice" in warnings[0]


def test_overlap_cues_stay_and_free_pause_cues_stay():
    placed, dropped, warnings = ss.place_cues([cue(1.5, "overlap"), cue(2.4, "pause")], timeline())
    assert [c["t"] for c in placed] == [1.5, 2.4] and not any(c["moved"] for c in placed) and not warnings and not dropped


def test_collisions_keep_the_higher_priority_then_the_unmoved_then_the_first():
    placed, dropped, _ = ss.place_cues([cue(2.4, name="low", priority="low"), cue(2.45, name="high", priority="high")], timeline())
    assert [c["name"] for c in placed] == ["high"] and dropped[0]["name"] == "low"
    placed, dropped, _ = ss.place_cues([cue(2.4, name="first"), cue(2.45, name="second")], timeline())
    assert [c["name"] for c in placed] == ["first"] and "collides" in dropped[0]["reason"]
    placed, dropped, _ = ss.place_cues([cue(1.9, "pause", name="moved"), cue(2.05, name="asked")], timeline())
    assert [c["name"] for c in placed] == ["asked"] and dropped[0]["name"] == "moved"
    placed, _, _ = ss.place_cues([cue(2.4, name="a"), cue(2.6, name="b")], timeline())
    assert len(placed) == 2


def test_levels_are_clamped_with_a_warning():
    warnings = []
    assert ss.clamp_db(6, "w", "pop", ss.DEFAULTS, warnings) == 0 and ss.clamp_db(-80, "w", "pop", ss.DEFAULTS, warnings) == -36
    assert ss.clamp_db(-12, "w", "pop", ss.DEFAULTS, warnings) == -12 and len(warnings) == 2


def test_cut_windows_cover_the_beat_words():
    s = {"scenes": [{"id": "a", "beats": [{"text": "x"}, {"text": "y", "sound": {"cut": {"name": "hush", "in": 2.0}}}]}]}
    cuts = ss.cut_windows(ss.parse(s), timeline())
    assert cuts == [{"name": "hush", "start": 3.0, "end": 3.9, "fade_out": 0.25, "fade_in": 2.0, "scene": "a", "beat": 1}]


def test_timeline_mismatch_is_an_error_and_a_far_word_is_a_warning():
    s = {"scenes": [{"id": "a", "beats": [{"text": "x", "sound": [{"cue": "pop", "at": "word:7"}]}, "y"]}]}
    errors, warnings = ss.check_timeline(ss.parse(s), timeline())
    assert not errors and "word:7 is past the beat's 3 word(s)" in warnings[0]
    short = copy.deepcopy(s)
    short["scenes"][0]["beats"].pop()
    errors, _ = ss.check_timeline(ss.parse(short), timeline())
    assert "has 2 beat(s), script.json has 1" in errors[0]


def test_a_long_pause_only_cue_that_runs_over_the_next_words_is_a_warning():
    long = dict(cue(2.1, "pause", name="horn"), length=2.5)       # the pause is 2.0 to 3.0
    placed, _, warnings = ss.place_cues([long], timeline())
    assert placed[0]["t"] == 2.1 and "its tail runs 1.6s over the next words" in warnings[0]
    short = dict(cue(2.1, "pause", name="ding"), length=1.2)      # 0.3 s over: fine
    assert ss.place_cues([short], timeline())[2] == []
    assert ss.place_cues([dict(cue(1.5, "overlap", name="swish"), length=2.5)], timeline())[2] == []
    assert ss.place_cues([dict(cue(4.5, "pause", name="last"), length=2.5)], timeline())[2] == []   # nothing spoken after it
