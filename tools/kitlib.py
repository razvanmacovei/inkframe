"""Shared pure helpers of the kit tools (tools/topics.py, scriptcheck.py, publishkit.py, ...).

A kit tool never imports another module's tool: what two modules both need lives here. Nothing in
this file reads a module's settings on its own; callers pass the values in, so every helper stays
testable without a project.

Sections: gate output, finding the video, script.json helpers, the runtime estimate, markdown
helpers, videos and Shorts on disk, the status file (approval stamps), banned-word lint, and the
description rules shared by the upload kit and the Shorts metadata.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
from pathlib import Path

import pacing

EM = chr(8212)


# ----------------------------------------------------------------------------- gate output
def emit(fails: list[str], warns: list[str], ok: str = "") -> int:
    """Print the result the way the CLI reads a gate: lines starting with WARN, FAIL or PASS.
    Returns the exit code (1 when anything failed)."""
    for w in warns:
        print("WARN:", w)
    for f in fails:
        print("FAIL:", f)
    if not fails:
        print("PASS" + (" with warnings" if warns else "") + (f": {ok}" if ok else ""))
    return 1 if fails else 0


def dry_run() -> bool:
    """True when the CLI marked this run as a dry run (nothing is spent, so spend gates pass)."""
    return os.environ.get("INKFRAME_DRY_RUN", "") not in ("", "0")


# ----------------------------------------------------------------------------- finding the video
def is_video_dir(p: Path) -> bool:
    return p.is_dir() and (p / "script.json").is_file()


def find_video(argv: list[str], videos_root: Path | None = None) -> tuple[Path | None, list[str]]:
    """(video folder, the other args). The video is the first arg that names a folder with a
    script.json (as given, under `videos_root`, or relative to the project); without one, VIDEO_DIR. Works whether the CLI
    passes the video along or only sets the environment."""
    rest, video = [], None
    for a in argv:
        if video is None and not a.startswith("-"):
            proj = os.environ.get("INKFRAME_PROJECT")  # tools run from the engine folder, the user typed in the project
            cands = [Path(a)] + ([videos_root / a] if videos_root else []) + ([Path(proj) / a] if proj else [])
            hit = next((c for c in cands if is_video_dir(c)), None)
            if hit is not None:
                video = hit.resolve()
                continue
        rest.append(a)
    if video is None and os.environ.get("VIDEO_DIR"):
        env = Path(os.environ["VIDEO_DIR"])
        if env.is_dir():
            video = env.resolve()
    return video, rest


def opt(argv: list[str], name: str, default=None):
    """The value after `name` in argv, or default."""
    return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else default


def load_json(path: Path, default=None):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, json.JSONDecodeError):
        return default


# ----------------------------------------------------------------------------- script.json
def as_beat(b) -> dict:
    return {"text": b} if isinstance(b, str) else b


def beats_of(script: dict) -> list[tuple[str, int, dict]]:
    """[(scene_id, index, beat)] with string beats normalized to {"text": ...}."""
    out = []
    for sc in script.get("scenes") or []:
        for i, b in enumerate(sc.get("beats") or []):
            out.append((sc.get("id", ""), i, as_beat(b)))
    return out


def ids(v) -> list[str]:
    """A loop mark is one id or a list of ids."""
    if not v:
        return []
    return [v] if isinstance(v, str) else list(v)


def n_words(text: str) -> int:
    """Spoken words of a beat text (rhythm marks such as "[breath]" are not words)."""
    return len(pacing.strip_marks(text or "")[0].split())


def is_short(script: dict) -> bool:
    return (script or {}).get("format") == "short"


def narration_hash(script: dict, beats: int | None = None) -> str:
    """12 hex chars over the title and every beat's text in order (what the voice would say).
    With `beats`, only the first N beats (the opening a preview covers)."""
    lines = [script.get("title", "")]
    texts = [b.get("text", "") for _, _, b in beats_of(script)]
    lines += texts if beats is None else texts[:beats]
    return hashlib.sha256("\n".join(lines).encode()).hexdigest()[:12]


# ----------------------------------------------------------------------------- runtime estimate
# the pacing rules are shared with the voice step (tools/pacing.py): an estimate here and the real
# timeline use the same pauses and the same chapter card rule
DEFAULT_CARD = pacing.CARD_DEFAULTS


def card_rules(theme_dir: Path | list | None, home: Path | None) -> dict:
    """The chapter card timing: the defaults, the default theme's chapter-card.json, then the theme's."""
    return pacing.card_rules(home, theme_dir)


def scene_gap_before(title: str, rules: dict, floor: float = pacing.CORE_TIMING["sceneGap"]) -> float:
    """Silence before a scene's first word, long enough for its chapter card to be read."""
    return pacing.scene_gap_before(title, floor, rules)


def _gap_after_scene(script: dict, k: int, t: dict, rules: dict) -> float:
    """The pause after scene k: before a chapter card it is sized for the card (as the voice step does),
    never under the last beat's own pause or pace."""
    scenes = script.get("scenes") or []
    hold = pacing.end_hold([as_beat(b) for b in scenes[k].get("beats") or []], _rhythm(t))
    if k + 1 < len(scenes) and t["chapterCards"]:
        return max(hold, pacing.scene_gap_before(scenes[k + 1].get("chapter", ""), t["sceneGap"], rules))
    return max(hold, t["sceneGap"])


def _rhythm(t: dict) -> dict:
    return t.get("rhythm") or pacing.RHYTHM_DEFAULTS


def _spoken_seconds(b: dict, wps: float, t: dict) -> float:
    """A beat's estimated length: its words at `wps` plus the silence its rhythm marks add."""
    return n_words(b.get("text", "")) / wps + pacing.marked_seconds(b.get("text", ""), _rhythm(t))


def beat_times(script: dict, wps: float, rules: dict | None = None, timing: dict | None = None) -> list[tuple[str, int, dict, float]]:
    """[(scene_id, index, beat, estimated start in s)] from word counts, beat gaps and scene gaps.
    `timing` is pacing.timing(script, <core settings>); without it the built-in core defaults apply.
    Long videos pause for a chapter card between scenes; Shorts use their own sceneGap."""
    rules = rules or DEFAULT_CARD
    t = timing or pacing.timing(script)
    out, now = [], t["leadIn"]
    for k, sc in enumerate(script.get("scenes") or []):
        beats = [as_beat(b) for b in sc.get("beats") or []]
        gaps = pacing.scene_gaps(beats, t["beatGap"], _rhythm(t))
        for i, b in enumerate(beats):
            out.append((sc.get("id", ""), i, b, now))
            # as the voice step: the beat's pause between beats, the scene gap (or the card pause) after the last
            now += _spoken_seconds(b, wps, t) + (gaps[i] if i < len(beats) - 1 else _gap_after_scene(script, k, t, rules))
    return out


def estimate_seconds(script: dict, wps: float, rules: dict | None = None, end_card: float | None = None, timing: dict | None = None) -> float:
    """Estimated runtime: words at `wps`, beat gaps inside scenes, scene gaps, lead-in and end card.
    The end card is script.json "endCard", else `end_card` (a long video), else the core setting."""
    rules = rules or DEFAULT_CARD
    t = timing or pacing.timing(script)
    beats = beats_of(script)
    scenes = script.get("scenes") or []
    spoken = sum(_spoken_seconds(b, wps, t) for _, _, b in beats)
    beat_gaps = sum(sum(pacing.scene_gaps([as_beat(b) for b in sc.get("beats") or []], t["beatGap"], _rhythm(t))) for sc in scenes)
    scene_gaps = sum(_gap_after_scene(script, k, t, rules) for k in range(len(scenes)))
    end = t["endCard"]
    if "endCard" not in script and end_card and not is_short(script):
        end = float(end_card)
    return spoken + beat_gaps + scene_gaps + t["leadIn"] + end


def mmss(t: float) -> str:
    return f"{int(t // 60)}:{int(t % 60):02d}"


# ----------------------------------------------------------------------------- markdown
FM_RE = re.compile(r"\A---\n(.*?)\n---\n", re.S)
_TABLE_ROW = re.compile(r"^\|(.*)\|\s*$")


def front_matter(text: str) -> tuple[dict, str]:
    """({key: value}, body) of a file that starts with a --- key: value --- block; ({}, text) without one."""
    m = FM_RE.match(text)
    if not m:
        return {}, text
    fm = {}
    for line in m.group(1).splitlines():
        if ":" in line and not line.startswith("#"):
            k, v = line.split(":", 1)
            fm[k.strip()] = v.strip()
    return fm, text[m.end():]


def sections_of(body: str) -> dict[str, str]:
    """{heading: text} for the `## ` sections of a markdown body; the text before the first is "_top"."""
    out, cur, buf = {}, "_top", []
    for line in body.splitlines():
        if line.startswith("## "):
            out[cur] = "\n".join(buf)
            cur, buf = line[3:].strip(), []
        else:
            buf.append(line)
    out[cur] = "\n".join(buf)
    return out


def section(sections: dict[str, str], prefix: str) -> str:
    for k, v in sections.items():
        if k.lower().startswith(prefix.lower()):
            return v
    return ""


def table_rows(text: str, header: bool = False) -> list[list[str]]:
    """Cells of every markdown table row in `text`, separator rows dropped; the header row too unless asked."""
    rows = []
    for line in text.splitlines():
        m = _TABLE_ROW.match(line.strip())
        if not m:
            continue
        cells = [c.strip() for c in m.group(1).split("|")]
        if all(re.fullmatch(r":?-+:?", c or "-") for c in cells):
            continue
        rows.append(cells)
    return rows if header else rows[1:]


def bullets(text: str) -> list[str]:
    return [l.strip()[2:].strip() for l in text.splitlines() if re.match(r"^\s*[-*]\s+\S", l)]


def fenced_blocks(md: str) -> list[str]:
    """The bodies of the triple-backtick fences of a markdown text, in order."""
    blocks, lines, i = [], md.splitlines(), 0
    while i < len(lines):
        if lines[i].startswith("```"):
            i += 1
            body = []
            while i < len(lines) and not lines[i].startswith("```"):
                body.append(lines[i])
                i += 1
            blocks.append("\n".join(body))
        i += 1
    return blocks


def md_section(md: str, heading: str) -> str | None:
    """The text under `## <heading>...` up to the next `## `, or None when the heading is missing."""
    m = re.search(r"^## " + re.escape(heading) + r"\b.*?$(.*?)(?=^## |\Z)", md, re.S | re.M)
    return m.group(1) if m else None


def clean_dashes(s: str) -> str:
    """Fetched text may carry em or en dashes; generated files never do."""
    return (s or "").replace(EM, "-").replace(chr(8211), "-")


# ----------------------------------------------------------------------------- videos on disk
def list_videos(videos_root: Path) -> list[Path]:
    """Every video folder (a folder with a script.json) under the videos path, sorted by name.
    No assumption about how folders are named: the sort order is the production order."""
    if not videos_root.is_dir():
        return []
    return sorted(d for d in videos_root.iterdir() if is_video_dir(d) and not d.name.startswith("."))


def shorts_of(video: Path, shorts_dir: str = "shorts") -> list[Path]:
    d = video / shorts_dir
    return sorted(s for s in d.iterdir() if is_video_dir(s)) if d.is_dir() else []


def parent_video(d: Path, shorts_dir: str = "shorts") -> Path:
    """The long video a Short belongs to (the folder itself when it is not a Short)."""
    d = Path(d).resolve()
    return d.parent.parent if d.parent.name == shorts_dir else d


def previous_video(video: Path, videos_root: Path) -> Path | None:
    """The video folder sorted right before this one, or None."""
    vids = list_videos(videos_root)
    names = [v.name for v in vids]
    video = parent_video(video)
    if video.name not in names:
        return None
    i = names.index(video.name)
    return vids[i - 1] if i > 0 else None


def is_superseded(d: Path) -> bool:
    """A folder with a SUPERSEDED note is kept for the record and skipped by every check."""
    return any(p.name.lower().startswith("superseded") for p in d.glob("*.md"))


# ----------------------------------------------------------------------------- status file (approval stamps)
def read_status(video: Path, name: str = "status.json") -> dict:
    data = load_json(Path(video) / name, {})
    return data if isinstance(data, dict) else {}


def write_status(video: Path, data: dict, name: str = "status.json") -> None:
    (Path(video) / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def approval(video: Path, what: str, name: str = "status.json") -> dict | None:
    """The approval stamp `what` of a video (None when there is none)."""
    a = (read_status(video, name).get("approvals") or {}).get(what)
    return a if isinstance(a, dict) else None


def stamp_approval(video: Path, what: str, by: str, note: str = "", name: str = "status.json",
                   extra: dict | None = None, now: dt.datetime | None = None) -> dict:
    data = read_status(video, name)
    row = {"by": by, "date": (now or dt.datetime.now()).strftime("%Y-%m-%d %H:%M"), "note": note, **(extra or {})}
    data.setdefault("approvals", {})[what] = row
    write_status(video, data, name)
    return row


# ----------------------------------------------------------------------------- speech rate
def voice_speed(script: dict) -> float | None:
    """The voice speed a script asks for (voice.speed, voice.settings.speed or voice_settings.speed)."""
    voice = script.get("voice") if isinstance(script.get("voice"), dict) else {}
    for holder in (voice, voice.get("settings"), script.get("voice_settings")):
        if isinstance(holder, dict) and holder.get("speed"):
            try:
                return float(holder["speed"])
            except (TypeError, ValueError):
                pass
    return None


def wps_for(script: dict, m: dict) -> float:
    """Words per second: the setting wordsPerSecond, or (when wpsBySpeed lists measured
    [speed, words per second] points and the script names a voice speed) the line through the two
    nearest points. Underestimating the rate overestimates the runtime, the dangerous direction."""
    pts = sorted((float(a), float(b)) for a, b in (m.get("wpsBySpeed") or []))
    sp = voice_speed(script)
    if sp is None or not pts:
        return float(m.get("wordsPerSecond") or 3.1)
    if len(pts) == 1:
        return pts[0][1]
    lo = max((i for i in range(len(pts) - 1) if pts[i][0] <= sp), default=0)
    (a, wa), (b, wb) = pts[lo], pts[lo + 1]
    return wa + (wb - wa) * (sp - a) / (b - a) if b != a else wa


# ----------------------------------------------------------------------------- banned-word lint
def script_lint_rules(c) -> dict:
    """The banned-word lists of a project (tools/lint-rules.json plus the file of setting script.lintRules)."""
    return lint_rules(c.home, c.data(c.setting("script", "lintRules", "lint-rules.json")))


def lint_rules(home: Path, project_file: Path | None = None) -> dict:
    """The banned lists: tools/lint-rules.json, with a project file (same shape) merged over it.
    A project list REPLACES the engine list of the same name; a key `<name>_add` extends it."""
    rules = load_json(home / "tools" / "lint-rules.json", {}) or {}
    over = load_json(project_file, {}) if project_file else {}
    for k, v in (over or {}).items():
        if k.endswith("_add") and isinstance(v, list):
            rules[k[:-4]] = list(rules.get(k[:-4]) or []) + v
        else:
            rules[k] = v
    return rules


def phrase_re(words: list[str]):
    alts = sorted((re.escape(w).replace(r"\ ", r"\s+").replace("'", "['’]") for w in words), key=len, reverse=True)
    return re.compile(r"(?<![\w-])(" + "|".join(alts) + r")(?![\w-])", re.I) if alts else None


def text_hits(text: str, rules: dict) -> list[str]:
    """Banned things in one piece of narration, on-screen text or metadata."""
    hits = []
    if rules.get("exclamation", True) and "!" in text:
        hits.append("exclamation mark")
    for key, what in (("hype", "hype word"), ("narrator", "narrator phrase")):
        rx = phrase_re(rules.get(key) or [])
        if rx:
            hits += [f"{what} '{m.group(0)}'" for m in rx.finditer(text)]
    if EM in text:
        hits.append("em dash")
    return hits


# ----------------------------------------------------------------------------- description rules
HASHTAG = re.compile(r"(?<![A-Za-z0-9])#([A-Za-z][A-Za-z0-9_]{1,})")
_TAG_LINE = re.compile(r"(?i)^\s*(tags?|keywords?)\s*:")
_YEAR = re.compile(r"\b(19|20)\d{2}\b")


def looks_like_tag_list(line: str) -> bool:
    s = line.strip()
    if not s:
        return False
    if _TAG_LINE.match(s):
        return True
    parts = [p.strip() for p in s.split(",")]
    if len(parts) < 4:
        return False
    if any(_YEAR.search(p) for p in parts):  # a source line: "Author Year, Journal, Title"
        return False
    if any(len(p) > 40 or p.endswith(".") for p in parts):
        return False
    return True


def lint_description(label: str, desc: str, max_hashtags: int, fails: list[str]) -> None:
    """A paste-as-is description: at most `max_hashtags` hashtags, no tag list, no em dash."""
    tags = HASHTAG.findall(desc)
    if len(tags) > max_hashtags:
        fails.append(f"{label}: description has {len(tags)} hashtags (max {max_hashtags}): " + ", ".join("#" + t for t in tags))
    for line in desc.splitlines():
        if looks_like_tag_list(line):
            fails.append(f"{label}: tag list in the description (tags belong in the platform's tag field): {line.strip()[:120]}")
    if EM in desc:
        fails.append(f"{label}: em dash in the description")


def norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


# ----------------------------------------------------------------------------- numbers, dates, free fetches
# Used by the topic tools (scorecards and the outlier scan). Stdlib only, no API key. A fetch that
# fails comes back as an error string: nothing is ever estimated or invented.
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def parse_int(s) -> int | None:
    """'71K views', '1.04M subscribers', '4,977' -> int (K and M are approximate)."""
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return int(s)
    m = re.search(r"([\d.,]+)\s*([KkMmBb])?", str(s).replace(" ", " "))
    if not m:
        return None
    try:
        num = float(m.group(1).replace(",", ""))
    except ValueError:
        return None
    mult = {"k": 1e3, "m": 1e6, "b": 1e9}.get((m.group(2) or "").lower(), 1)
    return int(num * mult)


def rel_date(s: str | None, today: dt.date | None = None) -> dt.date | None:
    """'10mo ago', '2 weeks ago', 'Streamed 3 days ago' -> an approximate date."""
    if not s:
        return None
    m = re.search(r"(\d+)\s*(second|minute|hour|day|week|mo|month|year|yr)", s)
    if not m:
        return None
    days = {"second": 0, "minute": 0, "hour": 0, "day": 1, "week": 7, "mo": 30, "month": 30, "year": 365, "yr": 365}[m.group(2)]
    return (today or dt.date.today()) - dt.timedelta(days=int(m.group(1)) * days)


def parse_date(s, today: dt.date | None = None) -> dt.date | None:
    """ISO dates, 'Mar 12, 2026', '12 Mar 2026', 'YYYY-MM', or a relative age ('3 days ago')."""
    if not s:
        return None
    s = str(s).strip()
    for fmt in ("%Y-%m-%d", "%b %d, %Y", "%d %b %Y"):
        try:
            return dt.datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    if re.fullmatch(r"\d{4}-\d{2}", s):
        return dt.date(int(s[:4]), int(s[5:7]), 1)
    try:
        return dt.date.fromisoformat(s[:10])
    except ValueError:
        return rel_date(s, today)


MAX_RESPONSE_BYTES = 8 * 1024 * 1024  # a page, a feed or an API answer; anything bigger is refused


def http_get(url: str, timeout: int = 15, headers: dict | None = None, max_bytes: int = MAX_RESPONSE_BYTES) -> str:
    """The body of a GET as text. Reads at most `max_bytes` (a longer answer raises ValueError)."""
    import urllib.request
    h = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", "Cookie": "CONSENT=PENDING+987; SOCS=CAI"}
    if headers:
        h.update(headers)
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
        data = r.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"the answer is larger than {max_bytes} bytes")
    return data.decode("utf-8", errors="ignore")


def fetch_json(url: str, **kw):
    """(data, error). Never raises: offline, rate-limited and odd answers come back as an error string."""
    import urllib.error
    try:
        txt = http_get(url, **kw)
        if txt.startswith(")]}'"):
            txt = txt[4:]
        return json.loads(txt), None
    except urllib.error.HTTPError as e:
        return None, f"HTTP {e.code}"
    except Exception as e:  # noqa: BLE001
        return None, f"{type(e).__name__}: {str(e)[:80]}"


def parse_channel_feed(xml: str) -> tuple[str | None, list[dict]]:
    """(feed title, entries) of a channel's RSS feed: its last uploads with views. Each entry also
    says whether it is a Short (the feed links Shorts as /shorts/<id>)."""
    import html
    entries = []
    for ent in re.findall(r"<entry>(.*?)</entry>", xml, re.S):
        vid = re.search(r"<yt:videoId>([^<]+)", ent)
        views = re.search(r'<media:statistics views="(\d+)"', ent)
        pub = re.search(r"<published>([^<]+)", ent)
        title = re.search(r"<title>([^<]*)", ent)
        link = re.search(r'<link rel="alternate" href="([^"]+)"', ent)
        entries.append({"videoId": vid.group(1) if vid else None, "views": int(views.group(1)) if views else None,
                        "published": pub.group(1)[:10] if pub else None,
                        "title": html.unescape(title.group(1)) if title else None,
                        "short": bool(link and "/shorts/" in link.group(1))})
    t = re.search(r"<title>([^<]*)", xml.split("<entry>", 1)[0])
    return (html.unescape(t.group(1)) if t else None), entries


def channel_feed(channel_id: str) -> tuple[str | None, list[dict] | None, str | None]:
    """(feed title, entries, error) of a channel's RSS feed."""
    try:
        import urllib.parse
        xml = http_get("https://www.youtube.com/feeds/videos.xml?" + urllib.parse.urlencode({"channel_id": channel_id}), timeout=15)
    except Exception as e:  # noqa: BLE001
        return None, None, f"{type(e).__name__}: {str(e)[:80]}"
    title, entries = parse_channel_feed(xml)
    return title, entries, None


# ----------------------------------------------------------------------------- the upload kit's titles
_TITLE_ITEM = re.compile(r"^\d+\.\s+(.+?)\s*$", re.M)


def kit_titles(kit_md: str) -> list[tuple[str, bool]]:
    """[(title, recommended)] from the numbered list of the upload kit's `## Titles` section.
    A title is the bold part of its line when there is one, else the line without its trailing
    notes in parentheses, such as (RECOMMENDED) or a character count."""
    sec = md_section(kit_md or "", "Titles")
    out = []
    for line in _TITLE_ITEM.findall(sec or ""):
        bold = re.search(r"\*\*(.+?)\*\*", line)
        title = bold.group(1) if bold else line
        while not bold and re.search(r"\s*\([^()]*\)\s*$", title):
            title = re.sub(r"\s*\([^()]*\)\s*$", "", title)
        out.append((title.strip(), "RECOMMENDED" in line.upper()))
    return out


def in_project(project: Path, p: str | Path) -> Path:
    """A path argument the user typed. The CLI runs tools from the engine folder, so a relative
    path that does not exist as given is taken relative to the project."""
    p = Path(p)
    if p.is_absolute():
        return p
    return p.resolve() if p.exists() else Path(project) / p
