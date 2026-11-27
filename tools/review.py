"""Script review marker: the advisor verdicts a script needs before any voice money is spent.

Usage (or through the CLI: inkframe review <video> ...):
  python tools/review.py status <video-or-short>
      each advisor with its verdict, and whether it was given on the CURRENT script (a hash of the
      title and every narration line; any edit after a review voids it)
  python tools/review.py stamp <video> <advisor> <verdict> [--by who] [--note "one line"]
      record a verdict for the current script. Advisors come from the settings of the `script`
      module (`advisors` for long videos, `shortAdvisors` for Shorts; default hook-advisor,
      script-advisor, owner-feedback) and take `pass` or `fix`. The extra row `owner` is the
      owner's own read of the script: `approved`, `changes` or `pending`.
  python tools/review.py gate [<video>]
      the voice gate (`script.voice-gate`, a before gate on the `voice` stage): exit 0 if the
      voice may run, 1 with the reasons otherwise. The video comes from VIDEO_DIR when not given.

The marker is the file named by `script.reviewFile` (default script-review.md) in the video or
Short folder. Its first line is `script_review: pass` when every required advisor passed on the
current script, else `script_review: pending`. The owner's read is recorded and blocks only when
`script.ownerReadRequired` is true. A dry run costs nothing: the CLI reports this gate without
blocking, and with INKFRAME_DRY_RUN set the gate passes on its own.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

OWNER = "owner"
OWNER_VERDICTS = ("approved", "changes", "pending")
ADVISOR_VERDICTS = ("pass", "fix")
ROW = re.compile(r"^\|\s*([a-z0-9-]+)\s*\|\s*([a-z]+)\s*\|\s*([0-9a-f]{12})\s*\|\s*([^|]*)\|\s*([^|]*)\|\s*([^|]*)\|\s*$")


def skill_owners(home: Path) -> dict[str, str]:
    """skill name -> the module whose manifest lists it."""
    out = {}
    for mf in sorted((Path(home) / "kit").glob("*/module.json")):
        m = json.loads(mf.read_text())
        for sk in m.get("skills") or ():
            out.setdefault(sk, m["name"])
    return out


def installed(advisors, c) -> tuple[tuple[str, ...], list[tuple[str, str]]]:
    """(the advisors that can run, [(advisor, module) dropped]). An advisor is a skill: one listed by a
    module that is off is not installed in the project (inkframe skills sync skips it), so it is not
    required. An advisor no module lists (a generic skill, or a project's own reviewer) always counts."""
    owners = skill_owners(c.home)
    keep, dropped = [], []
    for a in advisors:
        mod = owners.get(a)
        # the script module's own skills count: its gates run only when it is on
        (keep.append(a) if mod in (None, "script") or c.enabled(mod) else dropped.append((a, mod)))
    return tuple(keep), dropped


def settings(video: Path) -> dict:
    """What the script module says about reviews, for this video's profile. Advisors whose skill
    belongs to a module that is off are dropped (inkframe modules says so)."""
    c = ctx(video)
    m = c.module("script")
    long_, _ = installed(m.get("advisors") or (), c)
    short_, _ = installed(m.get("shortAdvisors") or (), c)
    return {"long": long_, "short": short_,
            "owner_required": bool(m.get("ownerReadRequired", False)),
            "marker": m.get("reviewFile") or "script-review.md", "owner_label": c.owner_label}


def script_of(video: Path) -> dict:
    return kitlib.load_json(Path(video) / "script.json", {}) or {}


def script_hash(video: Path) -> str:
    return kitlib.narration_hash(script_of(video))


def gates_of(s: dict) -> dict[str, tuple[str, ...]]:
    """Every row the marker may hold: the advisors of both formats, then the owner's read."""
    out = {a: ADVISOR_VERDICTS for a in dict.fromkeys(s["long"] + s["short"])}
    out[OWNER] = OWNER_VERDICTS
    return out


def required(video: Path, s: dict | None = None) -> tuple[str, ...]:
    s = s or settings(video)
    req = s["short"] if kitlib.is_short(script_of(video)) else s["long"]
    return tuple(req) + ((OWNER,) if s["owner_required"] else ())


def read(video: Path, s: dict | None = None) -> dict[str, dict]:
    s = s or settings(video)
    p = Path(video) / s["marker"]
    known, out = gates_of(s), {}
    if p.is_file():
        for line in p.read_text().splitlines():
            m = ROW.match(line)
            if m and m.group(1) in known:
                out[m.group(1)] = {"verdict": m.group(2), "hash": m.group(3), "date": m.group(4).strip(),
                                   "by": m.group(5).strip(), "note": m.group(6).strip()}
    return out


def ok_gate(gate: str, row: dict | None, h: str) -> bool:
    if not row or row["hash"] != h:
        return False
    return row["verdict"] == ("approved" if gate == OWNER else "pass")


def write(video: Path, rows: dict[str, dict], s: dict | None = None) -> None:
    video = Path(video)
    s = s or settings(video)
    h = script_hash(video)
    req = required(video, s)
    passed = all(ok_gate(g, rows.get(g), h) for g in req)
    L = [f"script_review: {'pass' if passed else 'pending'}", "",
         f"# Script review: {video.name}", "",
         "Written by `inkframe review`. Each verdict is tied to the script hash it was given on; any edit to the title or a "
         "narration line changes the hash and voids it (run the advisors again). The voice stage needs "
         f"{', '.join(req) or 'no advisor'} to pass on the current script (hash `{h}`). Never edit the table by hand.", "",
         "| Gate | Verdict | Script hash | Date | By | Note |", "|---|---|---|---|---|---|"]
    for g in gates_of(s):
        if g in rows:
            r = rows[g]
            L.append(f"| {g} | {r['verdict']} | {r['hash']} | {r['date']} | {r['by']} | {r['note'].replace('|', '/')} |")
    (video / s["marker"]).write_text("\n".join(L) + "\n")


def stamp(video: Path, gate: str, verdict: str, by: str = "", note: str = "", now: dt.datetime | None = None) -> None:
    s = settings(video)
    known = gates_of(s)
    if gate not in known:
        raise SystemExit(f"FAIL: unknown advisor '{gate}' (one of: {', '.join(known)})")
    if verdict not in known[gate]:
        raise SystemExit(f"FAIL: the verdict for {gate} is one of: {', '.join(known[gate])}")
    rows = read(video, s)
    rows[gate] = {"verdict": verdict, "hash": script_hash(video), "date": (now or dt.datetime.now()).strftime("%Y-%m-%d %H:%M"),
                  "by": by or (s["owner_label"] if gate == OWNER else gate + " skill"), "note": kitlib.clean_dashes(note)}
    write(video, rows, s)


def problems(video: Path) -> list[str]:
    """Why the voice may not run yet ([] = it may)."""
    video = Path(video)
    s = settings(video)
    h, rows, out = script_hash(video), read(video, s), []
    for g in required(video, s):
        r = rows.get(g)
        if not r:
            out.append(f"{g}: no verdict yet")
        elif r["hash"] != h:
            out.append(f"{g}: {r['verdict']} was given on an older script (hash {r['hash']}, now {h}): review again")
        elif not ok_gate(g, r, h):
            out.append(f"{g}: {r['verdict']} ({r['note'] or 'fix the script, then review again'})")
    return out


def voice_gate(video: Path) -> tuple[bool, str]:
    """(may_voice, message)."""
    video = Path(video).resolve()
    if kitlib.dry_run():
        return True, "dry run: nothing is spent, the script review is not required"
    p = problems(video)
    if not p:
        return True, "script review: pass on the current script"
    return False, ("no voice before the script passed its advisors: " + "; ".join(p)
                   + f". Run the advisor skills, then: inkframe review {video.name} stamp <advisor> pass")


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    video, rest = kitlib.find_video(argv, ctx().path("videos"))
    cmd = rest[0] if rest and rest[0] in ("status", "stamp", "gate") else ("status" if not rest else None)
    if cmd is None:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if video is None or not (video / "script.json").is_file():
        print("FAIL: no video folder with a script.json given (argument or VIDEO_DIR)")
        return 2 if cmd != "gate" else 1
    if cmd == "stamp":
        pos = [a for i, a in enumerate(rest[1:], 1) if not a.startswith("--") and rest[i - 1] not in ("--by", "--note")]
        if len(pos) < 2:
            print("usage: inkframe review <video> stamp <advisor> <verdict> [--by who] [--note text]", file=sys.stderr)
            return 2
        stamp(video, pos[0], pos[1], kitlib.opt(rest, "--by", ""), kitlib.opt(rest, "--note", ""))
        print(f"{pos[0]}: {pos[1]} on script hash {script_hash(video)} -> {video.name}/{settings(video)['marker']}")
        cmd = "status"
    if cmd == "status":
        s = settings(video)
        h, rows = script_hash(video), read(video, s)
        print(f"{video.name}: script hash {h}; required before voice: {', '.join(required(video, s)) or 'nothing'}")
        for g in gates_of(s):
            r = rows.get(g)
            state = "-" if not r else f"{r['verdict']} ({'current' if r['hash'] == h else 'OLD script ' + r['hash']}, {r['date']}, {r['by']})"
            print(f"  {g:<16} {state}")
    ok, msg = voice_gate(video)
    if cmd == "gate":
        print(("PASS: " if ok else "FAIL: ") + msg)
        return 0 if ok else 1
    print("voice gate: " + ("open, " if ok else "closed, ") + msg)
    return 0


if __name__ == "__main__":
    sys.exit(main())
