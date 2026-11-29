"""Static motion lints on shot source (gate motion.lint, stage design). No render.

  camera-intent   a Camera, ZoomIn or Pan without `purpose` and `landsOn`
  cut             a beat shorter than `cutMinS` (a quick cut) whose shot has no `// cut: <why>`
  camera-push     a push over `pushMax` (rarely up to `pushRareMax`), or more than one push in a shot
                  (chained punch-ins); a camera accent shorter than `accentMaxS` is fine
  stretched       a move, ease or camera whose length is the beat itself (`dur={d}`, `useT(0, d)`):
                  motion stretched across a whole sentence
  entrance        an entrance travel (Show `inS`, `inDur`) over `entranceMaxS`, or (`inS`) over
                  `entranceMaxShare` of its beat
  same-start      more than `sameStartMax` elements of a shot with the same literal start and no Stagger:
                  everything peaks together
  all-at-once     `allAtOnceMin` or more elements entering in the first `allAtOnceFrames` frames
  squash          a Squash or Jolt amount over `squashMax` (use the Flatten gag)
  text-motion     a motion declaration on Title, Tag or Note (text earns no credit)
  jitter          Float (a perpetual loop) in a shot: it earns no credit and reads as jitter
  same-build      the same Title plus Tag build in at least `sameBuildShare` of a scene's shots
  undeclared      no layer of the video declares motion
  character-walk  most or all LiveMascot appearances use enter="walkL" or walkR (a default walk-in)
  character-acting a walk, walk-in, or body key (x, y, arms, legs, jump) not timed to a spoken word
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    from motion.common import Report, beat_spans, components, ctx, declared_layers, load_json, scene_map, settings, shot_sources, strip_comments
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from motion.common import Report, beat_spans, components, ctx, declared_layers, load_json, scene_map, settings, shot_sources, strip_comments

CAM = re.compile(r"<(Camera|ZoomIn|Pan)\b((?:[^<>]|=>|\{[^{}]*\})*)>", re.S)
TAG = re.compile(r"<([A-Z][A-Za-z0-9]*)\b((?:[^<>]|=>|\{[^{}]*\}|\{\{[^{}]*\}\})*?)/?>", re.S)


def _num(attrs: str, name: str):
    m = re.search(rf"\b{name}=\{{\s*(-?[0-9.]+)\s*\}}", attrs)
    return float(m.group(1)) if m else None


def _z_of(attrs: str, key: str):
    m = re.search(rf"\b{key}=\{{\{{([^}}]*)\}}\}}", attrs)
    if not m:
        return None
    z = re.search(r"\bz\s*:\s*(-?[0-9.]+)", m.group(1))
    return float(z.group(1)) if z else None


def lint_block(name: str, block: str, s: dict, fps: int = 30) -> list[tuple[str, str]]:
    """(kind, message) for one component's source (comments are not code)."""
    block = strip_comments(block)
    out = []
    push_max, rare = float(s.get("pushMax", 0.065)), float(s.get("pushRareMax", 0.10))
    accent = float(s.get("accentMaxS", 0.2)) * fps
    pushes = 0
    for m in CAM.finditer(block):
        tag, attrs = m.group(1), m.group(2)
        if "purpose=" not in attrs or "landsOn=" not in attrs:
            out.append(("camera-intent", f"{name}: <{tag}> without purpose and landsOn: say why the camera moves and what it lands on"))
        if tag == "Pan":
            continue
        z0 = _z_of(attrs, "from") or 1.0
        z1 = _num(attrs, "z") if tag == "ZoomIn" else _z_of(attrs, "to")
        if tag == "ZoomIn" and z1 is None:
            z1 = 1.5
        dur = _num(attrs, "dur")
        if z1 is not None and z1 != z0:
            push = abs(z1 / z0 - 1)
            is_accent = dur is not None and dur < accent
            pushes += 0 if is_accent else 1
            if push > rare:
                out.append(("camera-push", f"{name}: <{tag}> pushes {push:.0%} (max {push_max:.1%}, rarely {rare:.0%})"))
            elif push > push_max:
                out.append(("camera-push", f"{name}: <{tag}> pushes {push:.0%}, over {push_max:.1%}: keep it rare"))
    if pushes > 1:
        out.append(("camera-push", f"{name}: {pushes} camera pushes in one shot: no chained punch-ins"))
    # stretched across the beat
    for m in re.finditer(r"\b(dur|outDur|inDur)=\{\s*d\b[^}]*\}|\b(useT|useEase)\(\s*[^,()]+,\s*d\b|\blerpAt\([^,()]+,[^,()]+,\s*d\b", block):
        out.append(("stretched", f"{name}: `{m.group(0)}`: a motion stretched over the whole beat; make it decisive and hold the result"))
    # entrances
    emax = float(s.get("entranceMaxS", 0.3))
    for m in re.finditer(r"<(Show|Lead)\b([^>]*)>", block):
        a = m.group(2)
        ins, ind = _num(a, "inS"), _num(a, "inDur")
        if ins is not None and ins > emax:
            out.append(("entrance", f"{name}: <{m.group(1)}> inS={ins:g}s travels longer than {emax}s"))
        if ind is not None and ind / fps > emax and "in=\"drop\"" not in a and "in='drop'" not in a:
            out.append(("entrance", f"{name}: <{m.group(1)}> inDur={ind:g} frames travels longer than {emax}s"))
    # same start, all at once
    starts: dict[float, int] = {}
    early = 0
    tags = [(t.group(1), t.group(2)) for t in TAG.finditer(block)]
    for tag, a in tags:
        if tag in ("Show", "Title", "Tag", "Note", "Lead", "Pop", "Slide"):
            at = _num(a, "at") if tag not in ("Pop", "Slide") else _num(a, "d")
            if at is None and tag in ("Show", "Title", "Tag", "Note"):
                at = 8.0  # enterExit.defaultAt
            if at is not None:
                starts[at] = starts.get(at, 0) + 1
                if at <= int(s.get("allAtOnceFrames", 10)):
                    early += 1
    if "<Stagger" not in block:
        same = int(s.get("sameStartMax", 2))
        for at, n in sorted(starts.items()):
            if n > same:
                out.append(("same-start", f"{name}: {n} elements start on frame {at:g}: stagger them (<Stagger>) so they do not peak together"))
        if early >= int(s.get("allAtOnceMin", 5)):
            out.append(("all-at-once", f"{name}: {early} elements enter in the first {int(s.get('allAtOnceFrames', 10))} frames: everything at once, then nothing"))
    for tag, a in tags:
        if tag in ("Squash", "Jolt"):
            amp = _num(a, "amp")
            if amp is not None and amp > float(s.get("squashMax", 0.18)):
                out.append(("squash", f"{name}: <{tag}> amp={amp:g} over {s.get('squashMax', 0.18)}: a bigger deformation is the Flatten gag"))
        if "motion=" in a:
            mid = re.search(r"\bid\s*:\s*['\"]([^'\"]*)['\"]", a)
            if mid and not re.match(r"^[A-Za-z0-9_-]+$", mid.group(1)):
                out.append(("layer-id", f"{name}: layer id '{mid.group(1)}' must be letters, digits, - or _ (it names a render folder)"))
        if tag in ("Title", "Tag", "Note") and "motion=" in a:
            out.append(("text-motion", f"{name}: <{tag}> declares motion: text earns no principal-motion credit"))
    if re.search(r"<Float\b", block):
        out.append(("jitter", f"{name}: <Float> is a perpetual loop: it earns no motion credit and reads as jitter"))
    return out


def entrance_share(block: str, beat_s: float, share: float) -> list[float]:
    """The literal entrance travels (Show / Lead `inS`) of a shot over `share` of its beat's length."""
    out = []
    for m in re.finditer(r"<(?:Show|Lead)\b([^>]*)>", block):
        ins = _num(m.group(1), "inS")
        if ins is not None and beat_s > 0 and ins > share * beat_s:
            out.append(ins)
    return out



LIVE = re.compile(r"<LiveMascot\b((?:[^<>]|=>|\{[^{}]*\}|\{\{[^{}]*\}\})*?)/?>", re.S)
ENTER = re.compile(r"\benter=\{?[\"'](walkL|walkR)[\"']\}?")
BODY_KEY = re.compile(r"\[\s*([^,\]]+?)\s*,\s*\{([^}]*)\}", re.S)
BODY_FIELD = re.compile(r"\b(walk|jump|x|y|arms|legs)\s*:")
WORD_SLOP_S = 0.45
WALK_SHARE = 0.8
WALK_MIN = 3


def word_starts_of(tl: dict | None) -> list[float]:
    """Absolute start times of spoken words in a timeline (field `s`)."""
    if not tl:
        return []
    return [float(w["s"]) for sc in tl.get("scenes") or [] for b in sc.get("beats") or []
            for w in b.get("words") or [] if isinstance(w, dict) and isinstance(w.get("s"), (int, float))]


def _near_word(t: float, words: list[float], slop: float = WORD_SLOP_S) -> bool:
    return any(abs(t - w) <= slop for w in words)


def _frame_expr_to_s(expr: str, fps: int, spans: dict | None, scene_id: str | None) -> float | None:
    """A key frame expression (`12`, `b(2, 10)`, `b(2)`) to seconds from the video start, when spans are known."""
    expr = expr.strip()
    if re.fullmatch(r"-?\d+(?:\.\d+)?", expr):
        if not spans or scene_id is None:
            return None
        first = spans.get((scene_id, 0))
        return (first[0] + float(expr) / fps) if first else None
    m = re.fullmatch(r"b\(\s*(\d+)\s*(?:,\s*(-?\d+)\s*)?\)", expr)
    if m and spans is not None and scene_id is not None:
        beat = int(m.group(1))
        off = int(m.group(2) or 0)
        span = spans.get((scene_id, beat))
        return (span[0] + off / fps) if span else None
    return None


def live_mascot_blocks(src: str) -> list[str]:
    """Attribute strings of every <LiveMascot> in source."""
    return [m.group(1) for m in LIVE.finditer(src)]


def character_acting_lints(src: str, fps: int = 30, spans: dict | None = None,
                           words: list[float] | None = None, scene_of: dict | None = None) -> list[tuple[str, str]]:
    """Warn when walk-ins are the default entrance, and when body acting is not on a spoken word."""
    out: list[tuple[str, str]] = []
    src_nc = strip_comments(src)
    blocks = live_mascot_blocks(src_nc)
    walk_n = sum(1 for a in blocks if ENTER.search(a))
    if len(blocks) >= WALK_MIN and walk_n / len(blocks) >= WALK_SHARE:
        out.append(("character-walk",
                    f"{walk_n} of {len(blocks)} LiveMascot appearances use enter=\"walkL\" or walkR: "
                    "start present (enter=\"none\") and walk in only when the story needs it, on a spoken word"))
    if not words:
        return out
    comps = components(src)
    for name, block in comps.items():
        block_nc = strip_comments(block)
        sid = (scene_of or {}).get(name)
        for attrs in live_mascot_blocks(block_nc):
            em = ENTER.search(attrs)
            if not em:
                continue
            t = None
            at = _num(attrs, "at")
            if at is not None:
                t = _frame_expr_to_s(str(int(at)), fps, spans, sid)
            if t is None:
                m = re.search(r"\bat=\{b\(\s*(\d+)\s*(?:,\s*(-?\d+)\s*)?\)\}", attrs)
                if m:
                    t = _frame_expr_to_s(f"b({m.group(1)}, {m.group(2) or 0})", fps, spans, sid)
            if t is not None and not _near_word(t, words):
                out.append(("character-acting",
                            f"{name}: enter=\"{em.group(1)}\" at {t:.2f}s is not on a spoken word "
                            f"(within {WORD_SLOP_S}s): time the walk to the line, or use enter=\"none\""))
        for km in BODY_KEY.finditer(block_nc):
            body = km.group(2)
            if not BODY_FIELD.search(body):
                continue
            start = km.start()
            prefix = block_nc[max(0, start - 200):start]
            if not re.search(r"\bkeys(?:[A-Za-z0-9_]*)?\s*(?::[^=]+)?=\s*\[", prefix) and "keys={" not in prefix[-80:]:
                if "MascotKey" not in prefix and "keys=" not in prefix and "keys:" not in prefix:
                    continue
            t = _frame_expr_to_s(km.group(1), fps, spans, sid)
            if t is not None and not _near_word(t, words):
                fields = ",".join(BODY_FIELD.findall(body))
                out.append(("character-acting",
                            f"{name}: body key [{km.group(1).strip()}] ({fields}) at {t:.2f}s is not on a spoken word "
                            f"(within {WORD_SLOP_S}s): time the gesture to the line"))
    return out


def check(src: str, s: dict, fps: int = 30, spans: dict | None = None, words: list[float] | None = None) -> Report:
    """`spans`: (scene, beat) -> (start, end) seconds, for the entrance share of each shot's beat.
    `words`: absolute start times of spoken words, for the character-acting lint."""
    rep = Report("motion.lint")
    comps = components(src)
    for name, block in comps.items():
        for kind, msg in lint_block(name, block, s, fps):
            rep.warn(f"[{kind}] {msg}")
    share_max = float(s.get("entranceMaxShare", 0.35))
    for sid, sc in scene_map(src).items():
        for i, n in enumerate(sc["shots"]):
            a, z = (spans or {}).get((sid, i), (0.0, 0.0))
            for ins in entrance_share(comps.get(n, ""), z - a, share_max):
                rep.warn(f"[entrance] {n}: inS={ins:g}s is over {share_max:.0%} of its {z - a:.1f}s beat")
            cut_min = float(s.get("cutMinS", 0.9))
            if (sid, i) in (spans or {}) and z - a < cut_min and "// cut:" not in comps.get(n, ""):
                rep.warn(f"[cut] {n}: a {z - a:.2f}s beat is a cut under {cut_min}s: state its purpose with `// cut: <why>` in the shot")
    share = float(s.get("sameBuildShare", 0.8))
    for sid, sc in scene_map(src).items():
        shots = [comps.get(n, "") for n in sc["shots"]]
        if len(shots) >= 3:
            built = sum(1 for b in shots if "<Title" in b and "<Tag" in b)
            if built / len(shots) >= share:
                rep.warn(f"[same-build] scene {sid}: {built} of {len(shots)} shots are the same Title plus Tag build")
    if not declared_layers(src) and "<Lead" not in src:
        rep.warn("[undeclared] no layer declares motion (motion={{id, role, reason}} or motion={Ident}): the principal-motion check credits nothing")
    scene_of = {}
    for sid, sc in scene_map(src).items():
        for n in sc.get("shots") or []:
            scene_of[n] = sid
        if sc.get("stage"):
            scene_of[sc["stage"]] = sid
    for kind, msg in character_acting_lints(src, fps, spans, words, scene_of):
        rep.warn(f"[{kind}] {msg}")
    if not rep.lines:
        rep.ok(f"{len(comps)} components, no motion lint")
    return rep


def main(argv: list[str]) -> int:
    c = ctx(argv[0] if argv and not argv[0].startswith("--") else None)
    if not c.video:
        raise SystemExit("usage: lint.py <video>")
    s = settings(c)
    script = load_json(c.video / "script.json") or {}
    tl = load_json(c.video / "timeline.json")
    spans = beat_spans(tl, script, float(s.get("wordsPerSecond", 2.6))) if script else {}
    words = word_starts_of(tl)
    return check(shot_sources(c.video), s, int((tl or {}).get("fps") or 30), spans, words).print()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
