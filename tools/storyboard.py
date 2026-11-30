"""The storyboard check: is every beat's shot list well formed? (docs/storyboard.md)

Usage: inkframe storyboard [video] [--all-in <dir>] [--gate]

A beat (object form) may carry `storyboard`: {shot, camera, characters, action, props, background,
intent, emotion, transition, fx}, every key optional. A beat without one is never flagged.

  FAIL  malformed data, only where a storyboard is present: an unknown key, a wrong type, a value
        outside its list (with the allowed values and a "did you mean"), two characters with one id,
        a pose with two arm or two leg poses, an fx with an unknown effect or place or a non-number at
  WARN  a prop or a background the engine library does not draw and the video's shots or theme never
        name; storyboard.shot against shot.size, the camera against shot.move, a mascot planned in a
        shot marked `mascot: false`; `on` with a move that does not use it, a zoom-detail without `on`
        or on a subject found nowhere; a push-in right after a push; a dissolve on a Short's first beat;
        an empty storyboard
  PASS  the coverage: how many beats carry a storyboard

`--all-in <dir>` checks every script.json under a folder (examples, templates, fixtures). The gate
(`core.storyboard`, stage check, severity fail) blocks only on FAIL lines, so a video without any
storyboard passes. The lists are the same as src/storyboard.ts (tests/tools-core/test_storyboard.py).
"""
from __future__ import annotations

import difflib
import json
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _ctx import HOME, ctx  # noqa: E402

KEYS = ("shot", "camera", "characters", "action", "props", "background", "intent", "emotion", "transition", "fx")
SHOT_SIZES = ("establishing", "wide", "medium", "closeup", "insert")
SHOT_ALIASES = {"close-up": "closeup"}
CAMERA_MOVES = ("static", "push-in", "pull-out", "pan-left", "pan-right", "zoom-detail")
CAMERA_KEYS = ("move", "on", "purpose")
CHARACTER_KEYS = ("id", "pose", "expression", "position")
EXPRESSIONS = ("happy", "curious", "surprised", "sleepy", "asleep", "worried", "scared", "grin", "neutral", "dazed", "smug", "yawn")
ARM_POSES = ("down", "wave", "point", "up", "shrug", "hips", "think", "reach", "hold")
LEG_POSES = ("stand", "walk", "run", "sit")
POSITIONS = ("left", "center", "right", "offscreen")
EMOTIONS = ("calm", "pleased", "delighted", "curious", "surprised", "worried", "tired", "smug")
TRANSITIONS = ("cut", "dissolve")
# the PixelFX effects (src/motion/pixelfx.tsx) and where one plays (fxPlacement in src/storyboard.ts)
FX_EFFECTS = ("campfire", "fireflies", "rain", "snow", "cartoon-pow", "hit-spark", "poof", "confetti", "diamond-wipe", "iris")
FX_PLACES = ("left", "center", "right", "floor", "sky")
FX_KEYS = ("effect", "at", "place", "x", "y", "scale")
# the move of the beat's `shot` field (motion.fields) each camera value films with
SHOT_MOVE = {"static": "hold", "push-in": "push", "pull-out": "pull", "pan-left": "pan", "pan-right": "pan", "zoom-detail": "push"}
LONG_ZONES = ("safe", "title", "mascot", "diagram", "mascotR", "diagramL", "center")
SHORT_ZONES = ("safe", "content", "title", "subject", "diagram", "mascot", "captions")
SKIP_DIRS = {"node_modules", "build", ".inkframe", ".venv", "__pycache__", ".git"}


@dataclass
class Report:
    lines: list[tuple[str, str]] = field(default_factory=list)

    def add(self, level: str, msg: str):
        self.lines.append((level, msg))

    @property
    def failed(self) -> bool:
        return any(lv == "FAIL" for lv, _ in self.lines)

    def print(self) -> int:
        for lv, m in self.lines:
            print(f"{lv} {m}")
        return 1 if self.failed else 0


# ------------------------------------------------------------------ helpers
def suggest(value, allowed) -> str:
    """ '; did you mean "x"?' for the closest allowed value, or ''."""
    if not isinstance(value, str):
        return ""
    m = difflib.get_close_matches(value.lower(), [a.lower() for a in allowed], n=1, cutoff=0.6)
    if not m:
        return ""
    hit = next(a for a in allowed if a.lower() == m[0])
    return f'; did you mean "{hit}"?'


def show(v) -> str:
    return json.dumps(v, ensure_ascii=False) if not isinstance(v, str) else f'"{v}"'


def kind(v) -> str:
    return {dict: "an object", list: "a list", str: "a string", bool: "true/false", type(None): "null"}.get(type(v), "a number")


def norm(name: str) -> str:
    """A name compared loosely: "alarm clock", "alarm-clock" and "AlarmClock" are one."""
    return re.sub(r"[^a-z0-9]", "", name.lower())


def is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def text_ok(v) -> bool:
    return isinstance(v, str) and bool(v.strip())


def library_props(home: Path = HOME) -> list[str]:
    f = home / "src" / "draw" / "props.tsx"
    return sorted(set(re.findall(r"^export const ([A-Z]\w*)", f.read_text(), re.M))) if f.exists() else []


def library_backgrounds(home: Path = HOME) -> list[str]:
    f = home / "src" / "draw" / "backgrounds.tsx"
    m = re.search(r"export type BgName\s*=([^;]*);", f.read_text()) if f.exists() else None
    return re.findall(r"'([^']+)'", m.group(1)) if m else []


def source_names(dirs) -> set[str]:
    """Every identifier and quoted word of the .ts/.tsx files under some folders, compared loosely."""
    out: set[str] = set()
    for d in dirs:
        d = Path(d)
        if not d.is_dir():
            continue
        for f in d.rglob("*.ts*"):
            if any(p in SKIP_DIRS for p in f.parts):
                continue
            try:
                src = f.read_text(errors="ignore")
            except OSError:
                continue
            out.update(norm(w) for w in re.findall(r"[A-Za-z_][\w-]*", src))
    return out


@dataclass
class Known:
    props: list[str]
    backgrounds: list[str]
    source: set[str]  # names the video's shots and theme use


def known_for(video: Path | None, theme_dirs=(), home: Path = HOME) -> Known:
    dirs = [video / "shots"] if video else []
    return Known(library_props(home), library_backgrounds(home), source_names([*dirs, *theme_dirs]))


def where(file: str, sid, i) -> str:
    return f'{file}: scene "{sid}" beat {i}'


# ------------------------------------------------------------------ one storyboard
def check_storyboard(sb, beat: dict, at: str, short: bool = False, first: bool = False) -> list[tuple[str, str]]:
    """(level, message) for one beat's storyboard. `at` names the file, scene and beat."""
    out: list[tuple[str, str]] = []

    def fail(m):
        out.append(("FAIL", f"{at}: {m}"))

    def warn(m):
        out.append(("WARN", f"{at}: {m}"))

    def enum(fieldname, v, allowed):
        if not isinstance(v, str):
            fail(f"{fieldname} must be a string, got {kind(v)} {show(v)}; allowed: {', '.join(allowed)}")
        elif v not in allowed:
            fail(f"{fieldname} {show(v)} is not allowed; allowed: {', '.join(allowed)}{suggest(v, allowed)}")

    def free(fieldname, v):
        if not text_ok(v):
            fail(f"{fieldname} must be a non-empty string, got {kind(v)} {show(v)}")

    if not isinstance(sb, dict):
        fail(f"storyboard must be an object {{{', '.join(KEYS)}}} (every key optional), got {kind(sb)} {show(sb)}")
        return out
    for k in sb:
        if k not in KEYS and not str(k).startswith("_"):
            fail(f'storyboard has the unknown key "{k}"; allowed: {", ".join(KEYS)} (a key starting with "_" is a note){suggest(k, KEYS)}')
    if not any(k in KEYS for k in sb):
        warn("storyboard is empty")

    shot = sb.get("shot")
    if "shot" in sb:
        if isinstance(shot, str) and shot in SHOT_ALIASES:
            shot = SHOT_ALIASES[shot]
        enum("storyboard.shot", shot, SHOT_SIZES)
    bshot = beat.get("shot") if isinstance(beat.get("shot"), dict) else {}
    if isinstance(shot, str) and shot in SHOT_SIZES and bshot.get("size") in SHOT_SIZES and bshot["size"] != shot:
        warn(f'storyboard.shot "{shot}" disagrees with shot.size "{bshot["size"]}" (the storyboard plans one shot size; shot.size wins in the motion checks)')

    if "camera" in sb:
        cam = sb["camera"]
        move = None
        if isinstance(cam, str):
            move = cam
            enum("storyboard.camera", cam, CAMERA_MOVES)
        elif isinstance(cam, dict):
            for k in cam:
                if k not in CAMERA_KEYS:
                    fail(f'storyboard.camera has the unknown key "{k}"; allowed: {", ".join(CAMERA_KEYS)}{suggest(k, CAMERA_KEYS)}')
            if "move" not in cam:
                fail(f"storyboard.camera needs a move; allowed: {', '.join(CAMERA_MOVES)}")
            else:
                move = cam["move"]
                enum("storyboard.camera.move", move, CAMERA_MOVES)
            for k in ("on", "purpose"):
                if k in cam:
                    free(f"storyboard.camera.{k}", cam[k])
            if move in CAMERA_MOVES and move != "zoom-detail" and "on" in cam:
                warn(f'storyboard.camera.on is used only by zoom-detail; "{move}" ignores it')
        else:
            fail(f'storyboard.camera must be a move name or {{move, on?, purpose?}}, got {kind(cam)} {show(cam)}; allowed moves: {", ".join(CAMERA_MOVES)}')
        if move == "zoom-detail" and not (isinstance(cam, dict) and "on" in cam):
            warn("storyboard.camera zoom-detail without `on`: it pushes on the frame center")
        if move in SHOT_MOVE and bshot.get("move") and bshot["move"] != SHOT_MOVE[move] and bshot["move"] != "cut":
            warn(f'storyboard.camera "{move}" disagrees with shot.move "{bshot["move"]}" (it films as "{SHOT_MOVE[move]}")')

    if "characters" in sb:
        chars = sb["characters"]
        if not isinstance(chars, list):
            fail(f"storyboard.characters must be a list of {{id?, pose?, expression?, position?}}, got {kind(chars)} {show(chars)}")
            chars = []
        ids = []
        for j, c in enumerate(chars):
            p = f"storyboard.characters[{j}]"
            if not isinstance(c, dict):
                fail(f"{p} must be an object {{id?, pose?, expression?, position?}}, got {kind(c)} {show(c)}")
                continue
            for k in c:
                if k not in CHARACTER_KEYS:
                    fail(f'{p} has the unknown key "{k}"; allowed: {", ".join(CHARACTER_KEYS)}{suggest(k, CHARACTER_KEYS)}')
            if "id" in c:
                free(f"{p}.id", c["id"])
            cid = c.get("id") if text_ok(c.get("id")) else "mascot"
            if cid in ids:
                fail(f'{p}: two characters with the id "{cid}" (a character without id is "mascot")')
            ids.append(cid)
            if "expression" in c:
                enum(f"{p}.expression", c["expression"], EXPRESSIONS)
            if "position" in c:
                enum(f"{p}.position", c["position"], POSITIONS)
            if "pose" in c:
                poses = c["pose"] if isinstance(c["pose"], list) else [c["pose"]]
                allowed = ARM_POSES + LEG_POSES
                if isinstance(c["pose"], list) and not 1 <= len(poses) <= 2:
                    fail(f"{p}.pose as a list holds one arm pose and one leg pose, got {show(c['pose'])}")
                for q in poses:
                    enum(f"{p}.pose", q, allowed)
                arms = [q for q in poses if q in ARM_POSES]
                legs = [q for q in poses if q in LEG_POSES]
                if len(arms) > 1 or len(legs) > 1:
                    fail(f"{p}.pose {show(c['pose'])} names two {'arm' if len(arms) > 1 else 'leg'} poses; one arm pose ({', '.join(ARM_POSES)}) and one leg pose ({', '.join(LEG_POSES)}) at most")
        if bshot.get("mascot") is False and "mascot" in ids:
            warn("storyboard.characters plans the mascot in a shot marked shot.mascot false")

    for k in ("action", "intent", "background"):
        if k in sb:
            free(f"storyboard.{k}", sb[k])
    if "props" in sb:
        props = sb["props"]
        if not isinstance(props, list):
            fail(f"storyboard.props must be a list of prop names, got {kind(props)} {show(props)}")
        else:
            for j, q in enumerate(props):
                if not text_ok(q):
                    fail(f"storyboard.props[{j}] must be a non-empty string, got {kind(q)} {show(q)}")
    if "emotion" in sb:
        enum("storyboard.emotion", sb["emotion"], EMOTIONS)
    if "transition" in sb:
        enum("storyboard.transition", sb["transition"], TRANSITIONS)
        if sb["transition"] == "dissolve" and short and first:
            warn("storyboard.transition dissolve on a Short's first beat: the loop seam needs frame 0 whole, so it is drawn as a cut")
    if "fx" in sb:
        items = sb["fx"] if isinstance(sb["fx"], list) else [sb["fx"]]
        for j, e in enumerate(items):
            p = f"storyboard.fx[{j}]" if isinstance(sb["fx"], list) else "storyboard.fx"
            if isinstance(e, str):
                enum(p, e, FX_EFFECTS)
                continue
            if not isinstance(e, dict):
                fail(f"{p} must be an effect name or {{effect, at?, place?, x?, y?, scale?}}, got {kind(e)} {show(e)}; allowed effects: {', '.join(FX_EFFECTS)}")
                continue
            for k in e:
                if k not in FX_KEYS:
                    fail(f'{p} has the unknown key "{k}"; allowed: {", ".join(FX_KEYS)}{suggest(k, FX_KEYS)}')
            if "effect" not in e:
                fail(f"{p} needs an effect; allowed: {', '.join(FX_EFFECTS)}")
            else:
                enum(f"{p}.effect", e["effect"], FX_EFFECTS)
            if "at" in e and e["at"] != "end" and not (is_num(e["at"]) and e["at"] >= 0):
                fail(f'{p}.at must be seconds from the beat start (a number, 0 or more) or "end", got {kind(e["at"])} {show(e["at"])}')
            if "place" in e:
                enum(f"{p}.place", e["place"], FX_PLACES)
            for k in ("x", "y"):
                if k in e and not is_num(e[k]):
                    fail(f"{p}.{k} must be a number (frame pixels), got {kind(e[k])} {show(e[k])}")
            if ("x" in e) != ("y" in e):
                fail(f"{p} needs both x and y, or neither (then place decides)")
            if "scale" in e and not (is_num(e["scale"]) and e["scale"] > 0):
                fail(f"{p}.scale must be a number above 0, got {kind(e['scale'])} {show(e['scale'])}")
    return out


def camera_move(sb) -> str | None:
    if not isinstance(sb, dict):
        return None
    c = sb.get("camera")
    m = c if isinstance(c, str) else c.get("move") if isinstance(c, dict) else None
    return m if m in CAMERA_MOVES else None


# ------------------------------------------------------------------ one script
def check_script(script: dict, file: str, known: Known) -> tuple[Report, int, int]:
    """The report, the number of beats with a storyboard and the number of beats."""
    rep = Report()
    short = script.get("format") == "short"
    n = with_sb = 0
    unknown: dict[str, dict[str, list[str]]] = {"prop": {}, "background": {}}
    lib = {"prop": {norm(p) for p in known.props}, "background": {norm(b) for b in known.backgrounds}}
    zones = {norm(z) for z in (SHORT_ZONES if short else LONG_ZONES)}
    scenes = script.get("scenes") if isinstance(script.get("scenes"), list) else []
    for si, sc in enumerate(scenes):
        if not isinstance(sc, dict):
            continue
        sid = sc.get("id", f"#{si}")
        pushed = False
        beats = sc.get("beats") if isinstance(sc.get("beats"), list) else []
        for i, b in enumerate(beats):
            n += 1
            if not isinstance(b, dict) or "storyboard" not in b:
                continue
            with_sb += 1
            sb = b["storyboard"]
            at = where(file, sid, i)
            for lv, m in check_storyboard(sb, b, at, short=short, first=si == 0 and i == 0):
                rep.add(lv, m)
            if not isinstance(sb, dict):
                continue
            # names the engine does not draw and the video never names
            for k, names in (("prop", sb.get("props") if isinstance(sb.get("props"), list) else []), ("background", [sb.get("background")])):
                for q in names:
                    if text_ok(q) and norm(q) not in lib[k] and norm(q) not in known.source:
                        unknown[k].setdefault(q, []).append(f"{sid}[{i}]")
            cam = sb.get("camera")
            on = cam.get("on") if isinstance(cam, dict) else None
            if camera_move(sb) == "zoom-detail" and text_ok(on) and norm(on) not in zones and norm(on) not in known.source:
                rep.add("WARN", f'{at}: storyboard.camera.on "{on}" is not a layout zone ({", ".join(SHORT_ZONES if short else LONG_ZONES)}) '
                                f"and the shots never name it (SceneDef.subjects): the push lands on the frame center{suggest(on, SHORT_ZONES if short else LONG_ZONES)}")
            mv = camera_move(sb)
            if mv in ("push-in", "zoom-detail"):
                if pushed:
                    rep.add("WARN", f"{at}: storyboard.camera {mv} right after a push with no pull-out between: no chained punch-ins (the zoom stops at 1 + pushRareMax)")
                pushed = True
            elif mv in ("pull-out",):
                pushed = False
    for k, label in (("prop", "props"), ("background", "backgrounds")):
        lib_names = known.props if k == "prop" else known.backgrounds
        for q, locs in unknown[k].items():
            rep.add("WARN", f'{file}: storyboard {k} "{q}" ({", ".join(locs)}) is not in the engine library and the video\'s shots and theme '
                            f"never name it: fine if the video draws it, else check the name{suggest(q, lib_names)}")
    if not with_sb:
        rep.add("PASS", f"{file}: no beat carries a storyboard (optional, docs/storyboard.md)")
    else:
        rep.add("PASS", f"{file}: {with_sb} of {n} beats carry a storyboard ({round(100 * with_sb / max(1, n))}%)")
    return rep, with_sb, n


def display(path: Path) -> str:
    base = Path(os.environ.get("INKFRAME_CWD") or os.getcwd())
    try:
        return str(path.resolve().relative_to(base.resolve()))
    except ValueError:
        return str(path)


def check_file(script_file: Path, theme_dirs=(), home: Path = HOME) -> Report:
    file = display(script_file)
    try:
        script = json.loads(script_file.read_text())
    except (OSError, json.JSONDecodeError) as e:
        rep = Report()
        rep.add("FAIL", f"{file}: not valid JSON ({e})")
        return rep
    if not isinstance(script, dict):
        rep = Report()
        rep.add("FAIL", f"{file}: must be a JSON object")
        return rep
    return check_script(script, file, known_for(script_file.parent, theme_dirs, home))[0]


def scripts_under(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("script.json") if not any(part in SKIP_DIRS for part in p.relative_to(root).parts))


def project_theme_dirs(video: Path, home: Path = HOME) -> list[Path]:
    """The theme folders a video outside a resolved config may draw from: its project's theme, every engine theme."""
    dirs = [d for d in (home / "themes").iterdir() if d.is_dir()] if (home / "themes").is_dir() else []
    for p in [video, *video.parents]:
        cfg = p / "inkframe.config.json"
        if cfg.exists():
            try:
                t = json.loads(cfg.read_text()).get("theme")
            except (OSError, json.JSONDecodeError):
                t = None
            if isinstance(t, str):
                dirs.insert(0, (p / t).resolve())
            break
    return dirs


def check_all(root: Path, home: Path = HOME) -> Report:
    rep = Report()
    files = scripts_under(root)
    for f in files:
        rep.lines += check_file(f, project_theme_dirs(f.parent, home), home).lines
    if not files:
        rep.add("WARN", f"{display(root)}: no script.json under it")
    return rep


def main(argv: list[str]) -> int:
    args = [a for a in argv if a != "--gate"]
    if "--all-in" in args:
        i = args.index("--all-in")
        if i + 1 >= len(args):
            print("usage: inkframe storyboard --all-in <dir>", file=sys.stderr)
            return 2
        root = Path(args[i + 1])
        if not root.is_absolute():
            root = Path(os.environ.get("INKFRAME_CWD") or os.getcwd()) / root
        if not root.is_dir():
            print(f"storyboard: no folder {root}", file=sys.stderr)
            return 2
        return check_all(root.resolve()).print()
    pos = [a for a in args if not a.startswith("-")]
    c = ctx(Path(pos[0]).resolve() if pos else None)
    if not c.video:
        print("usage: inkframe storyboard <video> | --all-in <dir>", file=sys.stderr)
        return 2
    # the command and the gate (--gate) report the same lines and both exit 1 on a FAIL
    return check_file(c.video / "script.json", c.theme_dirs(), c.home).print()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
