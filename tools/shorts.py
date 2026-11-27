"""Native vertical Shorts: scaffolding and the anti-template fingerprint.

Usage (or through the CLI: inkframe new-short <video> <slug>, inkframe unique <video-or-short>):
  python tools/shorts.py new <video> <slug>
      create <video>/<dir>/<slug>: a vertical Short whose script.json copies the parent's voice
      settings (setting shorts.inheritKeys), so reused lines hit the parent's clip cache
  python tools/shorts.py unique <video-or-short> [--gate]
      the publish-stage gate `shorts.unique`: each Short's fingerprint must not be too similar to
      any of the last N other Shorts (setting compareLast), the Shorts of one video are distinct
      from each other, and their texts in <dir>/metadata.md follow the description rules
  python tools/shorts.py fingerprint [<short>] [--gate]
      the check-stage gate `shorts.fingerprint`: a Short's script.json records a fingerprint

A Short is always native: built for vertical, 1080x1920, its own fact, its own first frame and
first line, the last frame looping into the first. Never a cut-down of the long video.

The fingerprint (script.json):  "fingerprint": {"hook": "<hook type>", "gag": "<gag type>",
                                                "drawings": ["two", "to", "six", "main-drawings"]}
Two Shorts are too similar when two of the three match: the same hook, the same gag, or drawings
that overlap (settings shorts.similarity). The gag is one of shorts.gagTypes when that list is not
empty; the hook type is checked against the hook bank by the `hooks` module. Drawings named in
shorts.genericDrawings (the mascot is in almost every Short) do not count as looking the same.
A folder with a SUPERSEDED note is kept for the record and skipped.
"""
from __future__ import annotations

import itertools
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

SLUG = re.compile(r"[a-z0-9][a-z0-9-]*")
HEADING = re.compile(r"^(#{2,3})\s+(.+?)\s*$")


# ----------------------------------------------------------------------------- new
def scaffold_script(parent_name: str, parent_script: dict, inherit: list[str]) -> dict:
    out = {"title": "TODO statement title, short enough to read at a glance", "format": "short", "parent": parent_name,
           "fingerprint": {"hook": "TODO", "gag": "TODO", "drawings": ["TODO"]}}
    for k in inherit:  # the same voice settings as the long video: reused lines then cost nothing
        if k in parent_script:
            out[k] = parent_script[k]
    # No lead-in, no end card: the last frame loops into the first.
    out.update({"music": True, "leadIn": 0, "endCard": 0, "sceneGap": 0.5, "facts": ["TODO the fact-table row this Short rests on"],
                "scenes": [{"id": "short", "chapter": "TODO", "beats": [
                    {"text": "TODO a concrete strange statement that names the premise (not a question)",
                     "visual": "TODO the premise, already on screen at frame 0 (no pop-in)", "from": "TODO parent scene[i] or new"},
                    {"text": "TODO one line per visual beat", "visual": "TODO", "from": "TODO parent scene[i] or new"},
                    {"text": "TODO payoff on the last word", "visual": "TODO ends on the frame-0 composition (loop)",
                     "from": "TODO parent scene[i] or new"}]}]})
    return out


def shots_template(tokens: dict) -> str:
    """shots/index.tsx of a new Short: laid out in the native portrait zones (tokens short.zones), or, for
    a theme that keeps the cropped compat layout (short.backgrounds "cover"), in layout.short."""
    tokens = tokens or {}
    sh = tokens.get("short") or {}
    zones = sh.get("zones") or {}
    native = sh.get("backgrounds") != "cover" and all(k in zones for k in ("safe", "content", "title", "diagram", "mascot", "captions"))
    head = "// Vertical Short (1080x1920). One scene, id \"short\", one shot per beat, each preceded by `// <beat> <what we see>`.\n"
    if native:
        z = {k: zones[k] for k in ("safe", "content", "title", "subject", "diagram", "mascot", "captions") if k in zones}
        area = ("// Native portrait layout (inkframe/portrait, theme tokens short.zones), not a crop of 16:9. Boxes [x0, y0, x1, y1]:\n"
                + "".join(f"//   {k:<9} {v}\n" for k, v in z.items())
                + "// Every layer stays in ZP.content (the platform-safe area above the caption band); center on ZP.safe.cx,\n"
                  "// not 540 (the right margin is wider). Diagrams go in ZP.diagram, the character's feet on ZP.mascot.y1.\n"
                  "// PortraitFit scales a drawing to fill its zone. Check it with `inkframe portrait <short>`.\n")
        imports = "import {PortraitFit, ZP} from '@engine/portrait';\n"
    else:
        safe = (tokens.get("layout") or {}).get("short", {}).get("safe")
        area = (f"// Safe area (theme tokens, layout.short.safe): x {safe[0]}..{safe[2]}, y {safe[1]}..{safe[3]}. Captions sit below it.\n"
                if isinstance(safe, list) and len(safe) == 4 else
                "// Keep text and action inside the short layout's safe area of the theme tokens; captions sit below it.\n")
        imports = ""
    return (head + area +
            "// Frame 0 already shows the premise (draw the opening composition WITHOUT a pop-in), and the last shot ends on\n"
            "// that same composition so the replay is seamless. The last frames must still move (a blink, a bob, a looping\n"
            "// motion). Own fact, own drawings, own gag: never a shared ending card.\n"
            "import React from 'react';\n"
            + imports +
            "import type {SceneDef} from '@engine/types';\n\n"
            "export const short: SceneDef = {\n  bg: 'paper',\n  shots: [],\n};\n\n"
            "export const SCENES: Record<string, SceneDef> = {short};\n")


def cmd_new(video: Path, slug: str) -> int:
    c = ctx(video)
    m = c.module("shorts")
    parent = kitlib.load_json(video / "script.json")
    if not isinstance(parent, dict) or kitlib.is_short(parent):
        print(f"FAIL: {video.name} is not a long video folder with a script.json")
        return 1
    if not SLUG.fullmatch(slug):
        print(f"FAIL: '{slug}' is not a slug (lowercase letters, digits and dashes, for example 01-the-tiny-wedge)")
        return 2
    dest = video / (m.get("dir") or "shorts") / slug
    if dest.exists():
        print(f"FAIL: {dest} already exists")
        return 1
    (dest / "shots").mkdir(parents=True)
    script = scaffold_script(video.name, parent, m.get("inheritKeys") or [])
    (dest / "script.json").write_text(json.dumps(script, indent=2, ensure_ascii=False) + "\n")
    (dest / "shots" / "index.tsx").write_text(shots_template(c.tokens()))
    print(f"created {dest} (edit script.json, then: inkframe check {dest} and inkframe voice {dest} --dry-run)")
    return 0


# ----------------------------------------------------------------------------- fingerprints
def normalize_drawing(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(name).strip().lower()).strip("-")


def read_fingerprint(script: dict | None, gag_types: list[str], where: str = "script.json") -> tuple[dict | None, str | None]:
    """(fingerprint, error) of one Short's script."""
    if not isinstance(script, dict):
        return None, f"{where}: no readable script.json"
    fp = script.get("fingerprint")
    if not fp or not isinstance(fp, dict):
        return None, f"{where}: script.json has no fingerprint (hook, gag, drawings)"
    hook, gag = str(fp.get("hook") or "").strip(), str(fp.get("gag") or "").strip()
    drawings = fp.get("drawings") or []
    if not isinstance(drawings, list):
        return None, f"{where}: fingerprint.drawings must be a list"
    drawings = [d for d in (normalize_drawing(x) for x in drawings) if d]
    problems = []
    if hook in ("", "TODO"):
        problems.append("fingerprint.hook is empty")
    if gag in ("", "TODO") or (gag_types and gag not in gag_types):
        problems.append(f"gag '{gag}' is not one of: {', '.join(gag_types)}" if gag_types else "fingerprint.gag is empty")
    if not drawings or drawings == ["todo"]:
        problems.append("drawings is empty (list the 2 to 6 main drawings, kebab-case)")
    if problems:
        return None, f"{where}: " + "; ".join(problems)
    return {"hook": hook, "gag": gag, "drawings": drawings, "title": script.get("title") or where}, None


def drawings_similar(a: list[str], b: list[str], sim: dict, generic: set[str]) -> tuple[bool, str]:
    sa, sb = {x for x in a if x not in generic}, {x for x in b if x not in generic}
    if not sa or not sb:
        return False, ""
    inter = sa & sb
    jaccard = len(inter) / len(sa | sb)
    if (len(inter) >= sim.get("minShared", 2) and jaccard >= sim.get("jaccardWithShared", 0.4)) or jaccard >= sim.get("jaccard", 0.5):
        return True, f"shared drawings {sorted(inter)} (jaccard {jaccard:.2f})"
    return False, ""


def too_similar(a: dict, b: dict, sim: dict, generic: set[str]) -> str | None:
    """Why two fingerprints are too similar (two of hook, gag, drawings match), or None."""
    hits = []
    if a["hook"] == b["hook"]:
        hits.append(f"same hook '{a['hook']}'")
    if a["gag"] == b["gag"]:
        hits.append(f"same gag '{a['gag']}'")
    draw_hit, why = drawings_similar(a["drawings"], b["drawings"], sim, generic)
    if draw_hit:
        hits.append(why)
    return "; ".join(hits) if len(hits) >= 2 else None


def all_shorts(videos_root: Path, shorts_dir: str) -> list[Path]:
    """Every Short of the project in production order: by video folder, then by Short folder."""
    out = []
    for v in kitlib.list_videos(videos_root):
        out += [s for s in kitlib.shorts_of(v, shorts_dir) if not kitlib.is_superseded(s)]
    return out


def label(d: Path) -> str:
    return f"{d.parent.parent.name}/{d.name}"


def unique_checks(targets: list[Path], everyone: list[Path], m: dict) -> tuple[list[str], list[str]]:
    """(fails, notes): each target against the last N other Shorts (most recent first)."""
    fails, notes = [], []
    gag_types, sim = m.get("gagTypes") or [], m.get("similarity") or {}
    generic = {normalize_drawing(x) for x in m.get("genericDrawings") or []}
    n = int(m.get("compareLast") or 10)
    prints = {}
    for d in everyone:
        fp, _ = read_fingerprint(kitlib.load_json(d / "script.json"), gag_types, label(d))
        if fp:
            prints[d.resolve()] = fp  # a missing fingerprint is reported only for the Shorts under test
    order = [d.resolve() for d in everyone]
    for d in targets:
        fp, err = read_fingerprint(kitlib.load_json(d / "script.json"), gag_types, label(d))
        if err:
            fails.append(err)
            continue
        others = [o for o in reversed(order) if o != d.resolve() and o in prints][:n]
        notes.append(f"{label(d)}: hook={fp['hook']} gag={fp['gag']} drawings={fp['drawings']}; compared with {len(others)} other Short(s) (cap {n})")
        for o in others:
            why = too_similar(fp, prints[o], sim, generic)
            if why:
                fails.append(f"{label(d)} is too similar to {label(o)}: {why}. Change the hook structure, the gag type, or the "
                             "main drawings (anti-template check)")
    return fails, notes


def distinct_checks(shorts: list[Path]) -> list[str]:
    """The Shorts of one long video are distinct, never recuts of each other: a different hook type,
    no shared fact row, a different first line and a different first frame (the first beat's visual)."""
    info = []
    for d in sorted(shorts):
        s = kitlib.load_json(d / "script.json")
        if not isinstance(s, dict):
            continue
        beats = kitlib.beats_of(s)
        b0 = beats[0][2] if beats else {}
        info.append({"name": d.name, "hook": (s.get("fingerprint") or {}).get("hook"), "facts": set(s.get("facts") or []),
                     "line": re.sub(r"\W+", " ", b0.get("text", "").lower()).strip(),
                     "frame": re.sub(r"\W+", " ", str(b0.get("visual", "")).lower()).strip()})
    fails = []
    for a, b in itertools.combinations(info, 2):
        pair = f"Shorts {a['name']} and {b['name']}"
        if a["hook"] and a["hook"] != "TODO" and a["hook"] == b["hook"]:
            fails.append(f"{pair} use the same hook type '{a['hook']}': each Short of a video has its own hook")
        if a["facts"] & b["facts"]:
            fails.append(f"{pair} share fact rows {sorted(a['facts'] & b['facts'])}: one fact per Short, never a recut")
        if a["line"] and a["line"] == b["line"]:
            fails.append(f"{pair} open with the same line")
        if a["frame"] and a["frame"] == b["frame"]:
            fails.append(f"{pair} have the same first frame (first beat visual)")
    return fails


def metadata_blocks(md: str) -> list[dict]:
    """[{"title": heading text, "body": text}] for the `##` / `###` blocks of a Shorts metadata file."""
    blocks, cur = [], None
    for line in md.splitlines():
        h = HEADING.match(line)
        if h:
            cur = {"title": h.group(2), "lines": []}
            blocks.append(cur)
        elif cur is not None:
            cur["lines"].append(line)
    return [{"title": b["title"], "body": "\n".join(b["lines"])} for b in blocks]


def metadata_checks(md: str, names: list[str], max_hashtags: int) -> tuple[list[str], list[str]]:
    """(fails, warns): every Short has a block with a paste-as-is description that follows the description rules."""
    fails, warns = [], []
    blocks = [b for b in metadata_blocks(md) if "superseded" not in b["title"].lower()]
    for name in names:
        number = re.match(r"^(\d+)-", name)
        mine = [b for b in blocks if name in b["title"] or (number and re.match(rf"^{number.group(1)}\.\s", b["title"]))]
        if not mine:
            warns.append(f"the Shorts metadata has no block for {name} (a heading that names the folder)")
            continue
        fences = kitlib.fenced_blocks(mine[0]["body"])
        if not fences or not fences[0].strip():
            fails.append(f"Short {name}: no paste-as-is description code block in its metadata")
            continue
        kitlib.lint_description(f"Short {name}", fences[0], max_hashtags, fails)
    return fails, warns


def cmd_unique(target: Path) -> int:
    c = ctx(target)
    m = c.module("shorts")
    sdir = m.get("dir") or "shorts"
    script = kitlib.load_json(target / "script.json", {}) or {}
    video = kitlib.parent_video(target, sdir) if kitlib.is_short(script) else target
    siblings = [s for s in kitlib.shorts_of(video, sdir) if not kitlib.is_superseded(s)]
    targets = [target] if kitlib.is_short(script) else siblings
    if not targets:
        return kitlib.emit([], [], f"{target.name}: no Shorts to check")
    fails, notes = unique_checks(targets, all_shorts(c.path("videos"), sdir), m)
    warns = []
    if m.get("distinct"):
        fails += distinct_checks(siblings)
    meta = video / sdir / (m.get("metadata") or "metadata.md")
    if meta.is_file():
        mf, mw = metadata_checks(meta.read_text(), [t.name for t in targets], int(m.get("hashtagsMax") or 0))
        fails += mf
        warns += mw
    else:
        warns.append(f"{meta.name} not found next to the Shorts: write each Short's title, description and fingerprint there")
    for n in notes:
        print(n)
    return kitlib.emit(fails, warns, f"{len(targets)} Short(s) unique")


def cmd_fingerprint(target: Path) -> int:
    script = kitlib.load_json(target / "script.json", {}) or {}
    if not kitlib.is_short(script):
        return kitlib.emit([], [], "a long video has no fingerprint")
    fp, err = read_fingerprint(script, ctx(target).setting("shorts", "gagTypes") or [], target.name)
    return kitlib.emit([err] if err else [], [], f"fingerprint hook={fp['hook']} gag={fp['gag']}" if fp else "")


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv or argv[0] not in ("new", "unique", "fingerprint"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    gate = "--gate" in argv
    video, rest = kitlib.find_video([a for a in argv[1:] if not a.startswith("--")], ctx().path("videos"))
    if video is None:
        print("FAIL: no video folder with a script.json given (argument or VIDEO_DIR)")
        return 1 if gate else 2
    if argv[0] == "new":
        if not rest:
            print("usage: inkframe new-short <video> <slug>", file=sys.stderr)
            return 2
        return cmd_new(video, rest[0])
    return cmd_unique(video) if argv[0] == "unique" else cmd_fingerprint(video)


if __name__ == "__main__":
    sys.exit(main())
