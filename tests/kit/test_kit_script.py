"""script module: scriptcheck.py (structure, loops, lint, runtime) and review.py (advisor stamps, voice gate)."""
import json

import pytest

import kitlib
import review
import scriptcheck


def long_script(**over):
    """A small long-form script that satisfies the structure rules when the bounds are relaxed."""
    s = {"title": "How does a zipper work?", "format": "long", "hook_type": "contrarian", "scenes": [
        {"id": "open", "chapter": "The pull", "set": "workshop", "beats": [
            {"text": "A zipper is two rows of teeth and one tiny wedge.", "visual": "a giant zipper", "loop_open": ["title", "mission"],
             "stakes": True, "promise": True, "gag": True},
            {"text": "The wedge does all the work.", "visual": "the slider", "loop_open": "wedge", "build": 3},
        ]},
        {"id": "mid", "chapter": "The wedge", "set": "inside the slider", "enter": "zoom", "beats": [
            {"text": "Inside the slider the teeth meet at an angle.", "visual": "teeth meeting", "loop_payoff": "wedge", "gag": True, "build": 3},
        ]},
        {"id": "end", "chapter": "The answer", "set": "workshop", "enter": "pan", "beats": [
            {"text": "So the wedge locks each tooth under the next.", "visual": "locked teeth", "loop_payoff": ["title", "mission"]},
            {"text": "But why do zippers split from the bottom?", "visual": "a split zipper", "tease": True},
        ]},
    ]}
    s.update(over)
    return s


RELAXED = {"script": {"enabled": True, "long": {"minSeconds": 0, "warnSeconds": 0, "words": [0, 0], "sections": [0, 0]},
                      "staging": {"minBuilds": 2}}}


def test_wps_default_and_interpolated():
    m = {"wordsPerSecond": 3.0, "wpsBySpeed": []}
    assert scriptcheck.wps_for({}, m) == 3.0
    m = {"wordsPerSecond": 3.0, "wpsBySpeed": [[1.0, 3.0], [1.2, 3.6]]}
    assert scriptcheck.wps_for({}, m) == 3.0  # no speed in the script: the plain setting
    assert abs(scriptcheck.wps_for({"voice": {"speed": 1.1}}, m) - 3.3) < 1e-9
    assert abs(scriptcheck.wps_for({"voice_settings": {"speed": 1.3}}, m) - 3.9) < 1e-9  # extrapolates


def test_loops_pairing():
    s = {"scenes": [{"id": "a", "beats": [
        {"text": "one two three", "loop_open": "x"}, {"text": "four", "loop_payoff": "x"},
        {"text": "five", "loop_payoff": "never-opened"}, {"text": "six", "loop_open": "dangling"},
        {"text": "seven", "loop_open": "x"}]}]}
    fails, warns, summary = scriptcheck.loops(s)
    assert len(summary) == 1 and "loop x" in summary[0]
    assert any("never opened" in f for f in fails)
    assert any("'dangling'" in f and "never paid off" in f for f in fails)
    assert any("opened twice" in f for f in fails)


def test_loops_same_beat_and_long_span_uses_timeline():
    s = {"format": "long", "scenes": [
        {"id": "a", "beats": [{"text": "x", "loop_open": "first"}, {"text": "y", "loop_open": "same", "loop_payoff": "same"}]},
        {"id": "b", "beats": [{"text": "x", "loop_open": "late"}, {"text": "y", "loop_payoff": ["late", "first"]}]}]}
    tl = {"scenes": [{"id": "a", "beats": [{"start": 0}, {"start": 5}]}, {"id": "b", "beats": [{"start": 10}, {"start": 200}]}]}
    fails, warns, _ = scriptcheck.loops(s, tl, max_span=90)
    assert any("'same' is paid off at a[1] but never opened before it" in f for f in fails)
    assert any("'late'" in w and "190s" in w for w in warns)
    assert not any("'first'" in w for w in warns)  # opened in the first scene: meant to run long


def test_lint_narration_and_onscreen(tmp_path):
    rules = {"exclamation": True, "hype": ["amazing"], "narrator": ["in this video"]}
    (tmp_path / "shots").mkdir()
    (tmp_path / "shots" / "a.tsx").write_text(
        "import x from 'amazing';\n// an amazing comment\nconst a = <Big text=\"WOW!\" />;\nconst b = <t>so amazing</t>;\n")
    s = {"title": "A title " + kitlib.EM + " with a dash", "scenes": [{"id": "s", "beats": ["In this video we look.", {"text": "Fine."}]}]}
    fails = scriptcheck.lint(tmp_path, s, rules)
    assert any("title: em dash" in f for f in fails)
    assert any("s[0]: narrator phrase" in f for f in fails)
    assert any("a.tsx:3: exclamation mark" in f for f in fails)
    assert any("a.tsx:4: hype word" in f for f in fails)
    assert not any("a.tsx:1" in f or "a.tsx:2" in f for f in fails)  # imports and comments are not on screen


def test_project_lint_rules_extend_and_replace(tmp_path):
    f = tmp_path / "lint-rules.json"
    f.write_text(json.dumps({"hype_add": ["stunning"], "openers": ["greetings"]}))
    from _ctx import HOME
    rules = kitlib.lint_rules(HOME, f)
    assert "stunning" in rules["hype"] and "amazing" in rules["hype"]
    assert rules["openers"] == ["greetings"]


def test_check_passes_a_well_formed_script(project):
    _, video = project(config={"modules": RELAXED}, script=long_script())
    fails, warns, notes = scriptcheck.check(video)
    assert fails == [], fails
    assert any("curiosity loops: 3 paid off" in n for n in notes)


def test_runtime_bounds_are_settings(project):
    _, video = project(config={"modules": RELAXED}, script=long_script())
    assert scriptcheck.check(video)[0] == []
    _, video = project(config={"modules": {"script": {"staging": {"minBuilds": 2}}}}, script=long_script())
    fails = scriptcheck.check(video)[0]
    assert any("under 7:00" in f for f in fails)  # the engine default: 420 s


def test_profile_overrides_bounds(project):
    cfg = {"modules": {"script": {"staging": {"minBuilds": 2}}},
           "profiles": {"default": {}, "brief": {"script": {"long": {"minSeconds": 0, "warnSeconds": 0}}}}}
    _, video = project(config=cfg, script=long_script(profile="brief"))
    assert not any("under" in f for f in scriptcheck.check(video)[0])


def test_structure_failures(project):
    s = long_script()
    first = s["scenes"][0]["beats"][0]
    first.update({"text": "Hello and welcome, " + "word " * 20, "visual": "", "loop_open": [], "stakes": False})
    s["scenes"][2]["beats"][1].pop("tease")
    s["scenes"][1].pop("set")
    s["scenes"][2].pop("enter")
    _, video = project(config={"modules": RELAXED}, script=s)
    fails = scriptcheck.check(video)[0]
    for needle in ("starts with 'hello'", "first line has", 'no "visual"', "curiosity loop(s) opened", '"stakes": true',
                   'no loop "title" opened', 'no beat marked "tease"', 'scene mid: no "set"', 'scene end: no "enter"'):
        assert any(needle in f for f in fails), (needle, fails)


def test_rehook_and_gag_spacing():
    beat = lambda **k: {"text": "word " * 30, "visual": "v", **k}  # 30 words = 10 s at 3 words a second
    script = {"scenes": [{"id": "a", "chapter": "A", "beats": [beat(loop_open="q", gag=True)] + [beat() for _ in range(9)]},
                         {"id": "z", "chapter": "Z", "beats": [beat(loop_payoff="q", tease=True)]}]}
    bt = kitlib.beat_times(script, 3.0)
    m = {"loops": {"required": [], "rehookWarnSeconds": 60, "rehookFailSeconds": 90}, "ending": {"requireTease": True},
         "gags": {"maxGapSeconds": 30, "warnGapSeconds": 25}}
    fails, _ = scriptcheck.structure_checks(script, bt, m)
    assert any("without a re-hook" in f for f in fails)
    gf, _, note = scriptcheck.gag_checks(bt, m, 3.0)
    assert any("without a drawn gag" in f for f in gf) and note.startswith("gags 1")
    m["loops"]["rehookFailSeconds"] = 0
    m["loops"]["rehookWarnSeconds"] = 0
    m["gags"] = {"maxGapSeconds": 0, "warnGapSeconds": 0}
    assert scriptcheck.structure_checks(script, bt, m)[0] == []  # 0 switches a check off
    assert scriptcheck.gag_checks(bt, m, 3.0)[0] == []


def test_staging_diagram_share_and_builds():
    bt = [("a", i, {"text": "x", "insert": "diagram" if i < 3 else "", "build": 3 if i == 0 else None}, float(i)) for i in range(4)]
    m = {"staging": {"requireSets": False, "maxDiagramBeatShare": 0.35, "minBuilds": 2, "minBuildSteps": 3}}
    fails, _ = scriptcheck.staging_checks({"scenes": []}, bt, m)
    assert any("diagram inserts" in f for f in fails) and any("1 building diagrams" in f for f in fails)


def test_series_teaser_rule(project):
    proj, video = project(config={"modules": RELAXED}, script=long_script(next_in_series="next-one"))
    fails = scriptcheck.series_checks(json.loads((video / "script.json").read_text()), proj / "videos")
    assert any("does not exist" in f for f in fails) and any('"handoff": true' in f for f in fails)
    (proj / "videos" / "next-one").mkdir()
    (proj / "videos" / "next-one" / "script.json").write_text("{}")
    s = long_script(next_in_series="next-one")
    s["scenes"][-1]["beats"][-1]["handoff"] = True
    assert scriptcheck.series_checks(s, proj / "videos") == []


def test_short_rules(project):
    s = {"title": "Zippers lock themselves", "format": "short", "scenes": [{"id": "short", "chapter": "x", "beats": [
        {"text": "Did you know a zipper locks itself?", "visual": "zip"}, {"text": "Full video on the channel."}]}]}
    _, video = project(script=s)
    fails, warns, _ = scriptcheck.check(video)
    assert any("opens with a question" in f for f in fails)
    assert any("'full video'" in f for f in fails)
    assert any("narrator phrase 'Did you know'" in f for f in fails)
    assert any('"facts"' in w for w in warns)


def test_rendered_gate_uses_real_runtime(project):
    _, video = project(script=long_script())
    (video / "timeline.json").write_text(json.dumps({"fps": 30, "total": 300, "scenes": []}))
    fails, _, notes = scriptcheck.rendered(video)
    assert any("runtime 5:00 is under 7:00" in f for f in fails) and any("5:00" in n for n in notes)
    (video / "timeline.json").write_text(json.dumps({"fps": 30, "total": 480, "scenes": []}))
    assert scriptcheck.rendered(video)[0] == []


def test_main_gate_exit_codes(project, capsys):
    _, video = project(config={"modules": RELAXED}, script=long_script())
    assert scriptcheck.main(["--gate"]) == 0
    assert "PASS" in capsys.readouterr().out
    s = long_script()
    s["scenes"][0]["beats"][1]["loop_open"] = "never-paid"
    (video / "script.json").write_text(json.dumps(s))
    assert scriptcheck.main(["--gate"]) == 1
    assert "FAIL:" in capsys.readouterr().out


# ------------------------------------------------------------------ review.py
ALL_ADVISORS = {"modules": {"script": True, "hooks": True, "owner": True}}


def test_review_stamps_and_voice_gate(project):
    _, video = project(config=ALL_ADVISORS, script=long_script())
    assert review.required(video) == ("hook-advisor", "script-advisor", "owner-feedback")
    ok, msg = review.voice_gate(video)
    assert not ok and "hook-advisor: no verdict yet" in msg
    for a in ("hook-advisor", "script-advisor", "owner-feedback"):
        review.stamp(video, a, "pass")
    assert review.voice_gate(video)[0]
    assert (video / "script-review.md").read_text().startswith("script_review: pass")
    review.stamp(video, "script-advisor", "fix", note="the middle sags")
    ok, msg = review.voice_gate(video)
    assert not ok and "the middle sags" in msg


def test_review_edit_voids_stamps(project):
    _, video = project(config=ALL_ADVISORS, script=long_script())
    for a in ("hook-advisor", "script-advisor", "owner-feedback"):
        review.stamp(video, a, "pass")
    s = long_script()
    s["scenes"][0]["beats"][0]["text"] = "A different first line."
    (video / "script.json").write_text(json.dumps(s))
    ok, msg = review.voice_gate(video)
    assert not ok and "older script" in msg
    s["scenes"][0]["beats"][0]["visual"] = "a new drawing"  # visuals are not narration
    h = review.script_hash(video)
    (video / "script.json").write_text(json.dumps(s))
    assert review.script_hash(video) == h


def test_review_advisors_are_settings_and_shorts_differ(project):
    cfg = {"modules": {"script": {"advisors": ["editor"], "ownerReadRequired": True}}}
    _, video = project(config=cfg, script=long_script())
    assert review.required(video) == ("editor", "owner")
    review.stamp(video, "editor", "pass")
    assert not review.voice_gate(video)[0]
    review.stamp(video, "owner", "approved")
    assert review.voice_gate(video)[0]
    _, short = project(config=ALL_ADVISORS, script={"title": "t", "format": "short", "scenes": []}, video="a-short")
    assert review.required(short) == ("hook-advisor", "owner-feedback")


def test_review_drops_advisors_whose_module_is_off(project):
    # script on alone: hook-advisor (hooks) and owner-feedback (owner) are not installed, so not required
    _, video = project(config={"modules": {"script": True}}, script=long_script())
    assert review.required(video) == ("script-advisor",)
    review.stamp(video, "script-advisor", "pass")
    assert review.voice_gate(video)[0]
    with pytest.raises(SystemExit):
        review.stamp(video, "hook-advisor", "pass")
    # a reviewer no module lists always counts
    _, video = project(config={"modules": {"script": {"advisors": ["editor", "hook-advisor"]}}}, script=long_script())
    assert review.required(video) == ("editor",)


def test_review_rejects_unknown_advisor_and_verdict(project):
    import pytest
    _, video = project(script=long_script())
    with pytest.raises(SystemExit):
        review.stamp(video, "nobody", "pass")
    with pytest.raises(SystemExit):
        review.stamp(video, "hook-advisor", "approved")


def test_review_cli_and_dry_run(project, capsys, monkeypatch):
    _, video = project(config=ALL_ADVISORS, script=long_script())
    assert review.main(["gate"]) == 1
    assert review.main([str(video), "stamp", "hook-advisor", "pass", "--note", "sharp"]) == 0
    assert review.main(["status", str(video)]) == 0
    assert "hook-advisor     pass (current" in capsys.readouterr().out
    monkeypatch.setenv("INKFRAME_DRY_RUN", "1")
    assert review.main(["gate"]) == 0


def test_a_hook_may_start_with_this_is():
    from _ctx import HOME
    openers = kitlib.lint_rules(HOME)["openers"]
    first = "this is the smallest machine you own."
    assert not any(first.startswith(o) for o in openers)
    assert any("hello there".startswith(o) for o in openers)


def test_claim_strength_list_on_the_render(project):
    s = long_script()
    s["scenes"][1]["beats"][0]["text"] = "Scientists agree the teeth meet at an angle."
    _, video = project(script=s)
    (video / "shots").mkdir()
    (video / "shots" / "a.tsx").write_text("// proven in a comment\nexport const A = () => <Pill text=\"PROVEN\" />;\n")
    (video / "timeline.json").write_text(json.dumps({"total": 480, "scenes": []}))
    fails, warns, _ = scriptcheck.rendered(video)
    assert fails == [] and any("2 strong-certainty phrase(s)" in w for w in warns)
    lines = (video / "build" / "qa" / "claims.txt").read_text().splitlines()
    assert lines == ["script.json mid[0]: 'Scientists agree'", "shots/a.tsx:2: 'PROVEN'"]


# ----------------------------------------------------------------------------- story rules
STORY = {"questionWindowSeconds": 2, "orientWindowSeconds": 10, "failLinks": ["and then"], "warnLinks": ["then", "after that"],
         "repeatShare": 0.8, "repeatMinWords": 4, "requireLogline": True, "loglineMaxWords": 25, "requireEmotion": True,
         "emotions": ["surprise", "humor"]}


def _story(script, short=False):
    bt = kitlib.beat_times(script, 3.0)
    return scriptcheck.story_checks(script, bt, {"story": STORY}, short)


def test_story_a_weak_script_fails():
    s = long_script(logline="A zipper is a wedge. It locks teeth.", emotion="sadness")
    s["scenes"][0]["beats"][0]["loop_open"] = []
    s["scenes"][1]["beats"][0]["text"] = "And then the teeth meet at an angle inside the slider."
    fails, _ = _story(s)
    for needle in ("no question opened in the first 2 s", "starts with 'and then'", "more than one sentence", 'emotion "sadness"'):
        assert any(needle in f for f in fails), (needle, fails)


def test_story_a_strong_script_passes():
    s = long_script(logline="A zipper closes because one tiny wedge forces every tooth under the next.", emotion="surprise")
    s["scenes"][0]["beats"][0]["orient"] = True
    fails, warns = _story(s)
    assert fails == [] and warns == [], (fails, warns)


def test_story_warns_on_list_links_missing_marks_and_repeats():
    s = long_script()
    s["scenes"][0]["beats"][1]["text"] = "Then the wedge does all the work."
    s["scenes"][1]["beats"][0]["text"] = "Two rows of zipper teeth and one wedge."
    s["scenes"][1]["beats"][0].pop("loop_payoff")  # a payoff may repeat words: it is exempt
    _, warns = _story(s)
    for needle in ("starts with 'then'", '"orient": true', 'no "logline"', 'no "emotion"', "brings no new information"):
        assert any(needle in w for w in warns), (needle, warns)


def test_story_long_logline_fails_and_shorts_skip_the_opening_question():
    s = long_script(logline="word " * 30, emotion="humor")
    assert any("logline has 30 words" in f for f in _story(s)[0])
    s = long_script(format="short", logline="A zipper is a wedge.", emotion="humor")
    s["scenes"][0]["beats"][0]["loop_open"] = []
    fails, warns = _story(s, short=True)
    assert not any("no question opened" in f for f in fails) and not any("orient" in w for w in warns)


def test_story_is_on_in_the_engine_defaults(project):
    s = long_script()
    s["scenes"][1]["beats"][0]["text"] = "And then the teeth meet at an angle."
    _, video = project(config={"modules": RELAXED}, script=s)
    fails, warns, _ = scriptcheck.check(video)
    assert any("starts with 'and then'" in f for f in fails)
    assert any('no "logline"' in w for w in warns)


# ----------------------------------------------------------------------------- curiosity around 45 s
CURIOUS = {"story": {"curiosityAtSeconds": 45, "curiosityWindowSeconds": 15}}


def _timed(beats_at):
    """A long script with one beat per (start seconds, beat dict), and its beat times."""
    beats = [dict(b) for _, b in beats_at]
    script = {"title": "T", "format": "long", "scenes": [{"id": "s", "chapter": "S", "beats": beats}]}
    return script, [("s", i, b, t) for i, (t, b) in enumerate(zip([t for t, _ in beats_at], beats))]


def test_curiosity_warns_without_a_loop_around_45_s():
    s, bt = _timed([(0, {"text": "Why?", "loop_open": "why"}), (20, {"text": "A fact."}), (40, {"text": "Another fact."}),
                    (70, {"text": "So it works.", "loop_payoff": "why"})])
    warns = scriptcheck.curiosity_checks(s, bt, CURIOUS, total=90)
    assert len(warns) == 1 and "no curiosity loop around 45 s" in warns[0] and "30 to 60 s" in warns[0]


@pytest.mark.parametrize("mark", [{"loop_open": "next"}, {"rehook": True}, {"hook": True},
                                  {"text": "But what happens when it rains? [pause]"}, {"text": 'She asked, "why not?"'}])
def test_curiosity_passes_with_any_mark_in_the_window(mark):
    s, bt = _timed([(0, {"text": "Why?", "loop_open": "why"}), (40, {"text": "Another fact.", **mark}), (70, {"text": "So."})])
    assert scriptcheck.curiosity_checks(s, bt, CURIOUS, total=90) == []


def test_curiosity_window_bounds_shorts_short_videos_and_off():
    s, bt = _timed([(0, {"text": "Hi."}), (25, {"text": "Too early?"}), (65, {"text": "Too late?"})])
    assert scriptcheck.curiosity_checks(s, bt, CURIOUS, total=90)  # both questions fall outside 30..60
    assert scriptcheck.curiosity_checks(s, bt, CURIOUS, total=44) == []  # under the threshold
    assert scriptcheck.curiosity_checks({**s, "format": "short"}, bt, CURIOUS, total=90) == []
    assert scriptcheck.curiosity_checks(s, bt, {"story": {"curiosityAtSeconds": 0, "curiosityWindowSeconds": 15}}, total=90) == []
    assert scriptcheck.curiosity_checks(s, bt, {"story": {}}, total=90) == []


def test_curiosity_uses_the_real_timings_when_there_are_some():
    s, bt = _timed([(0, {"text": "Hi."}), (20, {"text": "What now?"}), (70, {"text": "So."})])
    assert scriptcheck.curiosity_checks(s, bt, CURIOUS, total=90)  # estimated at 20 s
    tl = {"scenes": [{"id": "s", "beats": [{"start": 0}, {"start": 33.0}, {"start": 80}]}]}
    assert scriptcheck.curiosity_checks(s, bt, CURIOUS, total=90, timeline=tl) == []  # voiced at 33 s


def test_curiosity_is_on_in_the_engine_defaults(project):
    s = long_script()
    for sc in s["scenes"]:
        for b in sc["beats"]:
            b.pop("loop_open", None)
            b.pop("loop_payoff", None)
            b["text"] = b["text"].rstrip("?") + "."
    s["scenes"][0]["beats"][0]["loop_open"] = ["title", "mission"]
    s["scenes"][2]["beats"][0]["loop_payoff"] = ["title", "mission"]
    _, video = project(config={"modules": RELAXED}, script=s)
    (video / "timeline.json").write_text(json.dumps({"total": 120, "scenes": [
        {"id": "open", "beats": [{"start": 0}, {"start": 10}]}, {"id": "mid", "beats": [{"start": 50}]},
        {"id": "end", "beats": [{"start": 80}, {"start": 100}]}]}))
    _, warns, _ = scriptcheck.check(video)
    assert any("no curiosity loop around 45 s" in w for w in warns)
    s["scenes"][1]["beats"][0]["rehook"] = True
    (video / "script.json").write_text(json.dumps(s))
    _, warns, _ = scriptcheck.check(video)
    assert not any("curiosity loop around" in w for w in warns)


def test_check_json_prints_the_same_lists(project, capsys):
    _, video = project(config={"modules": RELAXED}, script=long_script())
    fails, warns, notes = scriptcheck.check(video)
    code = scriptcheck.main([str(video), "--json"])
    out = json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert out == {"verdict": "fail" if fails else "warn" if warns else "pass", "fails": fails, "warns": warns, "notes": notes,
                   "readcheck": []}
    assert code == (1 if fails else 0)


def _texts(beat, items, frame=0):
    """One measured frame of build/qa/onscreen.json "texts" (16:9, default framing areas)."""
    return {"beat": beat, "frame": frame, "view": [1920, 1080], "tolerance": 2, "title": [96, 146, 1824, 934],
            "captionSafe": [67.2, 37.8, 1852.8, 1042.2], "items": items}


def test_check_adds_the_readcheck_warns_and_never_fails_on_them(project, capsys):
    _, video = project(config={"modules": RELAXED}, script=long_script())
    fails0, warns0, notes0 = scriptcheck.check(video)
    assert any("no measured text boxes yet" in n for n in notes0)
    assert not any(w.startswith("readcheck ") for w in warns0)
    (video / "build" / "qa").mkdir(parents=True)
    (video / "build" / "qa" / "onscreen.json").write_text(json.dumps({"every": 3, "beats": {}, "texts": [
        _texts("open[0]", [{"role": "label", "id": "WEDGE", "box": [20, 300, 300, 360], "o": 1},
                           {"role": "text", "id": "A", "box": [800, 400, 1000, 460], "o": 1},
                           {"role": "text", "id": "B", "box": [820, 410, 1010, 470], "o": 1}])]}))
    fails, warns, _ = scriptcheck.check(video)
    assert fails == fails0
    rc = [w for w in warns if w.startswith("readcheck ")]
    assert len(rc) == 2 and "WEDGE" in rc[0] + rc[1] and any("overlap" in w for w in rc)
    code = scriptcheck.main([str(video), "--json"])
    out = json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert out["readcheck"] == rc and out["verdict"] in ("warn", "fail")
    assert code == (1 if fails0 else 0)
