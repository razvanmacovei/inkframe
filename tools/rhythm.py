"""The rhythm check: does the narration breathe, and does each shot say one thing?

Usage: inkframe rhythm <video> [--script] [--gate]

Two modes:
  script    (before any voice, or --script): the rhythm fields are valid ("pace", "pause", inline
            marks), each scene plans at least one slow moment, no beat packs too many numbers, and
            the voice speed is not over 1.0 (say less before speaking faster).
  timeline  (after inkframe voice): words per minute overall and over a sliding window, the
            breaths (silences of at least breathS), the longest stretch with no breath, how uniform
            the beat pauses are, numbers per minute, the shortest shots, and, when the framing check
            wrote build/qa/onscreen.json, the text labels each shot shows.

Thresholds: the qa module setting "rhythm" (profiles may override any key). Every finding is a WARN
unless "strict" is true, then it is a FAIL. Writes build/qa/rhythm.txt and build/qa/rhythm.json.
Ideas and numbers: docs/pacing.md.
"""
from __future__ import annotations

import json
import re
import statistics as st
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pacing  # noqa: E402

DEFAULTS = {
    "strict": False,
    "targetWpm": [130, 165],     # the comfortable range for the whole narration
    "windowS": 30,               # the sliding window for the local rate
    "maxWindowWpm": 185,         # over this in any window: a rushed stretch
    "breathS": 0.6,              # a silence at least this long is a breath
    "maxNoBreathS": 30,          # the longest stretch of narration with no breath
    "minGapSpread": 0.06,        # the standard deviation of the beat pauses under this: one fixed gap, no rhythm
    "numbersWindowS": 60,
    "maxNumbersPerMin": 10,      # numbers said in any minute (a proxy for facts per minute)
    "maxNumbersPerBeat": 2,      # one idea per beat: more numbers than this in one beat is a list
    "minShotS": 1.5,             # a shot shorter than this reads as a flash
    "maxLabelsPerShot": 2,       # distinct text labels one shot shows (needs build/qa/onscreen.json)
    "minSlowPerScene": 1,        # planned slow moments per scene (pace, pause, a mark, a reveal)
    "maxVoiceSpeed": 1.0,
}
NUM_WORDS = ("zero two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
             "seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand "
             "million billion trillion half third quarter percent dozen").split()
NUM_RX = re.compile(r"\b(?:\d[\d,.]*%?|" + "|".join(NUM_WORDS) + r")\b", re.I)


def numbers_in(text: str) -> int:
    """Numbers said in a text: digits, and number words (a run like "forty six" counts once)."""
    n, prev_end = 0, -10
    for m in NUM_RX.finditer(pacing.strip_marks(text)[0]):
        if m.start() - prev_end > 2:  # not joined to the number before it by one space or a hyphen
            n += 1
        prev_end = m.end()
    return n


def mmss(x: float) -> str:
    return f"{int(x // 60)}:{x % 60:04.1f}"


def settings(c=None) -> dict:
    got = (c.setting("qa", "rhythm") if c else None) or {}
    return {**DEFAULTS, **{k: v for k, v in got.items() if not str(k).startswith("_")}}


# ------------------------------------------------------------------ script mode
def planned_slow(b: dict) -> bool:
    return bool(b.get("pace") in ("breath", "slow", "hold") or isinstance(b.get("pause"), (int, float))
                or pacing.strip_marks(b.get("text", ""))[1] or any(b.get(k) for k in pacing.REVEAL_KEYS))


def check_script(script: dict, s: dict, r: dict, voice_speed: float | None = None) -> list[tuple[str, str]]:
    """[(level, message)]: "ok" findings are passes, "bad" ones warnings (or failures when strict)."""
    out = []
    bad_fields = []
    for sc in script.get("scenes") or []:
        for i, b in enumerate(sc.get("beats") or []):
            if not isinstance(b, dict):
                continue
            where = f"{sc.get('id')}[{i}]"
            if "pace" in b and b["pace"] not in pacing.PACES:
                bad_fields.append(f'{where} pace "{b["pace"]}" (want one of {", ".join(pacing.PACES)})')
            p = b.get("pause")
            if "pause" in b and (isinstance(p, bool) or not isinstance(p, (int, float)) or p < 0 or p > float(r["maxPause"])):
                bad_fields.append(f"{where} pause {p!r} (want seconds, 0 to {r['maxPause']})")
            for m in re.findall(r"\[[^\]]*\]", b.get("text", "")):
                if not pacing.MARK_RX.fullmatch(m):
                    bad_fields.append(f"{where} mark {m} (want [breath], [hold], [pause] or [pause 0.8])")
    out += [("bad", f"rhythm field: {x}") for x in bad_fields] or [("ok", "rhythm fields valid")]
    if script.get("format") != "short":
        for sc in script.get("scenes") or []:
            beats = [b if isinstance(b, dict) else {"text": b} for b in sc.get("beats") or []]
            slow = sum(planned_slow(b) for b in beats)
            if beats and slow < int(s["minSlowPerScene"]):
                out.append(("bad", f"scene {sc.get('id')}: no planned slow moment in {len(beats)} beats "
                                   "(give one beat a pace, a pause, a [breath] or mark the reveal)"))
    dense = []
    for sc in script.get("scenes") or []:
        for i, b in enumerate(sc.get("beats") or []):
            text = b if isinstance(b, str) else b.get("text", "")
            n = numbers_in(text)
            if n > int(s["maxNumbersPerBeat"]):
                dense.append(f"{sc.get('id')}[{i}] says {n} numbers: {pacing.strip_marks(text)[0][:70]}")
    out += [("bad", f"one idea per beat: {x}") for x in dense] or [("ok", f"no beat says more than {s['maxNumbersPerBeat']} numbers")]
    if voice_speed is not None and voice_speed > float(s["maxVoiceSpeed"]) + 1e-9:
        out.append(("bad", f"voice speed {voice_speed} is over {s['maxVoiceSpeed']}: say less before speaking faster"))
    return out


# ------------------------------------------------------------------ timeline mode
def words_of(tl: dict) -> list[dict]:
    return [w for sc in tl.get("scenes") or [] for b in sc.get("beats") or [] for w in b.get("words") or []]


def windows(times: list[float], total: float, size: float, step: float = 5.0) -> list[tuple[float, int]]:
    """[(window start, events inside)] for windows of `size` seconds every `step` seconds."""
    out, x = [], 0.0
    while x + size <= total + 1e-6 or not out:
        out.append((x, sum(1 for t in times if x <= t < x + size)))
        x += step
        if x + size > total + 1e-6:
            break
    return out


def spans(starts: list[float], size: float) -> list[tuple[float, float]]:
    """Overlapping windows merged into time ranges."""
    out: list[list[float]] = []
    for x in sorted(starts):
        if out and x <= out[-1][1]:
            out[-1][1] = x + size
        else:
            out.append([x, x + size])
    return [(a, b) for a, b in out]


def metrics(tl: dict, script: dict | None, s: dict) -> dict:
    words = words_of(tl)
    beats = [(sc["id"], i, b) for sc in tl.get("scenes") or [] for i, b in enumerate(sc.get("beats") or [])]
    if not words:
        return {"words": 0}
    first, last = words[0]["s"], words[-1]["e"]
    span = max(1e-6, last - first)
    gaps = [words[k + 1]["s"] - words[k]["e"] for k in range(len(words) - 1)]
    breath = float(s["breathS"])
    # the longest stretch with no breath
    run, longest, run_start, longest_at = 0.0, 0.0, first, first
    for k, g in enumerate(gaps):
        if g >= breath:
            run_start = words[k + 1]["s"]
        run = words[k + 1]["e"] - run_start
        if run > longest:
            longest, longest_at = run, run_start
    # the pause after each beat, before the next one inside the same scene
    beat_gaps = []
    for sc in tl.get("scenes") or []:
        bs = sc.get("beats") or []
        for a, b in zip(bs, bs[1:]):
            if a.get("words") and b.get("words"):
                beat_gaps.append(b["words"][0]["s"] - a["words"][-1]["e"])
    size = float(s["windowS"])
    wins = windows([w["s"] for w in words], last, size)
    wpm = [(x, n * 60.0 / size) for x, n in wins]
    rushed = spans([x for x, v in wpm if v > float(s["maxWindowWpm"])], size)
    nums = []
    for _, _, b in beats:
        n = numbers_in(b.get("text", ""))
        nums += [b["start"]] * n
    nsize = float(s["numbersWindowS"])
    nwins = [(x, n * 60.0 / nsize) for x, n in windows(nums, last, nsize)]
    dense = spans([x for x, v in nwins if v > float(s["maxNumbersPerMin"])], nsize)
    shots = []
    for k, (sid, i, b) in enumerate(beats):
        end = beats[k + 1][2]["start"] if k + 1 < len(beats) else float(tl.get("total") or b["start"] + b["dur"])
        shots.append((sid, i, b["start"], end - b["start"]))
    lens = [x[3] for x in shots]
    return {
        "words": len(words), "narrationS": round(span, 2), "wpm": round(len(words) / span * 60, 1),
        "maxWindowWpm": round(max(v for _, v in wpm), 1), "rushed": rushed,
        "breaths": sum(1 for g in gaps if g >= breath), "breathsPerMin": round(sum(1 for g in gaps if g >= breath) / span * 60, 2),
        "longestNoBreathS": round(longest, 1), "longestNoBreathAt": longest_at,
        "beatGapMean": round(st.mean(beat_gaps), 3) if beat_gaps else 0, "beatGapSd": round(st.pstdev(beat_gaps), 3) if len(beat_gaps) > 1 else 0,
        "beatGapMax": round(max(beat_gaps), 2) if beat_gaps else 0,
        "numbersPerMin": round(len(nums) / span * 60, 1), "denseNumbers": dense,
        "shots": len(shots), "shotMeanS": round(st.mean(lens), 2), "shotMedianS": round(st.median(lens), 2),
        "shotSdS": round(st.pstdev(lens), 2), "shortShots": [(sid, i, round(a, 2), round(d, 2)) for sid, i, a, d in shots if d < float(s["minShotS"])],
    }


def check_timeline(tl: dict, script: dict | None, s: dict, onscreen: dict | None = None) -> tuple[list[tuple[str, str]], dict]:
    m = metrics(tl, script, s)
    if not m["words"]:
        return [("bad", "the timeline has no words")], m
    out = []
    lo, hi = s["targetWpm"]
    line = f"{m['wpm']} words per minute over {mmss(m['narrationS'])} of narration (target {lo} to {hi})"
    out.append(("ok" if lo <= m["wpm"] <= hi else "bad", line))
    if m["rushed"]:
        where = ", ".join(f"{mmss(a)}-{mmss(b)}" for a, b in m["rushed"])
        out.append(("bad", f"rushed: over {s['maxWindowWpm']} words per minute in a {s['windowS']}s window at {where} (peak {m['maxWindowWpm']})"))
    else:
        out.append(("ok", f"no {s['windowS']}s window over {s['maxWindowWpm']} words per minute (peak {m['maxWindowWpm']})"))
    out.append(("ok" if m["longestNoBreathS"] <= float(s["maxNoBreathS"]) else "bad",
                f"longest stretch with no breath (a silence of {s['breathS']}s): {m['longestNoBreathS']}s from {mmss(m['longestNoBreathAt'])} "
                f"(limit {s['maxNoBreathS']}s; {m['breaths']} breaths, {m['breathsPerMin']} per minute)"))
    if m["beatGapSd"] < float(s["minGapSpread"]):
        out.append(("bad", f"every beat pause is the same ({m['beatGapMean']}s, spread {m['beatGapSd']}s): no rhythm. "
                           "Mark reveals, give beats a pace or a pause, or turn on core rhythm.auto"))
    else:
        out.append(("ok", f"beat pauses vary (mean {m['beatGapMean']}s, spread {m['beatGapSd']}s, longest {m['beatGapMax']}s)"))
    if m["denseNumbers"]:
        where = ", ".join(f"{mmss(a)}-{mmss(b)}" for a, b in m["denseNumbers"])
        out.append(("bad", f"too many numbers: over {s['maxNumbersPerMin']} per minute at {where} ({m['numbersPerMin']} per minute overall)"))
    else:
        out.append(("ok", f"{m['numbersPerMin']} numbers per minute, no minute over {s['maxNumbersPerMin']}"))
    if m["shortShots"]:
        out.append(("bad", f"{len(m['shortShots'])} shots under {s['minShotS']}s: " + ", ".join(f"{a}[{b}] at {mmss(t)} ({d}s)" for a, b, t, d in m["shortShots"][:6])))
    out.append(("ok", f"{m['shots']} shots, mean {m['shotMeanS']}s, median {m['shotMedianS']}s, spread {m['shotSdS']}s"))
    if onscreen:
        busy = [(k, v) for k, v in (onscreen.get("beats") or {}).items() if len(v) > int(s["maxLabelsPerShot"])]
        if busy:
            out.append(("bad", f"{len(busy)} shots show more than {s['maxLabelsPerShot']} text labels: "
                               + ", ".join(f"{k} ({len(v)})" for k, v in busy[:6])))
        else:
            out.append(("ok", f"no shot shows more than {s['maxLabelsPerShot']} text labels"))
    return out, m


def lines_of(found: list[tuple[str, str]], strict: bool) -> list[str]:
    word = "FAIL" if strict else "WARN"
    return [f"{'PASS' if lvl == 'ok' else word} rhythm: {msg}" for lvl, msg in found]


def voice_speed(c, script: dict | None = None) -> float | None:
    """The speed this video is voiced at: the default provider's settings with the script's own voice
    fields merged over them (the same resolution as the voice stage, tools/tts.py pick_provider)."""
    try:
        v = c.voice()
        p = (v.get("providers") or {}).get(v.get("default")) or {}
        if script is not None:
            import tts  # noqa: PLC0415 (only for the resolution of the script's voice fields)
            _, p, _ = tts.pick_provider(script, v)
    except (Exception, SystemExit):  # noqa: BLE001 (no voice config: nothing to say about speed)
        return None
    if p.get("kind") == "edge":
        return None
    vs = p.get("voice_settings") if isinstance(p.get("voice_settings"), dict) else {}
    sp = vs.get("speed", p.get("speed"))
    return float(sp) if isinstance(sp, (int, float)) else None


def main(argv: list[str] | None = None) -> int:
    from _ctx import ctx
    args = list(sys.argv[1:] if argv is None else argv)
    script_only = "--script" in args
    pos = [a for a in args if not a.startswith("--")]
    c = ctx(Path(pos[0]).resolve()) if pos else ctx()
    video = c.video
    if video is None or not (video / "script.json").exists():
        print("FAIL rhythm: no video given (a folder with script.json)")
        return 1
    s = settings(c)
    script = json.loads((video / "script.json").read_text())
    r = pacing.rhythm(script, c.module("core"))
    found = check_script(script, s, r, voice_speed(c, script))
    tl_path = video / "timeline.json"
    m = None
    if not script_only and tl_path.exists():
        onscreen_path = video / "build" / "qa" / "onscreen.json"
        onscreen = json.loads(onscreen_path.read_text()) if onscreen_path.exists() else None
        more, m = check_timeline(json.loads(tl_path.read_text()), script, s, onscreen)
        found += more
    lines = lines_of(found, bool(s["strict"]))
    out = video / "build" / "qa"
    out.mkdir(parents=True, exist_ok=True)
    (out / "rhythm.txt").write_text("\n".join(lines) + "\n")
    (out / "rhythm.json").write_text(json.dumps({"settings": s, "metrics": m}, indent=1))
    for ln in lines:
        print(ln)
    failed = any(ln.startswith("FAIL") for ln in lines)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
