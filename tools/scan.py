"""Outlier scan of OTHER creators (stdlib only, free RSS feeds, no API key). Part of the `topic` module.

Usage (through the CLI: `inkframe scan ...`):
  python tools/scan.py [--only <id-or-name>,...] [--max N] [--ratio R]
      for each channel of the project's channels file (Status not "dropped"): read its RSS feed (the
      last uploads with views), compute the median views per format (long videos and Shorts
      separately), flag every upload at R x its format median or more, merge the flags into the
      external data file and regenerate the external report
  python tools/scan.py --verify [--only ...]
      fetch every feed once and check that the feed title matches the Channel column (no data written)
  python tools/scan.py --render
      regenerate the report from the JSON only (after filling manual fields by hand)

The channels file is a markdown table: `| # | Channel | Handle | Channel ID | Size | Why | Verified | Status |`.
The scan reads the name (2nd column), the handle (3rd), the channel id (4th, `UC...`) and the status (8th).

The rules (the numbers are the `scan` settings of the `topic` module):
  - median of the channel's last uploads of the same format (at least `minSample` of them), so a Short
    is compared with Shorts and a long video with long videos
  - flagged: views >= ratio x that median, the upload at least `minAgeDays` old (fresh uploads are still
    climbing) and at most `maxAgeDays` old, and at least `minViews` views
  - the JSON keeps every flagged video once (by video id); numbers are refreshed on every scan, the
    manual fields (topic, title_pattern, thumbnail_concept, hook_type, notes) are never overwritten
  - nothing is estimated: a feed that fails is recorded as an error and retried on the next scan

Flagged long-form outliers whose title carries a scorecard's core words show up in `inkframe topic score`
as an external trend signal (a bonus, and "rising" evidence). The scorecard tool reads the JSON file;
neither tool imports the other.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import statistics
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import kitlib
from _ctx import ctx

MODULE = "topic"
MANUAL_FIELDS = ("topic", "title_pattern", "thumbnail_concept", "hook_type", "notes")


# ----------------------------------------------------------------------------- config, paths, today
def cfg() -> dict:
    """Every setting of the module (manifest defaults, then the project config, then the profile)."""
    return ctx().module(MODULE)


def paths(s: dict | None = None) -> SimpleNamespace:
    c = ctx()
    s = s or c.module(MODULE)
    return SimpleNamespace(project=c.project, channels=c.data(s["channelsFile"]), data=c.data(s["externalData"]),
                           report=c.data(s["externalReport"]))


def today() -> dt.date:
    return dt.date.today()


def rel(p) -> str:
    try:
        return str(Path(p).relative_to(ctx().project))
    except ValueError:
        return str(p)


def die(msg: str, code: int = 1):
    print("FAIL:", msg, file=sys.stderr)
    sys.exit(code)


# ----------------------------------------------------------------------------- the channel list and the data
def read_list() -> list[dict]:
    """Rows of the channel table in the channels file (a row without a `UC...` id in its 4th column is skipped)."""
    p = paths().channels
    if not p.is_file():
        die(f"missing {rel(p)} (the channel table: | # | Channel | Handle | Channel ID | Size | Why | Verified | Status |)")
    rows = []
    for cells in kitlib.table_rows(p.read_text()):
        if len(cells) < 8 or not re.fullmatch(r"UC[\w-]{20,}", cells[3]):
            continue
        rows.append({"n": cells[0], "name": cells[1], "handle": cells[2], "id": cells[3], "status": cells[7].lower()})
    return rows


def load() -> dict:
    p = paths().data
    if p.is_file():
        return json.loads(p.read_text())
    return {"_doc": "Written by inkframe scan (tools/scan.py). Numbers are refreshed every scan; the manual fields "
                    f"({', '.join(MANUAL_FIELDS)}) are filled by hand and never overwritten.",
            "scans": [], "channels": {}, "outliers": []}


def save(data: dict) -> None:
    p = paths().data
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")


def pick(rows: list[dict], only: str | None) -> list[dict]:
    rows = [r for r in rows if r["status"] != "dropped"]
    if not only:
        return rows
    keys = [k.strip().lower() for k in only.split(",") if k.strip()]
    return [r for r in rows if any(k in (r["id"].lower(), r["name"].lower(), r["handle"].lower().lstrip("@")) for k in keys)]


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


# ----------------------------------------------------------------------------- verify, scan, merge
def cmd_verify(rows: list[dict]) -> int:
    bad = 0
    for r in rows:
        title, entries, err = kitlib.channel_feed(r["id"])
        time.sleep(0.3)
        if err:
            print(f"  FAIL {r['name']:<28} {r['id']}: {err}")
            bad += 1
            continue
        ok = bool(norm(title)) and (norm(r["name"]) in norm(title) or norm(title) in norm(r["name"]))
        bad += 0 if ok else 1
        print(f"  {'OK  ' if ok else 'MISMATCH'} {r['name']:<28} {r['id']}: feed title '{title}', {len(entries)} entries")
    print(f"\n{len(rows) - bad} of {len(rows)} channels verified" + ("" if not bad else ": fix the rows marked FAIL or MISMATCH"))
    return 1 if bad else 0


def scan_channel(r: dict, day: dt.date, ratio: float, s: dict | None = None) -> tuple[dict, list[dict]]:
    """(channel info, flagged uploads) for one row of the channel list."""
    t = (s or cfg())["scan"]
    title, entries, err = kitlib.channel_feed(r["id"])
    info = {"name": r["name"], "feed_title": kitlib.clean_dashes(title or ""), "scanned": day.isoformat(), "error": err}
    if err or not entries:
        return info, []
    flagged = []
    for fmt in ("long", "short"):
        group = [e for e in entries if e.get("views") is not None and e["short"] == (fmt == "short")]
        info[f"n_{fmt}"] = len(group)
        if len(group) < t["minSample"]:
            info[f"median_{fmt}"] = None
            continue
        med = statistics.median(e["views"] for e in group)
        info[f"median_{fmt}"] = int(med)
        for e in group:
            pub = kitlib.parse_date(e.get("published"), day)
            age = (day - pub).days if pub else None
            if med <= 0 or age is None or age < t["minAgeDays"] or age > t["maxAgeDays"] or e["views"] < t["minViews"]:
                continue
            x = e["views"] / med
            if x >= ratio:
                url = f"https://youtube.com/shorts/{e['videoId']}" if fmt == "short" else f"https://youtu.be/{e['videoId']}"
                flagged.append({"video_id": e["videoId"], "url": url, "channel": r["name"], "channel_id": r["id"],
                                "title": kitlib.clean_dashes(e.get("title") or ""), "format": fmt, "views": e["views"],
                                "channel_median": int(med), "ratio": round(x, 1), "published": e.get("published")})
    return info, flagged


def merge(data: dict, flagged: list[dict], day: dt.date) -> tuple[int, int]:
    """Add the new flags and refresh the numbers of the known ones. (new, refreshed). A manual field is never touched."""
    by_id = {o["video_id"]: o for o in data["outliers"]}
    new = upd = 0
    for f in flagged:
        old = by_id.get(f["video_id"])
        if old:
            old.update({k: v for k, v in f.items() if k not in MANUAL_FIELDS})
            old["last_seen"] = day.isoformat()
            upd += 1
        else:
            row = {**f, "first_flagged": day.isoformat(), "last_seen": day.isoformat(), **{k: "" for k in MANUAL_FIELDS}}
            data["outliers"].append(row)
            by_id[row["video_id"]] = row
            new += 1
    data["outliers"].sort(key=lambda o: (o.get("first_flagged", ""), o.get("ratio", 0)), reverse=True)
    return new, upd


# ----------------------------------------------------------------------------- the report
def render(data: dict) -> None:
    s = cfg()
    t, P = s["scan"], paths(s)
    L = ["# External outliers (other creators)", "",
         f"Generated by `inkframe scan` from `{P.data.name}`; do not edit by hand (fill the manual fields in the JSON, "
         f"then `inkframe scan --render`). The channel list is `{rel(P.channels)}`. "
         f"Flag rule: views at least {t['ratio']:g}x the channel's median of its last uploads of the same format (long or Short), "
         f"at least {t['minViews']:,} views, between {t['minAgeDays']} and {t['maxAgeDays']} days old.", "",
         "Use: read the new rows, fill topic, title pattern, thumbnail concept and hook type, and feed them into the scorecards "
         "(`inkframe topic score` lists matching outliers as an external trend signal). Copy the type, never the text, "
         "drawings or footage.", ""]
    scans = data.get("scans") or []
    if scans:
        last = scans[-1]
        L += [f"Last scan: {last['date']}, {last['channels']} channel(s), {last['flagged']} flagged ({last['new']} new), "
              f"{len(last.get('errors') or [])} error(s).", ""]
    for fmt, head in (("long", "Long videos"), ("short", "Shorts")):
        rows = [o for o in data["outliers"] if o.get("format") == fmt]
        L += [f"## {head} ({len(rows)})", ""]
        if not rows:
            L += ["_none flagged yet_", ""]
            continue
        L.append("| First flagged | Channel | Video | Views | Ratio | Published | Topic | Title pattern | Thumbnail concept | Hook type |")
        L.append("|---|---|---|---|---|---|---|---|---|---|")
        for o in rows:
            title = (o.get("title") or "").replace("|", "/")[:70]
            L.append(f"| {o.get('first_flagged', '')} | {o['channel']} | [{title}]({o['url']}) | {o['views']:,} | {o['ratio']}x | "
                     f"{o.get('published') or ''} | {o.get('topic', '')} | {o.get('title_pattern', '')} | "
                     f"{o.get('thumbnail_concept', '')} | {o.get('hook_type', '')} |")
        L.append("")
    P.report.parent.mkdir(parents=True, exist_ok=True)
    P.report.write_text(kitlib.clean_dashes("\n".join(L).rstrip("\n") + "\n"))


# ----------------------------------------------------------------------------- main
def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if "-h" in argv or "--help" in argv:
        print(__doc__.strip())
        return 0
    s = cfg()
    P = paths(s)
    if "--render" in argv:
        render(load())
        print(f"wrote {rel(P.report)}")
        return 0
    rows = pick(read_list(), kitlib.opt(argv, "--only"))
    if not rows:
        die(f"no channel matches (check --only against {rel(P.channels)})")
    if "--verify" in argv:
        return cmd_verify(rows)
    limit = int(kitlib.opt(argv, "--max", len(rows)))
    ratio = float(kitlib.opt(argv, "--ratio", s["scan"]["ratio"]))
    day = today()
    data = load()
    all_flagged, errors = [], []
    for r in rows[:limit]:
        info, flagged = scan_channel(r, day, ratio, s)
        time.sleep(0.3)
        data["channels"][r["id"]] = info
        if info.get("error"):
            errors.append(f"{r['name']}: {info['error']}")
            print(f"  {r['name']:<28} ERROR {info['error']}")
            continue
        print(f"  {r['name']:<28} long median {info.get('median_long')} (n {info.get('n_long')}), "
              f"Shorts median {info.get('median_short')} (n {info.get('n_short')}): {len(flagged)} flagged")
        for f in flagged:
            print(f"      {f['ratio']:>5}x {f['format']:<5} {f['views']:>10,}  {f['title'][:70]}")
        all_flagged += flagged
    new, upd = merge(data, all_flagged, day)
    data["scans"] = (data.get("scans") or [])[-25:] + [{"date": day.isoformat(), "channels": min(limit, len(rows)),
                                                         "flagged": len(all_flagged), "new": new, "errors": errors}]
    save(data)
    render(data)
    print(f"\n{len(all_flagged)} flagged ({new} new, {upd} refreshed) -> {rel(P.data)}, {rel(P.report)}")
    print("Next: fill topic, title_pattern, thumbnail_concept, hook_type for the new rows, then inkframe scan --render")
    return 0


if __name__ == "__main__":
    sys.exit(main())
