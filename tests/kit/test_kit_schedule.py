"""schedule module: slot computation with a configurable timezone, and the publish-slot gate."""
import datetime as dt

import schedule

DEFAULT = {"timezone": "UTC", "time": "18:00", "longDays": ["Mon", "Fri"],
           "shortDays": {"Mon": ["Tue", "Wed", "Thu"], "Fri": ["Sat", "Sun"]}, "show": [["UTC", "UTC"]]}
MON = dt.date(2026, 11, 23)


def test_plan_ignores_short_days_of_days_that_are_not_long():
    p = schedule.plan({**DEFAULT, "longDays": ["Wed"], "shortDays": {"Mon": ["Tue"], "Wed": ["Thu", "Nope"]}})
    assert p["longDays"] == ["Wed"] and p["shortDays"] == {"Wed": ["Thu"]}


def test_shorts_for():
    p = schedule.plan(DEFAULT)
    assert schedule.shorts_for(MON, p) == (3, ("Tue", "Wed", "Thu"))
    assert schedule.shorts_for(dt.date(2026, 11, 27), p) == (2, ("Sat", "Sun"))
    assert schedule.shorts_for(dt.date(2026, 11, 24), p) == (0, ())


def test_slots_one_week():
    p = schedule.plan(DEFAULT)
    got = schedule.slots(MON, 1, p)
    assert [k for _, k, _ in got] == ["long", "short", "short", "short", "long", "short", "short"]
    assert got[2][2] == "Short 2 of 3 of the Mon video"


def test_slots_skip_days_that_carry_nothing():
    p = schedule.plan({**DEFAULT, "longDays": ["Wed"], "shortDays": {"Wed": ["Thu"]}})
    got = schedule.slots(MON, 1, p)
    assert [(d.isoformat(), k) for d, k, _ in got] == [("2026-11-25", "long"), ("2026-11-26", "short")]


def test_timezone_is_a_setting_and_other_zones_are_shown():
    p = schedule.plan({**DEFAULT, "timezone": "Asia/Tokyo", "time": "9:30", "show": [["UTC", "UTC"], ["Local", "Asia/Tokyo"]]})
    t = schedule.at_publish_time(MON, p)
    assert t.utcoffset() == dt.timedelta(hours=9) and (t.hour, t.minute) == (9, 30)
    line = schedule.fmt(MON, p)
    assert line == "2026-11-23 Mon 09:30 Asia/Tokyo (UTC 00:30)"


def test_daylight_saving_follows_the_zone():
    p = schedule.plan({**DEFAULT, "timezone": "America/New_York", "time": "12:00"})
    winter = schedule.at_publish_time(dt.date(2026, 1, 12), p).astimezone(dt.timezone.utc).hour
    summer = schedule.at_publish_time(dt.date(2026, 7, 13), p).astimezone(dt.timezone.utc).hour
    assert (winter, summer) == (17, 16)


def test_slot_checks():
    p = schedule.plan(DEFAULT)
    assert schedule.slot_checks("- Publish: Monday 2026-11-23 18:00\n", 3, p) == ([], [])
    fails, _ = schedule.slot_checks("- Publish: 2026-11-24 18:00\n", None, p)
    assert "is a Tue" in fails[0]
    fails, _ = schedule.slot_checks("- Publish: 2026-11-23 20:00\n", None, p)
    assert "Publish time 20:00" in fails[0]
    fails, _ = schedule.slot_checks("- Publish: 2026-11-23 18:00\n", 1, p)
    assert "1 Short folder(s): a Mon video gets 3" in fails[0]
    assert schedule.slot_checks("no line", 0, p)[1]


def test_gate_counts_shorts_only_when_the_shorts_module_is_on(project, capsys):
    import json
    cfg = {"modules": {"schedule": True, "shorts": False}}
    _, video = project(config=cfg, script={"title": "t", "scenes": []})
    (video / "upload-kit.md").write_text("## Settings\n- Publish: 2026-11-23 18:00\n")
    assert schedule.main(["--gate"]) == 0
    cfg["modules"]["shorts"] = True
    _, video = project(config=cfg, script={"title": "t", "scenes": []})
    assert schedule.main(["--gate"]) == 1
    for name in ("a", "b", "c"):
        (video / "shorts" / name).mkdir(parents=True)
        (video / "shorts" / name / "script.json").write_text(json.dumps({"format": "short"}))
    assert schedule.main(["--gate"]) == 0
    assert "PASS" in capsys.readouterr().out


# ---------------------------------------------------------------- the interval cadence (opt-in)
CADENCE = {**DEFAULT, "timezone": "Europe/Bucharest", "time": "20:00",
           "cadence": {"everyDays": 2, "anchor": "2026-11-29"}, "shortOffsets": [0, 1]}


def test_without_cadence_the_plan_is_the_weekday_plan():
    assert schedule.plan(DEFAULT)["cadence"] is None
    assert schedule.plan({**DEFAULT, "cadence": None})["cadence"] is None


def test_cadence_long_days_every_two_days_from_the_anchor():
    p = schedule.plan(CADENCE)
    longs = [d.isoformat() for d, k, _ in schedule.slots(dt.date(2026, 11, 29), 1, p) if k == "long"]
    assert longs == ["2026-11-29", "2026-12-01", "2026-12-03", "2026-12-05"]
    assert schedule.is_long_day(dt.date(2026, 12, 1), p) and schedule.is_long_day(dt.date(2026, 12, 3), p)
    assert not schedule.is_long_day(dt.date(2026, 11, 30), p)


def test_cadence_a_date_before_the_anchor_is_not_a_slot():
    p = schedule.plan(CADENCE)
    assert not schedule.is_long_day(dt.date(2026, 11, 27), p)
    assert schedule.shorts_for(dt.date(2026, 11, 27), p) == (0, ())
    assert schedule.slots(dt.date(2026, 11, 25), 0, p) == []
    got = schedule.slots(dt.date(2026, 11, 25), 1, p)
    assert all(d >= dt.date(2026, 11, 29) for d, _, _ in got)
    fails, _ = schedule.slot_checks("- Publish: 2026-11-27 20:00\n", None, p)
    assert "not a long-video day" in fails[0] and "every 2 days from 2026-11-29" in fails[0]


def test_cadence_short_offsets_put_shorts_on_the_release_day_and_the_next():
    p = schedule.plan(CADENCE)
    assert schedule.shorts_for(dt.date(2026, 12, 1), p) == (2, ("2026-12-01 Tue", "2026-12-02 Wed"))
    rows = schedule.slots(dt.date(2026, 12, 1), 1, p)
    assert [(d.isoformat(), k) for d, k, _ in rows[:4]] == [
        ("2026-12-01", "long"), ("2026-12-01", "short"), ("2026-12-02", "short"), ("2026-12-03", "long")]
    assert rows[1][2] == "Short 1 of 2 of the 2026-12-01 video"


def test_cadence_gate_checks_the_day_the_time_and_the_exact_short_count():
    p = schedule.plan(CADENCE)
    assert schedule.slot_checks("- Publish: 2026-12-03 20:00\n", 2, p) == ([], [])
    assert schedule.slot_checks("- Publish: 2026-12-03 20:00\n", None, p) == ([], [])
    fails, _ = schedule.slot_checks("- Publish: 2026-12-02 20:00\n", None, p)
    assert "not a long-video day" in fails[0]
    fails, _ = schedule.slot_checks("- Publish: 2026-12-03 18:00\n", None, p)
    assert "Publish time 18:00" in fails[0]
    fails, _ = schedule.slot_checks("- Publish: 2026-12-03 20:00\n", 1, p)
    assert "1 Short folder(s)" in fails[0] and "gets exactly 2" in fails[0]
    fails, _ = schedule.slot_checks("- Publish: 2026-12-03 20:00\n", 3, p)
    assert "3 Short folder(s)" in fails[0]


def test_cadence_keeps_local_publish_time_across_dst_in_bucharest():
    # Europe/Bucharest leaves summer time on the last Sunday of October (2026-10-25): UTC+3 -> UTC+2
    p = schedule.plan({**CADENCE, "cadence": {"everyDays": 2, "anchor": "2026-10-23"}})
    before, after = dt.date(2026, 10, 23), dt.date(2026, 10, 27)
    assert schedule.is_long_day(before, p) and schedule.is_long_day(after, p)
    tb, ta = schedule.at_publish_time(before, p), schedule.at_publish_time(after, p)
    assert (tb.hour, tb.minute) == (20, 0) == (ta.hour, ta.minute)
    assert tb.utcoffset() == dt.timedelta(hours=3) and ta.utcoffset() == dt.timedelta(hours=2)
    assert tb.astimezone(dt.timezone.utc).hour == 17 and ta.astimezone(dt.timezone.utc).hour == 18
    assert schedule.fmt(after, p).startswith("2026-10-27 Tue 20:00 Europe/Bucharest")


def test_cadence_bad_settings_are_named():
    import pytest
    for bad, word in [({"everyDays": 0, "anchor": "2026-11-29"}, "everyDays"),
                      ({"everyDays": "2", "anchor": "2026-11-29"}, "everyDays"),
                      ({"everyDays": 2, "anchor": "29.11.2026"}, "anchor"),
                      ({"everyDays": 2}, "anchor")]:
        with pytest.raises(ValueError, match=word):
            schedule.plan({**CADENCE, "cadence": bad})
    with pytest.raises(ValueError, match="shortOffsets"):
        schedule.plan({**CADENCE, "shortOffsets": [-1]})


def test_cadence_cli_shorts_for_and_listing(project, capsys):
    project(config={"modules": {"schedule": {"enabled": True, **{k: v for k, v in CADENCE.items() if k != "show"}}}})
    assert schedule.main(["slots", "shorts-for", "2026-12-01"]) == 0
    out = capsys.readouterr().out
    assert "2 Shorts on 2026-12-01 Tue, 2026-12-02 Wed" in out
    assert schedule.main(["slots", "shorts-for", "2026-11-30"]) == 0
    assert "not a long-video day" in capsys.readouterr().out
    assert schedule.main(["slots", "--weeks", "1", "--from", "2026-11-29"]) == 0
    out = capsys.readouterr().out
    assert "every 2 days from 2026-11-29" in out and "LONG  2026-12-01 Tue 20:00 Europe/Bucharest" in out


def test_cadence_gate_through_the_project(project, capsys):
    import json
    cfg = {"modules": {"schedule": {"enabled": True, **{k: v for k, v in CADENCE.items() if k != "show"}}, "shorts": True}}
    _, video = project(config=cfg, script={"title": "t", "scenes": []})
    (video / "upload-kit.md").write_text("- Publish: 2026-12-01 20:00\n")
    assert schedule.main(["--gate"]) == 1
    for name in ("a", "b"):
        (video / "shorts" / name).mkdir(parents=True)
        (video / "shorts" / name / "script.json").write_text(json.dumps({"format": "short"}))
    assert schedule.main(["--gate"]) == 0
    assert "PASS" in capsys.readouterr().out
