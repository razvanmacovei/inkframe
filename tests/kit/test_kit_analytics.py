"""analytics module: own-outlier flags from the results CSV, the swipe rule, the lessons log."""
import datetime as dt
import json

import analytics

RULE = {"minSample": 3, "viewsX": 2.0, "ctrX": 1.5, "ctrMinViewsX": 1.3, "apvX": 1.3, "apvMinViewsX": 1.0,
        "swipeWindowDays": 2, "swipeMaxPct": 50}


def row(video, views, ctr="4", apv="30", window="7", kind="long", date="2026-01-10", swiped=""):
    return {"date": date, "video": video, "kind": kind, "window_days": window, "views": str(views), "impressions": "",
            "ctr_pct": ctr, "avd_seconds": "", "apv_pct": apv, "subs_gained": "", "shown_in_feed": "", "viewed_pct": "",
            "swiped_pct": swiped, "note": ""}


def test_views_outlier_needs_a_sample():
    rows = [row("a", 100), row("b", 120)]
    out, med = analytics.analyse(rows, 7, None, RULE)
    assert out == [] and med["long"]["n"] == 2
    rows += [row("c", 110), row("d", 1000)]
    out, med = analytics.analyse(rows, 7, None, RULE)
    assert [o["video"] for o in out] == ["d"] and "views 8.7x median" in out[0]["reason"]


def test_ctr_and_retention_flags_need_views_too():
    rows = [row("a", 100), row("b", 100), row("c", 100), row("d", 135, ctr="7"), row("e", 100, ctr="9"), row("f", 100, apv="45")]
    out, _ = analytics.analyse(rows, 7, None, RULE)
    got = {o["video"]: o["reason"] for o in out}
    assert "CTR" in got["d"] and "retention" in got["f"] and "e" not in got


def test_latest_row_per_video_and_window_and_kind_filters():
    rows = [row("a", 100), row("b", 100), row("c", 100), row("c", 900, date="2026-01-20"), row("z", 5000, window="28"),
            row("s", 9999, kind="short")]
    out, med = analytics.analyse(rows, 7, "long", RULE)
    assert [o["video"] for o in out] == ["c"] and set(med) == {"long"}


def test_thresholds_are_settings():
    rows = [row("a", 100), row("b", 100), row("c", 100), row("d", 160)]
    assert analytics.analyse(rows, 7, None, RULE)[0] == []
    assert [o["video"] for o in analytics.analyse(rows, 7, None, {**RULE, "viewsX": 1.5})[0]] == ["d"]


def test_swipe_rule():
    rows = [row("s1", 10, window="2", kind="short", swiped="62"), row("s2", 10, window="2", kind="short", swiped="40"),
            row("s3", 10, window="7", kind="short", swiped="90")]
    assert analytics.swipes(rows, RULE) == [("s1", 62.0, True), ("s2", 40.0, False)]


def test_report_writes_files_under_the_data_path(project, capsys):
    proj, _ = project(config={"modules": {"analytics": {"dir": "numbers"}}})
    assert analytics.main(["report"]) == 0  # creates the CSV header
    csv = proj / "channel" / "numbers" / "results.csv"
    assert csv.read_text().startswith("date,video,kind")
    with csv.open("a") as f:
        for v, n in (("a", 100), ("b", 100), ("c", 100), ("d", 500)):
            f.write(f"2026-01-10,{v},long,7,{n},,4,,30,,,,,\n")
    assert analytics.main([]) == 0
    data = json.loads((proj / "channel" / "numbers" / "outliers.json").read_text())
    assert [o["video"] for o in data["outliers"]] == ["d"]
    assert "| d | long | 500 |" in (proj / "channel" / "numbers" / "OUTLIERS.md").read_text()
    assert "OUTLIER d" in capsys.readouterr().out


def test_lessons_log(project, capsys):
    proj, _ = project(config={"modules": {"analytics": {"lessons": "notes/lessons.md"}}})
    path = proj / "channel" / "notes" / "lessons.md"
    r = analytics.add_lesson(path, "Open on the image | not the question", video="demo", today=dt.date(2026, 1, 5))
    assert r == "| 2026-01-05 | demo | standing | Open on the image / not the question |"
    analytics.add_lesson(path, "Second", today=dt.date(2026, 1, 6))
    text = path.read_text()
    assert text.count("| Date | Video | Kind | Lesson |") == 1 and text.rstrip().endswith("| 2026-01-06 |  | standing | Second |")
    assert analytics.main(["lessons", "add", "Third one", "--video", "demo", "--kind", "result"]) == 0
    assert analytics.main(["lessons"]) == 0
    assert "Third one" in capsys.readouterr().out
