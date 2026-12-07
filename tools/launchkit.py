"""Launch videos (the kit/launch module): scaffold one from the template, and check its beat plan.

Usage (or through the CLI: inkframe launch ...):
  python tools/launchkit.py new <slug> [--theme <id>] [--versus]
      Create <videos>/<slug>/ from kit/launch/template: script.json (the launch beats with their
      "launch" roles) and shots/index.tsx (the shot helpers of inkframe/launch). The base theme is
      --theme, else the module setting `theme`; --versus pictures the offer beat as a versus split
      instead of the pricing tiers. The video gets "profile": <setting profile> when the project
      defines that profile, else a note says how to add it (kit/launch/profile.json).
  python tools/launchkit.py check [video]
  python tools/launchkit.py --gate
      The gate `launch.beats` (check stage, warn): a script marked "launch": true carries every role of
      the setting `beats` in that order, with `features` feature beats. Other videos pass untouched.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]*$")
OFFER_LINE = "const OFFER = 'pricing' as 'pricing' | 'versus';"


def template_dir(c) -> Path:
    return c.home / (c.setting("launch", "template") or "kit/launch/template")


def plan_results(script: dict, m: dict) -> list[str]:
    """WARN messages for the beat plan of a launch script (empty when it is not a launch video)."""
    if not isinstance(script, dict) or not script.get("launch"):
        return []
    roles = [str(kitlib.as_beat(b).get("launch") or "") for sc in script.get("scenes") or [] for b in sc.get("beats") or []]
    want = [r for r in m.get("beats") or []]
    warns = []
    unmarked = sum(1 for r in roles if not r)
    if unmarked:
        warns.append(f'{unmarked} beat(s) without a "launch" role ({", ".join(want)})')
    unknown = sorted({r for r in roles if r and r not in want})
    if unknown:
        warns.append(f"unknown launch role(s) {', '.join(unknown)}: use {', '.join(want)}")
    seen = [r for r in roles if r in want]
    missing = [r for r in want if r not in seen]
    if missing:
        warns.append(f"no {', '.join(missing)} beat: a launch walks hook, problem, reveal, features, proof, offer, cta")
    order = [want.index(r) for r in seen]
    if order != sorted(order):
        warns.append("the launch roles are out of order: " + " > ".join(dict.fromkeys(seen)))
    n_feat = roles.count("feature")
    need = int(m.get("features") or 0)
    if need and "feature" in want and n_feat and n_feat != need:
        warns.append(f"{n_feat} feature beats: show {need}, one idea each (the rest goes in the description)")
    return warns


def cmd_new(slug: str, theme: str | None, versus: bool) -> int:
    c = ctx()
    if Path(slug).is_absolute() and Path(slug).exists():  # the CLI turns an existing video name into its folder
        print(f"FAIL: {slug} already exists")
        return 1
    if not SLUG.match(slug):
        print(f"FAIL: '{slug}' is not a folder name (lowercase letters, digits and dashes)")
        return 2
    m = c.module("launch")
    theme = theme or m.get("theme") or None
    if theme and not (c.home / "themes" / theme / "tokens.json").is_file():
        ids = sorted(p.name for p in (c.home / "themes").iterdir() if (p / "tokens.json").is_file())
        print(f"FAIL: theme '{theme}' is not an engine theme (valid: {', '.join(ids)})")
        return 2
    dest = c.path("videos") / slug
    if dest.exists():
        print(f"FAIL: {dest} already exists")
        return 1
    src = template_dir(c)
    script = json.loads((src / "script.json").read_text())
    if theme:
        script["theme"] = theme
    prof = m.get("profile")
    known = c.cfg.get("profiles") or {}
    note = ""
    if prof and prof in known:
        script["profile"] = prof
    elif prof:
        note = (f'\nnote: the project defines no profile "{prof}": copy kit/launch/profile.json under profiles.{prof} '
                f'in inkframe.config.json and set "profile": "{prof}" in script.json, so the script checks fit a short launch film')
    shots = (src / "shots" / "index.tsx").read_text()
    if versus:
        shots = shots.replace(OFFER_LINE, OFFER_LINE.replace("'pricing' as", "'versus' as"))
        for sc in script["scenes"]:
            if sc["id"] == "offer":
                sc["chapter"] = "Side by side"
                sc["beats"] = [{"text": "Side by side, the old way needs nine steps; this needs one.", "launch": "offer",
                                "visual": "A versus split, the old way against the new"}]
    (dest / "shots").mkdir(parents=True)
    (dest / "script.json").write_text(json.dumps(script, indent=2, ensure_ascii=False) + "\n")
    (dest / "shots" / "index.tsx").write_text(shots)
    print(f"created {dest} (theme {theme or 'of the project'}, offer {'versus' if versus else 'pricing'}); "
          f"edit script.json and shots/index.tsx, then: inkframe check {slug}{note}")
    return 0


def cmd_check(video: Path | None, gate: bool) -> int:
    if video is None:
        if gate:
            print("PASS: launch beats: no video given")
            return 0
        print("FAIL: no video given")
        return 1
    c = ctx(video)
    script = kitlib.load_json(video / "script.json", {})
    if not isinstance(script, dict) or not script.get("launch"):
        print('PASS: launch beats: not a launch video (no "launch": true in script.json)')
        return 0
    warns = plan_results(script, c.module("launch"))
    return kitlib.emit([], warns, "launch beats")


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if "--gate" in argv:
        video, _ = kitlib.find_video([], None)
        return cmd_check(video, gate=True)
    if not argv or argv[0] not in ("new", "check"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if argv[0] == "new":
        rest = argv[1:]
        theme = None
        if "--theme" in rest:
            i = rest.index("--theme")
            if i + 1 >= len(rest):
                print("FAIL: --theme needs an id")
                return 2
            theme = rest[i + 1]
            del rest[i:i + 2]
        versus = "--versus" in rest
        rest = [a for a in rest if a != "--versus"]
        if len(rest) != 1:
            print("usage: inkframe launch new <slug> [--theme <id>] [--versus]", file=sys.stderr)
            return 2
        return cmd_new(rest[0], theme, versus)
    video, _ = kitlib.find_video(argv[1:], ctx().path("videos"))
    return cmd_check(video, gate=False)


if __name__ == "__main__":
    sys.exit(main())
