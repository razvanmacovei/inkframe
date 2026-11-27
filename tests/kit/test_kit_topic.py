"""The topic module: tools/topics.py (scorecards, score, gate, ranking) and tools/scan.py (the
outlier scan of other channels). No network: every fetch is monkeypatched, every date is fixed."""
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

import kitlib
import scan
import topics

TODAY = dt.date(2026, 6, 15)
SLUG, PHRASE = "why-do-we-yawn", "why do we yawn"
TOOLS = Path(topics.__file__).resolve().parent
HOME = TOOLS.parent
MANUAL = {"competition_gap": 7, "series_fit": 7, "watch_time": 7, "animation": 12}
FLAT = {f"2025{m:02d}": 12000 for m in range(7, 13)} | {f"2026{m:02d}": 12000 for m in range(1, 6)}


@pytest.fixture(autouse=True)
def fixed_clock(monkeypatch):
    monkeypatch.setattr(topics, "today", lambda: TODAY)
    monkeypatch.setattr(scan, "today", lambda: TODAY)
    monkeypatch.setattr("time.sleep", lambda *_a: None)
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)


# ----------------------------------------------------------------------------- builders
def topic_cfg(**settings):
    return {"modules": {"topic": {"enabled": True, **settings}}}


def raw_evidence(months=None, results=None):
    more = ("when tired", "so much", "at night", "when bored", "in class", "and cry", "when others do", "after eating", "in the morning")
    if results is None:
        results = [{"videoId": "aaaaaaaaaaa", "views": 900000, "seconds": 600}, {"videoId": "bbbbbbbbbbb", "views": 4000, "seconds": 300}]
    return {"phrase": PHRASE,
            "youtube_autocomplete": {PHRASE: [PHRASE] + [f"{PHRASE} {x}" for x in more]},
            "google_autocomplete": {PHRASE: [PHRASE, f"{PHRASE} when tired"]},
            "wikipedia": {"article": "Yawn", "data": {"months": months or FLAT, "avg": 12000}, "error": None},
            "search_results": {"query": PHRASE, "results": results, "error": None}}


def outlier(n, subs=20000, views=30000, published="2026-05-01", median=5000, ratio=6.0):
    return f"| https://youtu.be/vid{n:08d} | Chan {n} | {subs} | {views} | {published} | {median} | {ratio} | manual |"


def fill(slug=SLUG, manual=None, fails=(), beats=4, outliers=None, idea=False, fm=None):
    """Fill a scorecard by hand, the way the agent would: manual rows, checklist, beats, outliers, idea lines."""
    s = topics.cfg()
    p = topics.card_path(slug)
    text = p.read_text()
    for k, v in (MANUAL if manual is None else manual).items():
        text = re.sub(rf"^\| {k} \|[^|]*\|", f"| {k} | {v} |", text, flags=re.M)
    for i, item in enumerate(s["safetyItems"]):
        mark = "-" if i in fails else "x"
        text = re.sub(r"^- \[[ x-]\] " + re.escape(item), lambda _m: f"- [{mark}] {item}", text, flags=re.M)
    text = re.sub(r"(## Visual beats\n[^\n]*\n)(?:-[^\n]*\n)*", lambda m: m.group(1) + "".join(f"- beat {i}\n" for i in range(beats)), text)
    if outliers is not None:
        m = topics.OUTLIERS_HEAD.search(text)
        rest = re.sub(r"\A(?:\|[^\n]*\n)*", "", text[m.end():])
        text = text[:m.end()] + "".join(r + "\n" for r in outliers) + rest
    if idea:
        for i, name in enumerate(s["ideaReview"]["lines"]):
            value = "it is boredom.  Actually: nobody is sure." if i == 0 else "filled in"
            text = re.sub(rf"^- {re.escape(name)}:.*$", lambda _m: f"- {name}: {value}", text, flags=re.M)
    p.write_text(text)
    if fm:
        topics.write_card(topics.read_card(slug), fm_updates=fm)


def validated(project, script=None, **settings):
    """A project with one scorecard that passes the whole gate (80 points)."""
    proj, video = project(config=topic_cfg(**settings), script=script)
    topics.cmd_new([SLUG, PHRASE, "--wikipedia", "Yawn", "--series", "everyday"])
    topics.write_raw(SLUG, raw_evidence())
    fill(outliers=[outlier(1), outlier(2)], idea=True, fm={"idea_review": "pass"})
    return proj, video


def card_with(project, rows, **fm):
    project(config=topic_cfg())
    if not topics.card_path(SLUG).exists():
        topics.cmd_new([SLUG, PHRASE])
    fill(outliers=rows, fm=fm or None)
    return topics.read_card(SLUG)


def status():
    return topics.evaluate(SLUG)["status"]


# ----------------------------------------------------------------------------- no import-time state
def test_import_without_config_touches_nothing(tmp_path):
    env = {k: v for k, v in os.environ.items() if not k.startswith("INKFRAME") and k != "VIDEO_DIR"}
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    code = ("import sys; sys.path.insert(0, sys.argv[1]); import topics, scan; "
            "print(topics.cfg()['minScore'], scan.cfg()['scan']['ratio'], topics.paths().topics.name, topics.main([]), topics.main(['check-video']))")
    r = subprocess.run([sys.executable, "-c", code, str(TOOLS)], cwd=tmp_path, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert r.stdout.split()[-5:] == ["60", "2.0", "topics", "2", "1"]
    assert "FAIL: no video folder" in r.stdout
    assert list(tmp_path.iterdir()) == []


def test_tools_do_not_import_each_other():
    for name in ("topics.py", "scan.py"):
        imports = re.findall(r"^(?:import|from) (\w+)", (TOOLS / name).read_text(), re.M)
        assert not {"topics", "scan", "analytics"} & set(imports), name


def test_files_are_brand_free():
    needles = [chr(8212), chr(8211), "q" + "c ", "P" + "ip", "p" + "ip", "Raz" + "van", "Quie" + "tly", "Tube" + "Alfred",
               "N" + "IH", "N" + "HS", "your " + "body", "med" + "ical"]
    for f in (TOOLS / "topics.py", TOOLS / "scan.py", HOME / "kit" / "topic" / "README.md"):
        text = f.read_text()
        assert [n for n in needles if n in text] == [], f.name


# ----------------------------------------------------------------------------- phrases
def test_remainder_and_variants_with_the_default_frames():
    assert topics.remainder("why do we get goosebumps") == "get goosebumps"
    assert topics.remainder("What happens when you hold your breath?") == "hold your breath"
    assert topics.remainder("what actually happens when you sleep") == "sleep"
    assert topics.remainder("why can't you tickle yourself") == topics.remainder("why cant you tickle yourself") == "tickle yourself"
    assert topics.remainder("goosebumps") == "goosebumps"
    v = topics.variants_of(PHRASE)
    assert v[0] == PHRASE and len(v) == len(set(v)) <= 8
    assert {"why do i yawn", "what happens when you yawn", "yawn explained", "what causes yawn"} <= set(v)
    assert topics.variants_of("goosebumps") == ["goosebumps", "goosebumps explained", "what causes goosebumps"]


def test_frames_templates_and_stop_words_are_settings(project):
    project(config=topic_cfg(questionFrames=["warum", "warum eigentlich"], variantTemplates=["wieso {r}", "{c} einfach"],
                             stopWords=["warum", "wir", "eigentlich"]))
    assert topics.remainder("warum eigentlich gaehnen wir") == "gaehnen wir"
    assert topics.variants_of("warum gaehnen wir") == ["warum gaehnen wir", "wieso gaehnen wir", "gaehnen einfach"]
    assert topics.content_words("warum gaehnen wir") == ["gaehnen"]


def test_match_level():
    assert topics.match_level(PHRASE, {PHRASE: ["Why Do We Yawn", "x"]}) == (3, "exact phrase")
    assert topics.match_level(PHRASE, {PHRASE: ["why does a dog yawn"]}) == (2, "close phrase")
    lvl, note = topics.match_level(PHRASE, {PHRASE: ["why do we sneeze"], "why do i yawn": ["why do i yawn so much"]})
    assert lvl == 1 and "why do i yawn" in note
    assert topics.match_level(PHRASE, {PHRASE: ["why do we sneeze"]}) == (0, "not in autocomplete")
    assert topics.match_level(PHRASE, {}) == (0, "autocomplete not fetched")


# ----------------------------------------------------------------------------- the computed criteria
def test_demand_score(project):
    card = {"fm": {"phrase": PHRASE, "trends": "unknown"}, "sections": {}}
    pts, why = topics.demand_score(card, raw_evidence())
    assert pts == 24  # 10 exact on YouTube + 5 exact on Google + 5 for ten distinct suggestions + 4 for 12,000 views a month
    assert any("exact phrase (10/10)" in w for w in why) and any("12,000/month" in w for w in why)
    card["fm"]["trends"] = "declining since 2024"
    assert topics.demand_score(card, raw_evidence())[0] == 19
    assert topics.demand_score({"fm": {"phrase": PHRASE}, "sections": {}}, {})[0] == 0
    project(config=topic_cfg(weights={"search_demand": 12}, wikiPoints=[[1, 1]]))
    assert topics.demand_score({"fm": {"phrase": PHRASE}, "sections": {}}, raw_evidence())[0] == 12  # 21 points, capped by the weight


@pytest.mark.parametrize("n, points", [(0, 0), (1, 10), (2, 18), (3, 25), (4, 25)])
def test_outlier_score_by_qualifying_count(project, n, points):
    card = card_with(project, [outlier(i) for i in range(n)])
    pts, qualifying, _why = topics.outlier_score(card)
    assert (pts, qualifying) == (points, n)


def test_outlier_score_rules(project, monkeypatch):
    rows = [outlier(1),                                  # qualifies
            outlier(2, subs=900000),                     # big channel
            outlier(3, published="2025-01-01"),          # too old
            outlier(4, views=1500, ratio=7.0),           # under the view floor
            outlier(5, ratio="?", median="?", subs=5000, views=20000),  # no median: views / subscribers = 4.0
            outlier(6, ratio=2.0)]                       # weak ratio
    pts, qualifying, why = topics.outlier_score(card_with(project, rows))
    assert (pts, qualifying) == (18, 2)
    assert sum(w.startswith("does not qualify") for w in why) == 4
    # two recent high-view videos from big channels and no small outlier: a demand signal, never validation
    pts, qualifying, why = topics.outlier_score(card_with(project, [outlier(1, subs=900000), outlier(2, subs=2000000)]))
    assert (pts, qualifying) == (5, 0) and "demand signal only" in why[-1]
    # "recent" follows today(): a year and a half later nothing qualifies
    card = card_with(project, [outlier(1), outlier(2), outlier(3)])
    assert topics.outlier_score(card)[:2] == (25, 3)
    monkeypatch.setattr(topics, "today", lambda: dt.date(2027, 12, 1))
    assert topics.outlier_score(card)[:2] == (0, 0)


def test_outlier_thresholds_are_settings(project):
    card = card_with(project, [outlier(1), outlier(2, subs=80000)])
    assert topics.outlier_score(card)[:2] == (10, 1)
    project(config=topic_cfg(outlier={"smallSubs": 100000, "points": [0, 4, 9]}, weights={"outlier_evidence": 30}))
    assert topics.outlier_score(card)[:2] == (9, 2)
    card = card_with(project, [outlier(i) for i in range(3)])
    project(config=topic_cfg(outlier={"points": [0, 4, 9]}, weights={"outlier_evidence": 30}))
    assert topics.outlier_score(card)[:2] == (30, 3)


def test_wiki_trend():
    def raw(vals):
        return {"wikipedia": {"data": {"months": {f"2025{i + 1:02d}": v for i, v in enumerate(vals)}}}}
    assert topics.wiki_trend(raw([100] * 9 + [150] * 3)) == 1.5
    assert topics.wiki_trend(raw([200] * 9 + [100] * 3)) == 0.5
    assert topics.wiki_trend(raw([100] * 12)) == 1.0
    assert topics.wiki_trend(raw([100] * 5)) is None
    assert topics.wiki_trend({}) is None


def months(before, last):
    return {f"2025{m:02d}": before for m in range(6, 13)} | {"202601": before, "202602": before} | {f"2026{m:02d}": last for m in (3, 4, 5)}


def test_search_first_typed(project):
    card = card_with(project, [])
    raw = raw_evidence()
    assert topics.search_first(card, raw)["typed"] is True
    raw["youtube_autocomplete"] = {PHRASE: ["why does my cat yawn"]}
    assert topics.search_first(card, raw)["typed"] is True  # close: every content word is there
    raw["youtube_autocomplete"] = {PHRASE: ["why do we sneeze"], "why do i yawn": ["why do i yawn"]}
    sf = topics.search_first(card, raw)
    assert sf["typed"] is False and sf["ok"] is False and sf["why"][0].startswith("typed: NO")


def test_search_first_rising(project):
    assert topics.search_first(card_with(project, []), raw_evidence())["rising"] is False                    # no signal at all
    assert topics.search_first(card_with(project, []), raw_evidence(months(100, 115)))["rising"] is True     # Wikipedia 1.15x
    recent = card_with(project, [outlier(1)])
    assert topics.search_first(recent, raw_evidence())["rising"] is True                                     # an outlier 45 days old
    old = card_with(project, [outlier(1, published="2025-10-01")])
    assert topics.search_first(old, raw_evidence())["rising"] is False                                       # older than 180 days
    # a falling Wikipedia curve blocks outlier evidence; only Trends (by hand) can say rising then
    sf = topics.search_first(recent, raw_evidence(months(100, 80)))
    assert sf["rising"] is False and "not counted: Wikipedia is falling" in sf["why"][1]
    by_hand = card_with(project, [outlier(1)], trends="rising (checked 2026-06-10)")
    assert topics.search_first(by_hand, raw_evidence(months(100, 80)))["rising"] is True
    # declining Trends is never rising, whatever else says so
    declining = card_with(project, [outlier(1)], trends="declining")
    sf = topics.search_first(declining, raw_evidence(months(100, 150)))
    assert sf["rising"] is False and "never rising" in sf["why"][1]


def test_search_first_low_competition(project):
    big = {"views": 900000, "seconds": 600}
    card = card_with(project, [])
    assert topics.search_first(card, raw_evidence())["low_comp"] is True
    assert topics.search_first(card, raw_evidence(results=[big, big, big]))["low_comp"] is False       # three big long explainers
    assert topics.search_first(card, raw_evidence(results=[big, big, {**big, "seconds": 200}]))["low_comp"] is True
    raw = raw_evidence()
    raw["search_results"] = {}
    sf = topics.search_first(card, raw)
    assert sf["low_comp"] is False and "not fetched" in sf["why"][2]
    fill(manual={**MANUAL, "competition_gap": 3})
    assert topics.search_first(topics.read_card(SLUG), raw_evidence())["low_comp"] is False            # the gap row under 4
    project(config=topic_cfg(searchFirst={"lowCompMinGap": 2}))
    assert topics.search_first(topics.read_card(SLUG), raw_evidence())["low_comp"] is True


# ----------------------------------------------------------------------------- the scorecard and its status
def test_new_scorecard_comes_from_the_settings(project, capsys):
    project(config=topic_cfg(ideaReview={"lines": ["Belief", "Cost"]}, safetyItems=["no advice", "sources exist"],
                             safetyKnockouts=[0], sourcesItem=1, weights={"animation": None, "novelty": 8}))
    assert topics.main(["new", "Why Do Cats Purr?", "Why do cats purr", "--origin", "owner", "--cluster", "pets"]) == 0
    text = topics.card_path("why-do-cats-purr").read_text()
    fm, _body = kitlib.front_matter(text)
    assert fm["phrase"] == "why do cats purr" and fm["title"] == "Why Do Cats Purr?" and fm["status"] == "intake"
    assert fm["created"] == TODAY.isoformat() and fm["origin"] == "owner" and fm["proposed_by"] == "The owner"
    assert "- Belief:  Actually:\n- Cost:\n" in text
    assert "- [ ] no advice\n- [ ] sources exist\n" in text
    assert "| novelty | | 8 | |" in text and "| animation |" not in text and "## Visual beats" not in text
    assert "inkframe topic score why-do-cats-purr" in text
    assert "created channel/topics/why-do-cats-purr.md" in capsys.readouterr().out
    with pytest.raises(SystemExit) as e:
        topics.main(["new", "why-do-cats-purr", "why do cats purr"])
    assert e.value.code == 1 and "FAIL: " in capsys.readouterr().err


def test_status_transitions(project):
    project(config=topic_cfg())
    topics.cmd_new([SLUG, PHRASE, "--wikipedia", "Yawn"])
    res = topics.evaluate(SLUG)
    assert res["status"] == "intake" and set(res["missing"]) >= set(MANUAL) and res["warnings"]
    topics.write_raw(SLUG, raw_evidence())
    items = topics.cfg()["safetyItems"]

    fill(fails=(0,))
    res = topics.evaluate(SLUG)
    assert res["status"] == "blocked" and any(items[0] in k for k in res["knockouts"]) and res["gate"] is False
    fill(fails=(3,))
    assert any("no citable sources" in k for k in topics.evaluate(SLUG)["knockouts"])
    fill(fails=(4,))  # the last item costs a point, never the topic
    res = topics.evaluate(SLUG)
    assert res["knockouts"] == [] and res["parts"]["safety"] == 4

    fill()
    assert status() == "unvalidated"  # every row filled, but no outliers: demand only
    fill(outliers=[outlier(1), outlier(2)])
    res = topics.evaluate(SLUG)
    assert res["parts"] == {"search_demand": 24, "outlier_evidence": 18, "competition_gap": 7, "series_fit": 7,
                            "watch_time": 7, "animation": 12, "safety": 5}
    assert (res["total"], res["max"], res["qualifying"], res["search_first"]["ok"]) == (80, 100, 2, True)
    assert res["status"] == "review" and res["gate"] is False  # evidence passes, the idea review is missing

    fill(idea=True, fm={"idea_review": "pass"})
    res = topics.evaluate(SLUG)
    assert res["status"] == "validated" and res["gate"] is True and res["reasons"] == []
    fill(fm={"idea_review": "pass"}, idea=False)
    p = topics.card_path(SLUG)
    p.write_text(p.read_text().replace("Actually: nobody is sure.", "Actually:"))
    res = topics.evaluate(SLUG)
    assert res["status"] == "review" and res["idea"]["empty"] == [topics.cfg()["ideaReview"]["lines"][0]]
    fill(idea=True)
    p.write_text(p.read_text().replace("- Stakes: filled in", "- Stakes:"))
    assert topics.evaluate(SLUG)["idea"]["empty"] == ["Stakes"]  # an empty line never borrows the next one
    assert topics.gate(SLUG) == (False, ["idea-advisor: Idea review lines empty: Stakes"])
    fill(idea=True)

    fill(manual={**MANUAL, "competition_gap": 3})
    res = topics.evaluate(SLUG)
    assert (res["status"], res["total"]) == ("unvalidated", 76)  # outliers and score pass, the search is not low-competition
    fill(manual={**MANUAL, "animation": 7})
    assert status() == "blocked"
    fill(beats=2)
    assert any("visual beats" in k for k in topics.evaluate(SLUG)["knockouts"])
    fill(manual={**MANUAL, "watch_time": 0})
    knock = topics.evaluate(SLUG)["knockouts"]
    assert len(knock) == 1 and knock[0].startswith("watch_time 0") and not re.search(r"\d+\s+(dense\s+)?minutes", knock[0])
    fill(fm={"idea_review": "reject", "idea_review_reason": "a list, not a story"})
    assert any("a list, not a story" in k for k in topics.evaluate(SLUG)["knockouts"])


def test_score_writes_the_card_and_keeps_the_lifecycle_statuses(project, capsys):
    validated(project)
    assert topics.main(["score", SLUG]) == 0
    assert "80/100, status validated (was intake), gate PASS" in capsys.readouterr().out
    card = topics.read_card(SLUG)
    assert card["fm"]["status"] == "validated"
    score = topics.section(card, "Score (generated)")
    assert "Total **80/100**" in score and "| outlier_evidence | 18 | 25 |" in score and "typed: yes" in score
    topics.main(["score", "--all"])
    assert topics.card_path(SLUG).read_text().count("## Score (generated)") == 1
    for kept in ("in-production", "published", "rejected"):
        fill(fm={"status": kept}, outliers=[])
        topics.main(["score", SLUG])
        assert topics.read_card(SLUG)["fm"]["status"] == kept
    assert topics.main(["list"]) == 0 and f"rejected       {SLUG}" in capsys.readouterr().out


def test_thresholds_and_weights_come_from_the_project_config(project):
    validated(project)
    assert (status(), topics.evaluate(SLUG)["total"]) == ("validated", 80)
    project(config=topic_cfg(minScore=90))
    assert status() == "scored"
    project(config=topic_cfg(minOutliers=3))
    assert status() == "unvalidated"
    project(config=topic_cfg(weights={"competition_gap": 3}))
    res = topics.evaluate(SLUG)
    assert (res["parts"]["competition_gap"], res["total"], res["max"]) == (3, 76, 93)
    project(config=topic_cfg(minAnimation=13))
    assert status() == "blocked"
    # a weight of null (or 0) switches the criterion off, with its knock-outs
    project(config=topic_cfg(minAnimation=13, weights={"animation": None, "watch_time": 0}))
    fill(manual={"competition_gap": 7, "series_fit": 7, "watch_time": 0, "animation": 2}, beats=0)
    res = topics.evaluate(SLUG)
    assert list(res["parts"]) == ["search_demand", "outlier_evidence", "competition_gap", "series_fit", "safety"]
    assert (res["knockouts"], res["total"], res["max"], res["status"]) == ([], 61, 75, "validated")
    # profiles override too
    fill()
    project(config={**topic_cfg(), "profiles": {"default": {"topic": {"minScore": 99}}}})
    assert status() == "scored"


def test_search_first_and_idea_review_can_be_switched_off(project):
    validated(project)
    fill(manual={**MANUAL, "competition_gap": 3}, fm={"idea_review": ""})
    assert status() == "unvalidated" and topics.gate(SLUG)[0] is False
    project(config=topic_cfg(searchFirst={"required": False}))
    assert status() == "review"
    project(config=topic_cfg(searchFirst={"required": False}, ideaReview={"required": False}))
    res = topics.evaluate(SLUG)
    assert res["status"] == "validated" and res["search_first"]["low_comp"] is False
    assert topics.gate(SLUG) == (True, [])


def test_bonuses_read_the_files_of_other_tools(project):
    proj, _video = validated(project)
    fill(fm={"follow_up_of": "demo"})
    res = topics.evaluate(SLUG)
    assert res["bonus"] == 0 and "analytics/outliers.json" in res["bonus_why"]
    (proj / "channel" / "analytics").mkdir(parents=True)
    (proj / "channel" / "analytics" / "outliers.json").write_text(json.dumps({"outliers": [{"video": "demo", "reason": "2x views"}]}))
    assert topics.evaluate(SLUG)["total"] == 90
    (proj / "channel" / "research").mkdir(parents=True)
    ext = [{"video_id": "e1", "title": "Why Yawns Spread", "format": "long", "channel": "Alpha", "ratio": 4.2, "published": "2026-06-01"},
           {"video_id": "e2", "title": "Yawning explained", "format": "long", "channel": "Beta", "ratio": 9.0, "published": "2026-06-01"}]
    (proj / "channel" / "research" / "outliers-external.json").write_text(json.dumps({"outliers": ext}))
    res = topics.evaluate(SLUG)
    assert [o["video_id"] for o in res["external"]] == ["e1"]  # whole words only: "yawns" counts, "yawning" does not
    assert (res["bonus"], res["total"]) == (15, 95) and "Alpha 4.2x (+5)" in res["bonus_why"]
    # a flagged external outlier on the phrase is "rising" evidence too
    fill(outliers=[outlier(1, published="2025-10-01"), outlier(2, published="2025-10-01")])
    assert topics.evaluate(SLUG)["search_first"]["rising"] is True
    project(config=topic_cfg(bonus={"followUp": 2, "external": 1}))
    assert topics.evaluate(SLUG)["bonus"] == 3


def test_wave_signals(project):
    validated(project)
    fill(outliers=[outlier(1, subs=1000, views=30000), outlier(2)],
         fm={"wave_clone_count": "4", "wave_structure": "I tried X for 30 days", "trends": "rising"})
    raw = raw_evidence()
    raw["outliers"] = [{"videoId": "vid00000001", "channel_joined": "2026-05-20"}]
    topics.write_raw(SLUG, raw)
    res = topics.evaluate(SLUG)
    assert res["wave"] == 3 + 2 + 5 + 3 + 3  # super-outlier, young channel, early clones, structure, rising search
    assert res["total"] == 96 and any("30x" in w for w in res["wave_why"])
    fill(fm={"wave_clone_count": "25", "wave_structure": "", "trends": "unknown"})
    assert topics.evaluate(SLUG)["wave"] == 3 + 2 - 8


# ----------------------------------------------------------------------------- the gate
def test_gate_command(project, capsys):
    validated(project)
    assert topics.gate(SLUG) == (True, [])
    assert topics.main(["gate", SLUG]) == 0 and "GATE: PASS" in capsys.readouterr().out
    fill(fm={"idea_review": ""})
    assert topics.main(["gate", SLUG]) == 1
    out = capsys.readouterr().out
    assert "FAIL: idea-advisor: no pass yet" in out and out.strip().endswith("GATE: FAIL")
    assert topics.gate("no-such-topic") == (False, ["no scorecard channel/topics/no-such-topic.md"])


def test_mark_and_the_full_gate_for_every_status(project, capsys):
    validated(project)
    assert topics.main(["mark", SLUG, "videos/demo/"]) == 0
    fm = topics.read_card(SLUG)["fm"]
    assert (fm["status"], fm["video"], fm["gate_passed"]) == ("in-production", "demo", TODAY.isoformat())
    assert topics.gate(SLUG) == (True, [])
    # the evidence weakens after the video went into production: by default the full gate still applies
    fill(fm={"idea_review": ""})
    ok, reasons = topics.gate(SLUG)
    assert ok is False and reasons == ["idea-advisor: no pass yet (idea_review in the front matter)"]
    assert topics.evaluate(SLUG)["gate"] is False
    fill(fm={"status": "published"}, manual={**MANUAL, "competition_gap": 3})
    assert topics.gate(SLUG)[0] is False
    # opt in: a card that passed when it was marked keeps its pass, unless it has a knock-out now
    project(config=topic_cfg(keepPassedGate=True))
    ok, notes = topics.gate(SLUG)
    assert ok is True and len(notes) == 1 and "keepPassedGate" in notes[0] and TODAY.isoformat() in notes[0]
    assert topics.evaluate(SLUG)["gate"] is True
    fill(manual={**MANUAL, "competition_gap": 3}, fails=(1,))
    ok, reasons = topics.gate(SLUG)
    assert ok is False and reasons[0].startswith("knock-out: safety")
    # the alias, and no stamp for a card that does not pass on its own evidence
    topics.cmd_new(["second", "why do we sneeze"])
    capsys.readouterr()
    assert topics.main(["mark-in-production", "second", "demo"]) == 0
    assert "WARN: second does not pass the gate today" in capsys.readouterr().out
    fm = topics.read_card("second")["fm"]
    assert fm["status"] == "in-production" and "gate_passed" not in fm
    assert topics.gate("second")[0] is False  # keepPassedGate keeps a recorded pass, never the status alone


def test_exception_row_lets_a_slug_past_the_gate(project):
    proj, _video = validated(project)
    fill(outliers=[])
    assert topics.gate(SLUG)[0] is False
    log = proj / "channel" / "video-ideas.md"
    log.write_text(f"# Ideas\n\n## Somewhere else\n| 2026-06-01 | {SLUG} | not an exception |\n\n## Exceptions log\n"
                   "| Date | Topic | Why |\n|---|---|---|\n| 2026-06-01 | another-topic | first week |\n")
    assert topics.gate(SLUG)[0] is False
    log.write_text(log.read_text() + f"| 2026-06-02 | {SLUG} | decided by the owner |\n\n## After\n")
    ok, notes = topics.gate(SLUG)
    assert ok is True and "exception is logged in channel/video-ideas.md" in notes[0] and "decided by the owner" in notes[0]
    assert topics.evaluate(SLUG)["gate"] is False  # the Score section still says what the evidence says
    topics.main(["mark", SLUG, "demo"])
    assert "gate_passed" not in topics.read_card(SLUG)["fm"]  # an exception is not a pass
    project(config=topic_cfg(exceptionsFile="exceptions.md", exceptionsHeading="Waivers"))
    assert topics.gate(SLUG)[0] is False
    (proj / "channel" / "exceptions.md").write_text(f"## Waivers\n| {SLUG} | ok |\n")
    assert topics.gate(SLUG)[0] is True


def test_check_video(project, capsys):
    validated(project, script={"title": "Why Do We Yawn?", "topic": SLUG, "scenes": []})
    capsys.readouterr()
    assert topics.main(["check-video"]) == 0
    assert capsys.readouterr().out.strip() == f"PASS: topic {SLUG} passes the gate"
    fill(outliers=[outlier(1)])
    assert topics.main(["check-video"]) == 1
    out = capsys.readouterr().out
    assert out.startswith(f"FAIL: topic {SLUG}: 1 qualifying small-channel outliers") and "PASS" not in out


def test_check_video_without_a_topic_and_for_a_short(project, capsys):
    _proj, video = project(config=topic_cfg(), script={"title": "T", "scenes": []})
    assert topics.main(["check-video"]) == 1
    out = capsys.readouterr().out
    assert out.startswith("FAIL: demo: script.json has no \"topic\"") and "inkframe topic gate <slug>" in out
    project(config=topic_cfg(requireTopic=False), script={"title": "T", "scenes": []})
    assert topics.main(["check-video"]) == 0
    assert capsys.readouterr().out.startswith("PASS: no topic bound")
    project(config=topic_cfg(), script={"title": "T", "format": "short", "scenes": []})
    assert topics.main(["check-video"]) == 0
    assert capsys.readouterr().out.startswith("PASS: a Short needs no topic scorecard")
    # a topic without a scorecard, a broken scorecard and a missing script all fail with exit code 1, never a crash
    project(config=topic_cfg(), script={"title": "T", "topic": "ghost"})
    assert topics.main(["check-video"]) == 1 and "FAIL: topic ghost: no scorecard" in capsys.readouterr().out
    topics.card_path("ghost").parent.mkdir(parents=True)
    topics.card_path("ghost").write_text("no front matter here\n")
    assert topics.main(["check-video"]) == 1
    io = capsys.readouterr()
    assert io.out.startswith("FAIL:") and "missing front matter" in io.err
    (video / "script.json").unlink()
    assert topics.main(["check-video"]) == 1 and "no readable script.json" in capsys.readouterr().out


def test_check_video_warns_on_a_kept_pass(project, capsys):
    validated(project, script={"title": "T", "topic": SLUG}, keepPassedGate=True)
    topics.main(["mark", SLUG, "demo"])
    fill(fm={"idea_review": ""})
    capsys.readouterr()
    assert topics.main(["check-video"]) == 0
    out = capsys.readouterr().out.splitlines()
    assert out[0].startswith("WARN: passed the gate on") and out[1].startswith("PASS with warnings")


# ----------------------------------------------------------------------------- the ranking
def test_rank_writes_the_ranking_with_the_validated_table_first(project, capsys):
    proj, _video = validated(project)
    topics.cmd_new(["why-do-we-sneeze", "why do we sneeze"])
    assert topics.main(["rank"]) == 0
    out = capsys.readouterr().out
    assert "wrote channel/TOPIC_RANKING.md: 1 validated" in out and f"next topic: Why Do We Yawn? ({SLUG}, 80/100)" in out
    text = (proj / "channel" / "TOPIC_RANKING.md").read_text()
    heads = re.findall(r"^## (\w+)", text, re.M)
    assert heads[:5] == ["Validated", "Review", "Unvalidated", "Scored", "Intake"]
    first = text.split("## Review")[0]
    assert "## Validated: eligible for production (1)" in first
    assert f"| 1 | 80 | Why Do We Yawn? | `{PHRASE}` |  | everyday | 2 | 24/25 | 12/15 | +0 | yes / yes / yes | pass | [{SLUG}](topics/{SLUG}.md) |" in first
    assert "## Intake: not yet scored (1)" in text and "[why-do-we-sneeze](topics/why-do-we-sneeze.md)" in text
    assert chr(8212) not in text
    assert topics.read_card(SLUG)["fm"]["status"] == "validated"  # rank scores every card
    project(config=topic_cfg(ranking="ranking/TOPICS.md", weights={"animation": None}))
    topics.main(["rank"])
    assert f"| - | +0 | yes / yes / yes | pass | [{SLUG}](../topics/{SLUG}.md) |" in (proj / "channel" / "ranking" / "TOPICS.md").read_text()


# ----------------------------------------------------------------------------- the fetches (no network)
RENDERER = {"videoId": "abcdefghijk", "title": {"runs": [{"text": "Why we yawn " + chr(8212) + " the answer"}]},
            "viewCountText": {"simpleText": "71K views"}, "publishedTimeText": {"simpleText": "2 weeks ago"},
            "ownerText": {"runs": [{"text": "Chan", "navigationEndpoint": {"browseEndpoint": {"browseId": "UCx"}}}]},
            "lengthText": {"simpleText": "9:30"}}


def fake_net(monkeypatch):
    calls = []

    def fetch_json(url, **kw):
        calls.append((url, kw))
        if "suggestqueries" in url:
            return ["q", [PHRASE, "why do we yawn when tired", "yawn compilation"]], None
        if "wikimedia.org" in url:
            return {"items": [{"timestamp": f"2025{m:02d}0100", "views": 1000 * m} for m in range(1, 13)]}, None
        if "/youtube/v3/search" in url:
            return {"items": [{"id": {"videoId": "abcdefghijk"}}]}, None
        if "/youtube/v3/videos" in url:
            return {"items": [{"id": "abcdefghijk", "snippet": {"title": "T", "publishedAt": "2026-05-01T00:00:00Z", "channelTitle": "C",
                                                                "channelId": "UCx"},
                               "statistics": {"viewCount": "1234"}, "contentDetails": {"duration": "PT9M30S"}}]}, None
        if "/youtube/v3/channels" in url:
            return {"items": [{"id": "UCx", "statistics": {"subscriberCount": "5000"}}]}, None
        return None, "HTTP 404"

    def http_get(url, **kw):
        calls.append((url, kw))
        return "<script>var ytInitialData = " + json.dumps({"contents": [{"videoRenderer": RENDERER}, {"videoRenderer": RENDERER}]}) + ";</script>"

    monkeypatch.setattr(kitlib, "fetch_json", fetch_json)
    monkeypatch.setattr(kitlib, "http_get", http_get)
    return calls


def test_fetch_uses_the_locale_settings_and_records_everything(project, monkeypatch, capsys):
    proj, _video = project(config=topic_cfg(language="de", region="at", wikipediaProject="de.wikipedia"))
    topics.cmd_new([SLUG, PHRASE, "--wikipedia", "Yawn"])
    calls = fake_net(monkeypatch)
    assert topics.main(["fetch", SLUG]) == 0
    auto = [u for u, _ in calls if "suggestqueries" in u]
    assert len(auto) == len(topics.variants_of(PHRASE)) + 3 and all("hl=de&gl=at&q=" in u for u in auto)
    assert sum("ds=yt" in u for u in auto) == len(auto) - 3
    wiki, kw = next(c for c in calls if "wikimedia.org" in c[0])
    assert "/per-article/de.wikipedia/all-access/user/Yawn/monthly/2025050100/2026053100" in wiki
    assert kw["headers"] == {"Api-User-Agent": "inkframe-topic-tool/1.0"}
    raw = json.loads((proj / "channel" / "topics" / "raw" / f"{SLUG}.json").read_text())
    assert raw["errors"] == [] and raw["wikipedia"]["data"]["avg"] == 6500 and len(raw["youtube_autocomplete"]) == len(auto) - 3
    assert raw["search_results"]["results"] == [{
        "videoId": "abcdefghijk", "title": RENDERER["title"]["runs"][0]["text"], "views": 71000, "views_text": "71K views",
        "published_text": "2 weeks ago", "published_approx": "2026-06-01", "channel": "Chan", "channelId": "UCx",
        "length": "9:30", "seconds": 570}]
    text = topics.card_path(SLUG).read_text()
    assert "## Autocomplete (generated)" in text and "hl de, gl at" in text and "## Search results (generated)" in text
    assert "Why we yawn - the answer" in text and chr(8212) not in text and "1 of them 8 minutes or longer" in text
    assert "Raw: channel/topics/raw/why-do-we-yawn.json" in capsys.readouterr().out
    assert topics.demand_score(topics.read_card(SLUG), raw)[0] > 0


def test_fetch_records_failures_and_never_prints_the_api_key(project, monkeypatch, capsys):
    proj, _video = project(config=topic_cfg(language="fr"))
    topics.cmd_new([SLUG, PHRASE])
    calls = fake_net(monkeypatch)
    monkeypatch.setenv("YOUTUBE_API_KEY", "SECRET-KEY-123")
    assert topics.main(["fetch", "--all"]) == 0
    search = next(u for u, _ in calls if "/youtube/v3/search" in u)
    assert "relevanceLanguage=fr" in search and "publishedAfter=2025-06-15T00%3A00%3A00Z" in search
    raw_text = (proj / "channel" / "topics" / "raw" / f"{SLUG}.json").read_text()
    raw = json.loads(raw_text)
    assert raw["search_results"]["results"][0] | {"views": 1234, "subs": 5000, "seconds": 570} == raw["search_results"]["results"][0]
    assert raw["wikipedia"]["error"] == "no article set in the front matter"
    io = capsys.readouterr()
    assert "SECRET-KEY-123" not in io.out + io.err + raw_text + topics.card_path(SLUG).read_text()
    monkeypatch.setattr(kitlib, "fetch_json", lambda url, **kw: (None, "HTTP 429"))
    assert topics.main(["fetch", SLUG, "--no-search"]) == 0
    raw = json.loads((proj / "channel" / "topics" / "raw" / f"{SLUG}.json").read_text())
    assert raw["youtube_autocomplete"][PHRASE] is None and all("HTTP 429" in e for e in raw["errors"])
    assert "WARN: youtube autocomplete" in capsys.readouterr().out and "not fetched" in topics.card_path(SLUG).read_text()


def watch(vid, **over):
    return {"videoId": vid, "title": f"Video {vid}", "views": 30000, "channelId": "UC" + "c" * 22, "channel": "Small | Chan",
            "seconds": 420, "published": "2026-05-20", "subs": 4000, "subs_text": "4K subscribers", **over}


def test_outlier_and_hunt_record_what_qualifies(project, monkeypatch, capsys):
    proj, _video = project(config=topic_cfg())
    topics.cmd_new([SLUG, PHRASE])
    pages = {"aaaaaaaaaaa": watch("aaaaaaaaaaa"), "bbbbbbbbbbb": watch("bbbbbbbbbbb", seconds=40),
             "ccccccccccc": watch("ccccccccccc", published="2026-06-12", views=50000),
             "ddddddddddd": watch("ddddddddddd", subs=900000), "eeeeeeeeeee": watch("eeeeeeeeeee", views=60000)}
    monkeypatch.setattr(topics, "watch_info", lambda vid: (dict(pages[vid]), None) if vid in pages else (None, "gone"))
    monkeypatch.setattr(topics, "channel_joined", lambda cid: (dt.date(2026, 5, 1), None))
    feed = [{"videoId": f"f{i}", "views": v, "published": "2026-05-01", "title": "t", "short": False} for i, v in enumerate((900, 1000, 1100))]
    monkeypatch.setattr(kitlib, "channel_feed", lambda cid: ("Small Chan", feed, None))
    assert topics.main(["outlier", SLUG, "https://www.youtube.com/watch?v=aaaaaaaaaaa", "https://youtube.com/shorts/bbbbbbbbbbb",
                        "ccccccccccc", "not a video", "zzzzzzzzzzz"]) == 0
    out = capsys.readouterr().out
    assert "2 row(s) added" in out and "bbbbbbbbbbb is a Short (40 s)" in out and "not a YouTube video id" in out and "zzzzzzzzzzz: gone" in out
    raw = json.loads((proj / "channel" / "topics" / "raw" / f"{SLUG}.json").read_text())
    a, c = raw["outliers"]
    assert (a["ratio"], a["channel_median_last15"], a["feed_count"], a["channel_joined"], a["channel_age_days"]) == (30.0, 1000, 3, "2026-05-01", 45)
    assert c["views_72h"] == 50000 and "3-day proxy" in c["views_72h_note"] and "views_72h" not in a
    assert list(raw["hunted"]) == ["bbbbbbbbbbb"]
    row = f"| https://youtu.be/aaaaaaaaaaa | Small / Chan | 4000 | 30000 | 2026-05-20 | 1000 | 30.0 | fetched {TODAY} |"
    assert row in topics.card_path(SLUG).read_text()
    assert topics.outlier_score(topics.read_card(SLUG))[:2] == (18, 2)
    topics.main(["outlier", SLUG, "aaaaaaaaaaa"])  # the same video again: no second row
    assert topics.card_path(SLUG).read_text().count("youtu.be/aaaaaaaaaaa") == 1

    # hunt: the fetched search results, newest first, never a video already checked
    raw["search_results"] = {"results": [{"videoId": v, "views": 600, "published_approx": "2026-05-0%d" % i}
                                         for i, v in enumerate(("aaaaaaaaaaa", "bbbbbbbbbbb", "ddddddddddd", "eeeeeeeeeee", "zzzzzzzzzzz"), 1)]
                             + [{"videoId": "tinytinytin", "views": 100}]}
    topics.write_raw(SLUG, raw)
    capsys.readouterr()
    assert topics.main(["hunt", SLUG, "--max", "5"]) == 0
    out = capsys.readouterr().out
    assert "3 candidate(s) to check" in out and "eeeeeeeeeee: Small | Chan (4K subscribers)" in out and "QUALIFIES" in out
    assert "ddddddddddd" in out and "no: not small" in out and "1 qualifying row(s) added" in out
    raw = json.loads((proj / "channel" / "topics" / "raw" / f"{SLUG}.json").read_text())
    assert set(raw["hunted"]) == {"bbbbbbbbbbb", "ddddddddddd", "eeeeeeeeeee", "zzzzzzzzzzz"} and raw["hunted"]["zzzzzzzzzzz"] == {"error": "gone"}
    assert topics.outlier_score(topics.read_card(SLUG))[:2] == (25, 3)
    assert topics.main(["hunt", "--all"]) == 0 and "0 candidate(s) to check" in capsys.readouterr().out


def test_seeds(project, monkeypatch, capsys):
    proj, _video = project(config=topic_cfg())
    with pytest.raises(SystemExit) as e:
        topics.main(["seeds"])
    assert e.value.code == 1
    err = capsys.readouterr().err
    assert err.startswith("FAIL: no seed phrases") and "modules.topic.seeds" in err
    project(config=topic_cfg(seeds=["why do we"], region="gb"))
    topics.cmd_new([SLUG, PHRASE])
    calls = fake_net(monkeypatch)
    assert topics.main(["seeds"]) == 0
    assert len(calls) == 1 and "gl=gb" in calls[0][0] and "ds=yt" in calls[0][0]
    out = capsys.readouterr().out
    assert "1 candidate phrases from 1 seeds -> channel/topics/raw/seeds-2026-06-15.json" in out
    assert "  why do we yawn when tired" in out and "yawn compilation" not in out  # known phrases and non-questions are dropped
    saved = json.loads((proj / "channel" / "topics" / "raw" / "seeds-2026-06-15.json").read_text())
    assert saved["date"] == "2026-06-15" and list(saved["seeds"]) == ["why do we"]
    assert topics.main(["seeds", "--alphabet", "how does"]) == 0 and len(calls) == 1 + 27


# ----------------------------------------------------------------------------- scan
UC_A, UC_B = "UC" + "a" * 22, "UC" + "b" * 22
CHANNELS = f"""# Channels to scan

| # | Channel | Handle | Channel ID | Size | Why it is on the list | Verified | Status |
|---|---|---|---|---|---|---|---|
| 1 | Alpha Draws | @alpha | {UC_A} | 10K | drawn explainers | 2026-06-01 | confirmed |
| 2 | Beta | @BetaTV | {UC_B} | | same format | | Dropped |
| 3 | Gamma | @gamma | not-an-id | | no id yet | | proposed |
"""


def upload(vid, views, days_ago, short=False, title=None):
    return {"videoId": vid, "views": views, "published": (TODAY - dt.timedelta(days=days_ago)).isoformat(),
            "title": title or f"Upload {vid}", "short": short}


FEED = [upload("L1", 1000, 30), upload("L2", 1200, 40), upload("L3", 900, 50), upload("L4", 1100, 60), upload("L5", 1000, 70),
        upload("L6", 5000, 20, title="Why Yawns Spread " + chr(8212) + " Explained"), upload("L7", 9000, 1), upload("L8", 8000, 400),
        upload("L9", None, 5),
        upload("S1", 100, 10, True), upload("S2", 100, 11, True), upload("S3", 100, 12, True), upload("S4", 900, 13, True),
        upload("S5", 3000, 14, True)]
ALPHA = {"n": "1", "name": "Alpha Draws", "handle": "@alpha", "id": UC_A, "status": "confirmed"}


def scan_project(project, monkeypatch, feed=FEED, **settings):
    proj, _video = project(config=topic_cfg(**settings))
    (proj / "channel" / "research").mkdir(parents=True, exist_ok=True)
    (proj / "channel" / "research" / "outlier-channels.md").write_text(CHANNELS)
    monkeypatch.setattr(kitlib, "channel_feed", lambda cid: ("Alpha Draws", feed, None) if cid == UC_A else (None, None, "HTTP 404"))
    return proj


def test_read_list_and_pick(project, monkeypatch, capsys):
    scan_project(project, monkeypatch)
    rows = scan.read_list()
    assert rows == [ALPHA, {"n": "2", "name": "Beta", "handle": "@BetaTV", "id": UC_B, "status": "dropped"}]
    assert scan.pick(rows, None) == [ALPHA]
    assert scan.pick(rows, "alpha") == scan.pick(rows, f"x, {UC_A.lower()}") == scan.pick(rows, "Alpha Draws") == [ALPHA]
    assert scan.pick(rows, "betatv") == []
    project(config=topic_cfg(channelsFile="lists/none.md"))
    with pytest.raises(SystemExit) as e:
        scan.main([])
    assert e.value.code == 1 and "FAIL: missing channel/lists/none.md" in capsys.readouterr().err


def test_scan_channel_flags_per_format(project, monkeypatch):
    scan_project(project, monkeypatch)
    info, flagged = scan.scan_channel(ALPHA, TODAY, 2.0)
    assert info == {"name": "Alpha Draws", "feed_title": "Alpha Draws", "scanned": "2026-06-15", "error": None,
                    "n_long": 8, "median_long": 1150, "n_short": 5, "median_short": 100}
    assert [(f["video_id"], f["format"], f["ratio"], f["channel_median"]) for f in flagged] == [("L6", "long", 4.3, 1150), ("S5", "short", 30.0, 100)]
    # L7 is one day old (still climbing), L8 over a year old, S4 under the view floor
    assert flagged[0]["url"] == "https://youtu.be/L6" and flagged[1]["url"] == "https://youtube.com/shorts/S5"
    assert flagged[0]["title"] == "Why Yawns Spread - Explained" and flagged[0]["channel_id"] == UC_A
    assert [f["video_id"] for f in scan.scan_channel(ALPHA, TODAY, 5.0)[1]] == ["S5"]
    assert [f["video_id"] for f in scan.scan_channel(ALPHA, TODAY + dt.timedelta(days=1), 2.0)[1]] == ["L6", "L7", "S5"]
    project(config=topic_cfg(scan={"minViews": 500, "minAgeDays": 0, "maxAgeDays": 500}))
    assert [f["video_id"] for f in scan.scan_channel(ALPHA, TODAY, 2.0)[1]] == ["L6", "L7", "L8", "S4", "S5"]
    project(config=topic_cfg(scan={"minSample": 6}))
    info, flagged = scan.scan_channel(ALPHA, TODAY, 2.0)
    assert info["median_short"] is None and [f["video_id"] for f in flagged] == ["L6"]
    info, flagged = scan.scan_channel({**ALPHA, "id": UC_B}, TODAY, 2.0)
    assert info["error"] == "HTTP 404" and flagged == []


def test_merge_never_overwrites_manual_fields():
    old = {"video_id": "L6", "views": 10, "ratio": 1.0, "first_flagged": "2026-01-01", "last_seen": "2026-01-01",
           "topic": "contagious yawning", "title_pattern": "Why X spread", "thumbnail_concept": "", "hook_type": "myth", "notes": "by hand"}
    data = {"outliers": [dict(old)]}
    flagged = [{"video_id": "L6", "views": 5000, "ratio": 4.3, "topic": "from the feed"}, {"video_id": "S5", "views": 3000, "ratio": 30.0}]
    assert scan.merge(data, flagged, TODAY) == (1, 1)
    by_id = {o["video_id"]: o for o in data["outliers"]}
    assert by_id["L6"] == {**old, "views": 5000, "ratio": 4.3, "last_seen": "2026-06-15"}
    assert by_id["S5"] == {"video_id": "S5", "views": 3000, "ratio": 30.0, "first_flagged": "2026-06-15", "last_seen": "2026-06-15",
                           **{k: "" for k in scan.MANUAL_FIELDS}}
    assert [o["video_id"] for o in data["outliers"]] == ["S5", "L6"]  # newest flags first
    assert scan.merge(data, flagged, TODAY) == (0, 2) and len(data["outliers"]) == 2


def test_scan_end_to_end_feeds_the_scorecards(project, monkeypatch, capsys):
    proj = scan_project(project, monkeypatch)
    assert scan.main([]) == 0
    out = capsys.readouterr().out
    assert "2 flagged (2 new, 0 refreshed) -> channel/research/outliers-external.json, channel/research/OUTLIERS-EXTERNAL.md" in out
    assert "inkframe scan --render" in out
    data = json.loads((proj / "channel" / "research" / "outliers-external.json").read_text())
    assert [o["video_id"] for o in data["outliers"]] == ["S5", "L6"] and data["channels"][UC_A]["median_long"] == 1150
    assert data["scans"] == [{"date": "2026-06-15", "channels": 1, "flagged": 2, "new": 2, "errors": []}]
    # the manual fields survive the next scan and reach the report
    data["outliers"][1]["topic"] = "contagious yawning"
    (proj / "channel" / "research" / "outliers-external.json").write_text(json.dumps(data))
    assert scan.main(["--ratio", "4", "--only", "alpha", "--max", "1"]) == 0
    assert "2 flagged (0 new, 2 refreshed)" in capsys.readouterr().out
    report = (proj / "channel" / "research" / "OUTLIERS-EXTERNAL.md").read_text()
    assert "## Long videos (1)" in report and "## Shorts (1)" in report and "| contagious yawning |" in report
    assert "[Why Yawns Spread - Explained](https://youtu.be/L6) | 5,000 | 4.3x |" in report and "Last scan: 2026-06-15, 1 channel(s), 2 flagged (0 new)" in report
    assert "views at least 2x the channel's median" in report and chr(8212) not in report
    (proj / "channel" / "research" / "OUTLIERS-EXTERNAL.md").unlink()
    assert scan.main(["--render"]) == 0 and (proj / "channel" / "research" / "OUTLIERS-EXTERNAL.md").is_file()
    # the scorecard tool reads the JSON file: a bonus, and "rising" evidence
    topics.cmd_new([SLUG, PHRASE])
    res = topics.evaluate(SLUG)
    assert [o["video_id"] for o in res["external"]] == ["L6"] and res["bonus"] == 5 and res["search_first"]["rising"] is True


def test_scan_verify_and_errors(project, monkeypatch, capsys):
    proj = scan_project(project, monkeypatch)
    assert scan.main(["--verify"]) == 0 and "1 of 1 channels verified" in capsys.readouterr().out
    monkeypatch.setattr(kitlib, "channel_feed", lambda cid: ("Someone Else", FEED, None))
    assert scan.main(["--verify"]) == 1 and "MISMATCH Alpha Draws" in capsys.readouterr().out
    assert not (proj / "channel" / "research" / "outliers-external.json").exists()  # verify writes nothing
    monkeypatch.setattr(kitlib, "channel_feed", lambda cid: (None, None, "URLError: offline"))
    assert scan.main(["--verify"]) == 1
    assert scan.main([]) == 0  # a feed that fails is recorded and retried on the next scan, never guessed
    data = json.loads((proj / "channel" / "research" / "outliers-external.json").read_text())
    assert data["outliers"] == [] and data["scans"][-1]["errors"] == ["Alpha Draws: URLError: offline"]
    with pytest.raises(SystemExit):
        scan.main(["--only", "nobody"])
    assert "FAIL: no channel matches" in capsys.readouterr().err
    assert scan.main(["--help"]) == 0 and "inkframe scan" in capsys.readouterr().out


# ------------------------------------------------------------------ fetch hygiene
def test_http_reads_are_bounded_and_channel_ids_quoted(monkeypatch):
    import io
    import urllib.request
    import kitlib
    seen = []

    class R(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def fake(req, timeout=0):
        seen.append(req.full_url)
        return R(b"x" * 100)
    monkeypatch.setattr(urllib.request, "urlopen", fake)
    assert kitlib.http_get("https://example.org/a", max_bytes=100) == "x" * 100
    with pytest.raises(ValueError, match="larger than 50 bytes"):
        kitlib.http_get("https://example.org/a", max_bytes=50)
    kitlib.channel_feed("UCabc&evil=1#x")
    assert seen[-1] == "https://www.youtube.com/feeds/videos.xml?channel_id=UCabc%26evil%3D1%23x"


def test_the_youtube_api_key_travels_in_a_header_not_the_url(monkeypatch):
    calls = []

    def fake(url, **kw):
        calls.append((url, kw))
        return {"items": []}, None
    monkeypatch.setattr(topics.kitlib, "fetch_json", fake)
    topics.yt_api_search("pencils", "SECRET-KEY-123")
    assert calls and all("SECRET-KEY-123" not in url for url, _ in calls)
    assert calls[0][1]["headers"] == {"X-Goog-Api-Key": "SECRET-KEY-123"}
