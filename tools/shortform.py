"""The five parts of a Short, as checks a weak Short script fails, and the safe fixes.

Used by `inkframe check <short>` (tools/scriptcheck.py, also with `--fix`) and by the Shorts drafts
(tools/shorts.py drafts). Every number is a setting of the `script` module under `short`
(kit/script/README.md); a value of 0, false or an empty list switches that check off.

A Short is written in five parts, each one of the five jobs of a story (the story rules):

  part        window (s, at 24 s)  job      what it does
  cold-open   0 to 2               Stop     starts mid-conflict; frame 0 shows the title's promise; no greeting
  setting     2 to 6               Stay     one place and one rule (what is about to go wrong), clear on mute
  escalate    6 to 18              Feel     the same action three times, bigger each time (props, diagrams,
                                            numbers, cuts and builds carry it; the characters stay calm)
  snap        18 to 22             Finish   the pattern breaks: the obvious ending flips
  loop        22 to 24             Send     the last line and frame hand back to the first second

Mark each beat with "part": "<part>". The windows scale with the Short's length (setting
short.medianSeconds), except the cold open, which always lands in the first seconds. Escalation
counts steps: three "escalate" beats, or fewer where a beat's "build": N carries N steps on screen.

The check names (each PASS, WARN or FAIL in the report): words, length, parts, timing, escalation,
lines, cold-open, loop-back, title, series.
"""
from __future__ import annotations

import re
from pathlib import Path

import kitlib
from kitlib import n_words

PARTS = ("cold-open", "setting", "escalate", "snap", "loop")
JOBS = {"cold-open": "Stop", "setting": "Stay", "escalate": "Feel", "snap": "Finish", "loop": "Send"}
DEFAULT_WINDOWS = {"cold-open": [0, 2], "setting": [2, 6], "escalate": [6, 18], "snap": [18, 22], "loop": [22, 24]}
CHECKS = ("words", "length", "parts", "timing", "escalation", "lines", "cold-open", "loop-back", "title", "series")

_SMALL = set("""a an the and or but so of to in on at by for with from as is are was were be been it its this that
these those there here then than not no do does did can could will would should you your we our i my he she they them
his her their what which who how why when where just very more most also into out up down over under one all""".split())
NUMBER_WORDS = set("""zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen
seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion
first second third half double triple""".split())
_SERIES = re.compile(r"\b(?:part|pt)\.?\s*(\d+)\b", re.I)
_HASHTAG = re.compile(r"#\w+")


def content_words(text: str) -> set[str]:
    """The content words of a line (lowercase, no small words, no plural s)."""
    words = re.findall(r"[a-z0-9']+", str(text).lower().replace("-", " "))
    return {w[:-1] if len(w) > 4 and w.endswith("s") else w for w in words if w not in _SMALL and len(w) > 2}


def sentences(text: str) -> int:
    """How many sentences a line holds (a line with no end mark is one)."""
    parts = [p for p in re.split(r"(?<=[.!?])\s+", str(text).strip()) if re.search(r"[A-Za-z0-9]", p)]
    return max(1, len(parts)) if str(text).strip() else 0


# ----------------------------------------------------------------------------- titles
def title_words(title: str) -> int:
    """Words of a title, without hashtags and without the series label ("Part 2", "PT3")."""
    return n_words(_SERIES.sub(" ", _HASHTAG.sub(" ", str(title))))


def title_patterns(title: str) -> list[str]:
    """Which of the strong title patterns a title uses: "when" ("When [character] [does the thing]"),
    "number" (a digit or a number word) and "question" (ends with a question mark)."""
    t = _SERIES.sub(" ", _HASHTAG.sub(" ", str(title))).strip()
    out = []
    if re.match(r"(?i)when\b", t):
        out.append("when")
    if re.search(r"\d", t) or {w.lower() for w in re.findall(r"[A-Za-z]+", t)} & NUMBER_WORDS:
        out.append("number")
    if t.endswith("?"):
        out.append("question")
    return out


def title_ok(title: str, tc: dict) -> bool:
    mx = tc.get("maxWords") or 0
    return bool(str(title).strip()) and "TODO" not in str(title) and (not mx or title_words(title) <= mx) and bool(title_patterns(title))


def best_title(options: list[str], tc: dict) -> str | None:
    """The strongest valid option: a "When" title first, then a number, then a question, then the shortest."""
    good = [o for o in options if isinstance(o, str) and title_ok(o, tc)]
    rank = lambda o: (0 if "when" in title_patterns(o) else 1 if "number" in title_patterns(o) else 2, title_words(o))
    return min(good, key=rank) if good else None


def series_label(script: dict) -> int | None:
    """The part number a Short of a series must name in its title, or None."""
    s = script.get("series")
    if isinstance(s, dict) and isinstance(s.get("part"), int) and not isinstance(s.get("part"), bool):
        return s["part"]
    return None


def title_results(script: dict, sh: dict) -> list[tuple[str, str, str]]:
    """[(check, status, message)] for the title and its options (setting short.title)."""
    tc = sh.get("title") or {}
    if not tc:
        return []
    out = []
    title = str(script.get("title") or "").strip()
    target, mx, need = tc.get("targetWords") or 0, tc.get("maxWords") or 0, tc.get("options") or 0
    tw = title_words(title)
    if not title or "TODO" in title:
        out.append(("title", "FAIL", "Send: the Short has no title yet: the cold open in about six words"))
    elif mx and tw > mx:
        out.append(("title", "FAIL", f"Send: the title has {tw} words: the cold open in about {target or mx} words, {mx} at most "
                                     f"(\"{title}\")"))
    elif target and tw > target:
        out.append(("title", "WARN", f"Send: the title has {tw} words: aim for {target} (\"{title}\")"))
    if title and "TODO" not in title and tc.get("patterns") and not title_patterns(title):
        out.append(("title", "WARN", "Send: the title uses none of the strong patterns: \"When [character] [does the thing]\", a number "
                                     "or a question"))
    opts = script.get("titles")
    opts = [o for o in opts if isinstance(o, str) and o.strip() and "TODO" not in o] if isinstance(opts, list) else []
    if need and len(opts) < need:
        out.append(("title", "FAIL", f"Send: {len(opts)} title option(s) in \"titles\": write {need}, each the cold open in about "
                                     f"{target or 6} words, at least one starting with \"When\""))
    elif need:
        long_ = [o for o in opts if mx and title_words(o) > mx]
        if long_:
            out.append(("title", "WARN", f"Send: title option(s) over {mx} words: {long_}"))
        if tc.get("requireWhenOption") and not any("when" in title_patterns(o) for o in opts):
            out.append(("title", "WARN", "Send: no title option starts with \"When\" (the strongest pattern in the source data)"))
    return out


# ----------------------------------------------------------------------------- timing
def boundaries(total: float, sh: dict) -> dict[str, tuple[float, float]]:
    """{part: (start, end)} of each part's window for a Short of `total` seconds. The windows are
    written for short.medianSeconds and scale with the length; the cold open stays absolute."""
    st = sh.get("parts") or {}
    win = st.get("windows") or DEFAULT_WINDOWS
    median = float(sh.get("medianSeconds") or 24)
    scale = total / median if total and median else 1.0
    co_end = float((win.get("cold-open") or DEFAULT_WINDOWS["cold-open"])[1])
    out = {}
    for p in PARTS:
        lo, hi = (float(x) for x in (win.get(p) or DEFAULT_WINDOWS[p]))
        if p == "cold-open":
            out[p] = (lo, hi)
        elif p == "setting":
            out[p] = (co_end, hi * scale)  # the setting starts where the cold open ends
        else:
            out[p] = (lo * scale, hi * scale)
    return out


def timed_beats(script: dict, bt: list, timeline: dict | None, est_total: float) -> tuple[list[dict], float, bool]:
    """([{sid, i, beat, start, end}], total, measured): real times from timeline.json when it matches
    the script, else the estimate (bt as from kitlib.beat_times)."""
    rows = [{"sid": sid, "i": i, "beat": b, "start": float(t0)} for sid, i, b, t0 in bt]
    measured = False
    if isinstance(timeline, dict) and timeline.get("scenes"):
        real = {(sc.get("id"), k): b for sc in timeline["scenes"] for k, b in enumerate(sc.get("beats") or [])}
        if all((r["sid"], r["i"]) in real for r in rows):
            for r in rows:
                tb = real[(r["sid"], r["i"])]
                r["start"] = float(tb.get("start") or 0.0)
                if tb.get("dur"):
                    r["spoken_end"] = r["start"] + float(tb["dur"])
            measured = True
    total = float((timeline or {}).get("total") or (timeline or {}).get("audioDur") or 0) if measured else est_total
    for k, r in enumerate(rows):
        r["end"] = rows[k + 1]["start"] if k + 1 < len(rows) else total
        r.setdefault("spoken_end", r["end"])
    return rows, total, measured


def infer_parts(rows: list[dict], total: float, sh: dict) -> list[str]:
    """A part for each beat from its timing: the first beat opens cold, the last loops, the beat
    nearest the snap window's start snaps, beats that start before the escalation window set up, the
    rest escalate."""
    n = len(rows)
    if n == 0:
        return []
    if n == 1:
        return ["cold-open"]
    if n == 2:
        return ["cold-open", "loop"]
    b = boundaries(total, sh)
    parts = ["escalate"] * n
    parts[0], parts[-1] = "cold-open", "loop"
    if n >= 4:
        snap = min(range(1, n - 1), key=lambda k: abs(rows[k]["start"] - b["snap"][0]))
        parts[snap] = "snap"
    for k in range(1, n - 1):
        if parts[k] == "escalate" and rows[k]["start"] < b["escalate"][0]:
            parts[k] = "setting"
    if "setting" not in parts and n >= 4 and parts[1] == "escalate":
        parts[1] = "setting"
    return parts


def part_marks(rows: list[dict]) -> tuple[list[str | None], bool]:
    """([the part of each beat or None], whether every beat carries one)."""
    marks = [str(r["beat"].get("part") or "").strip() or None for r in rows]
    return marks, all(marks)


# ----------------------------------------------------------------------------- the checks
def length_results(total: float, sh: dict, measured: bool) -> list[tuple[str, str, str]]:
    """The length: a FAIL over short.maxSeconds (keep it under the platform's own cap) and, measured,
    under the target's low end; a WARN outside the target short.seconds."""
    what = "length" if measured else "estimated length"
    tlo, thi = sh.get("seconds") or (0, 0)
    mx = sh.get("maxSeconds") or 0
    if mx and total > mx:
        return [("length", "FAIL", f"{what} {total:.1f} s is over {mx} s: if it needs that long, it is two Shorts")]
    if measured and tlo and total < tlo:
        return [("length", "FAIL", f"{what} {total:.1f} s is under {tlo} s")]
    if thi and not tlo <= total <= thi:
        return [("length", "WARN", f"{what} {total:.1f} s is outside the target {tlo} to {thi} s (median of the source data: "
                                   f"{sh.get('medianSeconds') or 24} s)")]
    return []


def short_results(script: dict, bt: list, est_total: float, sh: dict, rules: dict, timeline: dict | None = None,
                  videos_root: Path | None = None, shorts_dir: str = "shorts") -> tuple[list[tuple[str, str, str]], list[str]]:
    """([(check, status, message)], notes) of the five-part rules for one Short script."""
    res, notes = [], []
    rows, total, measured = timed_beats(script, bt, timeline, est_total)
    if not rows:
        return [("parts", "FAIL", "the Short has no beats")], notes
    st = sh.get("parts") or {}
    tol = float(st.get("toleranceSeconds") or 0)
    what = "measured" if measured else "estimated"

    # words: 40 to 70 spoken words, a hard maximum
    words = sum(n_words(r["beat"].get("text", "")) for r in rows)
    lo, hi = sh.get("words") or (0, 0)
    if hi and words > hi:
        res.append(("words", "FAIL", f"the Short has {words} spoken words: {hi} at most (aim for {lo} to {hi}); cut a line or a "
                                     "clause, never the cold open or the snap"))
    elif lo and words < lo:
        res.append(("words", "WARN", f"the Short has {words} spoken words: about {lo} to {hi} (fewer is fine when the drawings "
                                     "carry it)"))

    res += length_results(total, sh, measured)

    # parts: every beat marked, valid names, in order, each part present, few beats
    marks, complete = part_marks(rows)
    if any(m and m not in PARTS for m in marks):
        bad = sorted({m for m in marks if m and m not in PARTS})
        res.append(("parts", "FAIL", f"unknown part(s) {bad}: use {', '.join(PARTS)}"))
        complete = False
    inferred = not complete
    parts = infer_parts(rows, total, sh) if inferred else marks
    if inferred and st:
        res.append(("parts", "WARN", "not every beat has a \"part\" (cold-open, setting, escalate, snap, loop): inferred from the "
                                     "timing as " + " / ".join(parts) + " (inkframe check <short> --fix writes them)"))
    if st and not inferred:
        order = [PARTS.index(p) for p in parts]
        if order != sorted(order):
            res.append(("parts", "FAIL", "the parts are out of order: " + " / ".join(parts) + f" (want {' / '.join(PARTS)})"))
        missing = [p for p in PARTS if p not in parts]
        if missing:
            res.append(("parts", "FAIL", "missing part(s): " + ", ".join(f"{p} ({JOBS[p]})" for p in missing)))
        for p in ("cold-open", "setting", "snap", "loop"):
            if parts.count(p) > 1:
                res.append(("parts", "FAIL", f"{parts.count(p)} beats are '{p}': one line per part (only the escalation repeats)"))
        if parts[0] != "cold-open":
            res.append(("parts", "FAIL", "the first beat is not the cold open"))
        if parts[-1] != "loop":
            res.append(("parts", "FAIL", "the last beat is not the loop ending"))
    if st.get("maxBeats") and len(rows) > st["maxBeats"]:
        res.append(("parts", "FAIL", f"{len(rows)} beats: {st['maxBeats']} at most (five parts, one line each; the escalation may "
                                     "take three)"))
    if st.get("requireVisuals"):
        blind = [f"{r['sid']}[{r['i']}]" for r in rows if not str(r["beat"].get("visual") or "").strip()]
        if blind:
            res.append(("parts", "FAIL", f"beat(s) {blind} have no \"visual\": a Short must work on mute, every line has a drawing"))

    # timing: each part inside its window, give or take the tolerance. Measured (timeline.json) a miss
    # FAILS; estimated from word counts, before the voice, it WARNS (the holds and builds are not known yet)
    sev = "FAIL" if measured else "WARN"
    if st:
        b = boundaries(total, sh)
        for p in PARTS:
            idx = [k for k, x in enumerate(parts) if x == p]
            if not idx:
                continue
            start, end = rows[idx[0]]["start"], (rows[idx[-1]]["spoken_end"] if p == "cold-open" else rows[idx[-1]]["end"])
            w0, w1 = b[p]
            late, early, over = start > w1 + tol, start < w0 - tol, end > w1 + tol
            if p == "cold-open":
                if start > tol:
                    res.append(("timing", sev, f"Stop: the cold open starts at {start:.1f} s: it lands on frame 0 (no lead-in)"))
                if end > w1 + tol:
                    res.append(("timing", sev, f"Stop: the cold open runs to {end:.1f} s: the conflict lands in the first {w1:g} s "
                                                  f"(tolerance {tol:g} s); say it in fewer words"))
                continue
            if early or late or over:
                res.append(("timing", sev, f"{JOBS[p]}: the {p} part runs {start:.1f} to {end:.1f} s ({what}); its window is "
                                              f"{w0:.1f} to {w1:.1f} s (tolerance {tol:g} s)"))
        notes.append("  Short parts (" + what + f", {total:.1f} s): " + ", ".join(
            f"{p} {rows[k]['start']:.1f}s" for k, p in enumerate(parts)))

    # escalation: the same action three times, bigger each time
    need = st.get("escalateSteps") or 0
    if need:
        esc = [rows[k]["beat"] for k, p in enumerate(parts) if p == "escalate"]
        steps = sum(b["build"] if isinstance(b.get("build"), int) and not isinstance(b.get("build"), bool) and b["build"] > 0 else 1
                    for b in esc)
        if steps < need:
            res.append(("escalation", "FAIL", f"Feel: the escalation has {steps} step(s): the same action {need} times, bigger each "
                                              f"time (three escalate beats, or a \"build\": {need} beat). Props, diagrams, numbers, "
                                              "cuts and builds carry it, never added character movement"))
        elif steps > need:
            res.append(("escalation", "WARN", f"Feel: the escalation has {steps} steps: {need} is the number (once a joke, twice a "
                                              "pattern, the third time they lean in)"))

    # lines: one line per beat
    ms = st.get("maxSentencesPerBeat") or 0
    if ms:
        for r in rows:
            n = sentences(r["beat"].get("text", ""))
            if n > ms:
                res.append(("lines", "WARN", f"{r['sid']}[{r['i']}] has {n} sentences: one line per beat, the drawing does the rest"))

    # cold open: mid-conflict, no greeting or filler, the title's promise on frame 0
    first = rows[0]["beat"]
    text = str(first.get("text") or "").strip()
    low = text.lower()
    hit = next((o for o in (rules.get("openers") or []) + (sh.get("fillerPhrases") or []) if low.startswith(o.lower())), None)
    if hit:
        res.append(("cold-open", "FAIL", f"Stop: the first line starts with '{hit}': start in the middle of the problem, no greeting "
                                         "and no setup"))
    for phrase in sh.get("fillerPhrases") or []:
        for r in rows[1:]:
            if re.search(r"(?i)\b" + re.escape(phrase) + r"\b", r["beat"].get("text", "")):
                res.append(("cold-open", "FAIL", f"{r['sid']}[{r['i']}] says '{phrase}': no filler, no explaining the joke"))
    fw = n_words(text)
    if sh.get("firstLineMaxWords") and fw > sh["firstLineMaxWords"]:
        res.append(("cold-open", "FAIL", f"Stop: the first line has {fw} words: {sh['firstLineMaxWords']} at most, aim for "
                                         f"{sh.get('firstLineTargetWords') or sh['firstLineMaxWords']}"))
    elif sh.get("firstLineTargetWords") and fw > sh["firstLineTargetWords"]:
        res.append(("cold-open", "WARN", f"Stop: the first line has {fw} words: aim for {sh['firstLineTargetWords']} or fewer"))
    if sh.get("noQuestionOpen") and (text.endswith("?") or re.match(r"(?i)did you know", text)):
        res.append(("cold-open", "FAIL", "Stop: the Short opens with a question: the first line is a concrete STATEMENT, already "
                                         "in the middle of the problem"))
    if not str(first.get("visual") or "").strip():
        res.append(("cold-open", "FAIL", "Stop: the first beat has no visual: frame 0 already shows the conflict the title promises"))
    elif sh.get("titlePromise"):
        title = str(script.get("title") or "")
        if title and "TODO" not in title and not (content_words(title) & (content_words(first.get("visual", "")) | content_words(text))):
            res.append(("cold-open", "WARN", "Stop: the first line and frame share no word with the title: frame 0 shows the title's "
                                             "promise"))

    # loop-back: the last frame and line hand back to the first second
    for phrase in sh.get("bannedPhrases") or []:
        if any(re.search(r"(?i)" + re.escape(phrase), r["beat"].get("text", "")) for r in rows):
            res.append(("loop-back", "FAIL", f"Send: the Short says '{phrase}': no spoken call to action, it breaks the loop (the long "
                                             "video is linked in the description)"))
    lb = sh.get("loopBack") or {}
    if lb:
        last = rows[-1]["beat"]
        vis = str(last.get("visual") or "").lower()
        frame_loop = bool(last.get("loop")) or any(w.lower() in vis for w in lb.get("visualWords") or [])
        echo = content_words(last.get("text", "")) & content_words(text)
        if not frame_loop and not echo:
            res.append(("loop-back", "FAIL", "Send: the end does not connect to the start: the last frame returns to the frame-0 "
                                             "composition (say so in the last beat's visual, or \"loop\": true) and the last line "
                                             "hands back to the first"))
        elif not frame_loop:
            res.append(("loop-back", "WARN", "Send: the last line echoes the first, but the last visual does not return to the frame-0 "
                                             "composition"))
        elif not echo and lb.get("echo"):
            res.append(("loop-back", "WARN", "Send: the last line shares no word with the first: read the last line straight into the "
                                             "first; does the replay feel seamless?"))

    res += title_results(script, sh)

    # series: a Part N names its part in the title and points at a Short that exists
    part = series_label(script)
    if script.get("series") is not None:
        s = script["series"]
        if not isinstance(s, dict) or part is None or part < 2 or not str(s.get("of") or "").strip():
            res.append(("series", "FAIL", "\"series\" must be {\"of\": \"<video>/<short-slug>\", \"part\": N} with N of 2 or more"))
        else:
            if videos_root is not None:
                vid, _, slug = str(s["of"]).partition("/")
                if not (videos_root / vid / shorts_dir / slug / "script.json").is_file():
                    res.append(("series", "FAIL", f"series.of \"{s['of']}\": no Short with a script.json at "
                                                  f"{vid}/{shorts_dir}/{slug}"))
            labels = [int(x) for x in _SERIES.findall(str(script.get("title") or ""))]
            if part not in labels:
                res.append(("series", "FAIL", f"the title does not name the series part (\"Part {part}\" or \"PT{part}\")"))
    return res, notes


def summary(results: list[tuple[str, str, str]]) -> str:
    """One line: each check PASS, WARN or FAIL."""
    worst = {}
    for chk, status, _ in results:
        if worst.get(chk) != "FAIL":  # a FAIL is never downgraded by a later WARN
            worst[chk] = status
    return "  Short checks: " + ", ".join(f"{c} {worst.get(c, 'PASS')}" for c in CHECKS)


# ----------------------------------------------------------------------------- self-fix
def strip_opener(text: str, phrases: list[str]) -> str:
    """The line without a leading greeting or filler phrase ("Did you know that ...", "Hey, ...")."""
    out = text
    for p in sorted(phrases, key=len, reverse=True):
        m = re.match(r"(?i)\s*" + re.escape(p.rstrip(",")) + r"[\s,.:;]*(?:that\s+)?", out)
        if m and m.end() < len(out):
            out = out[m.end():]
            out = out[:1].upper() + out[1:]
            break
    return out


def fix(script: dict, bt: list, est_total: float, sh: dict, rules: dict, timeline: dict | None = None) -> list[str]:
    """Apply the safe, mechanical fixes to a Short script in place; return what changed. Never
    rewrites a line, cuts words, moves a beat or adds motion: those stay with the author."""
    changes = []
    if script.get("leadIn"):
        changes.append(f"leadIn {script['leadIn']} -> 0 (the cold open lands on frame 0)")
        script["leadIn"] = 0
    if script.get("endCard"):
        changes.append(f"endCard {script['endCard']} -> 0 (a Short loops, no end card)")
        script["endCard"] = 0
    rows, total, _ = timed_beats(script, bt, timeline, est_total)
    if rows:
        marks, complete = part_marks(rows)
        if not complete and not any(m and m not in PARTS for m in marks):
            parts = infer_parts(rows, total, sh)
            for r, p, m in zip(rows, parts, marks):
                if not m:
                    r["beat"]["part"] = p
            changes.append("parts marked from the timing: " + " / ".join(parts))
        first = rows[0]["beat"]
        phrases = (rules.get("openers") or []) + (sh.get("fillerPhrases") or [])
        new = strip_opener(str(first.get("text") or ""), phrases)
        if new != first.get("text"):
            changes.append(f"first line: '{first.get('text')}' -> '{new}' (no greeting or filler)")
            first["text"] = new
    tc = sh.get("title") or {}
    title = str(script.get("title") or "")
    opts = script.get("titles") if isinstance(script.get("titles"), list) else []
    if tc and not title_ok(title, tc):
        pick = best_title(opts, tc)
        if pick and pick != title:
            changes.append(f"title: '{title}' -> '{pick}' (the strongest of the title options)")
            script["title"] = title = pick
    part = series_label(script)
    if part and part >= 2 and part not in [int(x) for x in _SERIES.findall(title)] and title and "TODO" not in title:
        script["title"] = f"{title.rstrip()} Part {part}"
        changes.append(f"title: series label added ('{script['title']}')")
    return changes


def as_script(script: dict) -> dict:
    """A Short script with the defaults a draft or a scaffold may lack."""
    out = dict(script)
    out.setdefault("format", "short")
    out.setdefault("leadIn", 0)
    out.setdefault("endCard", 0)
    return out

