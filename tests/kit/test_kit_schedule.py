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
