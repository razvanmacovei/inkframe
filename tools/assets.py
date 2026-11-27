"""The asset library step: what a video needs drawn, reused from the library first.

Usage (or through the CLI: inkframe assets ...):
  python tools/assets.py <video>               check the video's asset manifest against the library
  python tools/assets.py --library [filter]    print the library: engine and theme components, mascot
                                               poses, backgrounds, and the reusable kits of other videos
  python tools/assets.py --gate                the assets-stage gate `assets.manifest` (video from VIDEO_DIR)

The manifest is the file named by the setting assets.manifest (default assets.md) in the video
folder, written BEFORE any shot is drawn: one table row per mascot pose, prop, background, character
or effect the script's visuals need:

  | Kind | Name | Source | Used in | Notes |

Kind is one of the setting assets.kinds. Source is `library` (an engine or theme export, a mascot
expression / arm / leg pose, or a background), `kit:<video>` (a component exported by the kit file
of another video, named by its folder or a prefix of it) or `new` (drawn for this video, ideally
reusable later). The check:
  - every `library` row names something that exists; every `kit:<video>` row names an export of
    that video's kit file
  - every `new` row is looked up in the library first: a same-named export is a WARN (reuse it)
  - once shots exist, every `new` row must be defined or used by this video's shots (FAIL: planned
    but never drawn)
  - sets (setting assets.sets): a `## Sets` table | Set | Scenes | Layers | Props | Notes | where
    every set is a full drawn place with enough depth layers and environment props, and every
    scene's "set" in script.json has a row
A Short without a manifest passes: it draws from its long video's kit and the library.
Never a third-party image, clip or screenshot: every asset is drawn in code.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

EXPORT = re.compile(r"^export (?:const|function) ([A-Z][A-Za-z0-9]*)", re.M)
POSE_TYPES = ("Expr", "Arms", "Legs")


def union_values(src: str, type_name: str) -> list[str]:
    m = re.search(rf"export type {type_name}\s*=\s*(.*?);", src, re.S)
    return re.findall(r"'([A-Za-z]+)'", m.group(1)) if m else []


def exports_of(path: Path) -> set[str]:
    return set(EXPORT.findall(path.read_text(errors="ignore"))) if path.is_file() else set()


def library(c) -> dict[str, set[str]]:
    """{"component": exports of the drawing library and the theme, "pose": {"Expr:happy", ...}, "background": names}."""
    draw = c.home / "src" / "draw"
    out = {"component": set(), "pose": set(), "background": set()}
    for f in sorted(draw.glob("*.tsx")) if draw.is_dir() else []:
        out["component"] |= exports_of(f)
    out["component"] |= exports_of(c.home / "src" / "slots.tsx")
    for d in c.theme_dirs():
        for name in ("index.tsx", "index.ts"):
            out["component"] |= exports_of(d / name)
    ch = (draw / "Character.tsx").read_text(errors="ignore") if (draw / "Character.tsx").is_file() else ""
    tok = (c.tokens() or {}).get("character") or {}
    for t, key in zip(POSE_TYPES, ("expressions", "arms", "legs")):
        out["pose"] |= {f"{t}:{v}" for v in (union_values(ch, t) or tok.get(key) or [])}
    bg = draw / "backgrounds.tsx"
    out["background"] = set(union_values(bg.read_text(errors="ignore"), "BgName")) if bg.is_file() else set()
    return out


def kits(c, kit_file: str) -> dict[str, set[str]]:
    """{video folder name: exports of its kit file} for every video that has one."""
    out = {}
    for v in kitlib.list_videos(c.path("videos")):
        ex = exports_of(v / kit_file)
        if ex:
            out[v.name] = ex
    return out


def kit_exports(ref: str, all_kits: dict[str, set[str]]) -> tuple[str | None, set[str]]:
    """(folder name, exports) of the kit a `kit:<ref>` source names: the folder itself or the first whose name starts with ref."""
    name = ref if ref in all_kits else next((n for n in sorted(all_kits) if n.startswith(ref)), None)
    return name, all_kits.get(name, set()) if name else set()


def rows_of(md: str, kinds: list[str]) -> list[list[str]]:
    rows = []
    for line in md.splitlines():
        cells = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(cells) >= 3 and cells[0].lower() in kinds:
            rows.append(cells)
    return rows


def pose_ok(name: str, poses: set[str]) -> bool:
    """'surprised / point / walk' or 'Expr:surprised': every part must be a known pose value."""
    parts = [p.strip() for p in re.split(r"[/,+]", name) if p.strip()]
    vals = {v.split(":", 1)[1] for v in poses}
    return bool(parts) and all((p.split(":", 1)[-1] in vals) for p in parts)


def check_rows(rows: list[list[str]], lib: dict, all_kits: dict, shots_src: str) -> tuple[list[str], list[str], dict]:
    """(fails, warns, counts) for the manifest rows."""
    fails, warns, counts = [], [], {"library": 0, "kit": 0, "new": 0}
    shot_exports = set(EXPORT.findall(shots_src))
    for kind, name, source, *_ in rows:
        kind, src, nm = kind.lower(), source.lower().strip(), name.strip("` ")
        if src == "library":
            counts["library"] += 1
            ok = (pose_ok(nm, lib["pose"]) if kind.endswith("pose") else nm in lib["background"] if kind == "background"
                  else nm in lib["component"])
            if not ok:
                fails.append(f"{kind} '{nm}' is marked library but does not exist in the engine or the theme (inkframe assets --library)")
        elif src.startswith("kit:"):
            counts["kit"] += 1
            ref = source.split(":", 1)[1].strip()
            folder, ex = kit_exports(ref, all_kits)
            if folder is None:
                fails.append(f"{kind} '{nm}' is marked kit:{ref} but no video folder '{ref}' has a kit file")
            elif nm not in ex:
                fails.append(f"{kind} '{nm}' is marked kit:{ref} but the kit of {folder} does not export it")
        elif src == "new":
            counts["new"] += 1
            if nm in lib["component"]:
                warns.append(f"{kind} '{nm}' is marked new but the library already exports {nm}: reuse it")
            if shots_src and nm not in shot_exports and nm not in shots_src:
                fails.append(f"{kind} '{nm}' is planned as new but no shot file defines or uses it")
        else:
            fails.append(f"{kind} '{nm}': source '{source}' is not library, kit:<video> or new")
    return fails, warns, counts


def sets_check(md: str, script: dict, st: dict) -> list[str]:
    """FAIL messages for the `## Sets` table: every set is a place with depth and props, and every scene's set has a row."""
    fails = []
    flat = {x.lower() for x in st.get("flatBackgrounds") or []}
    sec = md.split("## Sets", 1)
    if len(sec) < 2:
        return ["the manifest has no `## Sets` table (Set | Scenes | Layers | Props | Notes): plan the drawn places first"]
    sets, started = {}, False
    for line in sec[1].split("\n## ", 1)[0].splitlines():
        if not line.strip().startswith("|"):
            if started:
                break  # the Sets table ends at the first line that is not a table row
            continue
        started = True
        cells = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(cells) < 4 or not cells[0] or cells[0].lower() == "set" or set(cells[0]) <= set("-: "):
            continue
        name = cells[0].strip("` ")
        layers = [x for x in re.split(r"[,;+]", cells[2]) if x.strip()]
        props = [x for x in re.split(r"[,;+]", cells[3]) if x.strip()]
        sets[name.lower()] = name
        if name.lower() in flat:
            fails.append(f"set '{name}' is a flat background: a set is a place with depth, ground and props")
        if len(layers) < (st.get("minLayers") or 0):
            fails.append(f"set '{name}': {len(layers)} layer(s) ({cells[2] or 'none'}): need at least {st['minLayers']} "
                         "(for example sky, far hills, ground)")
        if len(props) < (st.get("minProps") or 0):
            fails.append(f"set '{name}': {len(props)} environment prop(s): need at least {st['minProps']} so the shot is a place, "
                         "not a character on an empty background")
    if not sets:
        fails.append("the `## Sets` table has no rows")
    for sc in (script or {}).get("scenes") or []:
        name = str(sc.get("set") or "").strip()
        if name and name.lower() not in sets:
            fails.append(f"scene {sc.get('id')}: set '{name}' has no row in the Sets table")
    return fails


def check(video: Path) -> int:
    c = ctx(video)
    m = c.module("assets")
    man = video / (m.get("manifest") or "assets.md")
    script = kitlib.load_json(video / "script.json", {}) or {}
    short = kitlib.is_short(script)
    if short and not man.is_file():
        return kitlib.emit([], [], f"{video.name}: a Short draws from its long video's kit and the library; no manifest needed")
    required = bool(m.get("required", True))
    if not man.is_file():
        msg = (f"no {man.name} manifest: list the mascot poses, props, backgrounds, characters and effects the visuals need, "
               "library first (kit/assets/README.md)")
        return kitlib.emit([msg] if required else [], [] if required else [msg], "assets")
    md = man.read_text()
    kinds = [k.lower() for k in (m.get("kinds") or [])]
    rows = rows_of(md, kinds)
    fails, warns = [], []
    if not rows:
        (fails if required else warns).append(f"{man.name} has no rows (Kind | Name | Source | Used in | Notes; kinds: {', '.join(kinds)})")
    shots = video / "shots"
    shots_src = "\n".join(p.read_text(errors="ignore") for p in sorted(shots.glob("*.tsx"))) if shots.is_dir() else ""
    all_kits = {k: v for k, v in kits(c, m.get("kitFile") or "shots/kit.tsx").items() if k != video.name}
    f, w, counts = check_rows(rows, library(c), all_kits, shots_src)
    fails += f
    warns += w
    st = m.get("sets") or {}
    if st.get("required") and not short:
        fails += sets_check(md, script, st)
    print(f"{video.name}: {len(rows)} row(s) (library {counts['library']}, kit {counts['kit']}, new {counts['new']})")
    return kitlib.emit(fails, warns, "asset manifest")


def print_library(flt: str | None) -> int:
    c = ctx()
    lib, f = library(c), (flt or "").lower()

    def show(title, items):
        items = sorted(i for i in items if f in i.lower())
        if items:
            print(f"{title} ({len(items)}):\n  " + " ".join(items))
    show("Components (the drawing library and the theme)", lib["component"])
    show("Mascot poses (Expr / Arms / Legs)", lib["pose"])
    show("Backgrounds", lib["background"])
    for name, names in kits(c, c.setting("assets", "kitFile") or "shots/kit.tsx").items():
        show(f"Kit of {name} (import or copy a component, never a whole scene)", names)
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in ("-h", "--help"):
        print(__doc__.strip())
        return 0
    if "--library" in argv:
        rest = [a for a in argv[argv.index("--library") + 1:] if not a.startswith("--")]
        return print_library(rest[0] if rest else None)
    video, _ = kitlib.find_video([a for a in argv if a != "--gate"], ctx().path("videos"))
    if video is None:
        if "--gate" in argv:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        print(__doc__.strip(), file=sys.stderr)
        return 2
    return check(video)


if __name__ == "__main__":
    sys.exit(main())
