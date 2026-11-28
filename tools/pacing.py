"""The pacing rules every tool agrees on: the pauses of a video and the chapter card timing.

Pure and shared (like _ctx and kitlib): the voice step (tools/tts.py), the cards (tools/cards.py)
and the kit's runtime estimates (tools/kitlib.py, for the script and preview modules) all read the
same numbers from here, so an estimate and the real timeline never disagree on a rule. Nothing here
reads a config on its own: callers pass the core module settings (ctx().module("core")) and the
theme folders in.

timing(script, core)      the pauses of one video: script.json wins over the core settings, a Short
                          takes its defaults from core "short" (no lead-in, no end card).
card_rules(home, theme)   the chapter card timing: built-in defaults, then themes/default/chapter-card.json,
                          then the project theme's file, key by key.

Rhythm (docs/pacing.md): a beat may carry "pace" ("fast", "normal", "breath", "slow", "hold") and
"pause" (seconds of silence after it), and its text may carry inline marks ("[breath]", "[hold]",
"[pause]", "[pause 0.8]") that become silence inside the clip at that word boundary. The marks are
never spoken and never shown: strip_marks() removes them before the voice, the captions and every
word count. With core "rhythm.auto" on, the pause after a beat also grows on its own after a reveal
(a beat marked "reveal", "rehook" or "loop_close"), after a question, and before a payoff, and every
sentence end inside a beat gets at least "sentenceGap". All of it is opt-in: a script with no rhythm
fields, under the default settings, times exactly as before.

strip_marks(text)         (the clean text, [(after word n, seconds or mark kind)])
rhythm(script, core)      the rhythm settings of one video (core "rhythm", then script.json "rhythm")
gap_after(beats, i, ...)  the pause after beat i of a scene (not the last one)
inner_pauses(text, words, r)  [(after word index, seconds to insert)] for one beat's clip
"""
from __future__ import annotations

import json
import re
from pathlib import Path

# the core module's defaults (kit/core/module.json); used only when a caller passes no settings
CORE_TIMING = {"beatGap": 0.22, "sceneGap": 0.95, "leadIn": 0.4, "endCard": 4.5, "clipHead": 0.05, "clipTail": 0.16,
               "chapterCards": True, "short": {"sceneGap": 0.5, "leadIn": 0, "endCard": 0}}
CARD_DEFAULTS = {"minSeconds": 2.5, "secondsPerWord": 0.3, "baseSeconds": 1.2, "enterSeconds": 0.6,
                 "exitSeconds": 0.5, "holdIntoNarration": 0.45}


# the rhythm defaults (kit/core/module.json "rhythm"); "auto" off keeps the old fixed beat gap
RHYTHM_DEFAULTS = {"auto": False, "breath": 0.6, "hold": 1.4, "pause": 0.4, "reveal": 0.9, "question": 0.6,
                   "prePayoff": 0.5, "sentenceGap": 0.0, "slowSpeed": 0.92, "maxPause": 4.0}
PACES = ("fast", "normal", "breath", "slow", "hold")
REVEAL_KEYS = ("reveal", "rehook", "loop_close")
MARK_RX = re.compile(r"\[(breath|hold|pause)(?:[ =:]+(\d+(?:\.\d+)?)\s*s?)?\]", re.I)


def strip_marks(text: str) -> tuple[str, list[tuple[int, float | str]]]:
    """(text without the inline rhythm marks, [(n, value)]): a mark after the n-th word (n >= 1) is a
    silence there; value is seconds ("[pause 0.8]") or the mark kind ("breath", "hold", "pause"),
    sized by the rhythm settings. A mark before the first word counts as after nothing (n = 0) and is
    dropped by inner_pauses (the gap before a beat belongs to the beat before it)."""
    text = text or ""
    if "[" not in text:
        return text, []
    marks, out, n = [], [], 0
    pos = 0
    for m in MARK_RX.finditer(text):
        chunk = text[pos:m.start()]
        out.append(chunk)
        n += len(_words(chunk))
        marks.append((n, float(m.group(2)) if m.group(2) else m.group(1).lower()))
        pos = m.end()
    out.append(text[pos:])
    clean = re.sub(r"\s+([,.;:!?])", r"\1", re.sub(r"[ \t]{2,}", " ", "".join(out))).strip()
    return clean, marks


def _words(s: str) -> list[str]:
    """The tokens that are spoken words (the voice step's word timings skip bare punctuation)."""
    return [t for t in (s or "").split() if any(ch.isalnum() for ch in t)]


def rhythm(script: dict | None = None, core: dict | None = None) -> dict:
    """The rhythm settings: the defaults, the core module's "rhythm", then script.json "rhythm"."""
    out = dict(RHYTHM_DEFAULTS)
    for layer in ((core or {}).get("rhythm"), (script or {}).get("rhythm")):
        if isinstance(layer, dict):
            out.update({k: v for k, v in layer.items() if not str(k).startswith("_")})
    return out


def _secs(v, r: dict) -> float:
    return float(v) if isinstance(v, (int, float)) else float(r.get(str(v), r["pause"]))


def _beat(b) -> dict:
    return b if isinstance(b, dict) else {"text": str(b)}


def gap_after(beats: list, i: int, base: float, r: dict | None = None) -> float:
    """The pause after beat i of a scene, before beat i + 1 (seconds). `base` is the video's beatGap.
    A beat's own "pause" wins; else its "pace" (fast: the base, breath: + breath, hold: + hold, slow:
    + breath); else, with rhythm "auto", the base grows to at least the reveal, question or pre-payoff
    hold that applies. Never over rhythm maxPause."""
    r = r or RHYTHM_DEFAULTS
    b, nxt = _beat(beats[i]), _beat(beats[i + 1]) if i + 1 < len(beats) else {}
    cap = float(r["maxPause"])
    if isinstance(b.get("pause"), (int, float)) and not isinstance(b.get("pause"), bool):
        return max(0.0, min(cap, float(b["pause"])))
    pace = b.get("pace")
    if pace == "fast":
        return base
    if pace in ("breath", "slow"):
        return min(cap, base + float(r["breath"]))
    if pace == "hold":
        return min(cap, base + float(r["hold"]))
    if not r.get("auto"):
        return base
    want = base
    if any(b.get(k) for k in REVEAL_KEYS):
        want = max(want, float(r["reveal"]))
    if strip_marks(b.get("text", ""))[0].rstrip().rstrip('"\u201d').endswith("?"):
        want = max(want, float(r["question"]))
    if nxt.get("loop_close"):
        want = max(want, float(r["prePayoff"]))
    return min(cap, want)


def scene_gaps(beats: list, base: float, r: dict | None = None) -> list[float]:
    """The pause after every beat of a scene but the last (whose pause is the scene gap)."""
    return [gap_after(beats, i, base, r) for i in range(len(beats) - 1)]


def end_hold(beats: list, r: dict | None = None) -> float:
    """The least pause after a scene's last beat from its own "pause" or "pace" (0 when it has none):
    the scene gap or the chapter card pause is never shortened, only lengthened."""
    r = r or RHYTHM_DEFAULTS
    if not beats:
        return 0.0
    b = _beat(beats[-1])
    if "pause" not in b and b.get("pace") not in ("breath", "slow", "hold"):
        return 0.0
    return gap_after([b, {}], 0, 0.0, {**r, "auto": False})


def marked_seconds(text: str, r: dict | None = None) -> float:
    """The silence the inline marks of one beat add (for runtime estimates)."""
    r = r or RHYTHM_DEFAULTS
    return sum(min(float(r["maxPause"]), _secs(v, r)) for n, v in strip_marks(text)[1] if n > 0)


SENTENCE_END = re.compile(r"[.!?][\"\u201d')\]]*$")


def inner_pauses(text: str, words: list[dict], r: dict | None = None) -> list[tuple[int, float]]:
    """[(after word index k, seconds to insert between word k and k + 1)] for one beat's clip.
    `text` is the beat text WITH its marks; `words` are the clip's word timings ({"s", "e"}).
    A mark adds its seconds; with rhythm "auto" a sentence end whose natural gap is under
    sentenceGap is padded up to it. Nothing after the last word (that is the beat gap)."""
    r = r or RHYTHM_DEFAULTS
    clean, marks = strip_marks(text)
    n = len(words)
    add: dict[int, float] = {}
    for k, v in marks:
        if 0 < k < n:
            add[k - 1] = add.get(k - 1, 0.0) + min(float(r["maxPause"]), _secs(v, r))
    floor = float(r.get("sentenceGap") or 0) if r.get("auto") else 0.0
    toks = _words(clean)
    if floor > 0 and len(toks) == n:
        for k in range(n - 1):
            if SENTENCE_END.search(toks[k]) and k not in add:
                have = float(words[k + 1]["s"]) - float(words[k]["e"])
                if have < floor:
                    add[k] = round(floor - have, 3)
    return sorted((k, round(v, 3)) for k, v in add.items() if v > 0)


def timing(script: dict, core: dict | None = None) -> dict:
    """The pauses of this video (seconds): beatGap, sceneGap, leadIn, endCard, head, tail, chapterCards,
    and "rhythm" (the rhythm settings, see rhythm())."""
    core = {**CORE_TIMING, **(core or {})}
    short = script.get("format") == "short"
    base = {**core, **(core.get("short") or {})} if short else core
    return {
        "beatGap": float(script.get("beatGap", base["beatGap"])),
        "sceneGap": float(script.get("sceneGap", base["sceneGap"])),
        "leadIn": float(script.get("leadIn", base["leadIn"])),
        "endCard": float(script.get("endCard", base["endCard"])),
        "head": float(core["clipHead"]),
        "tail": float(core["clipTail"]),
        "chapterCards": bool(core["chapterCards"]) and not short,
        "rhythm": rhythm(script, core),
    }


def card_rules(home: Path | str | None, theme_dir: Path | str | list | tuple | None) -> dict:
    """The chapter card rules: the defaults, the default theme's chapter-card.json, then the project theme's.
    `theme_dir` may be the theme layers of a video (ctx().theme_dirs(), first match wins: project, base,
    default): each layer's file is laid over the one below it."""
    out = dict(CARD_DEFAULTS)
    dirs = [Path(home) / "themes" / "default"] if home else []
    layers = [theme_dir] if isinstance(theme_dir, (str, Path)) else list(reversed(theme_dir or []))
    for d in layers:
        if d and all(Path(d).resolve() != x.resolve() for x in dirs):
            dirs.append(Path(d))
    for d in dirs:
        f = d / "chapter-card.json"
        if f.exists():
            data = json.loads(f.read_text())
            if isinstance(data, dict):
                out.update({k: v for k, v in data.items() if not k.startswith("_")})
    return out


def chapter_card_seconds(title: str, r: dict | None = None) -> float:
    """How long a chapter card stays up: secondsPerWord per word plus baseSeconds, never under minSeconds."""
    r = r or CARD_DEFAULTS
    words = [w for w in (title or "").split() if w]
    return max(float(r["minSeconds"]), float(r["secondsPerWord"]) * len(words) + float(r["baseSeconds"]))


def scene_gap_before(title: str, floor: float, r: dict | None = None) -> float:
    """Silence before the next scene's first word, so its card can play. Never under `floor`."""
    r = r or CARD_DEFAULTS
    return max(float(floor), chapter_card_seconds(title, r) - float(r["holdIntoNarration"]))
