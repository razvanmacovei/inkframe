"""Script self-check for a video or a Short (no voice, no render needed).

Usage (or through the CLI: inkframe check <video>):
  python tools/scriptcheck.py <video>            the full report
  python tools/scriptcheck.py --gate             the check-stage gate `script.check` (video from VIDEO_DIR)
  python tools/scriptcheck.py --gate --rendered  the qa-stage gate `script.render`: banned words, loops
                                                 on the real timings, the real runtime, and the claim
                                                 strength list (build/qa/claims.txt, a WARN per run)
  python tools/scriptcheck.py <video> --json     the same results as one JSON object {verdict, fails, warns,
                                                 notes} (what `inkframe reviewer` reads)
  python tools/scriptcheck.py <short> --fix      a Short: apply the safe fixes to script.json (part marks
                                                 from the timing, no lead-in or end card, a greeting or
                                                 filler cut from the first line, the strongest title
                                                 option, the series label), then the full report

Prints the numbers a script review needs (scenes, beats, words, estimated runtime, gag spacing,
mechanics scenes, claim-strength words) and FAILS on:

  banned words   exclamation marks, hype words, narrator phrases and em dashes, in the narration
                 (script.json title and beat text) and in the on-screen text (string literals and
                 JSX text in shots/*.tsx). Lists: tools/lint-rules.json plus the project's own file
  loops          every `loop_open` id has a later `loop_payoff` with the same id, every payoff has
                 an earlier open, ids are opened once
  long videos    runtime under long.minSeconds (WARN over long.warnSeconds); the hook (first line
                 short, with a visual, no greeting, enough loops opened early, a "stakes": true beat
                 early); the loops named in loops.required opened in the first scene and paid off
                 in the last; a re-hook (a loop_open or "rehook": true) often enough; a "tease": true
                 or "handoff": true beat in the last scene; a drawn gag ("gag": true with a visual)
                 often enough; the staging marks (every scene has a "set" and, after the first, an
                 "enter"; few "insert": "diagram" beats; enough "build": N beats)
  story          the first question opened in the first seconds (story.questionWindowSeconds), no beat
                 that starts with "and then" (story.failLinks), a one-sentence "logline" and a known
                 "emotion" when given; WARN on list links, an early "orient" beat missing, a beat
                 with no new information, and a missing logline or emotion; WARN when a long video
                 over story.curiosityAtSeconds (45) has no curiosity loop (a loop_open, "rehook": true,
                 a "hook" or a question) starting within story.curiosityWindowSeconds (15) of it
  series         "next_in_series" names a video folder that already has a script.json (teaser
                 rule), with a "handoff": true beat in the last scene
  Shorts         the five parts (tools/shortform.py): cold open, one setting and one rule, escalate in
                 threes, the snap, the loop ending, each a "part" on its beat and inside its time
                 window; 40 to 70 spoken words; one line per beat; the first line a short statement
                 with no greeting or filler; the last frame and line hand back to the first; a title
                 of about six words with three options in "titles"; a Part N names its series; none of
                 the banned phrases (a spoken call to action breaks the loop)

and WARNS (never fails) with the readcheck (tools/readcheck.py, from the text boxes `inkframe framing`
measured): a text box of a beat outside the safe zone of the aspect (16:9 or 9:16), or two text boxes
overlapping by more than the qa setting readcheck.overlapMax (0.32) of the smaller one. --json lists
those lines again under "readcheck".

Every number is a setting of the `script` module (kit/script/README.md); a value of 0, false or an
empty list switches that check off, and a profile can override any of them per video.

Loops (beat fields in script.json, a string or a list of strings):
  {"text": "...", "loop_open": "why"}      the beat raises a question the viewer now wants answered
  {"text": "...", "loop_payoff": "why"}    the beat answers it
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
import pacing  # noqa: E402
import shortform  # noqa: E402
from _ctx import ctx  # noqa: E402
from kitlib import beats_of, ids, mmss, n_words  # noqa: E402


# ----------------------------------------------------------------------------- settings
voice_speed = kitlib.voice_speed  # shared with the Shorts drafts (tools/shorts.py)
wps_for = kitlib.wps_for
rules_for = kitlib.script_lint_rules


# ----------------------------------------------------------------------------- banned words
_COMMENT_BLOCK = re.compile(r"/\*.*?\*/", re.S)
_COMMENT_LINE = re.compile(r"(?<![:'\"\\])//.*$", re.M)
_LITERAL = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\$]|\\.)*)`")
_JSX_TEXT = re.compile(r">([^<>{}=;&|()]*[A-Za-z][^<>{}=;&|()]*)</")


def onscreen_strings(tsx: str) -> list[tuple[int, str]]:
    """[(line, text)] of string literals and JSX text in a shot file, comments and imports removed.
    A literal is only on-screen text if it renders, but code literals (colors, seeds, ids) never
    contain banned words, so scanning all of them is safe and simple."""
    src = _COMMENT_BLOCK.sub(lambda m: "\n" * m.group(0).count("\n"), tsx)
    src = _COMMENT_LINE.sub("", src)
    out = []
    for ln, line in enumerate(src.splitlines(), 1):
        if line.lstrip().startswith(("import ", "export *")):
            continue
        for m in _LITERAL.finditer(line):
            s = next(g for g in m.groups() if g is not None)
            if re.search(r"[A-Za-z]", s):
                out.append((ln, s))
        for m in _JSX_TEXT.finditer(line):
            out.append((ln, m.group(1)))
    return out


def lint(video: Path, script: dict, rules: dict) -> list[str]:
    """FAIL messages for banned words in narration and on-screen text."""
    fails = []
    for h in kitlib.text_hits(script.get("title", ""), rules):
        fails.append(f"script.json title: {h}")
    for sid, i, b in beats_of(script):
        for h in kitlib.text_hits(b.get("text", ""), rules):
            fails.append(f"script.json {sid}[{i}]: {h}: {b['text'][:60]}")
    shots = Path(video) / "shots"
    for f in sorted(shots.glob("*.tsx")) if shots.is_dir() else []:
        seen = set()
        for ln, s in onscreen_strings(f.read_text(errors="ignore")):
            for h in kitlib.text_hits(s, rules):
                if (ln, h) not in seen:  # a JSX text node can also match as a quoted literal
                    seen.add((ln, h))
                    fails.append(f"shots/{f.name}:{ln}: {h}: {s[:60]}")
    return fails


def claim_hits(video: Path, script: dict, words: list[str]) -> list[str]:
    """Strong-certainty words in the narration and in the on-screen text, each to be checked against
    the fact table: nothing said or shown is stronger than its source."""
    rx = kitlib.phrase_re(words)
    if not rx:
        return []
    hits = []
    for sid, i, b in beats_of(script):
        hits += [f"script.json {sid}[{i}]: '{m.group(0)}'" for m in rx.finditer(b.get("text", ""))]
    shots = Path(video) / "shots"
    for f in sorted(shots.glob("*.tsx")) if shots.is_dir() else []:
        seen = set()
        for ln, s in onscreen_strings(f.read_text(errors="ignore")):
            for m in rx.finditer(s):
                if (ln, m.group(0).lower()) not in seen:
                    seen.add((ln, m.group(0).lower()))
                    hits.append(f"shots/{f.name}:{ln}: '{m.group(0)}'")
    return hits


# ----------------------------------------------------------------------------- loops
def loops(script: dict, timeline: dict | None = None, wps: float = 3.1, max_span: float = 90.0,
          exempt: tuple[str, ...] = ("title",)) -> tuple[list[str], list[str], list[str]]:
    """(fails, warns, summary) for loop_open / loop_payoff. Times come from timeline.json when
    given, else they are estimated from word counts. In a long video a loop that runs longer than
    `max_span` is a WARN, except the exempt ids and the loops opened in the first scene (the cold
    open promises), which are meant to run long."""
    fails, warns, summary = [], [], []
    scenes = script.get("scenes") or []
    long_video = not kitlib.is_short(script)
    first_scene = scenes[0].get("id") if scenes else None
    times = {}
    if timeline:
        for sc in timeline.get("scenes") or []:
            for i, b in enumerate(sc.get("beats") or []):
                times[(sc.get("id"), i)] = b.get("start", 0.0)
    t, opened, paid = 0.0, {}, {}
    for sid, i, b in beats_of(script):
        at = times.get((sid, i), t)
        here = f"{sid}[{i}]"
        for lid in ids(b.get("loop_payoff")):
            if lid not in opened:
                fails.append(f"loop '{lid}' is paid off at {here} but never opened before it")
            elif lid in paid:
                warns.append(f"loop '{lid}' is paid off twice ({paid[lid][0]} and {here})")
            elif opened[lid][0] == here:
                fails.append(f"loop '{lid}' opens and pays off on the same beat {here}: pay it off later")
            else:
                paid[lid] = (here, at)
        for lid in ids(b.get("loop_open")):
            if lid in opened:
                fails.append(f"loop '{lid}' is opened twice ({opened[lid][0]} and {here}): use a new id")
            else:
                opened[lid] = (here, at, sid)
        t += n_words(b.get("text", "")) / wps
    for lid, (where, t0, sid) in opened.items():
        if lid not in paid:
            fails.append(f"loop '{lid}' opened at {where} is never paid off (add \"loop_payoff\": \"{lid}\" "
                         "to the beat that answers it, or cut the question)")
            continue
        span = paid[lid][1] - t0
        summary.append(f"  loop {lid:<14} {where:>14} -> {paid[lid][0]:<14} {span:5.0f}s")
        if long_video and max_span and span > max_span and lid not in exempt and sid != first_scene:
            warns.append(f"loop '{lid}' runs {span:.0f}s ({where} to {paid[lid][0]}): over about {max_span:.0f} s, "
                         "open a new question in between or pay it off sooner")
    return fails, warns, summary


# ----------------------------------------------------------------------------- long videos
def longest_gap(marks: list[float]) -> tuple[float, float]:
    """(longest stretch, where it starts) between consecutive marks."""
    worst = max(b - a for a, b in zip(marks, marks[1:]))
    return worst, next(a for a, b in zip(marks, marks[1:]) if b - a == worst)


def hook_checks(script: dict, bt: list, m: dict, openers: list[str]) -> tuple[list[str], list[str]]:
    """(fails, warns) for the cold open of a long video. `bt` as from kitlib.beat_times()."""
    fails, warns, h = [], [], m.get("hook") or {}
    if not bt:
        return ["the script has no beats"], warns
    first = bt[0][2]
    text = first.get("text", "").strip().lower()
    for o in openers:
        if text.startswith(o.lower()):
            fails.append(f"the first beat starts with '{o}': no greeting or frame, open on the pattern interrupt")
            break
    nw = n_words(text)
    if h.get("maxWords") and nw > h["maxWords"]:
        fails.append(f"the first line has {nw} words: the hook is spoken in a few seconds, {h['maxWords']} words at most")
    if h.get("requireVisual") and not (first.get("visual") or "").strip():
        fails.append('the first beat has no "visual": frame 1 must already show one concrete image that carries the hook')
    win = h.get("windowSeconds") or 0
    if win and h.get("minLoops"):
        opens = sum(len(ids(b.get("loop_open"))) for _, _, b, t0 in bt if t0 <= win)
        if opens < h["minLoops"]:
            fails.append(f"only {opens} curiosity loop(s) opened in the first {win} s (loop_open): open at least {h['minLoops']}"
                         + (f", target {h['targetLoops']}" if h.get("targetLoops") else ""))
        elif h.get("targetLoops") and opens < h["targetLoops"]:
            warns.append(f"{opens} loops opened in the first {win} s: the target is {h['targetLoops']}")
    sw = h.get("stakesWindowSeconds") or 0
    if sw and not any(b.get("stakes") and t0 <= sw for _, _, b, t0 in bt):
        fails.append(f'no beat marked "stakes": true in the first {sw} s (why this matters to the viewer)')
    pw = h.get("promiseWindowSeconds") or 0
    if pw and not any(b.get("promise") and t0 <= pw for _, _, b, t0 in bt):
        warns.append(f'no beat marked "promise": true in the first {pw} s (the promise of the journey lands early)')
    return fails, warns


# ----------------------------------------------------------------------------- story rules
# The five jobs of a story (stop, stay, feel, finish, send), the parts a machine can see. The rest is the
# script-advisor's reading. Wording and thresholds: the `story` setting of the script module.
_SMALL = set("""a an the and or but so of to in on at by for with from as is are was were be been it its this that
these those there here then than not no do does did can could will would should you your we our i my he she they them
his her their what which who how why when where just very more most also into out up down over under one all""".split())


def _content(text: str) -> set[str]:
    """The content words of a line (lowercase, no small words, no plural s)."""
    words = re.findall(r"[a-z0-9']+", text.lower())
    return {w[:-1] if len(w) > 4 and w.endswith("s") else w for w in words if w not in _SMALL and len(w) > 2}


def _starts_with(text: str, phrase: str) -> bool:
    return re.match(r"(?i)\s*" + re.escape(phrase) + r"\b", text) is not None


def story_checks(script: dict, bt: list, m: dict, short: bool) -> tuple[list[str], list[str]]:
    """(fails, warns) for the story rules (kit/script/README.md, story): an open question at once,
    orientation early, beats linked by "but" or "so" and never "and then", no beat without new
    information, and a one-sentence logline with one strong emotion."""
    fails, warns, st = [], [], m.get("story") or {}
    if not st or not bt:
        return fails, warns
    qw = st.get("questionWindowSeconds") or 0
    if qw and not short and not any(ids(b.get("loop_open")) and t0 <= qw for _, _, b, t0 in bt):
        fails.append(f"no question opened in the first {qw:g} s (a loop_open on the first beat): the viewer needs a "
                     "reason to stay before anything else, and its answer waits for the end")
    ow = st.get("orientWindowSeconds") or 0
    if ow and not short and not any(b.get("orient") and t0 <= ow for _, _, b, t0 in bt):
        warns.append(f'no beat marked "orient": true in the first {ow:g} s: say or show where we are, who this is '
                     "and why to trust it")
    for sid, i, b, _ in bt[1:]:
        text = b.get("text", "")
        hit = next((p for p in st.get("failLinks") or [] if _starts_with(text, p)), None)
        if hit:
            fails.append(f"{sid}[{i}] starts with '{hit}': link beats by cause or turn ('but', 'so', 'which means'), "
                         "never 'and then'")
            continue
        hit = next((p for p in st.get("warnLinks") or [] if _starts_with(text, p)), None)
        if hit:
            warns.append(f"{sid}[{i}] starts with '{hit}': a list link; can it be a 'but' or a 'so'?")
    share = st.get("repeatShare") or 0
    if share:
        for k in range(1, len(bt)):
            sid, i, b, _ = bt[k]
            cw = _content(b.get("text", ""))
            if len(cw) < (st.get("repeatMinWords") or 4) or b.get("loop_payoff") or b.get("tease") or (
                    short and b.get("part") == "escalate"):  # a Short's escalation repeats the action on purpose
                continue
            before = set().union(*(_content(x[2].get("text", "")) for x in bt[max(0, k - 2):k]))
            if len(cw & before) / len(cw) >= share:
                warns.append(f"{sid}[{i}] brings no new information ({len(cw & before)} of its {len(cw)} content words "
                             "were said in the two beats before): cut it or give it a new fact or a turn")
    lg = script.get("logline")
    if st.get("requireLogline") and not (isinstance(lg, str) and lg.strip()):
        warns.append('no "logline": write the story in one sentence a viewer could repeat to a friend')
    elif isinstance(lg, str) and lg.strip():
        n = n_words(lg)
        if st.get("loglineMaxWords") and n > st["loglineMaxWords"]:
            fails.append(f"the logline has {n} words: one sentence of {st['loglineMaxWords']} words at most, or the "
                         "story is not clear yet")
        if len(re.findall(r"[.!?](\s|$)", lg.strip())) > 1:
            fails.append("the logline is more than one sentence: if it cannot be said in one, the story is not clear yet")
    emo, allowed = script.get("emotion"), st.get("emotions") or []
    if st.get("requireEmotion") and not emo:
        warns.append(f'no "emotion": name the one strong feeling the video leaves ({", ".join(allowed)})')
    elif emo and allowed and emo not in allowed:
        fails.append(f'emotion "{emo}" is not one of {", ".join(allowed)}')
    return fails, warns


def _is_question(text: str) -> bool:
    """A narration line that asks: it ends with "?" once inline rhythm marks and closing quotes are gone."""
    return re.sub(r"\[[^\]]*\]", "", text or "").strip().rstrip("\"'”’) ").endswith("?")


def curiosity_mark(b: dict) -> bool:
    """A beat that opens or renews a question: a loop_open, "rehook": true, a "hook" field, or a question."""
    return bool(ids(b.get("loop_open")) or b.get("rehook") or b.get("hook") or _is_question(b.get("text", "")))


def curiosity_checks(script: dict, bt: list, m: dict, total: float, timeline: dict | None = None) -> list[str]:
    """WARNS for the mid-video drop: a long video over story.curiosityAtSeconds needs a curiosity loop (a
    curiosity_mark beat) starting within story.curiosityWindowSeconds of that moment. Beat starts come
    from timeline.json when it has the beat, else the estimate in `bt`. Shorts are skipped; 0 is off."""
    st = m.get("story") or {}
    at, win = float(st.get("curiosityAtSeconds") or 0), float(st.get("curiosityWindowSeconds") or 0)
    if not at or not win or not bt or kitlib.is_short(script) or total <= at:
        return []
    real = {(sc.get("id"), i): float(b.get("start", 0)) for sc in (timeline or {}).get("scenes") or []
            for i, b in enumerate(sc.get("beats") or [])}
    lo, hi = max(0.0, at - win), at + win
    if any(lo <= real.get((sid, i), t0) <= hi and curiosity_mark(b) for sid, i, b, t0 in bt):
        return []
    return [f"no curiosity loop around {at:g} s (a beat starting {lo:g} to {hi:g} s with a loop_open, \"rehook\": true, a "
            "\"hook\" or a question): viewers drift here; open a new question or renew the old one"]


def structure_checks(script: dict, bt: list, m: dict) -> tuple[list[str], list[str]]:
    """(fails, warns) for the fixed long-video structure: the required loops span the whole video,
    a re-hook often enough, and a tease at the end."""
    fails, warns = [], []
    scenes = script.get("scenes") or []
    if not scenes or not bt:
        return fails, warns
    lp = m.get("loops") or {}
    first_id, last_id = scenes[0].get("id"), scenes[-1].get("id")
    for lid in lp.get("required") or []:
        if not any(sid == first_id and lid in ids(b.get("loop_open")) for sid, _, b, _ in bt):
            fails.append(f'no loop "{lid}" opened in the first scene (loop_open: "{lid}")')
        if not any(sid == last_id and lid in ids(b.get("loop_payoff")) for sid, _, b, _ in bt):
            fails.append(f'loop "{lid}" is not paid off in the last scene (loop_payoff: "{lid}")')
    warn_s, fail_s = lp.get("rehookWarnSeconds") or 0, lp.get("rehookFailSeconds") or 0
    if warn_s or fail_s:
        end = next(t0 for sid, _, _, t0 in bt if sid == last_id)
        marks = [0.0] + [t0 for _, _, b, t0 in bt if t0 < end and (ids(b.get("loop_open")) or b.get("rehook"))] + [end]
        worst, where = longest_gap(marks)
        if fail_s and worst > fail_s:
            fails.append(f"{worst:.0f} s without a re-hook from about {mmss(where)}: open a new loop (or mark a "
                         f'"rehook": true beat) at least every {fail_s} s')
        elif warn_s and worst > warn_s:
            warns.append(f"{worst:.0f} s without a re-hook from about {mmss(where)} (target: one every {warn_s} s or less)")
    if (m.get("ending") or {}).get("requireTease") and not any(
            sid == last_id and (b.get("tease") or b.get("handoff")) for sid, _, b, _ in bt):
        fails.append('no beat marked "tease": true (or "handoff": true) in the last scene: end on a question that teases the '
                     "next video (the teaser rule still decides whether it may name one)")
    return fails, warns


def gag_checks(bt: list, m: dict, wps: float) -> tuple[list[str], list[str], str]:
    """(fails, warns, note): a drawn gag ("gag": true on a beat with a visual) often enough."""
    g = m.get("gags") or {}
    fails, warns = [], []
    if not bt:
        return fails, warns, ""
    end = bt[-1][3] + n_words(bt[-1][2].get("text", "")) / wps
    marks = [0.0] + [t0 for _, _, b, t0 in bt if b.get("gag") and (b.get("visual") or "").strip()] + [end]
    worst, where = longest_gap(marks)
    note = f"gags {len(marks) - 2}, longest stretch without a drawn gag ~{worst:.0f}s"
    if g.get("maxGapSeconds") and worst > g["maxGapSeconds"]:
        fails.append(f'{worst:.0f} s without a drawn gag from about {mmss(where)}: a "gag": true beat with a visual at least '
                     f'every {g["maxGapSeconds"]} s')
    elif g.get("warnGapSeconds") and worst > g["warnGapSeconds"]:
        warns.append(f"{worst:.0f} s without a drawn gag from about {mmss(where)} (target: one every {g['warnGapSeconds']} s or less)")
    return fails, warns, note


def staging_checks(script: dict, bt: list, m: dict) -> tuple[list[str], list[str]]:
    """(fails, warns) for the staging marks: every scene happens in a drawn place ("set") and the
    story moves there ("enter"), few beats are plain diagram inserts, enough diagrams build step by step."""
    st = m.get("staging") or {}
    fails, warns = [], []
    if st.get("requireSets"):
        flat = {x.lower() for x in st.get("flatBackgrounds") or []}
        for k, sc in enumerate(script.get("scenes") or []):
            name = str(sc.get("set") or "").strip()
            if not name:
                fails.append(f'scene {sc.get("id")}: no "set": every scene happens in a full drawn place, named in the asset manifest')
            elif name.lower() in flat:
                fails.append(f'scene {sc.get("id")}: set "{name}" is a flat background: a set is a place with depth, ground and props')
            if k and not str(sc.get("enter") or "").strip():
                fails.append(f'scene {sc.get("id")}: no "enter" (walk, door, pan, zoom, travel, same): the story moves '
                             "continuously from scene to scene")
    if not bt:
        return fails, warns
    share_max = st.get("maxDiagramBeatShare") or 0
    n_ins = sum(1 for _, _, b, _ in bt if str(b.get("insert") or "").lower() == "diagram")
    if share_max and n_ins / len(bt) > share_max:
        fails.append(f"{n_ins} of {len(bt)} beats ({n_ins / len(bt):.0%}) are diagram inserts on a plain board: at most "
                     f"{share_max:.0%}; the rest happens inside the set")
    need, steps = st.get("minBuilds") or 0, st.get("minBuildSteps") or 0
    if need:
        good = [b for _, _, b, _ in bt if isinstance(b.get("build"), int) and not isinstance(b.get("build"), bool) and b["build"] >= steps]
        if len(good) < need:
            fails.append(f'{len(good)} building diagrams: need at least {need} beats "build": N with N >= {steps} '
                         "(a diagram that grows on screen step by step with the narration)")
    return fails, warns


def series_checks(script: dict, videos_root: Path) -> list[str]:
    """Series hand-off: next_in_series must already be scripted (teaser rule) and be spoken in the last scene."""
    fails = []
    nxt = (script.get("next_in_series") or "").strip()
    if not nxt:
        return fails
    if not (videos_root / nxt / "script.json").is_file():
        fails.append(f'next_in_series "{nxt}": {nxt}/script.json does not exist under the videos path. The teaser rule allows '
                     "naming a next episode only when it is already scripted; otherwise use the generic outro")
    last = (script.get("scenes") or [{}])[-1].get("beats") or []
    if not any(isinstance(b, dict) and b.get("handoff") for b in last):
        fails.append('next_in_series is set but no beat in the last scene has "handoff": true '
                     "(the spoken hand-off to the next episode)")
    return fails


def mechanics_report(script: dict, m: dict, wps: float) -> tuple[list[str], list[str]]:
    """(notes, warns): scenes marked "mechanics": true stay short, with a gag or a question often."""
    mc = m.get("mechanics") or {}
    notes, warns = [], []
    for sc in script.get("scenes") or []:
        if not sc.get("mechanics"):
            continue
        pos, last, worst = 0.0, 0.0, 0.0
        for b in sc.get("beats") or []:
            b = kitlib.as_beat(b)
            pos += n_words(b.get("text", "")) / wps
            if b.get("gag") or b.get("text", "").rstrip().endswith("?"):
                worst, last = max(worst, pos - last), pos
        worst = max(worst, pos - last)
        notes.append(f"mechanics {sc.get('id')}: ~{pos:.0f}s, longest stretch without a gag or question ~{worst:.0f}s")
        if (mc.get("maxGapSeconds") and worst > mc["maxGapSeconds"]) or (mc.get("maxSceneSeconds") and pos > mc["maxSceneSeconds"]):
            warns.append(f"mechanics {sc.get('id')}: tighten (want <= {mc.get('maxGapSeconds')} s between hooks, "
                         f"<= {mc.get('maxSceneSeconds')} s per scene)")
    return notes, warns


def runtime_checks(seconds: float, m: dict, short: bool, measured: bool) -> tuple[list[str], list[str]]:
    """(fails, warns) for a runtime, estimated from the script or measured on the timeline."""
    fails, warns = [], []
    what = "runtime" if measured else "estimated runtime"
    if short:
        for _, status, msg in shortform.length_results(seconds, m.get("short") or {}, measured):
            (fails if status == "FAIL" else warns).append("Short " + msg)
        return fails, warns
    lg = m.get("long") or {}
    if lg.get("minSeconds") and seconds < lg["minSeconds"]:
        fails.append(f"{what} {mmss(seconds)} is under {mmss(lg['minSeconds'])}: add a real section or fact, "
                     "not padding or a slower voice")
    elif lg.get("warnSeconds") and seconds > lg["warnSeconds"]:
        warns.append(f"{what} {mmss(seconds)} is over {mmss(lg['warnSeconds'])}: cut the weakest beats, "
                     "never the hook, the hedges or the payoff")
    return fails, warns


# ----------------------------------------------------------------------------- readcheck
def readcheck_results(video: Path) -> tuple[list[str], list[str]]:
    """(warns, notes) of the readcheck (tools/readcheck.py, a core tool of the qa module). It runs as its
    own process, the way a gate runs, so this kit tool never imports a core tool. Never a failure."""
    tool = Path(__file__).resolve().with_name("readcheck.py")
    try:
        out = subprocess.run([sys.executable, str(tool), str(video), "--json"], capture_output=True, text=True, timeout=120)
        data = json.loads(out.stdout.strip().splitlines()[-1])
        return [str(w) for w in data.get("warns") or []], [str(n) for n in data.get("notes") or []]
    except (OSError, subprocess.SubprocessError, ValueError, IndexError, AttributeError) as e:
        return [], [f"readcheck: not run ({type(e).__name__})"]


# ----------------------------------------------------------------------------- the report
def check(video: Path, c=None) -> tuple[list[str], list[str], list[str]]:
    """(fails, warns, notes) of the full script self-check."""
    c = c or ctx(video)
    m = c.module("script")
    script = kitlib.load_json(video / "script.json")
    if not isinstance(script, dict) or not script.get("scenes"):
        return [f"{video.name}/script.json is missing, unreadable or has no scenes"], [], []
    rules = rules_for(c)
    wps = wps_for(script, m)
    card = kitlib.card_rules(c.theme_dirs(), c.home)
    pace = pacing.timing(script, c.module("core"))  # the pauses the voice step will use
    timeline = kitlib.load_json(video / "timeline.json")
    short = kitlib.is_short(script)
    beats = beats_of(script)
    fails, warns, notes = [], [], []
    words = sum(n_words(b.get("text", "")) for _, _, b in beats)
    chars = sum(len(b.get("text", "")) for _, _, b in beats)
    lg, sh = m.get("long") or {}, m.get("short") or {}
    est = kitlib.estimate_seconds(script, wps, card, float(lg.get("endCardSeconds") or 0), pace)
    notes.append(f"{video.name} ({'Short' if short else 'long video'}, profile {c.profile}): scenes {len(script['scenes'])}, "
                 f"beats {len(beats)}, words {words}, chars {chars}, est. {est / 60:.1f} min ({est:.0f} s) at {wps:.2f} words/s")
    if not short:  # a Short's length is one of its own checks below (measured when timeline.json matches)
        rf, rw = runtime_checks(est, m, short, measured=False)
        fails += rf
        warns += rw
    if not beats:
        return fails + ["the script has no beats"], warns, notes
    if not short:
        lo, hi = lg.get("words") or (0, 0)
        if hi and not lo <= words <= hi:
            warns.append(f"{words} words: aim for about {lo} to {hi}")
        lo, hi = lg.get("sections") or (0, 0)
        if hi and not lo <= len(script["scenes"]) <= hi:
            warns.append(f"{len(script['scenes'])} sections: want {lo} to {hi}")
        bt = kitlib.beat_times(script, wps, card, pace)
        for part in (hook_checks(script, bt, m, rules.get("openers") or []), structure_checks(script, bt, m),
                     staging_checks(script, bt, m), story_checks(script, bt, m, short=False)):
            fails += part[0]
            warns += part[1]
        real_total = float(timeline.get("total") or 0) if isinstance(timeline, dict) else 0.0
        warns += curiosity_checks(script, bt, m, real_total or est, timeline if isinstance(timeline, dict) else None)
        gf, gw, gnote = gag_checks(bt, m, wps)
        fails += gf
        warns += gw
        fails += series_checks(script, c.path("videos"))
        for sc in script["scenes"]:
            n = sum(n_words(kitlib.as_beat(b).get("text", "")) for b in sc.get("beats") or [])
            notes.append(f"  {sc.get('id', ''):<12} {n:4d} words  ~{n / wps:4.0f}s  {sc.get('chapter', '')}")
            if lg.get("chapterMaxChars") and len(sc.get("chapter", "")) > lg["chapterMaxChars"]:
                warns.append(f"chapter title of {sc.get('id')} is {len(sc['chapter'])} characters: keep it under about "
                             f"{lg['chapterMaxChars']} so the card reads")
        notes.append(gnote)
        mn, mw = mechanics_report(script, m, wps)
        notes += mn
        warns += mw
    else:
        bt = kitlib.beat_times(script, wps, card, pace)
        results, snotes = shortform.short_results(script, bt, est, sh, rules, timeline, c.path("videos"),
                                                  c.setting("shorts", "dir") or "shorts")
        for chk, status, msg in results:
            (fails if status == "FAIL" else warns).append(f"Short {chk}: {msg}")
        notes += snotes
        notes.append(shortform.summary(results))
        if sh.get("requireFacts") and not script.get("facts"):
            warns.append('Short has no "facts" list: name the fact-table rows it rests on')
        if sh.get("requireGag") and not any(b.get("gag") for _, _, b in beats):
            warns.append('Short has no beat marked "gag": true (each Short has its own gag)')
        sf, sw = story_checks(script, bt, m, short=True)
        fails += sf
        warns += sw

    strong = kitlib.phrase_re(m.get("claimWords") or [])
    max_beat = lg.get("maxBeatWords") or 0
    for sid, i, b in beats:
        if strong:
            for hit in strong.finditer(b.get("text", "") + " | " + str(b.get("visual", ""))):
                warns.append(f"claim strength {sid}[{i}] '{hit.group(0)}': check against the fact table")
        if max_beat and n_words(b.get("text", "")) > max_beat:
            warns.append(f"long beat {sid}[{i}]: {n_words(b['text'])} words (max about {max_beat})")

    lp = m.get("loops") or {}
    lf, lw, summary = loops(script, timeline, wps, float(lp.get("maxSpanSeconds") or 0), tuple(lp.get("required") or ("title",)))
    notes.append(f"curiosity loops: {len(summary)} paid off" + ("" if summary else " (none marked: add loop_open / loop_payoff)"))
    notes += summary
    fails += lf
    warns += lw
    if not short and not summary:
        warns.append("no curiosity loops marked: mark loop_open / loop_payoff so every opened question is paid off")
    fails += lint(video, script, rules)
    rw, rn = readcheck_results(video)  # WARN only: text outside the safe zone, text over text
    warns += rw
    notes += rn
    return fails, warns, notes


def rendered(video: Path, c=None) -> tuple[list[str], list[str], list[str]]:
    """(fails, warns, notes) of the qa-stage gate: banned words, loops on the real timings, real runtime."""
    c = c or ctx(video)
    m = c.module("script")
    script = kitlib.load_json(video / "script.json")
    if not isinstance(script, dict) or not script.get("scenes"):
        return [f"{video.name}/script.json is missing, unreadable or has no scenes"], [], []
    timeline = kitlib.load_json(video / "timeline.json")
    fails, warns, notes = lint(video, script, rules_for(c)), [], []
    lp = m.get("loops") or {}
    lf, lw, _ = loops(script, timeline, wps_for(script, m), float(lp.get("maxSpanSeconds") or 0), tuple(lp.get("required") or ("title",)))
    fails += lf
    warns += lw
    if isinstance(timeline, dict) and (timeline.get("total") or timeline.get("audioDur")):
        total = float(timeline.get("total") or timeline.get("audioDur"))
        notes.append(f"{video.name}: runtime {mmss(total)} ({total:.0f} s) from timeline.json")
        rf, rw = runtime_checks(total, m, kitlib.is_short(script), measured=True)
        fails += rf
        warns += rw
    else:
        warns.append("no timeline.json yet: the real runtime is not checked")
    claims = claim_hits(video, script, m.get("claimWords") or [])
    out = video / "build" / "qa" / "claims.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(claims) + ("\n" if claims else ""))
    if claims:
        warns.append(f"{len(claims)} strong-certainty phrase(s) in the narration or on screen: check each against the fact table "
                     "and hedge to the source wording (build/qa/claims.txt)")
    return fails, warns, notes


def fix_short(video: Path, c=None) -> list[str]:
    """Apply shortform.fix to a Short's script.json and write it back; return what changed."""
    c = c or ctx(video)
    script = kitlib.load_json(video / "script.json")
    if not isinstance(script, dict) or not kitlib.is_short(script) or not script.get("scenes"):
        return []
    m = c.module("script")
    wps = wps_for(script, m)
    card = kitlib.card_rules(c.theme_dirs(), c.home)
    pace = pacing.timing(script, c.module("core"))
    est = kitlib.estimate_seconds(script, wps, card, 0.0, pace)
    bt = kitlib.beat_times(script, wps, card, pace)
    changes = shortform.fix(script, bt, est, m.get("short") or {}, rules_for(c), kitlib.load_json(video / "timeline.json"))
    if changes:
        (video / "script.json").write_text(json.dumps(script, indent=2, ensure_ascii=False) + "\n")
    return changes


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    flags = {a for a in argv if a.startswith("--")}
    video, _ = kitlib.find_video([a for a in argv if not a.startswith("--")], ctx().path("videos"))
    if video is None:
        if "--gate" in flags:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if "--fix" in flags and "--rendered" not in flags:
        for line in fix_short(video):
            print("fixed: " + line)
    fails, warns, notes = rendered(video) if "--rendered" in flags else check(video)
    if "--json" in flags:  # the same results, machine-read (inkframe reviewer runs `check <video> --json`)
        print(json.dumps({"verdict": "fail" if fails else "warn" if warns else "pass", "fails": fails, "warns": warns, "notes": notes,
                          "readcheck": [w for w in warns if w.startswith("readcheck ")]}))
        return 1 if fails else 0
    for n in notes:
        print(n)
    return kitlib.emit(fails, warns, "script on the render" if "--rendered" in flags else "script")


if __name__ == "__main__":
    sys.exit(main())
