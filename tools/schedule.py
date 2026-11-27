"""The publishing schedule of a project, defined once in the settings of the `schedule` module.

Usage (or through the CLI: inkframe slots ...):
  python tools/schedule.py slots [--weeks N] [--from YYYY-MM-DD]
      the next long-video and Shorts slots in the configured timezone, with the same moment in
      every zone listed under `show`
  python tools/schedule.py slots shorts-for <YYYY-MM-DD>
      how many Shorts a long video published on that date gets, and their days
  python tools/schedule.py --gate
      the publish-stage gate `schedule.slot` (video from VIDEO_DIR): the upload kit's
      `- Publish: YYYY-MM-DD HH:MM` line falls on a long-video day at the configured time, and (when
      the `shorts` module is on) the video has the number of Shorts that day calls for

Settings (kit/schedule/README.md): `timezone` (an IANA name, default UTC), `time` (HH:MM, for long
videos and Shorts alike), `longDays` (day names), `shortDays` (long-video day -> the days that carry
its Shorts, in order), `show` ([label, zone] pairs printed next to every slot), `weeks`.
"""
from __future__ import annotations

import datetime as dt
import re
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
PUBLISH_LINE = re.compile(r"^\s*-\s*Publish:\s*(?:\w+day\s+)?(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?", re.M | re.I)


def plan(m: dict) -> dict:
    """The schedule settings, normalized: only the short days of real long-video days count."""
    long_days = [d for d in (m.get("longDays") or []) if d in DAYS]
    short_days = {d: [x for x in (m.get("shortDays") or {}).get(d, []) if x in DAYS] for d in long_days}
    return {"timezone": m.get("timezone") or "UTC", "time": str(m.get("time") or "18:00").zfill(5),
            "longDays": long_days, "shortDays": short_days, "show": [tuple(x) for x in (m.get("show") or [])]}


def day_name(d: dt.date) -> str:
    return DAYS[d.weekday()]


def at_publish_time(d: dt.date, p: dict) -> dt.datetime:
    h, mi = (int(x) for x in p["time"].split(":"))
    return dt.datetime(d.year, d.month, d.day, h, mi, tzinfo=ZoneInfo(p["timezone"]))


def shorts_for(d: dt.date, p: dict) -> tuple[int, tuple[str, ...]]:
    """(count, days) of the Shorts of a long video published on date d; (0, ()) if d is not a long-video day."""
    days = tuple(p["shortDays"].get(day_name(d), ())) if day_name(d) in p["longDays"] else ()
    return len(days), days


def slots(start: dt.date, weeks: int, p: dict) -> list[tuple[dt.date, str, str]]:
    """[(date, 'long' | 'short', note)] from start (inclusive) for the given number of weeks. Days
    that carry nothing are left out."""
    out = []
    for i in range(weeks * 7):
        d = start + dt.timedelta(days=i)
        name = day_name(d)
        if name in p["longDays"]:
            n = len(p["shortDays"].get(name, ()))
            out.append((d, "long", f"long video ({n} Shorts follow)" if n else "long video"))
            continue
        parent = next((k for k, v in p["shortDays"].items() if name in v), None)
        if parent:
            v = p["shortDays"][parent]
            out.append((d, "short", f"Short {v.index(name) + 1} of {len(v)} of the {parent} video"))
    return out


def fmt(d: dt.date, p: dict) -> str:
    t = at_publish_time(d, p)
    other = ", ".join(f"{label} {t.astimezone(ZoneInfo(z)):%H:%M}" for label, z in p["show"] if z != p["timezone"])
    return f"{d.isoformat()} {day_name(d)} {p['time']} {p['timezone']}" + (f" ({other})" if other else "")


def slot_checks(kit_md: str, n_shorts: int | None, p: dict) -> tuple[list[str], list[str]]:
    """(fails, warns) for a long video's upload kit. `n_shorts` is None when Shorts are not counted."""
    fails, warns = [], []
    days = " or ".join(p["longDays"]) or "no day configured"
    m = PUBLISH_LINE.search(kit_md or "")
    if not m:
        warns.append(f"the upload kit has no '- Publish: YYYY-MM-DD {p['time']}' line: the slot cannot be checked")
        return fails, warns
    day = dt.date.fromisoformat(m.group(1))
    need, short_days = shorts_for(day, p)
    if day_name(day) not in p["longDays"]:
        fails.append(f"Publish {m.group(1)} is a {day_name(day)}: long videos go out on {days}")
    if m.group(2) is None:
        warns.append(f"the Publish line names no time: every upload is scheduled at {p['time']} {p['timezone']}")
    elif m.group(2).zfill(5) != p["time"]:
        fails.append(f"Publish time {m.group(2)}: every upload is scheduled at {p['time']} {p['timezone']}")
    if n_shorts is not None and n_shorts < need:
        fails.append(f"{n_shorts} Short folder(s): a {day_name(day)} video gets {need} ({', '.join(short_days)})")
    return fails, warns


def gate(video: Path) -> int:
    c = ctx(video)
    m = c.module("schedule")
    script = kitlib.load_json(video / "script.json", {}) or {}
    if kitlib.is_short(script):
        return kitlib.emit([], [], "a Short: its slot follows its long video")
    kit = video / (m.get("kitFile") or "upload-kit.md")
    n = None
    if c.enabled("shorts"):
        n = len([s for s in kitlib.shorts_of(video, m.get("shortsDir") or "shorts") if not kitlib.is_superseded(s)])
    fails, warns = slot_checks(kit.read_text() if kit.is_file() else "", n, plan(m))
    return kitlib.emit(fails, warns, "publish slot")


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    c = ctx()
    if "--gate" in argv:
        video, _ = kitlib.find_video([a for a in argv if a != "--gate"], c.path("videos"))
        if video is None:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        return gate(video)
    if argv and argv[0] == "slots":
        argv = argv[1:]
    m = c.module("schedule")
    p = plan(m)
    if argv and argv[0] == "shorts-for":
        if len(argv) < 2:
            print("usage: inkframe slots shorts-for YYYY-MM-DD", file=sys.stderr)
            return 2
        d = dt.date.fromisoformat(argv[1])
        n, days = shorts_for(d, p)
        print(f"{d} is a {day_name(d)}: " + (f"{n} Shorts on {', '.join(days)}" if n else
                                              f"no Shorts follow ({'a long-video day' if day_name(d) in p['longDays'] else 'not a long-video day'})"))
        return 0
    if argv and not argv[0].startswith("--"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    weeks = int(kitlib.opt(argv, "--weeks", m.get("weeks") or 2))
    start = dt.date.fromisoformat(kitlib.opt(argv, "--from", dt.date.today().isoformat()))
    print(f"Schedule: long videos {' and '.join(p['longDays']) or '(none)'}, all at {p['time']} {p['timezone']}, uploaded as scheduled.")
    for d, kind, note in slots(start, weeks, p):
        print(f"  {'LONG ' if kind == 'long' else 'short'} {fmt(d, p)}: {note}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
