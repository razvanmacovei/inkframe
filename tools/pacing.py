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
"""
from __future__ import annotations

import json
from pathlib import Path

# the core module's defaults (kit/core/module.json); used only when a caller passes no settings
CORE_TIMING = {"beatGap": 0.22, "sceneGap": 0.95, "leadIn": 0.4, "endCard": 4.5, "clipHead": 0.05, "clipTail": 0.16,
               "chapterCards": True, "short": {"sceneGap": 0.5, "leadIn": 0, "endCard": 0}}
CARD_DEFAULTS = {"minSeconds": 2.5, "secondsPerWord": 0.3, "baseSeconds": 1.2, "enterSeconds": 0.6,
                 "exitSeconds": 0.5, "holdIntoNarration": 0.45}


def timing(script: dict, core: dict | None = None) -> dict:
    """The pauses of this video (seconds): beatGap, sceneGap, leadIn, endCard, head, tail, chapterCards."""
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
