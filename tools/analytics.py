"""Channel results log, own-outlier flags, and the lessons log.

Usage (or through the CLI: inkframe analytics ..., inkframe lessons ...):
  python tools/analytics.py report [--window N] [--kind long|short]
      Reads  <data>/<dir>/<results>   one row per video or Short per window, filled from the
                                      platform's own numbers by the assistant or the owner, never invented
      Writes <data>/<dir>/OUTLIERS.md   the flagged videos, the medians and the rule, for people
             <data>/<dir>/outliers.json the same for tools (the topic module reads it for the follow-up bonus)
  python tools/analytics.py lessons [list]
      print the lessons log (setting analytics.lessons, default <data>/lessons.md)
  python tools/analytics.py lessons add "<lesson>" [--video name] [--kind standing|result]
      append a dated row to its log table

The rule ("double down on outliers"): a video is a channel outlier when, at the same window and
among videos of the same kind, with at least `minSample` videos to compare with, it has
  views >= viewsX times the median views, or
  impressions CTR >= ctrX times the median CTR with views at least ctrMinViewsX times the median, or
  average percentage viewed >= apvX times the median with views at least apvMinViewsX times the median.
The next production slot then picks a follow-up on the same question family within `followUpDays`.
The follow-up still goes through the full topic gate; the flag only moves it up the ranking.
Exit code 0 always for the report (it is a report, not a gate).
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

COLUMNS = ["date", "video", "kind", "window_days", "views", "impressions", "ctr_pct", "avd_seconds", "apv_pct",
           "subs_gained", "shown_in_feed", "viewed_pct", "swiped_pct", "note"]
LESSONS_HEAD = ["| Date | Video | Kind | Lesson |", "|---|---|---|---|"]


def num(s):
    s = (s or "").strip().replace(",", "").replace("%", "")
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def load(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with path.open(newline="") as f:
        rows = list(csv.DictReader(f))
    missing = [x for x in COLUMNS if rows and x not in rows[0]]
    if missing:
        sys.exit(f"FAIL: {path}: missing columns {missing}; header must be {','.join(COLUMNS)}")
    return rows


def median(vals):
    vals = [v for v in vals if v is not None]
    return statistics.median(vals) if vals else None


def analyse(rows: list[dict], window: int, kind: str | None, m: dict):
    """(outliers, medians) for the rows at this window. `m` holds the rule (minSample, viewsX, ...)."""
    out, groups = [], {}
    for r in rows:
        if num(r.get("window_days")) != window:
            continue
        k = (r.get("kind") or "").strip().lower()
        if kind and k != kind:
            continue
        groups.setdefault(k, []).append(r)
    medians = {}
    for k, rs in groups.items():
        latest = {}  # the latest row per video at this window
        for r in rs:
            v = r["video"].strip()
            if v not in latest or r["date"] >= latest[v]["date"]:
                latest[v] = r
        rs = list(latest.values())
        md = {"n": len(rs), "views": median(num(r["views"]) for r in rs), "ctr": median(num(r["ctr_pct"]) for r in rs),
              "apv": median(num(r["apv_pct"]) for r in rs), "avd": median(num(r["avd_seconds"]) for r in rs)}
        medians[k] = md
        if len(rs) < m["minSample"]:
            continue
        for r in rs:
            views, ctr, apv = num(r["views"]), num(r["ctr_pct"]), num(r["apv_pct"])
            reasons = []
            if views is not None and md["views"]:
                ratio = views / md["views"]
                if ratio >= m["viewsX"]:
                    reasons.append(f"views {ratio:.1f}x median")
                if ctr is not None and md["ctr"] and ctr >= m["ctrX"] * md["ctr"] and ratio >= m["ctrMinViewsX"]:
                    reasons.append(f"CTR {ctr / md['ctr']:.1f}x median")
                if apv is not None and md["apv"] and apv >= m["apvX"] * md["apv"] and ratio >= m["apvMinViewsX"]:
                    reasons.append(f"retention {apv / md['apv']:.1f}x median")
            if reasons:
                out.append({"video": r["video"].strip(), "kind": k, "window_days": window, "views": views,
                            "views_ratio": round(views / md["views"], 2) if views is not None and md["views"] else None,
                            "ctr_pct": ctr, "apv_pct": apv, "reason": "; ".join(reasons), "date": r["date"]})
    return out, medians


def swipes(rows: list[dict], m: dict) -> list[tuple[str, float, bool]]:
    """[(video, swiped away %, over the limit)] for the rows of the early Shorts window."""
    out = []
    for r in rows:
        s = num(r.get("swiped_pct"))
        if num(r.get("window_days")) == m["swipeWindowDays"] and s is not None:
            out.append((r["video"], s, s > m["swipeMaxPct"]))
    return out


def render(outliers, medians, swiped, window: int, m: dict, now: str) -> str:
    L = ["# Channel outliers (generated)", "",
         f"Generated by `inkframe analytics` on {now} from `{m['results']}`, window {window} days. "
         "Do not edit: add rows to the CSV (numbers from the platform only) and run the command again.", "",
         f"Rule: a video is an outlier when, among at least {m['minSample']} videos of its kind at the same window, views are at "
         f"least {m['viewsX']:g}x the channel median, or impressions CTR is at least {m['ctrX']:g}x the median with views at least "
         f"{m['ctrMinViewsX']:g}x the median, or average percentage viewed is at least {m['apvX']:g}x the median with views at "
         f"least {m['apvMinViewsX']:g}x the median. The next production slot picks a follow-up on the same question family "
         f"within {m['followUpDays']} days; its scorecard says `follow_up_of: <video>` and gets the ranking bonus.", "",
         "## Medians"]
    if not medians:
        L.append(f"_no rows at window {window} days yet_")
    for k, md in medians.items():
        L.append(f"- {k or '?'}: {md['n']} video(s)" + (f", median views {md['views']:.0f}" if md['views'] is not None else "")
                 + (f", median CTR {md['ctr']:.1f}%" if md['ctr'] is not None else "")
                 + (f", median average percentage viewed {md['apv']:.1f}%" if md['apv'] is not None else "")
                 + (f" (under {m['minSample']}: no outlier flags yet)" if md['n'] < m['minSample'] else ""))
    L += ["", "## Flagged"]
    if not outliers:
        L.append("_none_")
    else:
        L += ["| Video | Kind | Views | x median | CTR % | Avg % viewed | Why | Row date |", "|---|---|---|---|---|---|---|---|"]
        for o in outliers:
            L.append(f"| {o['video']} | {o['kind']} | {o['views']:.0f} | {o['views_ratio']} | {o['ctr_pct'] if o['ctr_pct'] is not None else ''} | "
                     f"{o['apv_pct'] if o['apv_pct'] is not None else ''} | {o['reason']} | {o['date']} |")
    L += ["", "## Shorts swipe rule",
          f"If a Short's swiped_pct at {m['swipeWindowDays']} days is over {m['swipeMaxPct']}, the next Short changes its first line "
          f"and its first frame. Rows with window_days {m['swipeWindowDays']} and a swiped_pct value:"]
    if not swiped:
        L.append("_none yet_")
    for video, s, over in swiped:
        L.append(f"- {video}: swiped away {s:.0f}% ({'CHANGE THE NEXT HOOK' if over else 'ok'})")
    return "\n".join(L) + "\n"


def cmd_report(argv: list[str]) -> int:
    c = ctx()
    m = c.module("analytics")
    folder = c.data(m["dir"])
    csv_path = folder / m["results"]
    window = int(kitlib.opt(argv, "--window", m["window"]))
    kind = kitlib.opt(argv, "--kind")
    folder.mkdir(parents=True, exist_ok=True)
    if not csv_path.is_file():
        csv_path.write_text(",".join(COLUMNS) + "\n")
        print(f"created {csv_path} (header only)")
    rows = load(csv_path)
    outliers, medians = analyse(rows, window, kind, m)
    now = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    (folder / "OUTLIERS.md").write_text(render(outliers, medians, swipes(rows, m), window, m, now))
    (folder / "outliers.json").write_text(json.dumps(
        {"generated": now, "window_days": window,
         "rule": {k: m[k] for k in ("minSample", "viewsX", "ctrX", "ctrMinViewsX", "apvX", "apvMinViewsX")},
         "medians": medians, "outliers": outliers}, indent=1) + "\n")
    print(f"{len(rows)} rows; window {window} d; " + ", ".join(f"{k or '?'}: {md['n']}" for k, md in medians.items()))
    for o in outliers:
        print(f"OUTLIER {o['video']} ({o['kind']}): {o['reason']} -> plan a follow-up within {m['followUpDays']} days "
              f"(scorecard follow_up_of: {o['video']})")
    if not outliers:
        print("no outliers flagged")
    print(f"wrote {folder / 'OUTLIERS.md'} and {folder / 'outliers.json'}")
    return 0


def add_lesson(path: Path, lesson: str, video: str = "", kind: str = "standing", today: dt.date | None = None) -> str:
    """Append a dated row to the lessons table (created with its header when missing). Returns the row."""
    lesson = kitlib.clean_dashes(lesson).replace("|", "/").strip()
    row = f"| {(today or dt.date.today()).isoformat()} | {video} | {kind} | {lesson} |"
    path.parent.mkdir(parents=True, exist_ok=True)
    text = path.read_text() if path.is_file() else (
        "# Lessons\n\nPackaging and performance log. Read before every video or Short and apply the standing lessons. "
        "Append with `inkframe lessons add`; never write a number the platform did not report.\n")
    if LESSONS_HEAD[0] not in text:
        text = text.rstrip("\n") + "\n\n## Log\n" + "\n".join(LESSONS_HEAD) + "\n"
    path.write_text(text.rstrip("\n") + "\n" + row + "\n")
    return row


def cmd_lessons(argv: list[str]) -> int:
    c = ctx()
    path = c.data(c.setting("analytics", "lessons", "lessons.md"))
    if argv and argv[0] == "add":
        pos = [a for i, a in enumerate(argv[1:], 1) if not a.startswith("--") and argv[i - 1] not in ("--video", "--kind")]
        if not pos:
            print('usage: inkframe lessons add "<lesson>" [--video name] [--kind standing|result]', file=sys.stderr)
            return 2
        print(add_lesson(path, pos[0], kitlib.opt(argv, "--video", ""), kitlib.opt(argv, "--kind", "standing")))
        print(f"appended to {path}")
        return 0
    if not path.is_file():
        print(f"no lessons log yet at {path} (inkframe lessons add \"...\")")
        return 0
    print(path.read_text().rstrip("\n"))
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] == "lessons":
        return cmd_lessons(argv[1:])
    if argv and argv[0] == "report":
        argv = argv[1:]
    if argv and not argv[0].startswith("--"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    return cmd_report(argv)


if __name__ == "__main__":
    sys.exit(main())
