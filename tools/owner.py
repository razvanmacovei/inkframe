"""The owner's touchpoints as data and commands. Every command is non-interactive (flags, no
prompts): the assistant runs them to file what the owner said, so every owner decision reaches the
engine as a file or a recorded stamp, never as a chat message somebody has to remember.

Usage (or through the CLI: inkframe owner ...):
  owner inbox [list] [--status new]
  owner inbox add "<what it is>" [--source "chat"] [--action "proposed action"] [--date YYYY-MM-DD]
  owner inbox triage <n> <status> [--note "outcome"]
      the inbox: everything the owner sends that is not an instruction for right now. One row each,
      never deleted; a row ends as done, rejected (with the reason) or parked
  owner pitch check <file>
      a pitch file has exactly N ideas (setting owner.ideas, default 3) as headings `## 1. Title`,
      `## 2. ...`, each with a body; the first passing check stamps the time it was pitched
  owner pitch pick <file> <n> [--by who] [--note text]      record the owner's pick
  owner pitch pick <file> --default                         take idea 1 after the timeout (only when
                                                            defaultToFirst is on and the time is up)
  owner pitch status <file>                                 exit 0 when a pick is recorded, 1 while waiting
  owner approve <video> <what> [--by who] [--note text]     an approval stamp (shorts, preview, ...)
  owner reject <video> <what> --note "why" [--by who]       the same stamp with the verdict rejected
  owner approvals <video>                                   the stamps of a video and whether they still hold
  owner feedback [list]
  owner feedback add "<note>" [--source "where it came from"] [--date YYYY-MM-DD]
      the feedback log: append-only, dated. A note about one video is a rule for the next ones
  owner gate shorts
      the publish-stage gate `owner.shorts-approved` (video from VIDEO_DIR): no Short is handed off
      for scheduling without an approval that was given on its current narration

`<file>` is a path, a name under the pitches folder, or `latest`. Stamps live in the video's status
file (setting owner.statusFile, default status.json) under "approvals". A stamp records the hash of
the narration it was given on; an edit after the approval voids it.
"""
from __future__ import annotations

import datetime as dt
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

INBOX_HEAD = ["| # | Date | Source | What it is | Proposed action | Status | Triaged (date, outcome) |", "|---|---|---|---|---|---|---|"]
IDEA = re.compile(r"^## (\d+)\.\s+(.+?)\s*$", re.M)
VALUE_OPTS = ("--source", "--action", "--date", "--note", "--by", "--status")


def positional(argv: list[str]) -> list[str]:
    return [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] not in VALUE_OPTS)]


def cell(s: str) -> str:
    return kitlib.clean_dashes(str(s)).replace("|", "/").replace("\n", " ").strip()


def owner_file(c, key: str) -> Path:
    """The inbox or feedback file: config.owner.<key> (project-relative) wins, else the module setting under the data path."""
    p = (c.owner or {}).get(key)
    if p:
        p = Path(p)
        return p if p.is_absolute() else c.project / p
    return c.data(c.setting("owner", key, f"{key}/{key.upper()}.md"))


# ----------------------------------------------------------------------------- inbox
def inbox_rows(text: str) -> list[dict]:
    rows = []
    for cells in kitlib.table_rows(text, header=True):
        if len(cells) >= 6 and cells[0].isdigit():
            rows.append({"n": int(cells[0]), "date": cells[1], "source": cells[2], "what": cells[3], "action": cells[4],
                         "status": cells[5].lower(), "triaged": cells[6] if len(cells) > 6 else ""})
    return rows


def inbox_add(path: Path, what: str, source: str = "", action: str = "", date: str = "", label: str = "The owner") -> int:
    """Append a row with status new. Returns its number."""
    text = path.read_text() if path.is_file() else (
        f"# Inbox\n\nEverything {label.lower()} sends that is not an instruction for right now lands here first, one row each, "
        "filed the day it arrives. Nothing is acted on before it is triaged, and a row is never deleted: it ends as done, "
        "rejected (with the reason) or parked. File with `inkframe owner inbox add`, triage with `inkframe owner inbox triage`.\n")
    if INBOX_HEAD[0] not in text:
        text = text.rstrip("\n") + "\n\n" + "\n".join(INBOX_HEAD) + "\n"
    n = max([r["n"] for r in inbox_rows(text)], default=0) + 1
    row = f"| {n} | {date or dt.date.today().isoformat()} | {cell(source)} | {cell(what)} | {cell(action)} | new | |"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.rstrip("\n") + "\n" + row + "\n")
    return n


def inbox_triage(path: Path, n: int, status: str, note: str = "", statuses: tuple[str, ...] = (), today: dt.date | None = None) -> bool:
    """Set the status of row n and record the outcome. False when the row does not exist."""
    if statuses and status not in statuses:
        raise SystemExit(f"FAIL: status '{status}' is not one of: {', '.join(statuses)}")
    if status == "rejected" and not note.strip():
        raise SystemExit("FAIL: a rejected row needs the reason (--note)")
    lines, hit = path.read_text().splitlines(), False
    for i, line in enumerate(lines):
        cells = [x.strip() for x in line.strip().strip("|").split("|")]
        if line.strip().startswith("|") and len(cells) >= 6 and cells[0] == str(n):
            cells = (cells + [""] * 7)[:7]
            cells[5] = status
            cells[6] = cell(f"{(today or dt.date.today()).isoformat()}, {note}" if note else (today or dt.date.today()).isoformat())
            lines[i] = "| " + " | ".join(cells) + " |"
            hit = True
    if hit:
        path.write_text("\n".join(lines) + "\n")
    return hit


# ----------------------------------------------------------------------------- pitches
def pitch_ideas(text: str) -> list[tuple[int, str, str]]:
    """[(number, title, body)] of the `## N. Title` sections of a pitch file."""
    ms = list(IDEA.finditer(text))
    out = []
    for k, m in enumerate(ms):
        end = text.find("\n## ", m.end())
        body = text[m.end():end if end >= 0 else len(text)]
        out.append((int(m.group(1)), m.group(2), body.strip()))
    return out


def validate_pitch(text: str, n: int) -> list[str]:
    """FAIL messages for a pitch file that should carry exactly n ideas."""
    fails = []
    ideas = pitch_ideas(text)
    if len(ideas) != n:
        fails.append(f"{len(ideas)} idea(s) (headings `## 1. Title`): a pitch has exactly {n}, so the owner can pick in one read")
    if [i for i, _, _ in ideas] != list(range(1, len(ideas) + 1)):
        fails.append(f"ideas are numbered {[i for i, _, _ in ideas]}: number them 1 to {n} in order")
    for i, title, body in ideas:
        if not body:
            fails.append(f"idea {i} '{title}' has no body: say what it is, why now, and what is missing")
    if kitlib.EM in text:
        fails.append("the pitch contains an em dash")
    return fails


def _field(text: str, key: str) -> str | None:
    m = re.search(rf"^{key}:\s*(.+)$", text, re.M)
    return m.group(1).strip() if m else None


def _set_field(text: str, key: str, value: str) -> str:
    line = f"{key}: {value}"
    if re.search(rf"^{key}:.*$", text, re.M):
        return re.sub(rf"^{key}:.*$", lambda _m: line, text, count=1, flags=re.M)
    head, _, rest = text.partition("\n")
    return head + "\n" + line + ("\n" + rest if rest else "\n")


def pitch_state(text: str, m: dict, now: dt.datetime) -> dict:
    """{"pick": n | None, "pitched": datetime | None, "timed_out": bool, "hours_left": float | None}."""
    pick = _field(text, "pick")
    pitched = None
    try:
        pitched = dt.datetime.strptime(_field(text, "pitched") or "", "%Y-%m-%d %H:%M")
    except ValueError:
        pass
    timeout = float(m.get("pickTimeoutHours") or 0)
    left = None
    if pitched and timeout > 0 and m.get("defaultToFirst"):
        left = timeout - (now - pitched).total_seconds() / 3600
    n = int(pick.split("|")[0].strip()) if pick and pick.split("|")[0].strip().isdigit() else None
    return {"pick": n, "pick_line": pick, "pitched": pitched, "timed_out": left is not None and left <= 0, "hours_left": left}


def record_pick(path: Path, n: int, by: str, note: str, total: int, now: dt.datetime) -> None:
    text = path.read_text()
    if not 1 <= n <= total:
        raise SystemExit(f"FAIL: pick {n} is not one of the {total} ideas")
    path.write_text(_set_field(text, "pick", f"{n} | {now:%Y-%m-%d %H:%M} | {cell(by)} | {cell(note)}"))


def resolve_pitch(c, ref: str) -> Path:
    folder = c.data(c.setting("owner", "pitches", "pitches"))
    if ref == "latest":
        files = sorted(folder.glob("*.md")) if folder.is_dir() else []
        if not files:
            raise SystemExit(f"FAIL: no pitch files in {folder}")
        return files[-1]
    for cand in (Path(ref), c.project / ref, folder / ref, folder / f"{ref}.md"):
        if cand.is_file():
            return cand
    raise SystemExit(f"FAIL: no pitch file '{ref}' (a path, a name under {folder}, or `latest`)")


# ----------------------------------------------------------------------------- approvals
def current_hashes(video: Path, what: str, shorts_dir: str) -> dict:
    """What an approval is tied to: the narration hash, the hashes of the video's Shorts for a
    `shorts` approval of a long video, and the hash of a `<what>` plan (build/<what>-plan.json) when one exists."""
    script = kitlib.load_json(video / "script.json", {}) or {}
    extra = {"script_hash": kitlib.narration_hash(script)}
    if what == "shorts" and not kitlib.is_short(script):
        extra["hashes"] = {s.name: kitlib.narration_hash(kitlib.load_json(s / "script.json", {}) or {})
                           for s in kitlib.shorts_of(video, shorts_dir) if not kitlib.is_superseded(s)}
    plan = kitlib.load_json(video / "build" / f"{what}-plan.json")
    if isinstance(plan, dict) and plan.get("hash"):
        extra["plan_hash"] = plan["hash"]
    return extra


def is_stale(stamp: dict, now: dict) -> bool:
    """True when the work changed after the stamp: the plan it covered, the Shorts it covered, or the narration."""
    for key in ("plan_hash", "hashes", "script_hash"):
        if key in stamp:
            return stamp[key] != now.get(key)
    return False


def approve(video: Path, what: str, by: str, note: str, verdict: str, m: dict, now: dt.datetime | None = None) -> dict:
    allowed = m.get("approvals") or []
    if allowed and what not in allowed:
        raise SystemExit(f"FAIL: '{what}' is not an approval this project uses (owner.approvals: {', '.join(allowed)})")
    if verdict == "rejected" and not note.strip():
        raise SystemExit("FAIL: a rejection needs the reason (--note)")
    extra = {"verdict": verdict, **current_hashes(video, what, m.get("shortsDir") or "shorts")}
    return kitlib.stamp_approval(video, what, by, cell(note), m.get("statusFile") or "status.json", extra, now)


def short_approved(short: Path, m: dict) -> tuple[bool, str]:
    """(ok, why) for one Short: its own `shorts` stamp, or its long video's stamp, given on its current narration."""
    name = m.get("statusFile") or "status.json"
    h = kitlib.narration_hash(kitlib.load_json(short / "script.json", {}) or {})
    own = kitlib.approval(short, "shorts", name)
    parent = kitlib.approval(kitlib.parent_video(short, m.get("shortsDir") or "shorts"), "shorts", name)
    for stamp, stamped in ((own, (own or {}).get("script_hash")), (parent, ((parent or {}).get("hashes") or {}).get(short.name))):
        if not stamp or stamped is None:
            continue
        if stamp.get("verdict") == "rejected":
            return False, f"rejected by {stamp.get('by')} on {stamp.get('date')}: {stamp.get('note') or 'no note'}"
        if stamped == h:
            return True, f"approved by {stamp.get('by')} on {stamp.get('date')}"
        return False, f"approved on an older narration (hash {stamped}, now {h}): show it again"
    return False, "no approval recorded"


def gate_shorts(video: Path) -> int:
    c = ctx(video)
    m = c.module("owner")
    script = kitlib.load_json(video / "script.json", {}) or {}
    shorts = [video] if kitlib.is_short(script) else [s for s in kitlib.shorts_of(video, m.get("shortsDir") or "shorts")
                                                       if not kitlib.is_superseded(s)]
    if not shorts:
        return kitlib.emit([], [], "no Shorts to approve")
    fails = []
    for s in shorts:
        ok, why = short_approved(s, m)
        if not ok:
            fails.append(f"Short {s.name}: {why}. {c.owner_label} sees every Short before it is scheduled "
                         f"(inkframe owner approve {kitlib.parent_video(s).name} shorts)")
    return kitlib.emit(fails, [], f"{len(shorts)} Short(s) approved")


# ----------------------------------------------------------------------------- feedback
def feedback_add(path: Path, note: str, source: str = "", date: str = "", label: str = "The owner") -> str:
    """Append a dated entry to the log (append-only). Returns its id (F1, F2, ...)."""
    text = path.read_text() if path.is_file() else (
        f"# Feedback\n\nWhat {label.lower()} says about one video is a rule for the next ones. The log below is append-only: "
        "a new note gets a new dated entry, an old entry is never edited or deleted (a change of mind is a new entry that "
        "names the one it replaces). The checklist is the distilled, current version of the log, rewritten when an entry "
        "changes a rule.\n\n## Checklist (current)\n\n## Log (append-only)\n")
    if "## Log" not in text:
        text = text.rstrip("\n") + "\n\n## Log (append-only)\n"
    n = max([int(x) for x in re.findall(r"^### F(\d+),", text, re.M)], default=0) + 1
    entry = f"\n### F{n}, {date or dt.date.today().isoformat()}\nSource: {cell(source) or 'not recorded'}\n\n{kitlib.clean_dashes(note).strip()}\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.rstrip("\n") + "\n" + entry)
    return f"F{n}"


# ----------------------------------------------------------------------------- CLI
def cmd_inbox(c, argv: list[str]) -> int:
    path = owner_file(c, "inbox")
    sub = argv[0] if argv and argv[0] in ("list", "add", "triage") else "list"
    rest = argv[1:] if argv and argv[0] == sub else argv
    pos = positional(rest)
    if sub == "add":
        if not pos:
            print('usage: inkframe owner inbox add "<what it is>" [--source s] [--action a] [--date YYYY-MM-DD]', file=sys.stderr)
            return 2
        n = inbox_add(path, pos[0], kitlib.opt(rest, "--source", ""), kitlib.opt(rest, "--action", ""), kitlib.opt(rest, "--date", ""),
                      c.owner_label)
        print(f"inbox row {n} filed (status new) in {path}")
        return 0
    if sub == "triage":
        if len(pos) < 2 or not pos[0].isdigit():
            print('usage: inkframe owner inbox triage <n> <status> [--note "outcome"]', file=sys.stderr)
            return 2
        if not path.is_file() or not inbox_triage(path, int(pos[0]), pos[1].lower(), kitlib.opt(rest, "--note", ""),
                                                  tuple(c.setting("owner", "inboxStatuses") or ())):
            print(f"FAIL: no inbox row {pos[0]} in {path}")
            return 1
        print(f"inbox row {pos[0]}: {pos[1].lower()}")
        return 0
    rows = inbox_rows(path.read_text()) if path.is_file() else []
    want = kitlib.opt(rest, "--status")
    shown = [r for r in rows if not want or r["status"] == want]
    for r in shown:
        print(f"{r['n']:>3} {r['date']} [{r['status']}] {r['what']}" + (f" -> {r['action']}" if r["action"] else ""))
    print(f"{len(shown)} row(s)" + (f" with status {want}" if want else "") + f", {sum(r['status'] == 'new' for r in rows)} new, in {path}")
    return 0


def cmd_pitch(c, argv: list[str]) -> int:
    m = c.module("owner")
    n_ideas = int(m.get("ideas") or 3)
    pos = positional(argv)
    if len(pos) < 2 or pos[0] not in ("check", "pick", "status"):
        print("usage: inkframe owner pitch check|status <file> | pick <file> <n> [--by who] [--note text] | pick <file> --default",
              file=sys.stderr)
        return 2
    path = resolve_pitch(c, pos[1])
    text, now = path.read_text(), dt.datetime.now()
    fails = validate_pitch(text, n_ideas)
    if pos[0] == "check":
        if not fails and not _field(text, "pitched"):
            path.write_text(_set_field(text, "pitched", f"{now:%Y-%m-%d %H:%M}"))
        for i, title, _ in pitch_ideas(text):
            print(f"  {i}. {title}")
        return kitlib.emit(fails, [], f"{path.name}: exactly {n_ideas} ideas")
    state = pitch_state(text, m, now)
    if pos[0] == "pick":
        if fails:
            return kitlib.emit(fails, [])
        if "--default" in argv:
            if not state["timed_out"]:
                print("FAIL: the default pick is taken only when owner.defaultToFirst is on and owner.pickTimeoutHours have "
                      "passed since the pitch was checked")
                return 1
            record_pick(path, 1, "default after timeout", f"no pick within {m.get('pickTimeoutHours')} h", n_ideas, now)
            print(f"{path.name}: idea 1 taken by default after the timeout")
            return 0
        if len(pos) < 3 or not pos[2].isdigit():
            print("usage: inkframe owner pitch pick <file> <n> [--by who] [--note text]", file=sys.stderr)
            return 2
        record_pick(path, int(pos[2]), kitlib.opt(argv, "--by", c.owner_label), kitlib.opt(argv, "--note", ""), n_ideas, now)
        print(f"{path.name}: pick {pos[2]} recorded")
        return 0
    if state["pick"]:
        title = next((t for i, t, _ in pitch_ideas(text) if i == state["pick"]), "?")
        print(f"{path.name}: pick {state['pick']} ({title}); {state['pick_line']}")
        return 0
    if state["timed_out"]:
        print(f"{path.name}: no pick and the timeout has passed: idea 1 is the default (inkframe owner pitch pick {path.name} --default)")
    elif state["hours_left"] is not None:
        print(f"{path.name}: waiting for the pick, {state['hours_left']:.1f} h until idea 1 is taken by default")
    else:
        print(f"{path.name}: waiting for the pick (no default: {c.owner_label.lower()} decides)")
    return 1


def cmd_approve(c, argv: list[str], verdict: str) -> int:
    video, rest = kitlib.find_video(argv, c.path("videos"))
    pos = positional(rest)
    if video is None or not pos:
        print(f"usage: inkframe owner {'approve' if verdict == 'approved' else 'reject'} <video> <what> [--by who] [--note text]", file=sys.stderr)
        return 2
    row = approve(video, pos[0], kitlib.opt(rest, "--by", c.owner_label), kitlib.opt(rest, "--note", ""), verdict,
                  ctx(video).module("owner"))
    print(f"{video.name}: {pos[0]} {verdict} by {row['by']} on {row['date']} (narration hash {row['script_hash']})")
    return 0


def cmd_approvals(c, argv: list[str]) -> int:
    video, _ = kitlib.find_video(argv, c.path("videos"))
    if video is None:
        print("usage: inkframe owner approvals <video>", file=sys.stderr)
        return 2
    m = ctx(video).module("owner")
    stamps = kitlib.read_status(video, m.get("statusFile") or "status.json").get("approvals") or {}
    if not stamps:
        print(f"{video.name}: no approvals recorded")
    for what, s in stamps.items():
        now = current_hashes(video, what, m.get("shortsDir") or "shorts")
        stale = is_stale(s, now)
        print(f"  {what:<10} {s.get('verdict', 'approved')} by {s.get('by')} on {s.get('date')}"
              + (" (STALE: the work changed since)" if stale else "") + (f": {s['note']}" if s.get("note") else ""))
    return 0


def cmd_feedback(c, argv: list[str]) -> int:
    path = owner_file(c, "feedback")
    if argv and argv[0] == "add":
        pos = positional(argv[1:])
        if not pos:
            print('usage: inkframe owner feedback add "<note>" [--source s] [--date YYYY-MM-DD]', file=sys.stderr)
            return 2
        fid = feedback_add(path, pos[0], kitlib.opt(argv, "--source", ""), kitlib.opt(argv, "--date", ""), c.owner_label)
        print(f"feedback entry {fid} appended to {path} (now fold it into the checklist: the owner-feedback skill)")
        return 0
    print(path.read_text().rstrip("\n") if path.is_file() else f"no feedback log yet at {path}")
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    c = ctx()
    if not argv:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    cmd, rest = argv[0], argv[1:]
    if cmd == "gate":
        video, _ = kitlib.find_video([a for a in rest if a != "shorts"], c.path("videos"))
        if video is None:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        return gate_shorts(video)
    table = {"inbox": cmd_inbox, "pitch": cmd_pitch, "approvals": cmd_approvals, "feedback": cmd_feedback}
    if cmd in table:
        return table[cmd](c, rest)
    if cmd in ("approve", "reject"):
        return cmd_approve(c, rest, "approved" if cmd == "approve" else "rejected")
    print(__doc__.strip(), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
