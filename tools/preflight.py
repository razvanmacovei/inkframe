"""Checks a core tool makes before any work starts: is ffmpeg (and ffprobe) installed.

    from preflight import need_ffmpeg
    need_ffmpeg("inkframe voice")       # SystemExit with the install hint when either is missing

The TypeScript twin is cli/preflight.ts (used by inkframe render).
"""
from __future__ import annotations

import shutil

HINT = "brew install ffmpeg (macOS; on Linux the ffmpeg package of the distribution)"


def missing_ffmpeg(tools: tuple[str, ...] = ("ffmpeg", "ffprobe")) -> list[str]:
    return [t for t in tools if shutil.which(t) is None]


def need_ffmpeg(what: str, tools: tuple[str, ...] = ("ffmpeg", "ffprobe")) -> None:
    """Stop before anything is done when ffmpeg or ffprobe is not on PATH."""
    gone = missing_ffmpeg(tools)
    if gone:
        raise SystemExit(f"{what}: {' and '.join(gone)} not found on PATH, nothing was done. Install it: {HINT}")
