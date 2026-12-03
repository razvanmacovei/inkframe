"""The five parts of a Short (tools/shortform.py) through `inkframe check`, its --fix, and the Shorts
batch drafts and series parts (tools/shorts.py)."""
import copy
import json

import scriptcheck
import shortform
import shorts

STARTS = [0.0, 2.2, 6.0, 10.0, 14.0, 18.5, 22.0]  # a 24 s Short, every part inside its window


def good_short(**over):
    s = {"title": "When the Alarm Clock Gives Up", "format": "short", "leadIn": 0, "endCard": 0,
         "titles": ["When the Alarm Clock Gives Up", "Nine Alarms, One Sleeper", "Who Wins, the Alarm or the Sleeper?"],
         "logline": "An alarm clock tries harder and harder to wake a sleeper who is already awake.", "emotion": "humor",
         "facts": ["row 1"], "scenes": [{"id": "short", "chapter": "x", "beats": [
             {"part": "cold-open", "text": "The alarm rang for the ninth time.",
              "visual": "Frame 0: a bed, an alarm clock mid-ring, 9 on its face", "loop_open": "loop"},
             {"part": "setting", "text": "One bedroom, one rule: the sleeper never wakes.", "visual": "Wide: the dark bedroom"},
             {"part": "escalate", "text": "So the clock rang louder.", "visual": "the clock rings, a small sound line"},
             {"part": "escalate", "text": "So it doubled the volume.", "visual": "bigger sound lines, the lamp shakes"},
             {"part": "escalate", "text": "So it called in a trumpet.", "visual": "a trumpet joins the clock, the window rattles"},
             {"part": "snap", "text": "But the sleeper was awake the whole time.", "visual": "Close: open eyes, a stopwatch",
              "gag": True},
             {"part": "loop", "text": "And the alarm rang for the tenth time.",
              "visual": "back to the frame-0 composition (loop): 10 on the clock face", "loop_payoff": "loop"}]}]}
    s.update(over)
    return s


def timeline(starts=STARTS, total=24.0, durs=None):
    durs = durs or [1.8] + [None] * (len(starts) - 1)
    return {"fps": 30, "total": total, "scenes": [{"id": "short", "beats": [
        {"start": t, **({"dur": d} if d else {})} for t, d in zip(starts, durs)]}]}


def run(project, script, tl=None, config=None):
    _, video = project(config=config, script=script)
    if tl is not None:
        (video / "timeline.json").write_text(json.dumps(tl))
    elif (video / "timeline.json").exists():
        (video / "timeline.json").unlink()
    return video, scriptcheck.check(video)


def short_lines(lines, check=None):
    return [x for x in lines if x.startswith("Short ") and (check is None or x.startswith(f"Short {check}:"))]


# ------------------------------------------------------------------ the checks
def test_a_good_short_passes_every_check(project):
    _, (fails, warns, notes) = run(project, good_short(), timeline())
    assert fails == [] and short_lines(warns) == [], (fails, warns)
    assert any(n.startswith("  Short checks: words PASS, length PASS, parts PASS, timing PASS, escalation PASS") for n in notes)
    assert any("cold-open 0.0s, setting 2.2s" in n for n in notes)


def test_words_are_capped_at_seventy(project):
    s = good_short()
    s["scenes"][0]["beats"][1]["text"] = "One bedroom, " + "very " * 30 + "one rule."
    _, (fails, _, _) = run(project, s, timeline())
    assert any(f.startswith("Short words:") and "70 at most" in f for f in fails)
    s = good_short()
    for b in s["scenes"][0]["beats"][1:]:
        b["text"] = "So."
    _, (fails, warns, _) = run(project, s, timeline())
    assert not short_lines(fails, "words") and short_lines(warns, "words")  # under 40 is a warning only


def test_length_target_and_hard_maximum(project):
    _, (fails, warns, _) = run(project, good_short(), timeline([t * 1.3 for t in STARTS], total=31.2))
    assert short_lines(warns, "length") and not short_lines(fails, "length")
    _, (fails, _, _) = run(project, good_short(), timeline([t * 1.5 for t in STARTS], total=36.0))
    assert any("over 35 s" in f for f in short_lines(fails, "length"))


def test_each_part_inside_its_window(project):
    late = [0.0, 2.2, 6.0, 9.0, 12.0, 15.0, 17.0]  # the snap and the loop come too early, the loop runs 7 s
    _, (fails, _, _) = run(project, good_short(), timeline(late, total=24.0))
    timing = short_lines(fails, "timing")
    assert any("the snap part runs 15.0" in f for f in timing) and any("the loop part runs 17.0" in f for f in timing)
    _, (fails, _, _) = run(project, good_short(), timeline(durs=[4.0] + [None] * 6))
    assert any("Stop: the cold open runs to 4.0 s" in f for f in short_lines(fails, "timing"))
    _, (fails, warns, _) = run(project, good_short(leadIn=2.0))  # estimated: a lead-in pushes the cold open off frame 0
    assert any("the cold open starts at 2.0 s" in w for w in short_lines(warns, "timing"))  # a warning before the voice
    assert not short_lines(fails, "timing")


def test_windows_scale_with_the_length_but_the_cold_open_does_not():
    b = shortform.boundaries(30.0, {"medianSeconds": 24})
    assert b["cold-open"] == (0.0, 2.0) and b["setting"] == (2.0, 7.5) and b["snap"] == (22.5, 27.5) and b["loop"][1] == 30.0


def test_escalation_counts_beats_and_builds(project):
    s = good_short()
    del s["scenes"][0]["beats"][3:5]  # one escalate beat left
    _, (fails, _, _) = run(project, s, timeline([0.0, 2.2, 6.0, 18.5, 22.0]))
    assert any("escalation has 1 step(s)" in f and "never added character movement" in f for f in fails)
    s["scenes"][0]["beats"][2]["build"] = 3  # the diagram builds in three steps on screen
    _, (fails, _, _) = run(project, s, timeline([0.0, 2.2, 6.0, 18.5, 22.0]))
    assert not short_lines(fails, "escalation")


def test_escalation_beats_are_not_flagged_as_repeats(project):
    s = good_short()
    for b in s["scenes"][0]["beats"][2:5]:
        b["text"] = "So the clock rang the whole bedroom awake."
    _, (_, warns, _) = run(project, s, timeline())
    assert not any("brings no new information" in w for w in warns)


def test_parts_order_unknown_and_missing(project):
    s = good_short()
    s["scenes"][0]["beats"][5]["part"], s["scenes"][0]["beats"][6]["part"] = "loop", "snap"
    _, (fails, _, _) = run(project, s, timeline())
    assert any("out of order" in f for f in fails) and any("last beat is not the loop" in f for f in fails)
    s["scenes"][0]["beats"][1]["part"] = "intro"
    _, (fails, _, _) = run(project, s, timeline())
    assert any("unknown part(s) ['intro']" in f for f in fails)
    s = good_short()
    s["scenes"][0]["beats"][1]["visual"] = ""
    _, (fails, _, _) = run(project, s, timeline())
    assert any("must work on mute" in f for f in fails)


def test_one_line_per_beat(project):
    s = good_short()
    s["scenes"][0]["beats"][1]["text"] = "One bedroom. One rule. The sleeper never wakes."
    _, (_, warns, _) = run(project, s, timeline())
    assert any("short[1] has 3 sentences" in w for w in short_lines(warns, "lines"))


def test_cold_open_rules(project):
    for line, needle in (("Hey guys, the alarm rang nine times.", "starts with 'hey'"),
                         ("Did you know the alarm rang nine times?", "opens with a question"),
                         ("The alarm in the small bedroom down the hall rang for the ninth time.", "first line has 14 words")):
        s = good_short()
        s["scenes"][0]["beats"][0]["text"] = line
        _, (fails, _, _) = run(project, s, timeline())
        assert any(needle in f for f in short_lines(fails, "cold-open")), (line, fails)
    s = good_short()
    s["scenes"][0]["beats"][3]["text"] = "Wait for it."
    _, (fails, _, _) = run(project, s, timeline())
    assert any("says 'wait for it'" in f for f in fails)
    s = good_short(title="When Mornings Go Wrong")
    _, (_, warns, _) = run(project, s, timeline())
    assert any("share no word with the title" in w for w in warns)


def test_loop_back(project):
    s = good_short()
    s["scenes"][0]["beats"][6].update(text="Nobody saw that coming.", visual="the sleeper shrugs")
    _, (fails, _, _) = run(project, s, timeline())
    assert any("does not connect to the start" in f for f in short_lines(fails, "loop-back"))
    s["scenes"][0]["beats"][6]["text"] = "The alarm gave up."  # the line echoes the first, the frame does not return
    _, (fails, warns, _) = run(project, s, timeline())
    assert not short_lines(fails, "loop-back") and short_lines(warns, "loop-back")
    s["scenes"][0]["beats"][6]["loop"] = True
    _, (_, warns, _) = run(project, s, timeline())
    assert not short_lines(warns, "loop-back")
    s["scenes"][0]["beats"][6]["text"] = "Watch the full video."
    _, (fails, _, _) = run(project, s, timeline())
    assert any("'full video'" in f for f in short_lines(fails, "loop-back"))


def test_title_helpers():
    assert shortform.title_words("When Noob Ran Away #shorts #fun") == 4
    assert shortform.title_words("When the Alarm Gives Up Part 2") == 5
    assert shortform.title_patterns("When the alarm gives up") == ["when"]
    assert shortform.title_patterns("Nine alarms, one sleeper") == ["number"]
    assert shortform.title_patterns("3 alarms?") == ["number", "question"]
    assert shortform.title_patterns("The alarm gives up") == []
    tc = {"maxWords": 8}
    assert shortform.best_title(["Nine alarms, one sleeper", "When the alarm gives up", "TODO x"], tc) == "When the alarm gives up"
    assert shortform.best_title(["The alarm gives up"], tc) is None


def test_title_rules(project):
    _, (fails, _, _) = run(project, good_short(titles=["When the Alarm Clock Gives Up"]), timeline())
    assert any("1 title option(s)" in f for f in short_lines(fails, "title"))
    _, (fails, _, _) = run(project, good_short(title="The Alarm Clock in the Small Bedroom Finally Gave Up"), timeline())
    assert any("the title has 10 words" in f for f in short_lines(fails, "title"))
    _, (fails, warns, _) = run(project, good_short(title="The Alarm Clock Gives Up"), timeline())
    assert not short_lines(fails, "title") and any("none of the strong patterns" in w for w in warns)
    s = good_short(titles=["Nine Alarms, One Sleeper", "Who Wins, the Alarm or the Sleeper?", "The Alarm Clock Gives Up"])
    _, (_, warns, _) = run(project, s, timeline())
    assert any('no title option starts with "When"' in w for w in warns)


def test_the_checks_are_settings(project):
    off = {"modules": {"script": {"short": {"parts": False, "loopBack": False, "title": False, "words": [0, 0]}}}}
    s = good_short(titles=[])
    s["scenes"][0]["beats"][6].update(text="Nobody saw that coming.", visual="the sleeper shrugs")
    _, (fails, _, _) = run(project, s, timeline(), config=off)
    assert not [f for f in short_lines(fails) if f.split(":")[0] in ("Short parts", "Short timing", "Short loop-back", "Short title")]


# ------------------------------------------------------------------ --fix
def test_fix_marks_parts_strips_a_greeting_and_picks_a_title(project, capsys):
    s = good_short(title="The Alarm Clock Gives Up", leadIn=1.5, endCard=2)
    for b in s["scenes"][0]["beats"]:
        b.pop("part")
    s["scenes"][0]["beats"][0]["text"] = "Hey guys, the alarm rang for the ninth time."
    video, (fails, warns, _) = run(project, s, timeline())
    assert any("inferred from the timing as cold-open / setting / escalate / escalate / escalate / snap / loop" in w for w in warns)
    assert scriptcheck.main([str(video), "--fix"]) in (0, 1)
    out = capsys.readouterr().out
    fixed = json.loads((video / "script.json").read_text())
    assert [b["part"] for b in fixed["scenes"][0]["beats"]] == ["cold-open", "setting", "escalate", "escalate", "escalate", "snap",
                                                                 "loop"]
    assert fixed["scenes"][0]["beats"][0]["text"] == "The alarm rang for the ninth time."
    assert fixed["title"] == "When the Alarm Clock Gives Up" and fixed["leadIn"] == 0 and fixed["endCard"] == 0
    assert "fixed: parts marked" in out and "fixed: first line" in out
    assert scriptcheck.check(video)[0] == []
    assert scriptcheck.fix_short(video) == []  # nothing left to fix


def test_fix_never_touches_a_long_video(project):
    _, video = project(script={"title": "Long", "format": "long", "leadIn": 2, "scenes": [{"id": "a", "beats": ["Hey there."]}]})
    before = (video / "script.json").read_text()
    assert scriptcheck.fix_short(video) == [] and (video / "script.json").read_text() == before


# ------------------------------------------------------------------ series
def test_series_part_names_its_part_and_its_root(project, capsys):
    proj, video = project(script=good_short(series={"of": "demo/01-gone", "part": 2}))
    (video / "timeline.json").write_text(json.dumps(timeline()))
    fails = scriptcheck.check(video)[0]
    assert any("no Short with a script.json at demo/shorts/01-gone" in f for f in fails)
    assert any('does not name the series part ("Part 2"' in f for f in fails)
    assert scriptcheck.fix_short(video) == ["title: series label added ('When the Alarm Clock Gives Up Part 2')"]
    root = proj / "videos" / "demo" / "shorts" / "01-gone"
    root.mkdir(parents=True)
    (root / "script.json").write_text(json.dumps(good_short()))
    assert not [f for f in scriptcheck.check(video)[0] if f.startswith("Short series")]
    s = good_short(series={"part": 1})
    _, (fails, _, _) = run(project, s, timeline())
    assert any('"series" must be' in f for f in fails)


def test_scaffold_is_five_parts_with_three_title_options(project, capsys):
    _, video = project(script={"title": "Long", "scenes": []})
    assert shorts.main(["new", str(video), "01-x"]) == 0
    s = json.loads((video / "shorts" / "01-x" / "script.json").read_text())
    assert [b["part"] for b in s["scenes"][0]["beats"]] == ["cold-open", "setting", "escalate", "escalate", "escalate", "snap", "loop"]
    assert len(s["titles"]) == 3 and s["titles"][0].startswith("TODO When")
    assert "characters stay calm" in (video / "shorts" / "01-x" / "shots" / "index.tsx").read_text()


def test_part2_feeds_the_winning_script_back(project, capsys):
    proj, video = project(script={"title": "Long", "scenes": []})
    win = video / "shorts" / "01-win"
    win.mkdir(parents=True)
    (win / "script.json").write_text(json.dumps(good_short()))
    assert shorts.main(["new", str(video), "02-win-again", "--part2", "demo/01-win"]) == 0
    s = json.loads((video / "shorts" / "02-win-again" / "script.json").read_text())
    assert s["series"] == {"of": "demo/01-win", "part": 2}
    assert s["reference"]["from"] == "demo/01-win" and s["reference"]["title"] == "When the Alarm Clock Gives Up"
    assert s["reference"]["beats"][5] == {"part": "snap", "text": "But the sleeper was awake the whole time.",
                                          "visual": "Close: open eyes, a stopwatch"}
    assert s["title"].endswith("Part 2") and all(t.endswith("Part 2") for t in s["titles"])
    assert shorts.main(["new", str(video), "03-third", "--part2", "demo/02-win-again"]) == 0
    s3 = json.loads((video / "shorts" / "03-third" / "script.json").read_text())
    assert s3["series"] == {"of": "demo/01-win", "part": 3}  # every part points at the root
    assert shorts.main(["new", str(video), "04-x", "--part2", "demo/nope"]) == 1


def test_a_series_may_share_its_drawings_but_not_hook_and_gag():
    sim = {"minShared": 2, "jaccardWithShared": 0.4, "jaccard": 0.5}
    a = {"hook": "h1", "gag": "g1", "drawings": ["clock", "bed"], "label": "v/01-a", "series": None}
    b = {"hook": "h1", "gag": "g2", "drawings": ["clock", "bed"], "label": "v/02-b", "series": "v/01-a"}
    assert shorts.too_similar(a, b, sim, set()) is None  # same hook, shared drawings: fine inside a series
    assert shorts.too_similar(a, {**b, "series": None}, sim, set())  # outside a series: too similar
    assert shorts.too_similar(a, {**b, "gag": "g1"}, sim, set())  # same hook and gag: too similar even in a series


# ------------------------------------------------------------------ drafts
def test_drafts_batch_check_and_pick(project, capsys):
    _, video = project(script={"title": "Long", "voice": {"id": "v1"}, "scenes": []})
    assert shorts.main(["drafts", str(video), "new", "--count", "11"]) == 2  # at most 10 a run
    assert shorts.main(["drafts", str(video), "new", "--count", "3"]) == 0
    path = video / "shorts" / "drafts.json"
    doc = json.loads(path.read_text())
    assert [d["id"] for d in doc["drafts"]] == ["d01", "d02", "d03"] and len(doc["drafts"][0]["beats"]) == 7
    assert shorts.main(["drafts", str(video), "new"]) == 1  # never overwrites
    assert shorts.main(["drafts", str(video), "check"]) == 1  # all TODO
    good = good_short()
    doc["drafts"][1].update(title=good["title"], titles=good["titles"], beats=copy.deepcopy(good["scenes"][0]["beats"]))
    path.write_text(json.dumps(doc))
    capsys.readouterr()
    assert shorts.main(["drafts", str(video), "check"]) == 0
    out = capsys.readouterr().out
    assert out.splitlines()[0].startswith("d02: PASS") and "1 of 3 draft(s) pass" in out
    assert shorts.main(["drafts", str(video), "pick", "d02", "01-alarm"]) == 0
    s = json.loads((video / "shorts" / "01-alarm" / "script.json").read_text())
    assert s["title"] == good["title"] and s["scenes"][0]["beats"][0]["part"] == "cold-open" and s["voice"] == {"id": "v1"}
    assert json.loads(path.read_text())["drafts"][1]["picked"] == "01-alarm"
    assert shorts.main(["drafts", str(video), "pick", "d02", "02-again"]) == 1
    assert shorts.main(["drafts", str(video), "pick", "d09", "02-again"]) == 1
    assert shorts.main(["drafts", str(video), "new", "--count", "x"]) == 2


def test_drafts_for_a_part2_carry_the_reference(project, capsys):
    _, video = project(script={"title": "Long", "scenes": []})
    win = video / "shorts" / "01-win"
    win.mkdir(parents=True)
    (win / "script.json").write_text(json.dumps(good_short()))
    assert shorts.main(["drafts", str(video), "new", "--count", "2", "--part2", "demo/01-win"]) == 0
    doc = json.loads((video / "shorts" / "drafts.json").read_text())
    assert doc["series"] == {"of": "demo/01-win", "part": 2} and doc["reference"]["title"] == "When the Alarm Clock Gives Up"
    assert doc["drafts"][0]["title"].endswith("Part 2")
    assert shorts.main(["drafts", str(video), "pick", "d01", "02-next"]) == 0
    s = json.loads((video / "shorts" / "02-next" / "script.json").read_text())
    assert s["series"] == {"of": "demo/01-win", "part": 2} and s["reference"]["from"] == "demo/01-win"
