"""tools/readcheck.py: text outside the safe zone of the aspect and text over text, WARN only."""
import json

import pytest

import readcheck as rc

TITLE = [96, 146, 1824, 934]          # title-safe of 1920x1080 with the default framing tokens
CAPTION = [67, 38, 1853, 1042]        # the frame's action-safe area


def frame(beat, items, f=0, view=(1920, 1080)):
    return {"beat": beat, "frame": f, "view": list(view), "tolerance": 2, "title": TITLE, "captionSafe": CAPTION, "items": items}


def t(id_, box, role="text", o=1.0):
    return {"role": role, "id": id_, "box": box, "o": o}


def test_overlap_share_is_the_intersection_over_the_smaller_box():
    assert rc.overlap_share([0, 0, 10, 10], [20, 20, 30, 30]) == 0
    assert rc.overlap_share([0, 0, 10, 10], [10, 0, 20, 10]) == 0          # touching edges
    assert rc.overlap_share([0, 0, 10, 10], [5, 0, 15, 10]) == pytest.approx(0.5)
    assert rc.overlap_share([0, 0, 100, 100], [10, 10, 20, 20]) == pytest.approx(1.0)  # inside: all of the smaller one


def test_outside_lists_the_sides_past_the_tolerance():
    assert rc.outside([100, 200, 300, 260], TITLE) == []
    assert rc.outside([95, 200, 300, 260], TITLE) == []                     # within 2 px
    assert rc.outside([40, 120, 300, 200], TITLE) == [("left", 56), ("top", 26)]
    assert rc.outside([1800, 900, 1900, 960], TITLE) == [("right", 76), ("bottom", 26)]


def test_a_clean_frame_has_no_findings():
    assert rc.judge([frame("a[0]", [t("TITLE", [400, 200, 900, 300], "label"), t("caption", [600, 960, 1300, 1030], "caption")])], False) == []


def test_16x9_safe_zone_is_title_safe_for_text_and_action_safe_for_captions():
    got = rc.judge([frame("a[0]", [t("TAG", [40, 300, 300, 360], "label"), t("caption", [600, 960, 1300, 1030], "caption")])], False)
    assert [(g["kind"], g["ids"], g["aspect"], g["detail"]) for g in got] == [("safe", ["TAG"], "16:9", "left by 56 px")]
    got = rc.judge([frame("a[0]", [t("caption", [600, 990, 1300, 1070], "caption")])], False)
    assert got and got[0]["role"] == "caption" and "bottom" in got[0]["detail"]


def test_9x16_uses_the_platform_safe_area():
    # safe area of 1080x1920 at the default safeFrac: (65, 154, 950, 1574)
    ok = frame("s[0]", [t("BIG", [100, 300, 900, 420], "label")], view=(1080, 1920))
    assert rc.judge([ok], True) == []
    right = frame("s[0]", [t("BIG", [100, 300, 1000, 420], "label")], view=(1080, 1920))
    got = rc.judge([right], True)
    assert got[0]["aspect"] == "9:16" and got[0]["detail"] == "right by 50 px"
    low = frame("s[0]", [t("caption", [100, 1600, 900, 1700], "caption")], view=(1080, 1920))
    assert rc.judge([low], True)[0]["detail"] == "bottom by 126 px"
    # a custom safeFrac from the tokens
    assert rc.judge([right], True, {"right": 0.05}) == []


def test_overlap_over_the_limit_warns_and_under_it_passes():
    a = t("A", [500, 400, 600, 500])
    heavy = t("B", [560, 400, 660, 500])                                    # 40% of the smaller box
    light = t("C", [580, 400, 680, 500])                                    # 20%
    got = rc.judge([frame("a[0]", [a, heavy])], False)
    assert [(g["kind"], g["ids"], g["detail"]) for g in got] == [("overlap", ["A", "B"], "40% of the smaller box")]
    assert rc.judge([frame("a[0]", [a, light])], False) == []
    assert rc.judge([frame("a[0]", [a, heavy])], False, overlap_max=0.5) == []


def test_faded_and_offscreen_text_is_not_judged():
    fading = [t("A", [600, 400, 800, 500]), t("B", [610, 400, 810, 500], o=0.3)]
    assert rc.judge([frame("a[0]", fading)], False) == []
    gone = [t("OFF", [2000, 400, 2200, 500])]
    assert rc.judge([frame("a[0]", gone)], False) == []


def test_findings_merge_per_beat_with_a_count_and_the_worst_value():
    s = [frame("a[0]", [t("TAG", [80, 300, 300, 360], "label")], 0),
         frame("a[0]", [t("TAG", [40, 300, 300, 360], "label")], 3),
         frame("a[1]", [t("TAG", [40, 300, 300, 360], "label")], 60)]
    got = rc.judge(s, False)
    assert [(g["beat"], g["frames"], g["frame"], g["worst"]) for g in got] == [("a[0]", 2, 0, 56), ("a[1]", 1, 60, 56)]
    msg = rc.message(got[0])
    assert msg.startswith('readcheck a[0] at 0.00s: label "TAG" leaves the 16:9 safe zone (left by 56 px) in 2 sampled frames')
    assert "\u2014" not in msg


def _video(project, texts, fmt="long", qa=None):
    cfg = {"modules": {"qa": {"readcheck": qa}}} if qa else None
    _, video = project(config=cfg, script={"title": "x", "format": fmt, "scenes": [{"id": "a", "beats": ["One."]}]})
    if texts is not None:
        (video / "build" / "qa").mkdir(parents=True, exist_ok=True)
        (video / "build" / "qa" / "onscreen.json").write_text(json.dumps({"every": 3, "beats": {}, "texts": texts}))
    return video


def test_results_without_measured_boxes_is_a_note_not_a_warn(project):
    warns, notes, findings = rc.results(_video(project, None))
    assert warns == [] and findings == [] and "no measured text boxes" in notes[0]


def test_results_reads_onscreen_json_and_the_qa_setting(project):
    texts = [frame("a[0]", [t("A", [600, 400, 700, 500]), t("B", [640, 400, 740, 500])])]   # 60%
    warns, notes, _ = rc.results(_video(project, texts))
    assert len(warns) == 1 and "overlap by 60%" in warns[0] and "1 finding" in notes[0]
    warns, _, _ = rc.results(_video(project, texts, qa={"overlapMax": 0.7}))
    assert warns == []


def test_results_uses_the_short_safe_zone_for_a_short(project):
    texts = [frame("a[0]", [t("BIG", [100, 300, 1000, 420], "label")], view=(1080, 1920))]
    warns, _, _ = rc.results(_video(project, texts, fmt="short"))
    assert len(warns) == 1 and "9:16 safe zone" in warns[0]


def test_main_never_fails(project, capsys):
    video = _video(project, [frame("a[0]", [t("TAG", [10, 10, 300, 60], "label")])])
    assert rc.main(["--gate"]) == 0
    out = capsys.readouterr().out
    assert "WARN: readcheck a[0]" in out and "FAIL" not in out
    assert rc.main([str(video), "--json"]) == 0
    data = json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert data["verdict"] == "warn" and len(data["warns"]) == 1 and data["findings"][0]["kind"] == "safe"
