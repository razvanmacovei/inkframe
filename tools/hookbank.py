"""The hook taxonomy, read from the project's hook bank (its Index table), so long videos
(`hook_type` in script.json) and Shorts (`fingerprint.hook`) share ONE list.

Usage (or through the CLI):
  python tools/hookbank.py            inkframe hooks     print the ids with their Long / Short flags
  python tools/hookbank.py --gate     the check-stage gate `hooks.type` (video from VIDEO_DIR)

The bank is a markdown file under the project's data path (setting hooks.bank, default
hooks/HOOK_BANK.md) with a section `## Index` holding a table:

  | id | Type | Long | Short | ... |
  | contrarian | Contrarian | yes | yes | ... |

The gate (settings of the `hooks` module):
  long video   script.json "hook_type" names an id of the bank that is allowed for long videos
               (requireType); a WARN when it repeats the hook type of the previous video (rotate)
  Short        script.json "fingerprint.hook" names an id that is allowed for Shorts
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402


def bank_path(c=None) -> Path:
    c = c or ctx()
    return c.data(c.setting("hooks", "bank", "hooks/HOOK_BANK.md"))


def parse(text: str) -> dict[str, dict]:
    """{id: {"type": name, "long": bool, "short": bool}} from the Index table."""
    m = re.search(r"^## Index.*?\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    out = {}
    for line in (m.group(1) if m else "").splitlines():
        cells = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(cells) >= 4 and cells[0] != "id" and re.fullmatch(r"[a-z][a-z0-9-]+", cells[0]):
            out[cells[0]] = {"type": cells[1], "long": cells[2].lower() == "yes", "short": cells[3].lower() == "yes"}
    return out


def load(c=None) -> dict[str, dict]:
    """The bank of the current project; {} if the file is missing."""
    p = bank_path(c)
    return parse(p.read_text()) if p.is_file() else {}


def check(script: dict, bank: dict, previous_type: str | None = None, previous_name: str = "",
          require: bool = True, rotate: bool = True, bank_name: str = "the hook bank") -> tuple[list[str], list[str]]:
    """(fails, warns) for one script against a parsed bank."""
    fails, warns = [], []
    if kitlib.is_short(script):
        hook = str((script.get("fingerprint") or {}).get("hook") or "").strip()
        if not hook or hook == "TODO":
            if require:
                fails.append(f'fingerprint.hook is empty: name the hook type from {bank_name} (inkframe hooks)')
        elif hook not in bank:
            fails.append(f'fingerprint.hook "{hook}" is not in {bank_name} (index: {", ".join(bank)})')
        elif not bank[hook]["short"]:
            fails.append(f'fingerprint.hook "{hook}" is marked long-only in the hook bank')
        return fails, warns
    ht = str(script.get("hook_type") or "").strip()
    if not ht:
        if require:
            fails.append(f'script.json has no "hook_type": name the hook type from {bank_name} (inkframe hooks)')
    elif ht not in bank:
        fails.append(f'hook_type "{ht}" is not in {bank_name} (index: {", ".join(bank)})')
    elif not bank[ht]["long"]:
        fails.append(f'hook_type "{ht}" is marked Short-only in the hook bank')
    elif rotate and previous_type == ht:
        warns.append(f'hook_type "{ht}" is the same as the previous video ({previous_name}): rotate the hook type')
    return fails, warns


def gate(video: Path, c=None) -> int:
    c = c or ctx(video)
    script = kitlib.load_json(video / "script.json")
    if script is None:
        return kitlib.emit([f"{video} has no readable script.json"], [])
    p = bank_path(c)
    if not p.is_file():
        return kitlib.emit([f"no hook bank at {p}: write one with an `## Index` table (kit/hooks/README.md)"], [])
    prev_type, prev_name = None, ""
    if not kitlib.is_short(script):
        prev = kitlib.previous_video(video, c.path("videos"))
        if prev is not None:
            prev_type = (kitlib.load_json(prev / "script.json") or {}).get("hook_type")
            prev_name = prev.name
    fails, warns = check(script, parse(p.read_text()), prev_type, prev_name,
                         require=bool(c.setting("hooks", "requireType", True)), rotate=bool(c.setting("hooks", "rotate", True)),
                         bank_name=p.name)
    return kitlib.emit(fails, warns, "hook type")


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    c = ctx()
    if "--gate" in argv:
        video, _ = kitlib.find_video([a for a in argv if a != "--gate"], c.path("videos"))
        if video is None:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        return gate(video)
    bank = load(c)
    if not bank:
        print(f"no hook types: {bank_path(c)} is missing or has no `## Index` table")
        return 1
    for k, v in bank.items():
        print(f"{k:<22} {v['type']:<34} long {'yes' if v['long'] else 'no ':<4} short {'yes' if v['short'] else 'no'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
