"""Pre-publish checks of the upload kit (no render needed), and the credits gate.

Usage (or through the CLI: inkframe kit <video>):
  python tools/meta.py kit <video> [--gate]       the upload kit lint (publish-stage gate `publish.kit`)
  python tools/meta.py credits <video> [--gate]   the credits gate (publish-stage gate `publish.credits`)

kit  the file named by publish.kitFile (default upload-kit.md):
       description  a `## Description` section with one fenced paste-as-is block: at most
                    hashtagsMax hashtags, no tag list (a Tags: / Keywords: line or a comma-separated
                    keyword list), no em dash
       hashtags     a `## Hashtags` section, if present, stays under the same cap
       tags         a `## Tags` section with one fenced block: under tagsMaxChars as the platform
                    counts them (a tag with a space costs two more), a WARN over tagsWarnCount tags
       pinned       a `## Pinned comment` section with text (pinnedComment), under the same rules
       audience     when publish.audience is set (for example the made-for-kids answer every upload
                    of the channel uses), the kit states it word for word
     Titles and chapters have their own checks (inkframe titles --check, inkframe chapters); the
     Shorts texts are checked by the shorts module.
credits  when <video>/credits.md (written by the sound step) has content, the description block of
     the upload kit must contain it whole, compared with whitespace collapsed. An empty credits.md
     means nothing needs credit. A missing credits.md next to a sound-manifest.json means the sound
     step did not finish: FAIL.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402


def description_of(kit_md: str) -> str | None:
    """The paste-as-is description: the first fenced block of the `## Description` section."""
    sec = kitlib.md_section(kit_md, "Description")
    blocks = kitlib.fenced_blocks(sec) if sec else []
    return blocks[0] if blocks else None


def count_tags(raw: str) -> tuple[int, int]:
    """(number of tags, characters as the platform counts them) of a comma-separated tag list."""
    tags = [t.strip() for t in raw.split(",") if t.strip()]
    return len(tags), sum(len(t) + (2 if " " in t else 0) for t in tags) + max(0, len(tags) - 1)


def lint_kit(kit_md: str, m: dict) -> tuple[list[str], list[str]]:
    """(fails, warns) for the text of an upload kit."""
    fails, warns = [], []
    cap = int(m.get("hashtagsMax") or 0)
    if kitlib.EM in kit_md:
        fails.append("the upload kit contains an em dash")
    desc = description_of(kit_md)
    if kitlib.md_section(kit_md, "Description") is None:
        fails.append("no `## Description` section")
    elif desc is None:
        fails.append("the Description section has no paste-as-is code block")
    else:
        kitlib.lint_description("description", desc, cap, fails)
    hs = kitlib.md_section(kit_md, "Hashtags")
    if hs is not None and len(kitlib.HASHTAG.findall(hs)) > cap:
        fails.append(f"the Hashtags section has {len(kitlib.HASHTAG.findall(hs))} hashtags (max {cap})")
    tg = kitlib.md_section(kit_md, "Tags")
    blocks = kitlib.fenced_blocks(tg) if tg else []
    if blocks and blocks[0].strip().lower() not in ("", "none"):
        n, chars = count_tags(blocks[0])
        if m.get("tagsMaxChars") and chars >= m["tagsMaxChars"]:
            fails.append(f"tags: {chars} characters as the platform counts them (limit {m['tagsMaxChars']}): cut tags")
        if m.get("tagsWarnCount") and n > m["tagsWarnCount"]:
            warns.append(f"tags: {n} tags; keep only a few (misspellings and close variants)")
    if m.get("pinnedComment"):
        pc = kitlib.md_section(kit_md, "Pinned comment")
        if pc is None or not pc.strip():
            warns.append("no `## Pinned comment` section: write the pinned comment (a question for the viewers, the playlist link)")
        elif len(kitlib.HASHTAG.findall(pc)) > cap:
            fails.append(f"the pinned comment has {len(kitlib.HASHTAG.findall(pc))} hashtags (max {cap})")
    aud = (m.get("audience") or "").strip()
    if aud and kitlib.norm_ws(aud).lower() not in kitlib.norm_ws(kit_md).lower():
        fails.append(f"the upload kit does not state the audience setting '{aud}' (every upload of this channel uses it)")
    return fails, warns


def credits_check(video: Path, kit_md: str | None, m: dict) -> tuple[list[str], list[str], str]:
    """(fails, warns, ok note) of the credits gate."""
    f = video / (m.get("creditsFile") or "credits.md")
    if not f.is_file():
        if (video / "sound-manifest.json").is_file():
            return [f"{f.name} is missing although sound-manifest.json exists: the sound step did not finish (inkframe sound)"], [], ""
        return [], [f"no {f.name}: the sound step has not run yet, nothing to check"], "no credits to check"
    block = kitlib.norm_ws(f.read_text())
    if not block:
        return [], [], "no asset of this video needs credit"
    desc = description_of(kit_md) if kit_md is not None else None
    if desc is None:
        return [f"{f.name} lists required credits but the upload kit has no Description block to carry them"], [], ""
    if block not in kitlib.norm_ws(desc):
        return [f"the description does not contain the credit block of {f.name}: paste it whole and unchanged "
                f"(it starts '{block[:60]}')"], [], ""
    return [], [], "the description carries the credit block"


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv or argv[0] not in ("kit", "credits"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    gate = "--gate" in argv
    video, _ = kitlib.find_video([a for a in argv[1:] if not a.startswith("--")], ctx().path("videos"))
    if video is None:
        print("FAIL: no video folder with a script.json given (argument or VIDEO_DIR)")
        return 1 if gate else 2
    c = ctx(video)
    m = c.module("publish")
    if kitlib.is_short(kitlib.load_json(video / "script.json", {}) or {}):
        return kitlib.emit([], [], "a Short has no upload kit of its own (its texts are checked by the shorts module)")
    kit = video / (m.get("kitFile") or "upload-kit.md")
    kit_md = kit.read_text() if kit.is_file() else None
    if argv[0] == "credits":
        fails, warns, note = credits_check(video, kit_md, m)
        return kitlib.emit(fails, warns, note)
    for r in m.get("reminders") or []:
        print("Reminder:", r)
    if kit_md is None:
        return kitlib.emit([f"{kit.name} not found"], [])
    fails, warns = lint_kit(kit_md, m)
    return kitlib.emit(fails, warns, "upload kit")


if __name__ == "__main__":
    sys.exit(main())
