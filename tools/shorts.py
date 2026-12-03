"""Native vertical Shorts: scaffolding and the anti-template fingerprint.

Usage (or through the CLI: inkframe new-short, inkframe short-drafts, inkframe unique):
  python tools/shorts.py new <video> <slug> [--part2 <video>/<short-slug>]
      create <video>/<dir>/<slug>: a vertical Short whose script.json copies the parent's voice
      settings (setting shorts.inheritKeys), so reused lines hit the parent's clip cache, laid out
      in the five parts (tools/shortform.py). --part2 makes the next part of a series: the winning
      Short's script is copied in as "reference" and the new one carries "series"
  python tools/shorts.py drafts <video> new [--count N] [--part2 <video>/<short-slug>]
      write <video>/<dir>/drafts.json: N Short scripts to fill in one session (setting batchMax,
      default 10), the same character and setting, a different situation each
  python tools/shorts.py drafts <video> check
      the five-part checks on every draft, ranked; the winners go on to `pick`
  python tools/shorts.py drafts <video> pick <draft-id> <slug>
      make draft <draft-id> a Short folder (as `new`, with the draft's title, options and beats)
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
that overlap (settings shorts.similarity). Between two parts of one series the drawings do not
count (the series keeps its character and setting on purpose); the hook and the gag still do. The gag is one of shorts.gagTypes when that list is not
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
from kitlib import n_words  # noqa: E402

SLUG = re.compile(r"[a-z0-9][a-z0-9-]*")
HEADING = re.compile(r"^(#{2,3})\s+(.+?)\s*$")


# ----------------------------------------------------------------------------- new
PART_TODO = {
    "cold-open": ("TODO cold open (0 to 2 s): start in the middle of the problem, a concrete statement, no greeting",
                  "TODO frame 0 already shows the conflict the title promises, settled (no pop-in)"),
    "setting": ("TODO one setting and one rule (2 to 6 s): the place and what is about to go wrong",
                "TODO the one place, readable on mute"),
    "escalate": ("TODO escalation step {n} of 3: the same action, bigger",
                 "TODO step {n}: props, diagrams, numbers, cuts or builds carry it; the character stays calm"),
    "snap": ("TODO the snap (18 to 22 s): the pattern breaks, the obvious ending flips",
             "TODO the frame people screenshot and send"),
    "loop": ("TODO the loop ending (22 to 24 s): a line that runs straight into the first one",
             "TODO ends on the frame-0 composition (loop)"),
}


def part_beats() -> list[dict]:
    """The beats of an empty five-part Short: one line per part, the escalation in three steps."""
    out = []
    for part in ("cold-open", "setting", "escalate", "escalate", "escalate", "snap", "loop"):
        n = sum(1 for b in out if b["part"] == "escalate") + 1
        text, visual = (x.format(n=n) for x in PART_TODO[part])
        out.append({"part": part, "text": text, "visual": visual, "from": "TODO parent scene[i] or new"})
    out[0]["loop_open"] = "loop"
    out[-1]["loop_payoff"] = "loop"
    return out


def reference_of(label_: str, script: dict) -> dict:
    """The winning Short's script, kept in a Part N as the example to follow (never voiced)."""
    return {"from": label_, "title": script.get("title"), "titles": script.get("titles") or [],
            "beats": [{k: b[k] for k in ("part", "text", "visual") if k in b} for _, _, b in kitlib.beats_of(script)]}


def scaffold_script(parent_name: str, parent_script: dict, inherit: list[str], series: dict | None = None,
                    reference: dict | None = None) -> dict:
    part = (series or {}).get("part")
    suffix = f" Part {part}" if part else ""
    out = {"title": "TODO the cold open in about six words" + suffix, "format": "short", "parent": parent_name,
           "titles": ["TODO When [character] [does the thing]" + suffix, "TODO a number" + suffix, "TODO a question?" + suffix],
           "fingerprint": {"hook": "TODO", "gag": "TODO", "drawings": ["TODO"]}}
    for k in inherit:  # the same voice settings as the long video: reused lines then cost nothing
        if k in parent_script:
            out[k] = parent_script[k]
    if series:
        out["series"] = series
    if reference:
        out["reference"] = reference
    # No lead-in, no end card: the last frame loops into the first.
    out.update({"music": True, "leadIn": 0, "endCard": 0, "sceneGap": 0.5, "facts": ["TODO the fact-table row this Short rests on"],
                "scenes": [{"id": "short", "chapter": "TODO", "beats": part_beats()}]})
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
            "// Five parts, one shot each (the escalation may take three): cold open, setting, escalate, snap, loop.\n"
            "// Escalation lives in props, diagrams, numbers, cuts and builds; characters stay calm (one body action a shot).\n"
            "// Frame 0 already shows the premise (draw the opening composition WITHOUT a pop-in), and the last shot ends on\n"
            "// that same composition so the replay is seamless. The last frames must still move (a blink, a bob, a looping\n"
            "// motion). Own fact, own drawings, own gag: never a shared ending card.\n"
            "import React from 'react';\n"
            + imports +
            "import type {SceneDef} from '@engine/types';\n\n"
            "export const short: SceneDef = {\n  bg: 'paper',\n  shots: [],\n};\n\n"
            "export const SCENES: Record<string, SceneDef> = {short};\n")


def resolve_short(videos_root: Path, shorts_dir: str, ref: str) -> Path | None:
    """The folder of a Short named "<video>/<short-slug>" (or a path to it), or None."""
    p = Path(ref)
    if (p / "script.json").is_file():
        return p
    vid, _, slug = ref.strip("/").partition("/")
    d = videos_root / vid / shorts_dir / slug
    return d if slug and (d / "script.json").is_file() else None


def series_for(winner: Path, shorts_dir: str) -> tuple[dict, dict]:
    """(series, reference) of the next part after the Short in `winner`."""
    script = kitlib.load_json(winner / "script.json", {}) or {}
    me = label(winner)
    prev = script.get("series") if isinstance(script.get("series"), dict) else None
    if prev and isinstance(prev.get("part"), int):
        series = {"of": prev.get("of") or me, "part": prev["part"] + 1}
    else:
        series = {"of": me, "part": 2}
    return series, reference_of(me, script)


def create_short(video: Path, slug: str, part2: str | None = None, draft: dict | None = None) -> tuple[int, Path | None]:
    c = ctx(video)
    m = c.module("shorts")
    sdir = m.get("dir") or "shorts"
    parent = kitlib.load_json(video / "script.json")
    if not isinstance(parent, dict) or kitlib.is_short(parent):
        print(f"FAIL: {video.name} is not a long video folder with a script.json")
        return 1, None
    if not SLUG.fullmatch(slug):
        print(f"FAIL: '{slug}' is not a slug (lowercase letters, digits and dashes, for example 01-the-tiny-wedge)")
        return 2, None
    dest = video / sdir / slug
    if dest.exists():
        print(f"FAIL: {dest} already exists")
        return 1, None
    series = reference = None
    if part2:
        winner = resolve_short(c.path("videos"), sdir, part2)
        if winner is None:
            print(f"FAIL: --part2 {part2}: no Short with a script.json (give <video>/<short-slug>)")
            return 1, None
        series, reference = series_for(winner, sdir)
    elif draft and isinstance(draft.get("series"), dict):
        series, reference = draft["series"], draft.get("reference")
    (dest / "shots").mkdir(parents=True)
    script = scaffold_script(video.name, parent, m.get("inheritKeys") or [], series, reference)
    if draft:
        for k in ("title", "titles", "logline", "emotion"):
            if draft.get(k):
                script[k] = draft[k]
        if draft.get("beats"):
            script["scenes"][0]["beats"] = draft["beats"]
    (dest / "script.json").write_text(json.dumps(script, indent=2, ensure_ascii=False) + "\n")
    (dest / "shots" / "index.tsx").write_text(shots_template(c.tokens()))
    what = f" (Part {series['part']} of {series['of']}, its script under \"reference\")" if series else ""
    print(f"created {dest}{what} (edit script.json, then: inkframe check {dest} and inkframe voice {dest} --dry-run)")
    return 0, dest


def cmd_new(video: Path, slug: str, part2: str | None = None) -> int:
    return create_short(video, slug, part2)[0]


# ----------------------------------------------------------------------------- drafts (a batch of scripts)
def drafts_path(video: Path, m: dict) -> Path:
    return video / (m.get("dir") or "shorts") / (m.get("drafts") or "drafts.json")


def cmd_drafts_new(video: Path, count: int | None, part2: str | None) -> int:
    c = ctx(video)
    m = c.module("shorts")
    cap = int(m.get("batchMax") or 10)
    n = cap if count is None else count
    if not 1 <= n <= cap:
        print(f"FAIL: --count {n}: between 1 and {cap} drafts a run (setting shorts.batchMax)")
        return 2
    parent = kitlib.load_json(video / "script.json")
    if not isinstance(parent, dict) or kitlib.is_short(parent):
        print(f"FAIL: {video.name} is not a long video folder with a script.json")
        return 1
    out = drafts_path(video, m)
    if out.exists():
        print(f"FAIL: {out} already exists (pick from it, or delete it first)")
        return 1
    doc = {"parent": video.name, "character": "TODO the one recurring character (the same in every draft)",
           "setting": "TODO the one place (the same in every draft)", "drafts": []}
    series = reference = None
    if part2:
        winner = resolve_short(c.path("videos"), m.get("dir") or "shorts", part2)
        if winner is None:
            print(f"FAIL: --part2 {part2}: no Short with a script.json (give <video>/<short-slug>)")
            return 1
        series, reference = series_for(winner, m.get("dir") or "shorts")
        doc["series"], doc["reference"] = series, reference
    suffix = f" Part {series['part']}" if series else ""
    for k in range(1, n + 1):
        doc["drafts"].append({"id": f"d{k:02d}", "situation": "TODO the problem in one sentence (a different one per draft)",
                              "title": "TODO the cold open in about six words" + suffix,
                              "titles": ["TODO When [character] [does the thing]" + suffix, "TODO a number" + suffix,
                                         "TODO a question?" + suffix],
                              "beats": part_beats()})
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    print(f"created {out}: {n} draft(s) to write in one session; then inkframe short-drafts {video.name} check")
    return 0


def draft_script(doc: dict, d: dict, parent: dict, inherit: list[str]) -> dict:
    """A draft as a Short script the checks can read."""
    s = {k: parent[k] for k in inherit if k in parent}
    s.update({"format": "short", "title": d.get("title", ""), "titles": d.get("titles") or [], "leadIn": 0, "endCard": 0,
              "sceneGap": 0.5, "scenes": [{"id": "short", "beats": d.get("beats") or []}]})
    if isinstance(doc.get("series"), dict):
        s["series"] = doc["series"]
    return s


def cmd_drafts_check(video: Path) -> int:
    import pacing
    import shortform  # the same five-part rules as `inkframe check`
    c = ctx(video)
    m = c.module("shorts")
    doc = kitlib.load_json(drafts_path(video, m))
    if not isinstance(doc, dict) or not isinstance(doc.get("drafts"), list):
        print(f"FAIL: no drafts file at {drafts_path(video, m)} (inkframe short-drafts {video.name} new)")
        return 1
    parent = kitlib.load_json(video / "script.json", {}) or {}
    sm = c.module("script")
    rules = kitlib.script_lint_rules(c)
    card = kitlib.card_rules(c.theme_dirs(), c.home)
    rows = []
    for d in doc["drafts"]:
        s = draft_script(doc, d, parent, m.get("inheritKeys") or [])
        wps = kitlib.wps_for(s, sm)
        pace = pacing.timing(s, c.module("core"))
        est = kitlib.estimate_seconds(s, wps, card, 0.0, pace)
        res, _ = shortform.short_results(s, kitlib.beat_times(s, wps, card, pace), est, sm.get("short") or {}, rules, None,
                                         c.path("videos"), m.get("dir") or "shorts")
        todo = any("TODO" in str(b.get("text", "")) for b in d.get("beats") or [])
        if todo:
            res.append(("parts", "FAIL", "the draft still has TODO lines"))
        for h in (kitlib.text_hits(s["title"], rules) + [h for _, _, b in kitlib.beats_of(s) for h in kitlib.text_hits(b.get("text", ""), rules)]):
            res.append(("words", "FAIL", f"banned: {h}"))
        words = sum(n_words(b.get("text", "")) for _, _, b in kitlib.beats_of(s))
        fails = [r for r in res if r[1] == "FAIL"]
        rows.append((len(fails), sum(1 for r in res if r[1] == "WARN"), d.get("id", "?"), words, est, res))
    rows.sort(key=lambda r: (r[0], r[1]))
    for nf, nw, did, words, est, res in rows:
        print(f"{did}: {'PASS' if not nf else 'FAIL'}  {words} words, ~{est:.0f} s, {nf} fail(s), {nw} warning(s)")
        for chk, status, msg in res:
            print(f"    {status} {chk}: {msg}")
    good = [r for r in rows if not r[0]]
    print(f"{len(good)} of {len(rows)} draft(s) pass" + (f"; pick with: inkframe short-drafts {video.name} pick <id> <slug>" if good else ""))
    return 0 if good else 1


def cmd_drafts_pick(video: Path, did: str, slug: str) -> int:
    m = ctx(video).module("shorts")
    path = drafts_path(video, m)
    doc = kitlib.load_json(path)
    if not isinstance(doc, dict):
        print(f"FAIL: no drafts file at {path}")
        return 1
    d = next((x for x in doc.get("drafts") or [] if x.get("id") == did), None)
    if d is None:
        print(f"FAIL: no draft '{did}' in {path.name} (ids: {', '.join(x.get('id', '?') for x in doc.get('drafts') or [])})")
        return 1
    if d.get("picked"):
        print(f"FAIL: draft '{did}' was already picked as {d['picked']}")
        return 1
    draft = dict(d)
    if isinstance(doc.get("series"), dict):
        draft["series"], draft["reference"] = doc["series"], doc.get("reference")
    code, dest = create_short(video, slug, draft=draft)
    if code == 0:
        d["picked"] = slug
        path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    return code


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
    series = script.get("series") if isinstance(script.get("series"), dict) else {}
    return {"hook": hook, "gag": gag, "drawings": drawings, "title": script.get("title") or where, "series": series.get("of")}, None


def drawings_similar(a: list[str], b: list[str], sim: dict, generic: set[str]) -> tuple[bool, str]:
    sa, sb = {x for x in a if x not in generic}, {x for x in b if x not in generic}
    if not sa or not sb:
        return False, ""
    inter = sa & sb
    jaccard = len(inter) / len(sa | sb)
    if (len(inter) >= sim.get("minShared", 2) and jaccard >= sim.get("jaccardWithShared", 0.4)) or jaccard >= sim.get("jaccard", 0.5):
        return True, f"shared drawings {sorted(inter)} (jaccard {jaccard:.2f})"
    return False, ""


def same_series(a: dict, b: dict) -> bool:
    """Two fingerprints of one series: one is the other's root, or both name the same root."""
    ra, rb = a.get("series") or a.get("label"), b.get("series") or b.get("label")
    return bool(ra and rb and ra == rb)


def too_similar(a: dict, b: dict, sim: dict, generic: set[str]) -> str | None:
    """Why two fingerprints are too similar (two of hook, gag, drawings match), or None."""
    hits = []
    if a["hook"] == b["hook"]:
        hits.append(f"same hook '{a['hook']}'")
    if a["gag"] == b["gag"]:
        hits.append(f"same gag '{a['gag']}'")
    draw_hit, why = drawings_similar(a["drawings"], b["drawings"], sim, generic)
    if draw_hit and not same_series(a, b):  # a series keeps its character and setting on purpose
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
            fp["label"] = label(d)
            prints[d.resolve()] = fp  # a missing fingerprint is reported only for the Shorts under test
    order = [d.resolve() for d in everyone]
    for d in targets:
        fp, err = read_fingerprint(kitlib.load_json(d / "script.json"), gag_types, label(d))
        if err:
            fails.append(err)
            continue
        fp["label"] = label(d)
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
    if not argv or argv[0] not in ("new", "unique", "fingerprint", "drafts"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    gate = "--gate" in argv
    part2, count = kitlib.opt(argv, "--part2"), kitlib.opt(argv, "--count")
    plain, skip = [], False
    for a in argv[1:]:  # the arguments without the flags and their values
        if skip:
            skip = False
        elif a in ("--part2", "--count"):
            skip = True
        elif not a.startswith("--"):
            plain.append(a)
    video, rest = kitlib.find_video(plain, ctx().path("videos"))
    if video is None:
        print("FAIL: no video folder with a script.json given (argument or VIDEO_DIR)")
        return 1 if gate else 2
    if argv[0] == "new":
        if not rest:
            print("usage: inkframe new-short <video> <slug> [--part2 <video>/<short-slug>]", file=sys.stderr)
            return 2
        return cmd_new(video, rest[0], part2)
    if argv[0] == "drafts":
        sub = rest[0] if rest else ""
        if sub == "new":
            try:
                n = int(count) if count is not None else None
            except ValueError:
                print(f"FAIL: --count {count} is not a number")
                return 2
            return cmd_drafts_new(video, n, part2)
        if sub == "check":
            return cmd_drafts_check(video)
        if sub == "pick" and len(rest) >= 3:
            return cmd_drafts_pick(video, rest[1], rest[2])
        print("usage: inkframe short-drafts <video> new [--count N] [--part2 <video>/<short-slug>] | check | pick <draft-id> <slug>",
              file=sys.stderr)
        return 2
    return cmd_unique(video) if argv[0] == "unique" else cmd_fingerprint(video)


if __name__ == "__main__":
    sys.exit(main())
