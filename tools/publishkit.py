"""The publish kit helpers: chapters with the platform's rules, and the keyword title set.

Usage (or through the CLI: inkframe chapters <video>, inkframe titles <video>):
  python tools/publishkit.py chapters <video> [--from timeline|srt] [--out FILE]
      build the chapter list from the final timings and validate it. Source `timeline` (default): the
      scene starts of timeline.json. Source `srt`: the final transcript, captions.srt, matched against
      each scene's first narration line in script.json (use it when the timeline and the render may
      disagree). Then it compares the result with chapters.txt and with the chapters in the description
      of the upload kit. --out writes the list to FILE; without it the list is only printed.
  python tools/publishkit.py titles <video> [--check]
      the keyword title set. Without --check: draft scaffolds around the search phrase (patterns to
      finish by hand, never final titles). With --check: lint the Titles section of the upload kit.
  --gate on either: the publish-stage gates `publish.chapters` and `publish.titles` (video from VIDEO_DIR)
  python tools/publishkit.py chapters --sync --gate
      the gate `publish.chapters-sync` (before the publish stage): writes the chapters of timeline.json
      into the description block of the upload kit, replacing its timestamp lines (any voice, any
      timing: the kit never carries stale chapters)

Chapter rules (settings publish.chapters): the first chapter starts at 0:00, at least `min`
chapters, each at least `minSeconds` long, timestamps ascending, every chapter has a title.
Title rules (settings publish.titles): `min` to `max` options, each at most `maxChars`, carrying the
content words of the search phrase (requirePhrase), no em dash, no banned word, matching one of
`patterns` when any are set; the option marked RECOMMENDED front-loads the phrase inside its first
`phraseWindow` characters.
The search phrase is script.json "search_phrase", else the `phrase` of the topic scorecard that
script.json "topic" names (when the project keeps scorecards).
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

SMALL = {"a", "an", "and", "or", "of", "the", "to", "in", "on", "at", "for", "by", "but", "is", "it", "we", "do",
         "you", "your", "why", "what", "how", "when", "if", "does", "did", "can", "i", "my", "are", "so", "up", "out",
         "really", "actually", "get", "go", "goes", "this", "that", "every", "explained"}


# ----------------------------------------------------------------------------- chapters
def ts(t: float) -> str:
    h, m, s = int(t // 3600), int(t % 3600 // 60), int(t % 60)
    return f"{m}:{s:02d}" if h == 0 else f"{h}:{m:02d}:{s:02d}"


def srt_cues(text: str) -> list[tuple[float, float, str]]:
    cues = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = block.strip().splitlines()
        m = next((re.match(r"(\d+):(\d+):(\d+),(\d+)\s*-->\s*(\d+):(\d+):(\d+),(\d+)", l) for l in lines if "-->" in l), None)
        if not m:
            continue
        g = [int(x) for x in m.groups()]
        a = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000
        b = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000
        cues.append((a, b, " ".join(l for l in lines if "-->" not in l and not re.fullmatch(r"\d+", l.strip()))))
    return cues


def norm(s: str) -> list[str]:
    return re.sub(r"[^a-z0-9 ]+", "", s.lower()).split()


def chapters_from_timeline(timeline: dict) -> tuple[list[tuple[float, str]], float]:
    return ([(float(sc["start"]), sc.get("chapter", "")) for sc in timeline.get("scenes") or []],
            float(timeline.get("total") or timeline.get("audioDur") or 0))


def chapters_from_srt(script: dict, cues: list[tuple[float, float, str]]) -> tuple[list[tuple[float, str]], float]:
    """Each scene's first narration words located in the final transcript."""
    out, k = [], 0
    for sc in script.get("scenes") or []:
        words = norm(kitlib.as_beat(sc["beats"][0]).get("text", ""))[:5]
        hit = next((j for j in range(k, len(cues)) if norm(cues[j][2])[:len(words)] == words), None)
        if hit is None:
            raise SystemExit(f"FAIL: captions.srt: could not find the first words of scene '{sc.get('id')}' ({' '.join(words)})")
        out.append((cues[hit][0], sc.get("chapter", "")))
        k = hit + 1
    return out, (cues[-1][1] if cues else 0.0)


def validate(chs: list[tuple[float, str]], total: float, min_chapters: int = 3, min_seconds: float = 10.0) -> list[str]:
    fails = []
    if len(chs) < min_chapters:
        fails.append(f"{len(chs)} chapters: the platform needs at least {min_chapters}")
    for i, (t, title) in enumerate(chs):
        if not title.strip():
            fails.append(f"chapter {i + 1} has no title")
        if kitlib.EM in title:
            fails.append(f"chapter {i + 1} '{title}' has an em dash")
        end = chs[i + 1][0] if i + 1 < len(chs) else total
        if i + 1 < len(chs) and chs[i + 1][0] <= t:
            fails.append(f"chapter {i + 2} does not start after chapter {i + 1}")
        if end and end - t < min_seconds:
            fails.append(f"chapter {i + 1} '{title}' lasts {end - t:.1f} s: the platform needs at least {min_seconds:g} s")
    return fails


def lines_of(chs: list[tuple[float, str]]) -> list[str]:
    return [f"{ts(0 if i == 0 else t)} {title}" for i, (t, title) in enumerate(chs)]


def kit_chapter_lines(kit_md: str) -> list[str] | None:
    """The timestamp lines of the description block of the upload kit (None without such a block)."""
    sec = kitlib.md_section(kit_md, "Description")
    blocks = kitlib.fenced_blocks(sec) if sec else []
    if not blocks:
        return None
    return [l.strip() for l in blocks[0].splitlines() if re.match(r"^\d+:\d{2}(:\d{2})?\s+\S", l.strip())]


TS_LINE = re.compile(r"^\d+:\d{2}(:\d{2})?\s+\S")


def write_kit_chapters(kit_md: str, lines: list[str]) -> tuple[str, bool]:
    """The kit with the chapter lines of its Description block replaced by `lines` (the contiguous run
    of timestamp lines in the first fenced block). (text, changed). A kit without such a run is kept."""
    m = re.search(r"^## Description\s*$", kit_md, re.M)
    if not m:
        return kit_md, False
    open_ = re.search(r"^```[^\n]*\n", kit_md[m.end():], re.M)
    if not open_:
        return kit_md, False
    start = m.end() + open_.end()
    close = re.search(r"^```", kit_md[start:], re.M)
    if not close:
        return kit_md, False
    body = kit_md[start:start + close.start()].split("\n")
    idx = [i for i, l in enumerate(body) if TS_LINE.match(l.strip())]
    if not idx:
        return kit_md, False
    first, last = idx[0], idx[-1]
    new_body = body[:first] + lines + body[last + 1:]
    out = kit_md[:start] + "\n".join(new_body) + kit_md[start + close.start():]
    return out, out != kit_md


def chapter_report(video: Path, source: str, m: dict) -> tuple[list[str], list[str], list[str]]:
    """(lines, fails, warns) for the video's chapters."""
    script = kitlib.load_json(video / "script.json", {}) or {}
    if source == "srt":
        if not (video / "captions.srt").is_file():
            return [], [], ["no captions.srt yet: chapters are checked after the docs stage"]
        chs, total = chapters_from_srt(script, srt_cues((video / "captions.srt").read_text()))
    else:
        tl = kitlib.load_json(video / "timeline.json")
        if not isinstance(tl, dict):
            return [], [], ["no timeline.json yet: chapters are checked after the voice stage"]
        chs, total = chapters_from_timeline(tl)
    cm = m.get("chapters") or {}
    lines = lines_of(chs)
    fails = validate([(0.0 if i == 0 else t, ti) for i, (t, ti) in enumerate(chs)], total, int(cm.get("min") or 0), float(cm.get("minSeconds") or 0))
    warns = []
    cfile = video / "chapters.txt"
    if cfile.is_file():
        have = [l.strip() for l in cfile.read_text().splitlines() if l.strip()]
        if have != lines:
            fails.append("chapters.txt differs from the chapters of the final timings (run inkframe docs): "
                         + "; ".join(f"{a} | {b}" for a, b in zip(have, lines) if a != b)[:300])
    else:
        warns.append("chapters.txt not generated yet (inkframe docs)")
    kit = video / (m.get("kitFile") or "upload-kit.md")
    kl = kit_chapter_lines(kit.read_text()) if kit.is_file() else None
    if kl is None:
        warns.append("the upload kit has no Description block with chapters yet")
    elif kl != lines:
        fails.append("the chapters in the upload kit's description differ from the final chapters: paste the list unchanged")
    return lines, fails, warns


# ----------------------------------------------------------------------------- titles
def phrase_of(video: Path, c) -> str:
    script = kitlib.load_json(video / "script.json", {}) or {}
    if script.get("search_phrase"):
        return str(script["search_phrase"]).strip().lower()
    card = c.data(c.setting("topic", "dir", "topics"), f"{script.get('topic') or ''}.md")
    if not script.get("topic") or not card.is_file():
        return ""
    return kitlib.front_matter(card.read_text())[0].get("phrase", "").strip().lower()


def content_words(s: str) -> set:
    return {w for w in re.findall(r"[a-z0-9']+", s.lower()) if w not in SMALL and len(w) > 2}


def carries(word: str, title: str) -> bool:
    """The phrase word, or a simple inflection of it (dream -> dreams, dreaming), is in the title."""
    return any(t == word or (t.startswith(word) and len(t) - len(word) <= 3) for t in re.findall(r"[a-z0-9']+", title.lower()))


def title_case(s: str) -> str:
    small = {"a", "an", "and", "or", "of", "the", "to", "in", "on", "at", "for", "by", "but"}
    w = s.split()
    return " ".join(x if (i and x.lower() in small) else x[:1].upper() + x[1:] for i, x in enumerate(w))


def drafts(phrase: str) -> list[str]:
    """Scaffolds around the phrase; the parts in angle brackets are filled by hand from the script's strongest true fact."""
    p = title_case(phrase.rstrip("?"))
    return [f"{p}?", f"{p}? <the strangest true result, as a question>", f"{p}, and <the surprising second half>?",
            f"{p}? <what is really going on>", f"{p}? <the myth it breaks>"]


def lint_titles(titles: list[tuple[str, bool]], phrase: str, tm: dict, rules: dict) -> tuple[list[str], list[str]]:
    """(fails, warns) for the title options [(title, recommended)] of an upload kit."""
    fails, warns = [], []
    lo, hi = int(tm.get("min") or 0), int(tm.get("max") or 0)
    if (lo and len(titles) < lo) or (hi and len(titles) > hi):
        fails.append(f"{len(titles)} title options in the Titles section: write {lo} to {hi} (numbered `1. **Title**`)")
    need = content_words(phrase) if (phrase and tm.get("requirePhrase")) else set()
    patterns = [re.compile(p) for p in tm.get("patterns") or []]
    for i, (t, rec) in enumerate(titles, 1):
        label = f"title option {i}{' (RECOMMENDED)' if rec else ''} '{t}'"
        if tm.get("maxChars") and len(t) > tm["maxChars"]:
            fails.append(f"{label}: {len(t)} characters, at most {tm['maxChars']}")
        missing = sorted(w for w in need if not carries(w, t))
        if missing:
            fails.append(f"{label}: does not carry the search phrase '{phrase}' (missing {missing})")
        elif rec and need and tm.get("phraseWindow") and not all(carries(w, t[:tm["phraseWindow"]]) for w in need):
            warns.append(f"{label}: the search phrase words are not inside the first {tm['phraseWindow']} characters (front-load them)")
        if patterns and not any(p.search(t) for p in patterns):
            fails.append(f"{label}: does not match any of the title forms this channel uses ({', '.join(tm['patterns'])})")
        for h in kitlib.text_hits(t, rules):
            fails.append(f"{label}: {h}")
        if tm.get("titleCase"):
            low = [w for w in t.replace("?", "").split()[1:] if w.lower() not in SMALL and w[:1].islower()]
            if low:
                warns.append(f"{label}: not Title Case ({', '.join(low[:3])})")
    if titles and not any(rec for _, rec in titles):
        warns.append("no title option is marked RECOMMENDED")
    if tm.get("requirePhrase") and not phrase:
        warns.append('no search phrase (script.json "search_phrase", or the scorecard that "topic" names): the phrase is not checked')
    return fails, warns


def sync_kit(video: Path, m: dict) -> int:
    """--sync: write the chapters of the final timings (timeline.json) into the upload kit's description,
    so any voice gives the right chapters. The gate `publish.chapters-sync` (before the publish stage)."""
    tl = kitlib.load_json(video / "timeline.json")
    kit = video / (m.get("kitFile") or "upload-kit.md")
    if not isinstance(tl, dict):
        return kitlib.emit([], ["no timeline.json yet: the kit's chapters are written after the voice stage"], "chapters sync")
    if not kit.is_file():
        return kitlib.emit([], [], "no upload kit yet: nothing to write")
    chs, _ = chapters_from_timeline(tl)
    text, changed = write_kit_chapters(kit.read_text(), lines_of(chs))
    if changed:
        kit.write_text(text)
    return kitlib.emit([], [], f"the kit's chapters {'written' if changed else 'already match'} from timeline.json")


def cmd_chapters(video: Path, argv: list[str]) -> int:
    c = ctx(video)
    if "--sync" in argv:
        return sync_kit(video, c.module("publish"))
    lines, fails, warns = chapter_report(video, kitlib.opt(argv, "--from", "timeline"), c.module("publish"))
    if lines:
        print(f"chapters of {video.name}:")
        print("\n".join("  " + l for l in lines))
    out = kitlib.opt(argv, "--out")
    if out and lines:
        out = kitlib.in_project(c.project, out)
        out.write_text("\n".join(lines) + "\n")
        print(f"wrote {out}")
    return kitlib.emit(fails, warns, "chapters")


def cmd_titles(video: Path, argv: list[str]) -> int:
    c = ctx(video)
    m = c.module("publish")
    tm = m.get("titles") or {}
    phrase = phrase_of(video, c)
    if "--check" not in argv and "--gate" not in argv:
        if not phrase:
            print('FAIL: no search phrase (script.json "search_phrase", or the scorecard that "topic" names)')
            return 1
        print(f"Keyword title scaffolds for '{phrase}' (finish the bracketed part from the script's strongest true fact; each "
              f"final title carries the phrase, at most {tm.get('maxChars')} characters):")
        for d in drafts(phrase):
            print("  - " + d)
        return 0
    kit = video / (m.get("kitFile") or "upload-kit.md")
    if not kit.is_file():
        return kitlib.emit([f"{kit.name} not found"], [])
    titles = kitlib.kit_titles(kit.read_text())
    rules = kitlib.lint_rules(c.home, c.data(c.setting("script", "lintRules", "lint-rules.json")))
    fails, warns = lint_titles(titles, phrase, tm, rules)
    print(f"title options of {video.name} (phrase '{phrase}'):")
    print("\n".join(f"  {i}. {t} ({len(t)})" for i, (t, _) in enumerate(titles, 1)))
    return kitlib.emit(fails, warns, "titles")


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv or argv[0] not in ("chapters", "titles"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    video, rest = kitlib.find_video([a for i, a in enumerate(argv[1:]) if not (a.startswith("--") or argv[i] in ("--from", "--out"))],
                                    ctx().path("videos"))
    if video is None:
        print("FAIL: no video folder with a script.json given (argument or VIDEO_DIR)")
        return 1 if "--gate" in argv else 2
    if "--gate" in argv and kitlib.is_short(kitlib.load_json(video / "script.json", {}) or {}):
        return kitlib.emit([], [], "a Short has no chapters or title options")
    return cmd_chapters(video, argv) if argv[0] == "chapters" else cmd_titles(video, argv)


if __name__ == "__main__":
    sys.exit(main())
