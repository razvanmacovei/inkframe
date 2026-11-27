"""The sound script: the `sound` fields of script.json, their validation, and cue placement.

Schema (everything is optional; a video with no sound fields gets narration, default music, no cues):

  script.json
    "sound": {"music": "library" | "synth" | false,     where music comes from for this video
              "sfx":   "library" | "synth" | false,     where cues and beds come from
              "mood":  "<music name>",                  music of the first scene (default: setting defaultMood)
              "cues":  [{"cue": "<name>", "t": 12.4, "db"?, "priority"?, "synth"?, "tags"?}]}   absolute seconds
    "music": false                                      the core switch: no music at all

  a scene
    "sound": {"music": "<music name>" | false | {"music": "<music name>", "db": 0},
              "bed":   "<bed name>"   | false | {"bed": "<bed name>", "db": 0, "tags": ["..."]}}
    A scene without sound.music keeps the music of the scene before it. A bed never carries over.

  a beat
    "sound": "cut"                                      a motivated silence under this beat
           | [cue, ...]
           | {"cut": true | {"name": "...", "out": 0.25, "in": 0.8}, "cues": [cue, ...]}
    cue:     "<name>" | {"cue": "<name>", "at": "before" | "after" | "word:N" | seconds,
                         "db": number, "priority": "low" | "normal" | "high",
                         "synth": "<synth kind>", "tags": ["..."]}

Names. A cue name is "asset:<library id>", "intent:<cue intent>" or "synth:<kind>"; a bare name is
looked up in that order (library id, intent, synth kind). A music name is a music intent (a
mood), a library music id, or "synth:<mood>". A bed name is a bed intent, a library id, or
"synth:<bed kind>". "synth" on a cue names the stand-in used when the project runs sfx as synth.

at (default "before"):
  "before"  a cue that may overlap the voice lands on the beat's first word; a pause-only cue
            lands just before it
  "after"   just after the beat's last word
  "word:N"  on the start of word N of the beat (0-based)
  seconds   that many seconds after the beat's first word (may be negative)

db is the level of the cue: its loudest 50 ms relative to the level of the voice while it speaks.
On music and beds, db is an offset from the configured level under the voice.
priority decides who stays when two cues collide, and a "high" pause-only cue that finds no
voice-free gap is kept on the voice instead of being dropped.
"""
import difflib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent / "synth"))
import library  # noqa: E402
import beds as synth_beds  # noqa: E402
import music as synth_music  # noqa: E402
import sfx as synth_sfx  # noqa: E402

MODES = ("library", "synth", False)
PRIORITIES = {"low": 0, "normal": 1, "high": 2}
STINGERS = {"stinger": "reveal", "stinger-payoff": "payoff"}  # synth cue kinds rendered by the music synth
CUE_KEYS = {"cue", "at", "db", "priority", "synth", "tags"}
TOP_CUE_KEYS = {"cue", "t", "db", "priority", "synth", "tags"}

DEFAULTS = {
    "lufs": -14.0, "lufsTolerance": 0.3, "lufsGateTolerance": 1.0, "truePeakDb": -1.5, "truePeakMax": -1.0, "monoLossMaxDb": 3.0,
    "musicUnderDb": 20.0, "bedUnderDb": 20.0, "duckDb": 6.0, "duckAttack": 0.06, "duckRelease": 0.45, "duckHold": 0.15,
    "moodXfade": 2.5, "musicFadeIn": 2.0, "musicFadeOut": 3.0, "bedFade": 1.0, "cutFadeOut": 0.25, "cutFadeIn": 0.8,
    "cueDbMin": -36.0, "cueDbMax": 0.0, "beforeLead": 0.12, "pauseNeed": 0.25, "pauseMoveMax": 1.2, "minCueGap": 0.15,
    "tailWarn": 0.75, "varyTakes": 4, "maxRepeats": 3, "defaultMood": "calm", "timelineCues": True, "minFreeGb": 3.0,
}


class ScriptError(Exception):
    """The sound script is not valid. `errors` holds every problem found."""

    def __init__(self, errors):
        super().__init__("; ".join(errors))
        self.errors = errors


def synth_cue_kinds():
    return list(synth_sfx.KINDS) + list(STINGERS)


def _suggest(name, options):
    close = difflib.get_close_matches(name, list(options), n=3, cutoff=0.6)
    return f" Did you mean: {', '.join(close)}?" if close else ""


# names ------------------------------------------------------------------------------------
def classify_cue(name, lock, profiles):
    """('asset', id) | ('intent', name) | ('synth', kind), or raise ValueError with the reason."""
    kind, _, rest = name.partition(":")
    if rest and kind in ("asset", "intent", "synth"):
        order, name = [kind], rest
    else:
        order = ["asset", "intent", "synth"]
    wrong = library.find_intent(name, None, profiles)
    for how in order:
        if how == "asset" and name in lock["by_id"]:
            if lock["by_id"][name]["kind"] == "music":
                raise ValueError(f"'{name}' is a music track: name it in a scene's sound.music")
            return "asset", name
        if how == "intent":
            found = library.find_intent(name, "cues", profiles)
            if found:
                return "intent", found[1]
        if how == "synth" and name in synth_cue_kinds():
            return "synth", name
    if wrong:
        field = "music" if wrong[0] == "music" else "bed"
        raise ValueError(f"'{name}' is a {field} intent, not a cue: put it in the scene's sound.{field}")
    options = library.intent_names("cues", profiles) + synth_cue_kinds()
    raise ValueError(f"unknown cue '{name}' (not a library asset id, a cue intent or a synth kind).{_suggest(name, options)}")


def classify_music(name, lock, profiles):
    kind, _, rest = name.partition(":")
    if kind == "synth" and rest:
        if rest in synth_music.MOODS:
            return "synth", rest
        raise ValueError(f"unknown synth mood '{rest}' (have: {', '.join(synth_music.MOODS)})")
    name = rest if kind in ("asset", "intent") and rest else name
    asset = lock["by_id"].get(name)
    if asset:
        if asset["kind"] != "music":
            raise ValueError(f"'{name}' is not a music track (it is a {asset['kind']})")
        return "asset", name
    found = library.find_intent(name, "music", profiles)
    if found:
        return "intent", found[1]
    raise ValueError(f"unknown music '{name}' (not a mood or a library music id).{_suggest(name, library.intent_names('music', profiles))}")


def classify_bed(name, lock, profiles):
    kind, _, rest = name.partition(":")
    if kind == "synth" and rest:
        if rest in synth_beds.KINDS:
            return "synth", rest
        raise ValueError(f"unknown synth bed '{rest}' (have: {', '.join(synth_beds.KINDS)})")
    name = rest if kind in ("asset", "intent") and rest else name
    asset = lock["by_id"].get(name)
    if asset:
        if asset["kind"] == "music":
            raise ValueError(f"'{name}' is a music track: name it in sound.music")
        return "asset", name
    found = library.find_intent(name, "beds", profiles)
    if found:
        return "intent", found[1]
    raise ValueError(f"unknown bed '{name}' (not a bed intent or a library id).{_suggest(name, library.intent_names('beds', profiles) + ['synth:' + k for k in synth_beds.KINDS])}")


# parsing and validation -------------------------------------------------------------------------
def _number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _parse_cue(raw, where, errors, lock, profiles, top=False):
    cue = {"cue": raw} if isinstance(raw, str) else raw
    if not isinstance(cue, dict) or not isinstance(cue.get("cue"), str) or not cue["cue"]:
        errors.append(f"{where}: a cue is a name or an object with \"cue\" (got {raw!r})")
        return None
    allowed = TOP_CUE_KEYS if top else CUE_KEYS
    extra = sorted(set(cue) - allowed)
    if extra:
        errors.append(f"{where}: unknown key {', '.join(extra)} (allowed: {', '.join(sorted(allowed))})")
    out = {"name": cue["cue"], "at": cue.get("at", "before"), "db": cue.get("db"), "priority": cue.get("priority", "normal"),
           "synth": cue.get("synth"), "tags": cue.get("tags") or [], "where": where}
    try:
        out["how"], out["target"] = classify_cue(cue["cue"], lock, profiles)
    except ValueError as e:
        errors.append(f"{where}: {e}")
    if top:
        if not _number(cue.get("t")) or cue["t"] < 0:
            errors.append(f"{where}: a top-level cue needs \"t\", a time in seconds (got {cue.get('t')!r})")
        out["at"] = None
        out["t"] = cue.get("t")
    else:
        at = out["at"]
        word = isinstance(at, str) and at.startswith("word:") and at[5:].isdigit()
        if not (at in ("before", "after") or word or _number(at)):
            errors.append(f"{where}: \"at\" is \"before\", \"after\", \"word:N\" or a number of seconds (got {at!r})")
    if out["db"] is not None and not _number(out["db"]):
        errors.append(f"{where}: \"db\" is a number (got {out['db']!r})")
    if out["priority"] not in PRIORITIES:
        errors.append(f"{where}: \"priority\" is low, normal or high (got {out['priority']!r})")
    if out["synth"] is not None and out["synth"] not in synth_cue_kinds():
        errors.append(f"{where}: \"synth\" names a synth kind (got {out['synth']!r}).{_suggest(str(out['synth']), synth_cue_kinds())}")
    if not isinstance(out["tags"], list) or not all(isinstance(t, str) for t in out["tags"]):
        errors.append(f"{where}: \"tags\" is a list of words")
        out["tags"] = []
    return out


def _parse_layer(raw, key, classify, where, errors, lock, profiles):
    """A scene's music or bed: None (not set), False (off) or {"name", "how", "target", "db", "tags"}."""
    if raw is None:
        return None
    if raw is False:
        return False
    spec = {key: raw} if isinstance(raw, str) else raw
    if not isinstance(spec, dict) or not isinstance(spec.get(key), str) or not spec[key]:
        errors.append(f"{where}: {key} is a name, false, or an object with \"{key}\" (got {raw!r})")
        return None
    extra = sorted(set(spec) - {key, "db", "tags"})
    if extra:
        errors.append(f"{where}: unknown key {', '.join(extra)} (allowed: {key}, db, tags)")
    out = {"name": spec[key], "db": spec.get("db", 0.0), "tags": spec.get("tags") or []}
    if not _number(out["db"]):
        errors.append(f"{where}: \"db\" is a number (got {out['db']!r})")
        out["db"] = 0.0
    try:
        out["how"], out["target"] = classify(spec[key], lock, profiles)
    except ValueError as e:
        errors.append(f"{where}: {e}")
        return None
    return out


def parse(script, lock=None, profiles=None):
    """Read and validate the sound script. Returns a plan, or raises ScriptError listing every
    problem with its place in script.json."""
    lock = lock or library.load_lock()
    profiles = profiles or library.load_profiles()
    errors = []
    top = script.get("sound")
    if top is None:
        top = {}
    if not isinstance(top, dict):
        errors.append(f"sound: an object with music, sfx, mood, cues (got {top!r})")
        top = {}
    extra = sorted(set(top) - {"music", "sfx", "mood", "cues"})
    if extra:
        errors.append(f"sound: unknown key {', '.join(extra)} (allowed: music, sfx, mood, cues)")
    for key in ("music", "sfx"):
        if key in top and top[key] not in MODES:
            errors.append(f"sound.{key}: \"library\", \"synth\" or false (got {top[key]!r})")
    plan = {"modes": {k: top[k] for k in ("music", "sfx") if k in top and top[k] in MODES}, "scenes": [], "cues": [], "mood": None}
    if script.get("music") is False:
        plan["modes"]["music"] = False
    if top.get("mood") is not None:
        plan["mood"] = _parse_layer(top["mood"], "music", classify_music, "sound.mood", errors, lock, profiles)
    cues = top.get("cues") or []
    if not isinstance(cues, list):
        errors.append("sound.cues: a list of cues with \"t\"")
        cues = []
    for i, raw in enumerate(cues):
        cue = _parse_cue(raw, f"sound.cues[{i}]", errors, lock, profiles, top=True)
        if cue:
            cue.update(scene="top", beat=0, index=i)
            plan["cues"].append(cue)
    scenes = script.get("scenes")
    if not isinstance(scenes, list):
        errors.append("scenes: missing")
        scenes = []
    for si, scene in enumerate(scenes):
        sid = scene.get("id", si) if isinstance(scene, dict) else si
        here = f"scenes[{si}] '{sid}'"
        s = (scene.get("sound") if isinstance(scene, dict) else None) or {}
        if not isinstance(s, dict):
            errors.append(f"{here}.sound: an object with music and bed (got {s!r})")
            s = {}
        extra = sorted(set(s) - {"music", "bed"})
        if extra:
            errors.append(f"{here}.sound: unknown key {', '.join(extra)} (allowed: music, bed)")
        out = {"id": sid, "music": _parse_layer(s.get("music"), "music", classify_music, f"{here}.sound.music", errors, lock, profiles),
               "bed": _parse_layer(s.get("bed"), "bed", classify_bed, f"{here}.sound.bed", errors, lock, profiles), "beats": []}
        for bi, beat in enumerate((scene.get("beats") if isinstance(scene, dict) else None) or []):
            where = f"{here} beats[{bi}].sound"
            raw = beat.get("sound") if isinstance(beat, dict) else None
            b = {"cut": None, "cues": []}
            if raw == "cut":
                raw = {"cut": True}
            if isinstance(raw, list):
                raw = {"cues": raw}
            if raw is not None and not isinstance(raw, dict):
                errors.append(f"{where}: \"cut\", a list of cues, or an object with cut and cues (got {raw!r})")
                raw = None
            if raw:
                extra = sorted(set(raw) - {"cut", "cues"})
                if extra:
                    errors.append(f"{where}: unknown key {', '.join(extra)} (allowed: cut, cues)")
                cut = raw.get("cut")
                if cut:
                    cut = {} if cut is True else cut
                    if not isinstance(cut, dict) or set(cut) - {"name", "out", "in"} or not all(_number(cut[k]) and cut[k] >= 0 for k in ("out", "in") if k in cut):
                        errors.append(f"{where}.cut: true, or an object with name, out and in (seconds)")
                    else:
                        b["cut"] = {"name": cut.get("name") or f"{sid}[{bi}]", "out": cut.get("out"), "in": cut.get("in")}
                if not isinstance(raw.get("cues") or [], list):
                    errors.append(f"{where}.cues: a list of cues")
                else:
                    for ci, c in enumerate(raw.get("cues") or []):
                        cue = _parse_cue(c, f"{where}[{ci}]", errors, lock, profiles)
                        if cue:
                            cue.update(scene=sid, scene_index=si, beat=bi, index=ci)
                            b["cues"].append(cue)
            out["beats"].append(b)
        plan["scenes"].append(out)
    if errors:
        raise ScriptError(errors)
    return plan


def check_timeline(plan, timeline):
    """Problems between the plan and timeline.json: (errors, warnings)."""
    errors, warnings = [], []
    scenes = timeline.get("scenes") or []
    if len(scenes) != len(plan["scenes"]):
        errors.append(f"timeline.json has {len(scenes)} scene(s), script.json has {len(plan['scenes'])}: run the voice step again")
        return errors, warnings
    for ps, ts in zip(plan["scenes"], scenes):
        if len(ps["beats"]) != len(ts.get("beats") or []):
            errors.append(f"scene '{ps['id']}': timeline.json has {len(ts.get('beats') or [])} beat(s), script.json has {len(ps['beats'])}: run the voice step again")
            continue
        for pb, tb in zip(ps["beats"], ts["beats"]):
            for cue in pb["cues"]:
                at = cue["at"]
                if isinstance(at, str) and at.startswith("word:") and int(at[5:]) >= len(tb.get("words") or []):
                    warnings.append(f"{cue['where']}: word:{at[5:]} is past the beat's {len(tb.get('words') or [])} word(s), using the last word")
    return errors, warnings


# timing -----------------------------------------------------------------------------------------
def speech_intervals(timeline):
    """[(start, end)] of every spoken word, in order."""
    return sorted((w["s"], w["e"]) for sc in timeline["scenes"] for b in sc["beats"] for w in b.get("words") or [])


def voice_free(speech, a, b):
    return all(e <= a or s >= b for s, e in speech)


def nearest_gap(speech, t, need, total, move_max, pad=0.03):
    """The start of the voice-free window of `need` seconds closest to t (within move_max), or None."""
    best = None
    # a window can start right after a word, or end right before one
    for c in [0.0] + [e + pad for _, e in speech] + [s - need - pad for s, _ in speech]:
        if c >= 0.0 and c + need <= total and abs(c - t) <= move_max and voice_free(speech, c, c + need):
            if best is None or abs(c - t) < abs(best - t):
                best = c
    return best


def trigger_time(cue, beat, prev_end, placement, lead=0.12):
    """The time a cue's transient should land on, from its `at` and the beat's word timings."""
    words = beat.get("words") or []
    first = words[0]["s"] if words else beat["start"]
    last = words[-1]["e"] if words else beat["start"] + beat.get("dur", 0.0)
    at = cue["at"]
    if at == "before":
        return first if placement == "overlap" else max(prev_end + 0.03, first - lead)
    if at == "after":
        return last + 0.05
    if isinstance(at, str) and at.startswith("word:"):
        return words[min(int(at[5:]), len(words) - 1)]["s"] if words else first
    return first + float(at)


def place_cues(cues, timeline, settings=None):
    """Give every resolved cue its final time.

    Each cue carries "t" (requested transient time), "placement" ("overlap" | "pause"),
    "priority" and "where", and optionally "length" (seconds). Returns (placed, dropped,
    warnings). A pause-only cue whose start (pauseNeed seconds) sits on the voice moves to the
    nearest voice-free gap, or is dropped (kept when priority is high). A pause-only cue that
    is long enough to run more than tailWarn seconds over the next words gets a warning.
    Two cues closer than minCueGap: the lower priority one is dropped (a tie goes to the cue
    that was not moved, then to the earlier one in the script).
    """
    cfg = {**DEFAULTS, **(settings or {})}
    speech = speech_intervals(timeline)
    total = float(timeline.get("total") or (speech[-1][1] if speech else 0.0))
    placed, dropped, warnings = [], [], []
    for order, cue in enumerate(cues):
        c = dict(cue, requested_t=round(cue["t"], 3), moved=False, order=order)
        t = max(0.0, cue["t"])
        if c["placement"] == "pause" and not voice_free(speech, t - 0.02, t + cfg["pauseNeed"]):
            gap = nearest_gap(speech, t, cfg["pauseNeed"], total, cfg["pauseMoveMax"])
            if gap is not None:
                warnings.append(f"{c['where']}: '{c['name']}' moved from {t:.2f}s to the pause at {gap:.2f}s (it must not sit on the voice)")
                t, c["moved"] = gap, True
            elif PRIORITIES[c["priority"]] >= PRIORITIES["high"]:
                warnings.append(f"{c['where']}: '{c['name']}' has no voice-free pause within {cfg['pauseMoveMax']:g}s of {t:.2f}s; kept on the voice because its priority is high")
            else:
                dropped.append(dict(c, reason="no voice-free pause"))
                warnings.append(f"{c['where']}: '{c['name']}' dropped: no voice-free pause within {cfg['pauseMoveMax']:g}s of {t:.2f}s")
                continue
        c["t"] = round(min(t, max(0.0, total - 0.05)), 3)
        nxt = min((s for s, _ in speech if s >= c["t"]), default=None)
        over = c["t"] + float(c.get("length") or 0.0) - nxt if nxt is not None else 0.0
        if c["placement"] == "pause" and over > cfg["tailWarn"]:
            warnings.append(f"{c['where']}: '{c['name']}' starts in a pause at {c['t']:.2f}s but is {c['length']:.1f}s long: its tail runs {over:.1f}s over the next words")
        placed.append(c)
    placed.sort(key=lambda c: (c["t"], c["order"]))
    kept = []
    for c in placed:
        rival = kept[-1] if kept and c["t"] - kept[-1]["t"] < cfg["minCueGap"] else None
        if rival is None:
            kept.append(c)
            continue
        # the higher priority stays; then the cue that sits where it was asked; then script order
        rank = lambda q: (PRIORITIES[q["priority"]], not q["moved"], -q["order"])  # noqa: E731
        loser, winner = (c, rival) if rank(c) < rank(rival) else (rival, c)
        if loser is rival:
            kept[-1] = c
        dropped.append(dict(loser, reason="collides with a cue of equal or higher priority"))
        warnings.append(f"{loser['where']}: '{loser['name']}' dropped: within {cfg['minCueGap']:g}s of '{winner['name']}' ({winner['where']})")
    for c in kept:
        c.pop("order", None)
    for c in dropped:
        c.pop("order", None)
    return kept, dropped, warnings


def clamp_db(db, where, name, settings, warnings):
    lo, hi = settings["cueDbMin"], settings["cueDbMax"]
    if not lo <= db <= hi:
        warnings.append(f"{where}: '{name}' at {db:g} dB clamped to {lo:g}..{hi:g}")
        return min(hi, max(lo, db))
    return db


def cut_windows(plan, timeline, settings=None):
    """Motivated silences as [(name, start, end, fade_out, fade_in, where)]: the music and the
    beds reach silence at the beat's first word and return after its last word."""
    cfg = {**DEFAULTS, **(settings or {})}
    out = []
    for ps, ts in zip(plan["scenes"], timeline["scenes"]):
        for bi, (pb, tb) in enumerate(zip(ps["beats"], ts["beats"])):
            if pb["cut"]:
                words = tb.get("words") or []
                start = words[0]["s"] if words else tb["start"]
                end = words[-1]["e"] if words else tb["start"] + tb.get("dur", 0.0)
                out.append({"name": pb["cut"]["name"], "start": round(start, 3), "end": round(end, 3),
                            "fade_out": pb["cut"]["out"] if pb["cut"]["out"] is not None else cfg["cutFadeOut"],
                            "fade_in": pb["cut"]["in"] if pb["cut"]["in"] is not None else cfg["cutFadeIn"], "scene": ps["id"], "beat": bi})
    return out
