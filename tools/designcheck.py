"""Static design-system checks on a video's shots (no render needed): `inkframe design <video>`.

Reads  <video>/shots/*.tsx, script.json, timeline.json (if present) and the theme tokens.
Writes <video>/build/qa/design.txt (the per-scene motion report).

Checks (every one is enforced; thresholds come from the theme tokens and the qa module settings):
  palette   FAIL on a raw hex color outside the token palette. A video may extend the palette by a
            few colors (tokens "palette_ext_max"), each declared in shots/kit.tsx as
            `export const NAME = '#hex'; // palette: why`
  fonts     FAIL on a raw font name: fontFamily must be a font token
  motion    every shot needs at least one motion event (an element that enters, moves, builds or
            reacts, with its own delay); a beat of N seconds needs about ceil(N / staticMaxS) events:
            none = FAIL, too few = WARN. Components of the video's shots/kit.tsx count with the events
            they contain
  captions  WARN on a Word / Pill / Label placed under the caption line (long videos)
  continuity WARN when a prop jumps to another position between consecutive shots of a scene
            without a `// continuity:` note on the later shot (no teleporting props)
  contact   WARN when a character sits or holds (legs="sit", arms="hold") without `feet` / `hands`
            contact points and without a `// support:` note (characters touch what they use)
  zoom      WARN on a Camera zoom outside qa "zoomRange" (canvas edges would show)
  enter     FAIL when a top-level element of a shot is not an enter/exit element (qa "enterExitTags"
            plus the live mascot tags) or a transparent wrapper around them: anything else pops in at
            the beat start and is cut at its end. Elements that enter but never exit belong inside a
            Show. `// enter-ok: <why>` on the shot turns these into WARNs
  focus     FAIL on more than one Focus per shot (one focus on screen at a time)
  rig       WARN when a theme's Mascot draws a group at `translate(${x},${y}) scale(...)` beside its
            Character: it only gets the outer position and drifts against the bob and the breathing.
            Clothing goes in bodyOverlay / headOverlay (`inkframe rigcheck` renders and checks it)
  safe      FAIL when a top-level element or a Title / Tag / Note is anchored outside the safe area,
            WARN when its text probably reaches outside. The safe area is tokens layout.long.safe for
            a long video; for a Short the native portrait content zone (tokens short.zones.content:
            the platform-safe area above the caption band), or layout.short.safe when the theme keeps
            the cropped compat layout (short.backgrounds "cover")
Shots are read in either layout: `export const <id>: SceneDef = {` with a `// <beat> <what>` comment
before each shot, or a `SCENES` map whose shots name components (`const Name: Sh = ...`, or
`{bg, C: Name}`); a shots/index.tsx that only re-exports SCENES from another file is followed.
Components of the same file that are not shots count like kit components.
Exit code 1 when a hard check fails.
"""
from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pacing  # noqa: E402
from _ctx import ctx  # noqa: E402

HEX = re.compile(r"['\"](#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})['\"]")
FONT_RAW = re.compile(r"fontFamily=\s*['\"]")
# event-type motion primitives: each appearance is a visual change the viewer can see
EVENT_TAGS = ["Show", "Title", "Tag", "Note", "Focus", "Pop", "Slide", "Fade", "Move", "Shake", "Draw", "Word", "Pill", "Card", "Label", "Steps",
              "Walk", "Camera", "ZoomIn", "Pan", "Parallax", "Drop", "Squash", "Anticipate", "Jolt", "Reaction", "LoopSeam", "Bubble", "Check",
              "Exclaim", "Arrow"]
HOOK = re.compile(r"\b(useT|useYawn|useStep|useCount|useExprAt|useFrameT|interpolate|spring)\(")
SHOT_COMMENT = re.compile(r"^\s*//\s*(\d+)\b(.*)$")
SCENE_HEAD = re.compile(r"^export const (\w+): SceneDef = \{")
PLACED = re.compile(r"<([A-Z]\w*)\b([^>]*?)\bx=\{(-?\d+(?:\.\d+)?)\}[^>]*?\by=\{(-?\d+(?:\.\d+)?)\}")
TEXT_Y = re.compile(r"<(Word|Pill|Label)\b[^>]*?\by=\{(\d+)\}")
ZOOM = re.compile(r"<(Camera|ZoomIn)\b[^>]*?\bz(?:oom)?[=:]\s*\{?(\d+(?:\.\d+)?)")
STATIC_NAMES = {"Background", "Bg", "RRect", "RCircle", "RPoly", "RCurve", "RLine", "Face"}
MASCOT_HEAD = re.compile(r"^export const Mascot\b")
SIBLING_G = re.compile(r"<g\s+transform=\{`translate\(\$\{[^`]*\}\)\s*scale\(")


def split_scenes(tsx: str) -> list[dict]:
    """[{id, shots: [{index, comment, code}]}] from one part*.tsx / index.tsx file."""
    scenes, cur, shot = [], None, None
    for line in tsx.splitlines():
        m = SCENE_HEAD.match(line)
        if m:
            cur = {"id": m.group(1), "shots": []}
            scenes.append(cur)
            shot = None
            continue
        if cur is None:
            continue
        if line.rstrip() == "};":  # the SceneDef closes: helpers defined after it are not part of a shot
            cur, shot = None, None
            continue
        c = SHOT_COMMENT.match(line)
        if c and (shot is None or int(c.group(1)) == shot["index"] + 1):
            shot = {"index": int(c.group(1)), "comment": c.group(2).strip(), "code": ""}
            cur["shots"].append(shot)
            continue
        if shot is not None:
            shot["code"] += line + "\n"
    return scenes


COMPONENT = re.compile(r"^(?:export )?const ([A-Z]\w*)\b[^=\n]*=(.*?)(?=^(?:export |const |function |type |/\*\*|//)|\Z)", re.S | re.M)
SCENES_MAP = re.compile(r"^export const SCENES\b[^=]*=\s*\{", re.M)
REEXPORT = re.compile(r"^export \{\s*SCENES\s*\} from ['\"]([^'\"]+)['\"]", re.M)


def components(tsx: str) -> dict[str, str]:
    """Top-level components of a file (`const Name... = ...`): {name: source}."""
    return {m.group(1): m.group(2) for m in COMPONENT.finditer(tsx) if m.group(1) != "SCENES"}


def map_scenes(tsx: str) -> list[dict]:
    """[{id, shots: [{index, comment, code, name}]}] from a SCENES map of named shot components."""
    m = SCENES_MAP.search(tsx)
    if not m:
        return []
    j, d = m.end(), 1
    while j < len(tsx) and d:
        d += {"{": 1, "}": -1}.get(tsx[j], 0)
        j += 1
    body = tsx[m.end():j - 1]
    comps = components(tsx)
    scenes = []
    for sid, entry in _entries(body):
        shots_m = re.search(r"shots:\s*\[(.*?)\]", entry, re.S)
        if not shots_m:
            continue
        names = re.findall(r"(?:\bC:\s*([A-Z]\w*))|(?:^|[\[,\s])([A-Z]\w*)\s*(?=,|\]|$)", shots_m.group(1), re.M)
        shots = []
        for i, (a, b) in enumerate(names):
            name = a or b
            shots.append({"index": i, "comment": name, "code": comps.get(name, ""), "name": name})
        scenes.append({"id": sid, "shots": shots})
    return scenes


def _entries(body: str) -> list[tuple[str, str]]:
    """The `id: {...}` entries at the top level of an object literal body: [(id, inside of the braces)]."""
    out, i, depth = [], 0, 0
    key = re.compile(r"(['\"]?)([\w-]+)\1\s*:\s*\{")
    while i < len(body):
        c = body[i]
        if depth == 0:
            km = key.match(body, i)
            if km:
                j, d = km.end(), 1
                while j < len(body) and d:
                    d += {"{": 1, "}": -1}.get(body[j], 0)
                    j += 1
                out.append((km.group(2), body[km.end():j - 1]))
                i = j
                continue
        depth += {"{": 1, "}": -1}.get(c, 0)
        i += 1
    return out


def shot_source(path: Path) -> tuple[Path, str]:
    """The file that holds a video's shots: index.tsx, or the file it re-exports SCENES from."""
    src = path.read_text(errors="ignore")
    m = REEXPORT.search(src)
    if m:
        target = (path.parent / m.group(1)).resolve()
        for cand in (target.with_suffix(".tsx"), target / "index.tsx", target.with_suffix(".ts"), target / "index.ts"):
            if cand.exists():
                return cand, cand.read_text(errors="ignore")
    return path, src


def live_tags(mascot_tags: list[str]) -> list[str]:
    """The mascot tags that enter and exit on their own (the "Live" wrappers)."""
    return [t for t in mascot_tags if t.startswith("Live")]


def event_regex(mascot_tags: list[str]) -> re.Pattern:
    return re.compile(r"<(" + "|".join(map(re.escape, EVENT_TAGS + live_tags(mascot_tags))) + r")\b")


# ------------------------------------------------------------------ a tiny JSX reader
TRANSPARENT = {"Focus", "Dim", "Camera", "ZoomIn", "Pan", "Parallax", "Layer", "g", "Fit", "Move", "Shake", "Float", "Jolt", "Squash",
               "Anticipate", "React.Fragment", "Fragment"}
LEGACY_ENTER = {"Pop", "Slide", "Word", "Pill", "Card", "Label", "Steps", "Drop", "Walk", "Fade", "Draw", "Reaction"}
TAG_START = re.compile(r"<(/?)([A-Za-z][\w.]*)?(?=[\s/>])")


def read_tag(code: str, i: int) -> tuple[int, str, bool]:
    """From code[i] == '<' of an opening tag: (index after '>', attribute text, self-closing)."""
    j, depth, q = i + 1, 0, None
    while j < len(code):
        c = code[j]
        if q:
            if c == q and code[j - 1] != "\\":
                q = None
        elif c in "'\"`":
            q = c
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
        elif c == ">" and depth == 0:
            return j + 1, code[i:j], code[j - 1] == "/"
        j += 1
    return len(code), code[i:], True


def top_elements(code: str) -> list[tuple[str, str]]:
    """The elements a shot draws at its top level, looking through transparent wrappers: [(name, attrs)]."""
    out: list[tuple[str, str]] = []
    stack: list[tuple[str, bool]] = []  # (name, transparent)
    i = 0
    started = False
    while i < len(code):
        if code.startswith("<>", i):
            stack.append(("<>", True))
            started = True
            i += 2
            continue
        if code.startswith("</>", i):
            if stack:
                stack.pop()
            i += 3
            continue
        m = TAG_START.match(code, i) if code[i] == "<" else None
        if not m or not m.group(2):
            i += 1
            continue
        closing, name = m.group(1) == "/", m.group(2)
        if closing:
            k = code.find(">", i)
            while stack and stack[-1][0] != name:
                stack.pop()
            if stack:
                stack.pop()
            i = (k + 1) if k > 0 else len(code)
            continue
        end, attrs, selfc = read_tag(code, i)
        started = True
        visible = all(t for _, t in stack)  # every ancestor is transparent: this element is "top level"
        if visible and name not in TRANSPARENT:
            out.append((name, attrs))
        if not selfc:
            stack.append((name, name in TRANSPARENT))
        i = end
    return out


def num_attr(attrs: str, key: str) -> float | None:
    m = re.search(r"\b" + key + r"=\{(-?\d+(?:\.\d+)?)\}", attrs)
    return float(m.group(1)) if m else None


def kit_events(kit_src: str, event: re.Pattern) -> dict[str, int]:
    """Events inside each exported component of shots/kit.tsx (capped at 2 per use)."""
    out = {}
    for m in re.finditer(r"^export const ([A-Z]\w*)\b(.*?)(?=^export const |\Z)", kit_src, re.S | re.M):
        n = len(event.findall(m.group(2))) + len(HOOK.findall(m.group(2)))
        out[m.group(1)] = min(2, n)
    return out


def events_in(code: str, kit: dict[str, int], event: re.Pattern) -> int:
    n = len(event.findall(code)) + len(HOOK.findall(code))
    for name, k in kit.items():
        n += k * len(re.findall(r"<" + name + r"\b", code))
    if re.search(r"\b(walk|run)\b", code) and re.search(r"legs=['\"](walk|run)", code):
        n += 1
    return n


STAGE_SHOT = re.compile(r"^\s*beat:\s*(\d+)\s*,", re.M)
STAGE_MOVE = re.compile(r"kind:\s*['\"](?:pan|push|pull)['\"]")


def kit_hooks(kit_src: str) -> re.Pattern | None:
    """Lowercase helpers exported by shots/kit.tsx that animate (their body calls interpolate or spring),
    such as `lin`: a call to one of them in a shot is a timed change, like a call to interpolate."""
    names = [m.group(1) for m in re.finditer(r"^export const ([a-z]\w*)\s*=\s*(.*?)(?=^export |\Z)", kit_src, re.S | re.M)
             if re.search(r"\b(interpolate|spring)\(", m.group(2))]
    return re.compile(r"\b(" + "|".join(map(re.escape, names)) + r")\(") if names else None


def stage_shot_events(src: str, kit: dict[str, int], event: re.Pattern, hooks: re.Pattern | None) -> dict[tuple[str, int], int]:
    """Motion of film-style stage shots, per beat: {(SceneDef variable, beat): events}.

    A scene whose `stage` is a sequence of full-frame shots (inkframe/motion ShotSeq) puts the picture of a beat on
    the stage, and its `shots` entry may be only the labels, or nothing. A stage shot that declares the beat it cuts
    in on (`beat: N,` in its entry) is credited to that beat: the cut to a new composition is one event, plus what
    moves inside it (entrances, timed changes, the mascot when it is one of the event tags, a camera move)."""
    out: dict[tuple[str, int], int] = {}
    for m in re.finditer(r"^export const (\w+): SceneDef = \{(.*?)^\};", src, re.S | re.M):
        st = re.search(r"\bstage:\s*(\w+)", m.group(2))
        if not st:
            continue
        body = re.search(r"^const " + re.escape(st.group(1)) + r"\b(.*?)(?=^(?:export )?const |\Z)", src, re.S | re.M)
        if not body:
            continue
        code = body.group(1)
        marks = list(STAGE_SHOT.finditer(code))
        for i, mk in enumerate(marks):
            block = code[mk.end():marks[i + 1].start() if i + 1 < len(marks) else len(code)]
            n = 1 + events_in(block, kit, event) + len(STAGE_MOVE.findall(block))
            if hooks:
                n += len(hooks.findall(block))
            key = (m.group(1), int(mk.group(1)))
            out[key] = out.get(key, 0) + n
    return out


def mascot_sibling_groups(src: str) -> list[int]:
    """Lines of a theme's `export const Mascot` that draw a group placed at translate(${x},${y}) scale(...)
    next to its Character (or a base theme's Mascot): the drifting-clothing pattern."""
    lines = src.splitlines()
    out = []
    for i, line in enumerate(lines):
        if not MASCOT_HEAD.match(line):
            continue
        end = next((j for j in range(i + 1, len(lines)) if lines[j].startswith(("};", ");"))), len(lines) - 1)
        body = lines[i:end + 1]
        if not any(re.search(r"<(Character|BaseMascot|Mascot)\b", b) for b in body):
            continue
        out += [i + 1 + k for k, b in enumerate(body) if SIBLING_G.search(b)]
    return out


def safe_area(tok: dict, short: bool) -> list[float]:
    """The anchor safe area: layout.long.safe; for a Short the portrait content zone (short.zones.content),
    or layout.short.safe when short.backgrounds is "cover" (the compat crop layout)."""
    if not short:
        return tok["layout"]["long"]["safe"]
    sh = tok.get("short") or {}
    if sh.get("backgrounds") == "cover" or not (sh.get("zones") or {}).get("content"):
        return tok["layout"]["short"]["safe"]
    return sh["zones"]["content"]


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    video = Path(sys.argv[1]).resolve()
    c = ctx(video)
    TOK = c.tokens()
    QA = c.module("qa")
    PALETTE = {h.lower() for h in TOK["palette"].values()}
    ext_max = int(TOK.get("palette_ext_max", 3))
    zoom_lo, zoom_hi = QA.get("zoomRange") or [1.0, 2.2]
    mascot = c.mascot_tags()
    EVENT = event_regex(mascot)
    ENTER_EXIT = set(QA.get("enterExitTags") or ["Show", "Title", "Tag", "Note", "LoopSeam"]) | set(live_tags(mascot))
    SIT = re.compile(r"<(" + "|".join(map(re.escape, mascot + list(QA.get("characterTags") or ["Character"]))) + r")\b([^>]*)>")
    script = json.loads((video / "script.json").read_text())
    short = script.get("format") == "short"
    safe = safe_area(TOK, short)
    # before the voice step: beat lengths estimated at qa "estimateWordsPerSecond" plus the core beat gap
    wps = float(QA.get("estimateWordsPerSecond") or 2.67)
    pace = pacing.timing(script, c.module("core"))
    tl_path = video / "timeline.json"
    tl = json.loads(tl_path.read_text()) if tl_path.exists() else None
    durs = {}
    if tl:
        for sc in tl["scenes"]:
            for i, b in enumerate(sc["beats"]):
                durs[(sc["id"], i)] = b["dur"]
    else:
        for sc in script["scenes"]:
            for i, b in enumerate(sc["beats"]):
                t = b if isinstance(b, str) else b["text"]
                durs[(sc["id"], i)] = len(t.split()) / wps + pace["beatGap"]
    index = next((p for p in (video / "shots/index.ts", video / "shots/index.tsx") if p.exists()), None)
    var_to_id = {v: k for k, v in re.findall(r"\b(\w+): (\w+)\b", index.read_text())} if index else {}
    fails, warns, report = [], [], []
    kit_path = video / "shots" / "kit.tsx"
    kit_src = kit_path.read_text(errors="ignore") if kit_path.exists() else ""
    kit = kit_events(kit_src, EVENT)
    hooks = kit_hooks(kit_src)
    if short:
        for extra in (video.parent.parent / "shots" / "kit.tsx", video.parent / "kit.tsx"):
            if extra.exists():
                kit = {**kit_events(extra.read_text(errors="ignore"), EVENT), **kit}
    # physical props: the engine library plus this video's kit (labels, pop-ins and characters are not props)
    props_file = c.home / "src" / "draw" / "props.tsx"
    if not props_file.exists():
        raise SystemExit(f"design check: {props_file} is missing (the engine's prop library)")
    lib = set(re.findall(r"^export const ([A-Z]\w*)", props_file.read_text(), re.M))
    props = (lib | set(kit)) - STATIC_NAMES - {"Zzz", "Question", "Exclaim", "Check", "Arrow", "Puff", "Bubble", "People", "Bars"}
    allowed_ext = set()
    ext_decl = re.findall(r"^export const \w+\s*=\s*['\"](#[0-9a-fA-F]{6})['\"];?\s*//\s*palette:", kit_src, re.M)
    allowed_ext = {h.lower() for h in ext_decl}
    if len(allowed_ext) > ext_max:
        fails.append(f"kit.tsx declares {len(allowed_ext)} palette extensions, max {ext_max}")

    # the theme's Mascot: clothing in a group beside the Character drifts against the body (warn only)
    for d in c.theme_dirs():
        idx = Path(d) / "index.tsx"
        for ln in mascot_sibling_groups(idx.read_text(errors="ignore")) if idx.exists() else []:
            warns.append(f"theme {idx}:{ln}: the Mascot draws a group at translate(x,y) scale(s) beside its Character; it does not follow "
                         "the bob and the breathing. Pass it as bodyOverlay (body units) or headOverlay (head units), "
                         "or wrap a drawing that stays put on purpose in Static; check with `inkframe rigcheck`")

    files = sorted(p for p in (video / "shots").glob("*.tsx") if p.name != "thumbnails.tsx")
    total_events, total_secs, n_shots = 0, 0.0, 0
    for f in files:
        f, src = shot_source(f)
        code_lines = [l for l in src.splitlines() if not l.lstrip().startswith("//")]
        for ln, line in enumerate(src.splitlines(), 1):
            if line.lstrip().startswith("//") or line.lstrip().startswith("import "):
                continue
            for h in HEX.findall(line):
                hl = h.lower()
                if len(hl) == 4:
                    hl = "#" + "".join(c * 2 for c in hl[1:])
                if hl in PALETTE or hl in allowed_ext:
                    continue
                if f.name == "kit.tsx" and re.search(r"//\s*palette:", line):
                    continue
                fails.append(f"shots/{f.name}:{ln}: color {h} is not in the palette (theme tokens). Use C.<name>, or declare it in "
                             f"shots/kit.tsx as `export const NAME = '#hex'; // palette: why` (max {ext_max} per video)")
            if FONT_RAW.search(line):
                fails.append(f"shots/{f.name}:{ln}: raw font name; use fontFamily={{FONT_HAND}} or {{FONT_MARKER}}")
            m = ZOOM.search(line)
            if m and not zoom_lo <= float(m.group(2)) <= zoom_hi:
                warns.append(f"shots/{f.name}:{ln}: camera zoom {m.group(2)}: keep it between {zoom_lo:g} and {zoom_hi:g} so no canvas edge shows")
        if f.name == "kit.tsx":
            continue
        scenes = split_scenes(src)
        file_kit, file_ok = kit, ENTER_EXIT
        if not scenes:
            scenes = map_scenes(src)
            shot_names = {sh["name"] for sc in scenes for sh in sc["shots"]}
            local = {n: s for n, s in components(src).items() if n not in shot_names}
            # local helpers count like kit components; one whose own top elements all enter and exit is itself safe
            file_kit = {**kit, **{n: min(2, len(EVENT.findall(s)) + len(HOOK.findall(s))) for n, s in local.items()}}
            file_ok = ENTER_EXIT | {n for n, s in local.items() if (t := top_elements(s)) and all(e in ENTER_EXIT for e, _ in t)}
        staged = stage_shot_events(src, file_kit, EVENT, hooks)
        for sc in scenes:
            sid = var_to_id.get(sc["id"], sc["id"])
            prev_pos = {}
            sc_events, sc_secs = 0, 0.0
            for sh in sc["shots"]:
                d = durs.get((sid, sh["index"]), 4.0)
                need = max(1, math.ceil(d / TOK["motion"]["staticMaxS"]))
                ev = events_in(sh["code"], file_kit, EVENT) + staged.get((sc["id"], sh["index"]), 0)
                sc_events += ev
                sc_secs += d
                n_shots += 1
                label = f"{sid}[{sh['index']}] ({d:.1f}s)"
                if ev == 0:
                    fails.append(f"{label}: no motion event in the shot (nothing enters, moves, builds or reacts)")
                elif ev < need:
                    warns.append(f"{label}: {ev} motion event(s), want about {need} (a visual change every {TOK['motion']['staticMaxS']:g} s at most)")
                # enter and exit, focus, safe area
                soft = "enter-ok:" in sh["code"]
                tops = top_elements(sh["code"])
                for name, attrs in tops:
                    if name in file_ok:
                        continue
                    why = ("enters but never exits (cut at the beat end): wrap it in <Show>" if name in LEGACY_ENTER
                           else "has no enter or exit animation (a random pop-in, then a cut): wrap it in <Show> or move it to the scene stage")
                    (warns if soft else fails).append(f"{label}: <{name}> {why}")
                if len(re.findall(r"<Focus\b", sh["code"])) > 1:
                    fails.append(f"{label}: more than one <Focus> in the shot (one focus on screen at a time)")
                for name, attrs in tops + [(n, a) for n, a in re.findall(r"<(Title|Tag|Note)\b([^>]*)", sh["code"])]:
                    x, y = num_attr(attrs, "x"), num_attr(attrs, "y")
                    if x is not None and not safe[0] <= x <= safe[2] or y is not None and not safe[1] <= y <= safe[3]:
                        fails.append(f"{label}: <{name}> anchored at ({x}, {y}) outside the safe area {safe}")
                        continue
                    tm = re.search(r"\btext=['\"]([^'\"]+)['\"]", attrs)
                    if name in ("Title", "Tag") and tm and x is not None:
                        size = num_attr(attrs, "size") or (TOK["type"]["word"] if name == "Title" else TOK["type"]["pill"])
                        half = len(tm.group(1)) * size * (0.36 if name == "Title" else 0.42)
                        if x - half < safe[0] - 10 or x + half > safe[2] + 10:
                            warns.append(f"{label}: <{name} text={tm.group(1)!r}> at x={x:.0f} probably reaches outside the safe area")
                if not short:
                    for kind, y in TEXT_Y.findall(sh["code"]):
                        if int(y) > TOK["space"]["captionTop"]:
                            warns.append(f"{label}: {kind} at y={y} sits under the caption line ({TOK['space']['captionTop']})")
                pos = {}
                for name, attrs, x, y in PLACED.findall(sh["code"]):
                    if name not in props:
                        continue
                    pos.setdefault(name, (float(x), float(y)))
                if prev_pos and "continuity:" not in sh["code"]:
                    for name, p in pos.items():
                        q = prev_pos.get(name)
                        if q and (abs(p[0] - q[0]) > 40 or abs(p[1] - q[1]) > 40):
                            warns.append(f"{label}: {name} jumps from {q} to {p} between consecutive shots; move it on screen "
                                         "(Move, Walk, Anticipate) or add `// continuity: <why>`")
                prev_pos = pos
                for tag, attrs in SIT.findall(sh["code"]):
                    if (re.search(r"legs=['\"]sit['\"]", attrs) or re.search(r"arms=['\"]hold['\"]", attrs)) and not re.search(r"\b(feet|hands)=", attrs) \
                            and "support:" not in sh["code"] and "rider=" not in sh["code"]:
                        warns.append(f"{label}: {tag} sits or holds without feet/hands contact points; pass them (contact rule) "
                                     "or note `// support: <what it rests on>`")
            total_events += sc_events
            total_secs += sc_secs
            rate = sc_events / sc_secs * 60 if sc_secs else 0
            report.append(f"  {sid:<12} {len(sc['shots']):3d} shots {sc_secs:6.0f}s  {sc_events:3d} static events  {rate:5.1f}/min")
    n_beats = sum(len(sc["beats"]) for sc in script["scenes"])
    if n_beats and not n_shots:
        warns.append(f"no shot found for {n_beats} beats: the per-shot checks read scenes written as `export const <id>: SceneDef = {{` "
                     "with a comment `// <beat index> <what we see>` before each shot; only the file-wide checks ran")
    out = video / "build" / "qa"
    out.mkdir(parents=True, exist_ok=True)
    head = (f"design check: {n_shots} shots, {total_events} static motion events, "
            f"{total_events / total_secs * 60 if total_secs else 0:.1f}/min overall (inkframe qa measures the rendered rate)")
    print(head)
    for r in report:
        print(r)
    (out / "design.txt").write_text(head + "\n" + "\n".join(report) + "\n" + "\n".join("WARN: " + w for w in warns) + "\n"
                                    + "\n".join("FAIL: " + f for f in fails) + "\n")
    for w in warns:
        print("WARN:", w)
    for f in fails:
        print("FAIL:", f)
    print("\nRESULT:", "FAIL" if fails else ("PASS with warnings" if warns else "PASS"))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
