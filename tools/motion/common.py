"""Shared pieces of the motion checks: settings, the report, timeline helpers, the shot parser.

Every threshold is a setting of the motion module (kit/motion/module.json, overridable per project and
per profile); kit/motion/README.md lists each one with its source.
"""
from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
from _ctx import ctx  # noqa: E402

MODULE = "motion"


def settings(c=None) -> dict:
    """All motion settings after project and profile overrides."""
    return (c or ctx()).module(MODULE)


@dataclass
class Report:
    """PASS / WARN / FAIL lines in the gate format (cli/README.md)."""
    name: str
    lines: list = field(default_factory=list)

    def ok(self, msg):
        self.lines.append(("PASS", msg))

    def warn(self, msg):
        self.lines.append(("WARN", msg))

    def fail(self, msg):
        self.lines.append(("FAIL", msg))

    @property
    def failed(self) -> bool:
        return any(k == "FAIL" for k, _ in self.lines)

    def print(self) -> int:
        if not self.lines:
            self.ok(f"{self.name}: nothing to check")
        for k, m in self.lines:
            print(f"{k} {self.name}: {m}")
        return 1 if self.failed else 0


# ------------------------------------------------------------------ script and timeline
def load_json(p: Path):
    return json.loads(p.read_text()) if p.exists() else None


def beats_of(script: dict) -> list[tuple[str, int, dict]]:
    """(scene id, beat index, beat as a dict) for every beat; a string beat becomes {"text": ...}."""
    out = []
    for sc in script.get("scenes") or []:
        for i, b in enumerate(sc.get("beats") or []):
            out.append((sc.get("id"), i, b if isinstance(b, dict) else {"text": b}))
    return out


def beat_spans(tl: dict | None, script: dict, words_per_s: float) -> dict[tuple[str, int], tuple[float, float]]:
    """(scene, beat) -> (start, end) in seconds. From the timeline when it exists (a beat ends where the
    next one starts), else estimated from the word count (before the voice stage)."""
    spans = {}
    if tl:
        for sc in tl["scenes"]:
            bs = sc["beats"]
            for i, b in enumerate(bs):
                end = bs[i + 1]["start"] if i + 1 < len(bs) else sc["end"]
                spans[(sc["id"], i)] = (b["start"], end)
        return spans
    t = 0.0
    for sid, i, b in beats_of(script):
        n = len(str(b.get("text", "")).split())
        d = max(1.0, n / max(0.1, words_per_s))
        spans[(sid, i)] = (t, t + d)
        t += d + 0.2
    return spans


def fr(s: float, fps: int) -> int:
    return int(round(s * fps))


def scene_seq_start(tl: dict, idx: int) -> int:
    """First video frame of a scene's Sequence (Video.tsx: scene 0 starts at frame 0)."""
    return 0 if idx == 0 else fr(tl["scenes"][idx]["start"], tl.get("fps", 30))


# ------------------------------------------------------------------ shot source
DECL = re.compile(r"^(?:export\s+)?const\s+([A-Z][A-Za-z0-9_]*)\b[^=]*=", re.M)
MOTION_INLINE = re.compile(r"motion=\{\{\s*([^}]*)\}\}")
MOTION_REF = re.compile(r"motion=\{([A-Za-z_][A-Za-z0-9_]*)\}")
# `const LEAD = { ... }` or `export const LEAD = { ... }`, including a type annotation.
CONST_OBJ = re.compile(
    r"(?:export\s+)?const\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?::[^=]+)?=\s*\{([^}]*)\}",
    re.S,
)
LEADTAG = re.compile(r"<Lead\b([^>]*)>", re.S)
MOTION = MOTION_INLINE  # backward compatible alias
ID = re.compile(r"^[A-Za-z0-9_-]+$")
KV = re.compile(r"(\w+)\s*:\s*(?:'([^']*)'|\"([^\"]*)\")")


FILE_MARK = "\n//@@inkframe-file@@\n"


def shot_sources(video: Path) -> str:
    """Every shot file of a video, joined with a file mark (components never run across files)."""
    return FILE_MARK.join(f.read_text(errors="ignore") for f in sorted((video / "shots").glob("*.ts*")))


def components(src: str) -> dict[str, str]:
    """Top-level `const Name ... =` blocks of the shot files, by name (a block runs to the next one,
    or to the end of its file)."""
    out = {}
    for part in src.split(FILE_MARK):
        ms = list(DECL.finditer(part))
        for k, m in enumerate(ms):
            end = ms[k + 1].start() if k + 1 < len(ms) else len(part)
            out[m.group(1)] = part[m.start():end]
    return out


def strip_comments(code: str) -> str:
    """Code without // line comments and /* */ or {/* */} block comments (for the pattern lints)."""
    code = re.sub(r"/\*.*?\*/", "", code, flags=re.S)
    return re.sub(r"(^|[^:])//[^\n]*", r"\1", code)


def scene_map(src: str) -> dict[str, dict]:
    """SCENES entries: scene id -> {"shots": [component names], "stage": name or None}."""
    m = re.search(r"SCENES[^=]*=\s*\{", src)
    if not m:
        return {}
    body = src[m.end():]
    out = {}
    for e in re.finditer(r"['\"]?([\w-]+)['\"]?\s*:\s*\{([^{}]*?shots\s*:\s*\[([^\]]*)\][^{}]*?)\}", body):
        sid, inner, shots = e.group(1), e.group(2), e.group(3)
        names = [n.strip().split(":")[-1].strip() for n in re.split(r",", shots) if n.strip()]
        names = [re.sub(r"[{}\s]", "", n) for n in names]
        st = re.search(r"stage\s*:\s*([A-Za-z0-9_]+)", inner)
        out[sid] = {"shots": names, "stage": st.group(1) if st else None}
    return out


def _kv(s: str) -> dict:
    return {k: a or b for k, a, b in KV.findall(s)}


def motion_consts(src: str) -> dict[str, dict]:
    """Top-level (or file-scope) `const Name = { id, role, reason }` objects in shot source."""
    out: dict[str, dict] = {}
    for m in CONST_OBJ.finditer(src):
        kv = _kv(m.group(2))
        if "id" in kv:
            out[m.group(1)] = kv
    return out


def motion_decls(block: str, consts: dict[str, dict] | None = None) -> list[dict]:
    """Motion declarations in a source block: inline `motion={{...}}` and `motion={Ident}` resolved via `consts`."""
    found = [_kv(m.group(1)) for m in MOTION_INLINE.finditer(block)]
    consts = consts or {}
    for m in MOTION_REF.finditer(block):
        ref = consts.get(m.group(1))
        if ref:
            found.append(ref)
    return found


@dataclass
class Layer:
    id: str
    role: str
    reason: str
    component: str | None
    scene: str | None
    beat: int | None  # None: a stage layer (the whole scene)


def declared_layers(src: str) -> list[Layer]:
    """Every layer that declares motion (`motion={{id, role, reason}}`, `motion={Ident}` for a
    const Ident = {id, role, reason} in the shot sources, or a <Lead id=...>), with the
    component, scene and beat it belongs to."""
    comps = components(src)
    scenes = scene_map(src)
    where: dict[str, tuple[str, int | None]] = {}
    for sid, sc in scenes.items():
        for i, n in enumerate(sc["shots"]):
            where.setdefault(n, (sid, i))
        if sc["stage"]:
            where.setdefault(sc["stage"], (sid, None))
    out, seen = [], set()
    consts = motion_consts(src)
    for name, block in comps.items():
        found = motion_decls(block, consts)
        for m in LEADTAG.finditer(block):
            attrs = dict(re.findall(r"(\w+)=['\"]([^'\"]*)['\"]", m.group(1)))
            if "id" in attrs:
                found.append({"id": attrs["id"], "role": attrs.get("role", "information"), "reason": attrs.get("reason", "lead " + attrs["id"])})
        for d in found:
            if "id" not in d or d["id"] in seen or not ID.match(d["id"]):
                continue
            seen.add(d["id"])
            sid, beat = where.get(name, (None, None))
            out.append(Layer(d["id"], d.get("role", ""), d.get("reason", ""), name, sid, beat))
    return out
