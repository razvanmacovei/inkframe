"""Chapter title card timing: how long a card stays up, and the silence that makes room for it.

A chapter card ("part N" and the chapter title) must stay on screen long enough to read:
`secondsPerWord` per word plus `baseSeconds`, never under `minSeconds`. The pause before a new
chapter is long enough that most of the card plays over silence, then the card holds for
`holdIntoNarration` seconds while the next scene's narration starts.

The numbers live in the theme: themes/default/chapter-card.json, overridden key by key by
<project theme>/chapter-card.json. The composition reads the same file.
"""
from __future__ import annotations

import json
from pathlib import Path

import pacing
from _ctx import ctx

# the rules themselves live in tools/pacing.py, shared with the kit's runtime estimates
DEFAULTS = pacing.CARD_DEFAULTS
chapter_card_seconds = pacing.chapter_card_seconds
scene_gap_before = pacing.scene_gap_before


def rules(c=None) -> dict:
    """The chapter card rules of the current theme (the default theme, then the project's own file)."""
    c = c or ctx()
    return pacing.card_rules(c.home, c.theme_dirs())


def gap_before_scene(scene: dict, prev: dict | None) -> float:
    """Seconds of silence between the previous scene's last word and this scene's first."""
    if prev is None or not prev.get("beats"):
        return 0.0
    last = prev["beats"][-1]
    return float(scene["start"]) - (float(last["start"]) + float(last["dur"]))


def rendered_card(scene: dict, written: dict | None, r: dict | None = None) -> dict:
    """When the composition shows this scene's chapter card: {"start", "duration", "title"}.

    Uses the timing written into timeline.json by the voice step; a timeline without it gets the
    readable duration, ending `holdIntoNarration` seconds into the scene.
    """
    r = r or DEFAULTS
    title = scene["chapter"]
    if written is not None:
        return {"start": float(written["start"]), "duration": float(written["duration"]), "title": title}
    duration = chapter_card_seconds(title, r)
    return {"start": float(scene["start"]) - (duration - float(r["holdIntoNarration"])), "duration": duration, "title": title}


def card_intervals(timeline: dict, r: dict | None = None) -> list[tuple[float, float]]:
    """(start, end) of every chapter card of a long video, in seconds."""
    written = {c["sceneId"]: c for c in timeline.get("chapterCards") or []}
    out = []
    for sc in timeline["scenes"][1:]:
        got = rendered_card(sc, written.get(sc["id"]), r)
        out.append((got["start"], got["start"] + got["duration"]))
    return out
