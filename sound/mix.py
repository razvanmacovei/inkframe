"""inkframe sound <video>: build the sound of a video from its narration and its sound script.

    inkframe sound <video> [--music synth|library] [--no-music] [--sfx synth|library] [--no-sfx]
                           [--repick] [--dry-run]

Reads   audio/narration.wav, timeline.json, script.json (the sound script: sound/soundscript.py)
Writes  audio/music.wav   music and beds, already ducked under the voice
        audio/sfx.wav     the placed cues
        audio/mix.wav     narration + music + beds + cues, at the target loudness (the final audio)
        sound-manifest.json   every library asset and synth cue used, with times, gains and licenses
        credits.md            the credit block for the description (empty when none is required)
        timeline.json "sfx"   the placed cues [{kind, t, db}] (setting timelineCues)

Where the audio comes from: --music / --sfx on the command line, else "sound" in script.json,
else the video's profile, else the project config, else "library". `--music synth` after a
copyright claim swaps the music and nothing else: the cues, their choices and sfx.wav stay
byte for byte the same.

Choices made from an intent (which library file plays for "reveal") are recorded in the manifest
and reused on the next run, so the mix is stable. --repick forgets them.
"""
import argparse
import hashlib
import json
import os
import sys
import tempfile
from collections import Counter
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "synth"), str(HERE.parent / "tools")]
import credits  # noqa: E402
import dsp  # noqa: E402
import library  # noqa: E402
import soundscript as ss  # noqa: E402
import beds as synth_beds  # noqa: E402
import music as synth_music  # noqa: E402
import sfx as synth_sfx  # noqa: E402

SR = dsp.SR
WORK_DB = -20.0  # every music track and bed is brought to this active level before its mix gain
LIBRARY_CMDS = ("fetch", "verify", "search", "show", "recommend", "intents", "status")


class MixError(Exception):
    pass


# configuration ----------------------------------------------------------------------------------
def settings_from(module_settings):
    cfg = dict(ss.DEFAULTS)
    cfg.update({k: v for k, v in (module_settings or {}).items() if k in ss.DEFAULTS})
    return cfg


def resolve_modes(cli, script_modes, profile_sound, project_sound):
    """Where music and sfx come from. First hit wins: command line, script.json, the video's
    profile, the project config, then "library"."""
    out = {}
    for key in ("music", "sfx"):
        for source in (cli, script_modes, profile_sound, project_sound):
            if isinstance(source, dict) and source.get(key) in ss.MODES:
                out[key] = source[key]
                break
        else:
            out[key] = "library"
    return out


def video_seed(video, script):
    text = str(script.get("title") or Path(video).name)
    return int.from_bytes(hashlib.sha256(text.encode()).digest()[:4], "big")


# resolving names to sounds ----------------------------------------------------------------------
class Resolver:
    """Turns the names of the sound script into library assets or synth kinds, the same way on
    every run: recorded choices first, then a deterministic pick."""

    def __init__(self, lock, profiles, modes, cfg, seed, previous=None):
        self.lock, self.profiles, self.modes, self.cfg, self.seed = lock, profiles, modes, cfg, seed
        self.previous = previous or {}
        self.choices = {}
        self.warnings = []
        self.gaps = []
        self.intent_uses = Counter()
        self.synth_uses = Counter()

    def _recorded(self, key, candidates):
        aid = self.previous.get(key)
        return aid if aid in {a["id"] for _, a in candidates} else None

    def _synth_cue(self, kind, base):
        take = 0
        if kind not in ss.STINGERS:
            take = self.synth_uses[kind] % max(1, self.cfg["varyTakes"])
            self.synth_uses[kind] += 1
            _, db, placement, align, _ = synth_sfx.KINDS[kind]
        else:
            db, placement, align = -11, "pause", "onset"
        return {"source": "synth", "kind": kind, "take": take, "db": base.get("db", db), "placement": base.get("placement", placement), "align": align}

    def cue(self, cue):
        """A resolved cue, or None when it is skipped (the reason goes to warnings)."""
        where, name, mode = cue["where"], cue["name"], self.modes["sfx"]
        if mode is False:
            return None
        how, target = cue["how"], cue["target"]
        if how == "synth":
            return self._synth_cue(target, {})
        if how == "asset":
            if mode == "synth":
                if cue["synth"]:
                    return self._synth_cue(cue["synth"], {})
                self.warnings.append(f"{where}: '{name}' is a library file and sfx runs as synth; skipped (give the cue a \"synth\" stand-in)")
                return None
            a = self.lock["by_id"][target]
            long = a["duration"] > 1.0 or a["kind"] == "stinger"
            return {"source": "library", "asset": target, "db": {"transition": -20, "stinger": -11}.get(a["kind"], -14),
                    "placement": "pause" if long else "overlap", "align": "peak" if "motion-transition" in a["roles"] else "onset"}
        definition = self.profiles["cues"][target]
        base = {"db": definition["db"], "placement": definition["placement"]}
        if mode == "synth":
            kind = cue["synth"] or definition.get("synth")
            if not kind:
                self.warnings.append(f"{where}: intent '{target}' has no synth stand-in; skipped")
                self.gaps.append({"where": where, "intent": target, "reason": "no synth stand-in"})
                return None
            return dict(self._synth_cue(kind, base), intent=target)
        rec = library.recommend(target, tags=cue["tags"], n=0, channel="cues", lock=self.lock, profiles=self.profiles)
        if rec["gap"]:
            self.warnings.append(f"{where}: no library sound for '{target}': {rec['gap']}; skipped, nothing substituted")
            self.gaps.append({"where": where, "intent": target, "reason": rec["gap"]})
            return None
        key = f"{cue.get('scene', 'top')}/{cue.get('beat', 0)}/{cue.get('index', 0)}:{target}:{','.join(cue['tags'])}"
        fatigue = f"{target}:{','.join(cue['tags'])}"
        aid = self._recorded(key, rec["candidates"])
        if not aid:  # vary takes: the n-th use of an intent takes the n-th best candidate
            pool = rec["candidates"][: max(1, self.cfg["varyTakes"])]
            aid = pool[self.intent_uses[fatigue] % len(pool)][1]["id"]
        self.intent_uses[fatigue] += 1
        self.choices[key] = aid
        return {"source": "library", "asset": aid, "intent": target, "db": base["db"], "placement": base["placement"],
                "align": definition.get("align", "onset"), "max_play": definition.get("max_play")}

    def music(self, spec):
        """{"source": "library", "asset"} | {"source": "synth", "mood"} | None, plus the mood name."""
        mode = self.modes["music"]
        if mode is False or not spec:
            return None
        how, target = spec["how"], spec["target"]
        if how == "synth":
            return {"source": "synth", "mood": target, "name": spec["name"]}
        if how == "asset":
            if mode == "library":
                return {"source": "library", "asset": target, "name": spec["name"]}
            mood = spec_mood(spec, self.lock, self.profiles, self.cfg["defaultMood"])
            self.warnings.append(f"music '{target}' is a library track and music runs as synth: using the synth mood '{mood}'")
            return {"source": "synth", "mood": mood, "name": spec["name"]}
        definition = self.profiles["music"][target]
        if mode == "synth":
            return {"source": "synth", "mood": definition["synth"], "name": target}
        rec = library.recommend(target, n=0, channel="music", lock=self.lock, profiles=self.profiles)
        if rec["gap"]:
            self.warnings.append(f"no library music for '{target}': {rec['gap']}; that stretch has no music")
            self.gaps.append({"where": "music", "intent": target, "reason": rec["gap"]})
            return None
        key = f"music:{target}"
        aid = self._recorded(key, rec["candidates"])
        if not aid:  # among the best candidates, the video's seed picks one, so videos do not all share a track
            top = rec["candidates"][0][0]
            pool = [a for s, a in rec["candidates"] if s >= top - 2][:3]
            aid = pool[self.seed % len(pool)]["id"]
        self.choices[key] = aid
        return {"source": "library", "asset": aid, "name": target}

    def bed(self, spec, scene_id):
        mode = self.modes["sfx"]
        if mode is False or not spec:
            return None
        how, target = spec["how"], spec["target"]
        if how == "synth":
            return {"source": "synth", "kind": target, "name": spec["name"]}
        if how == "asset":
            if mode == "library":
                return {"source": "library", "asset": target, "name": spec["name"]}
            self.warnings.append(f"scene '{scene_id}': bed '{target}' is a library file and sfx runs as synth; no bed")
            return None
        definition = self.profiles["beds"][target]
        if mode == "synth":
            if not definition.get("synth"):
                self.warnings.append(f"scene '{scene_id}': bed '{target}' has no synth stand-in; no bed")
                self.gaps.append({"where": f"scene '{scene_id}' bed", "intent": target, "reason": "no synth stand-in"})
                return None
            return {"source": "synth", "kind": definition["synth"], "name": target}
        rec = library.recommend(target, tags=spec["tags"], n=0, channel="beds", lock=self.lock, profiles=self.profiles)
        if rec["gap"]:
            self.warnings.append(f"scene '{scene_id}': no library bed for '{target}': {rec['gap']}; no bed, nothing substituted")
            self.gaps.append({"where": f"scene '{scene_id}' bed", "intent": target, "reason": rec["gap"]})
            return None
        key = f"bed:{scene_id}:{target}:{','.join(spec['tags'])}"
        aid = self._recorded(key, rec["candidates"]) or rec["candidates"][0][1]["id"]
        self.choices[key] = aid
        return {"source": "library", "asset": aid, "name": target}


def spec_mood(spec, lock, profiles, default):
    """The synth mood a scene's music stands for. It depends on the script only, never on
    where the music comes from, so synth stingers stay the same when the music is swapped."""
    if not spec:
        return default
    if spec["how"] == "synth":
        return spec["target"]
    if spec["how"] == "intent":
        return profiles["music"][spec["target"]]["synth"]
    moods = [profiles["music"][m]["synth"] for m in lock["by_id"][spec["target"]]["moods"] if m in profiles["music"]]
    return moods[0] if moods else default


def cue_length(r, lock):
    """Seconds a resolved cue plays for (a library file may be capped)."""
    if r["source"] == "library":
        return min(lock["by_id"][r["asset"]]["duration"], r.get("max_play") or 6.0)
    if r["kind"] in ss.STINGERS:
        return 2.5
    return len(synth_sfx.render(r["kind"], r["take"])) / SR


# the plan in time -------------------------------------------------------------------------------
def scene_spans(timeline, total):
    """[(start, end)] per scene: a scene owns the time up to the next scene's first word."""
    starts = [float(s["start"]) for s in timeline["scenes"]]
    if starts:
        starts[0] = 0.0
    return [(a, b) for a, b in zip(starts, starts[1:] + [total])]


def build_plan(plan, timeline, resolver, cfg, total):
    """Resolve the parsed sound script against the timeline: music segments, beds, cues, cuts."""
    spans = scene_spans(timeline, total)
    music, beds, cues = [], [], []
    default = plan["mood"] or {"name": cfg["defaultMood"], "how": "intent", "target": cfg["defaultMood"], "db": 0.0, "tags": []}
    current = default
    prev_end = 0.0
    for si, (ps, ts, (a, b)) in enumerate(zip(plan["scenes"], timeline["scenes"], spans)):
        if ps["music"] is not None:
            current = ps["music"]
        m = resolver.music(current) if current else None
        music.append({"start": a, "end": b, "scene": ps["id"], "db": (current or {}).get("db", 0.0), **(m or {"source": None})})
        bed = resolver.bed(ps["bed"], ps["id"]) if ps["bed"] else None
        if bed:
            beds.append({"start": a, "end": b, "scene": ps["id"], "db": ps["bed"]["db"], **bed})
        mood = spec_mood(current, resolver.lock, resolver.profiles, cfg["defaultMood"])
        for pb, tb in zip(ps["beats"], ts["beats"]):
            for cue in pb["cues"]:
                r = resolver.cue(cue)
                if r:
                    t = ss.trigger_time(cue, tb, prev_end, r["placement"], cfg["beforeLead"])
                    cues.append({**cue, **r, "t": t, "db": ss.clamp_db(cue["db"] if cue["db"] is not None else r["db"], cue["where"], cue["name"], cfg, resolver.warnings),
                                 "mood": mood, "length": cue_length(r, resolver.lock)})
            words = tb.get("words") or []
            prev_end = words[-1]["e"] if words else prev_end
    for cue in plan["cues"]:
        r = resolver.cue(cue)
        if r:
            cues.append({**cue, **r, "t": float(cue["t"]), "db": ss.clamp_db(cue["db"] if cue["db"] is not None else r["db"], cue["where"], cue["name"], cfg, resolver.warnings),
                         "mood": cfg["defaultMood"], "length": cue_length(r, resolver.lock)})
    return music, beds, cues, ss.cut_windows(plan, timeline, cfg)


def merge_music(segments):
    """Join neighbouring scenes that play the same thing at the same level."""
    out = []
    for s in segments:
        key = (s["source"], s.get("asset"), s.get("mood"), s["db"])
        if out and out[-1]["key"] == key and abs(out[-1]["end"] - s["start"]) < 1e-6:
            out[-1]["end"] = s["end"]
            out[-1]["scenes"].append(s["scene"])
        else:
            out.append({**s, "key": key, "scenes": [s["scene"]]})
    return out


# rendering --------------------------------------------------------------------------------------
class Sounds:
    """Decoded library files, each read once."""

    def __init__(self, lock, cache=None, log=print, min_free_gb=3.0):
        self.lock, self.cache, self.log, self.min_free_gb = lock, cache, log, min_free_gb
        self.files, self.audio = {}, {}

    def need(self, asset_ids):
        ids = [i for i in dict.fromkeys(asset_ids) if i not in self.files]
        if ids:
            self.files.update(library.ensure(ids, self.cache, log=self.log, lock=self.lock, min_free_gb=self.min_free_gb))

    def get(self, asset_id):
        if asset_id not in self.audio:
            self.need([asset_id])
            self.audio[asset_id] = dsp.decode(self.files[asset_id])
        return self.audio[asset_id]


def trim_silence(x, floor_db=-55.0):
    """Drop the silent head and tail of a track, so a loop has no hole in it."""
    f = dsp.frame_rms_db(x, hop=0.02)
    loud = np.nonzero(f > max(floor_db, f.max() - 60.0))[0]
    if not len(loud):
        return x
    h = int(SR * 0.02)
    return x[loud[0] * h: (loud[-1] + 1) * h]


def at_work_level(x):
    level = dsp.active_level_db(x)
    return x * dsp.lin(WORK_DB - level) if level > -100 else x


def render_music(segments, total, sounds, cfg, seed, base_db):
    """The music track (before ducking): stereo, each segment at base_db + its own offset,
    crossfaded where the music changes. Returns (audio, manifest rows)."""
    n = int(round(total * SR))
    out = np.zeros((n, 2))
    rows, heads = [], {}
    xf = cfg["moodXfade"]
    merged = [s for s in merge_music(segments)]
    need = Counter()
    for s in merged:
        if s["source"] == "library":
            need[s["asset"]] += int((s["end"] - s["start"] + xf + 1) * SR)
    tracks = {}
    for aid, samples in need.items():
        raw = at_work_level(trim_silence(sounds.get(aid)))
        tracks[aid] = {"audio": dsp.loop_to(raw, samples, 2.0), "seconds": len(raw) / SR}
    for s in merged:
        if not s["source"]:
            continue
        a, b = max(0.0, s["start"] - xf / 2), min(total, s["end"] + xf / 2)
        k = int(round((b - a) * SR))
        gain_db = base_db + s["db"] - WORK_DB
        row = {"start": round(s["start"], 3), "end": round(s["end"], 3), "scenes": s["scenes"], "name": s["name"], "source": s["source"], "gain_db": round(gain_db, 2)}
        if s["source"] == "library":
            head = heads.get(s["asset"], 0)
            part = tracks[s["asset"]]["audio"][head: head + k]
            heads[s["asset"]] = head + k
            asset = sounds.lock["by_id"][s["asset"]]
            row.update(asset=s["asset"], license=asset["license"]["id"], offset=round(head / SR, 3), looped=(head + k) / SR > tracks[s["asset"]]["seconds"])
        else:
            part = synth_music.render_mood(s["mood"], a, b, seed, anchor=s["start"])
            row.update(mood=s["mood"])
        part = dsp.fade(part * dsp.lin(gain_db), 0.0 if a == 0.0 else min(xf, b - a), 0.0 if b >= total else min(xf, b - a), equal_power=True)
        dsp.place(out, part, int(round(a * SR)))
        rows.append(row)
    return dsp.fade(out, cfg["musicFadeIn"], cfg["musicFadeOut"]), rows


def render_beds(beds, total, sounds, cfg, seed, base_db):
    n = int(round(total * SR))
    out = np.zeros((n, 2))
    rows = []
    for b in beds:
        k = int(round((b["end"] - b["start"]) * SR))
        if k <= 0:
            continue
        gain_db = base_db + b["db"] - WORK_DB
        row = {"start": round(b["start"], 3), "end": round(b["end"], 3), "scene": b["scene"], "name": b["name"], "source": b["source"], "gain_db": round(gain_db, 2)}
        if b["source"] == "library":
            raw = trim_silence(sounds.get(b["asset"]))
            part = at_work_level(dsp.loop_to(raw, k, 1.0))
            asset = sounds.lock["by_id"][b["asset"]]
            row.update(asset=b["asset"], license=asset["license"]["id"], looped=k > len(raw))
        else:
            part = at_work_level(synth_beds.render(b["kind"], k / SR, seed))
            row.update(kind=b["kind"])
        dsp.place(out, dsp.fade(part * dsp.lin(gain_db), cfg["bedFade"], cfg["bedFade"]), int(round(b["start"] * SR)))
        rows.append(row)
    return out, rows


def cue_audio(cue, sounds, seed):
    """(stereo clip, index of the sample that lands on the trigger)."""
    if cue["source"] == "library":
        x = sounds.get(cue["asset"])
        cap = cue.get("max_play") or 6.0
        if len(x) > cap * SR:
            x = dsp.fade(x[: int(cap * SR)], 0.0, 0.4)
    elif cue["kind"] in ss.STINGERS:
        x = synth_music.stinger(synth_music.MOODS[cue["mood"]]["chords"][0], ss.STINGERS[cue["kind"]])
    else:
        x = dsp.stereo(synth_sfx.render(cue["kind"], cue["take"], seed))
    return x, (dsp.peak_index(x) if cue["align"] == "peak" else dsp.onset_index(x))


def render_cues(placed, total, sounds, seed, speech_db, warnings):
    """The cue track: every cue at its level, its transient on its time. Returns (audio, rows)."""
    out = np.zeros((int(round(total * SR)), 2))
    rows = []
    for c in placed:
        x, trig = cue_audio(c, sounds, seed)
        gain_db = speech_db + c["db"] - dsp.cue_level_db(x)
        top = dsp.to_db(dsp.peak(x)) + gain_db
        if top > -1.0:  # a very spiky sound: never let one cue clip the mix
            warnings.append(f"{c['where']}: '{c['name']}' lowered by {top + 1.0:.1f} dB to keep its peak under -1 dBFS")
            gain_db -= top + 1.0
        dsp.place(out, x * dsp.lin(gain_db), int(round(c["t"] * SR)) - trig)
        row = {"where": c["where"], "cue": c["name"], "source": c["source"], "t": c["t"], "requested_t": c["requested_t"], "moved": c["moved"],
               "db": round(float(c["db"]), 2), "gain_db": round(float(gain_db), 2), "placement": c["placement"], "priority": c["priority"]}
        if c.get("intent"):
            row["intent"] = c["intent"]
        if c["source"] == "library":
            row.update(asset=c["asset"], license=sounds.lock["by_id"][c["asset"]]["license"]["id"])
        else:
            row.update(kind=c["kind"], take=c["take"])
        rows.append(row)
    return out, rows


def master(mix, path, cfg, log=print):
    """Bring the mix to the target loudness under the true-peak ceiling, write it, and return
    what ffmpeg measures on the written file."""
    target, ceiling = cfg["lufs"], cfg["truePeakDb"]
    probe = Path(tempfile.mkdtemp(prefix="inkframe-sound-")) / "probe.wav"
    try:
        head = max(1.0, dsp.peak(mix) / 0.9)  # the probe must not clip
        dsp.write_wav(probe, mix / head)
        gain_db = target - (dsp.measure(probe)["lufs"] + float(dsp.to_db(head)))
    finally:
        probe.unlink(missing_ok=True)
        probe.parent.rmdir()
    limit_db = ceiling - 0.3
    result = None
    for attempt in range(6):
        dsp.write_wav(path, dsp.limit(mix * dsp.lin(gain_db), limit_db))
        result = dsp.measure(path)
        off, over = target - result["lufs"], result["true_peak"] - ceiling
        log(f"  master pass {attempt + 1}: gain {gain_db:+.2f} dB, limiter at {limit_db:.2f} dBFS -> {result['lufs']:.1f} LUFS, true peak {result['true_peak']:.1f} dBTP")
        if abs(off) <= cfg["lufsTolerance"] and over <= 0:
            break
        if over > 0:
            limit_db -= over + 0.1
        if abs(off) > cfg["lufsTolerance"]:
            gain_db += off
    result.update(target=target, gain_db=round(float(gain_db), 2), limiter_db=round(limit_db, 2))
    return result


# the command ------------------------------------------------------------------------------------
def sha256_file(path):
    return library.sha256_file(path)


def load_json(path, what):
    if not path.exists():
        raise MixError(f"{what} is missing: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def run(video, cli_modes=None, repick=False, dry_run=False, module_settings=None, profile_sound=None, project_sound=None, cache=None, log=print):
    """Mix one video. Returns the manifest (also written to sound-manifest.json)."""
    video = Path(video).resolve()
    cfg = settings_from(module_settings)
    lock, profiles = library.load_lock(), library.load_profiles()
    script = load_json(video / "script.json", "script.json")
    timeline = load_json(video / "timeline.json", "timeline.json (run the voice step first)")
    narration = video / "audio" / "narration.wav"
    if not narration.exists():
        raise MixError(f"audio/narration.wav is missing (run the voice step first): {narration}")
    plan = ss.parse(script, lock, profiles)
    errors, warnings = ss.check_timeline(plan, timeline)
    if errors:
        raise ss.ScriptError(errors)
    modes = resolve_modes(cli_modes, plan["modes"], profile_sound, project_sound)
    manifest_path = video / "sound-manifest.json"
    previous = {}
    if manifest_path.exists() and not repick:
        try:
            previous = json.loads(manifest_path.read_text()).get("choices") or {}
        except ValueError:
            previous = {}
    seed = video_seed(video, script)
    resolver = Resolver(lock, profiles, modes, cfg, seed, previous)
    resolver.warnings += warnings

    voice = dsp.decode(narration, channels=1)
    total = max(float(timeline.get("total") or 0.0), len(voice) / SR)
    music_segs, bed_segs, cues, cuts = build_plan(plan, timeline, resolver, cfg, total)
    placed, dropped, w = ss.place_cues(cues, timeline, cfg)
    resolver.warnings += w
    uses = Counter(c["asset"] for c in placed if c["source"] == "library")
    for aid, count in sorted(uses.items()):
        if count > cfg["maxRepeats"]:
            resolver.warnings.append(f"'{aid}' plays {count} times (more than {cfg['maxRepeats']}): the ear will notice; name other files or add tags")
    log(f"sound: music {modes['music'] or 'off'}, sfx {modes['sfx'] or 'off'}; {len(placed)} cue(s), {len(bed_segs)} bed(s), {len(cuts)} cut(s), {total:.1f}s")
    if dry_run:
        for c in placed:
            log(f"  {c['t']:7.2f}s  {c['name']:<28} -> {c.get('asset') or 'synth:' + c['kind']}  {c['db']:g} dB  {c['where']}")
        for text in dict.fromkeys(resolver.warnings):
            log(f"WARN: {text}")
        return None

    sounds = Sounds(lock, cache, log, cfg["minFreeGb"])
    sounds.need([s["asset"] for s in music_segs + bed_segs + placed if s.get("source") == "library"])
    n = int(round(total * SR))
    voice = np.pad(voice, (0, max(0, n - len(voice))))[:n]
    speech_db = dsp.speech_level_db(voice)
    hop = 0.01
    activity = dsp.voice_activity(voice, SR, hop, attack=cfg["duckAttack"], release=cfg["duckRelease"], hold=cfg["duckHold"])
    duck = dsp.lin(dsp.frames_to_samples(dsp.duck_gain_db(activity, cfg["duckDb"]), n, SR, hop))
    silence = dsp.cut_gain(n, [(c["start"], c["end"], c["fade_out"], c["fade_in"]) for c in cuts])

    music, music_rows = render_music(music_segs, total, sounds, cfg, seed, speech_db - cfg["musicUnderDb"] + cfg["duckDb"])
    beds, bed_rows = render_beds(bed_segs, total, sounds, cfg, seed, speech_db - cfg["bedUnderDb"] + cfg["duckDb"])
    bus = (music + beds) * (duck * silence)[:, None]
    del music, beds
    fx, cue_rows = render_cues(placed, total, sounds, seed, speech_db, resolver.warnings)

    audio = video / "audio"
    dsp.write_wav(audio / "music.wav", bus)
    dsp.write_wav(audio / "sfx.wav", fx)
    mix = bus + fx + voice[:, None]
    mono_loss = dsp.mono_fold_loss_db(mix)
    loud = master(mix, audio / "mix.wav", cfg, log)
    loud["mono_loss_db"] = round(float(mono_loss), 2)
    if mono_loss > cfg["monoLossMaxDb"]:
        resolver.warnings.append(f"the mix loses {mono_loss:.1f} dB when folded to mono (limit {cfg['monoLossMaxDb']:g}): something is out of phase")
    if abs(loud["lufs"] - cfg["lufs"]) > cfg["lufsTolerance"] or loud["true_peak"] > cfg["truePeakDb"]:
        resolver.warnings.append(f"the master ended at {loud['lufs']:.1f} LUFS, true peak {loud['true_peak']:.1f} dBTP (target {cfg['lufs']:g} LUFS, under {cfg['truePeakDb']:g} dBTP)")

    resolver.warnings[:] = list(dict.fromkeys(resolver.warnings))  # the same note once
    roles = {}
    for kind, rows in (("music", music_rows), ("bed", bed_rows), ("cue", cue_rows)):
        for r in rows:
            if r.get("asset"):
                roles.setdefault(r["asset"], Counter())[kind] += 1
    assets = []
    for aid in sorted(roles):
        a = lock["by_id"][aid]
        row = {"id": aid, "title": a["title"], "author": a["author"], "kind": a["kind"], "roles": sorted(roles[aid]), "uses": sum(roles[aid].values()),
               "license": a["license"]["id"], "attribution_required": a["license"]["attribution_required"], "source_url": a["source_url"], "sha256": a["sha256"]}
        if a.get("isrc"):
            row["isrc"] = a["isrc"]
        assets.append(row)
    try:
        text, credited = credits.build([a["id"] for a in assets], lock)
    except credits.CreditsError as e:
        raise MixError(str(e)) from e
    manifest = {
        "version": 1,
        "video": video.name,
        "modes": modes,
        "inputs": {"narration_sha256": sha256_file(narration), "total": round(total, 3), "speech_level_db": round(speech_db, 2), "seed": seed},
        "library": {"repo": lock["source"]["repo"], "commit": lock["source"]["commit"]},
        "settings": cfg,
        "music": music_rows,
        "beds": bed_rows,
        "cues": cue_rows,
        "cuts": cuts,
        "dropped": [{"where": c["where"], "cue": c["name"], "requested_t": c["requested_t"], "reason": c["reason"]} for c in dropped],
        "gaps": resolver.gaps,
        "assets": assets,
        "synth": {"music": sorted({r["mood"] for r in music_rows if r["source"] == "synth"}), "beds": sorted({r["kind"] for r in bed_rows if r["source"] == "synth"}),
                  "cues": dict(sorted(Counter(r["kind"] for r in cue_rows if r["source"] == "synth").items()))},
        "choices": dict(sorted(resolver.choices.items())),
        "loudness": loud,
        "credits": {"required": bool(credited), "assets": credited, "sha256": credits.digest(text), "text": text},
        "warnings": resolver.warnings,
    }
    manifest_path.write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (video / "credits.md").write_text(text, encoding="utf-8")
    before = json.dumps(timeline, sort_keys=True)
    if cfg["timelineCues"]:
        cue_list = [{"kind": r["cue"], "t": r["t"], "db": r["db"]} for r in cue_rows]
        if cue_list:
            timeline["sfx"] = cue_list
        else:
            timeline.pop("sfx", None)
    # "mix": true tells the composition (Studio, stills) to play audio/mix.wav alone: it already holds
    # the narration, music, beds and cues. The voice step writes a fresh timeline without it.
    timeline["mix"] = True
    if json.dumps(timeline, sort_keys=True) != before:
        (video / "timeline.json").write_text(json.dumps(timeline, indent=1))
    log(f"sound: mix.wav {loud['lufs']:.1f} LUFS, true peak {loud['true_peak']:.1f} dBTP, mono loss {mono_loss:.1f} dB; "
        f"{len(assets)} library asset(s), {len(credited)} need credit ({'credits.md written' if credited else 'credits.md empty'})")
    for text_ in resolver.warnings:
        log(f"WARN: {text_}")
    return manifest


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in LIBRARY_CMDS:  # `python sound/mix.py fetch ...` passes through to the library (the CLI command is `inkframe sounds fetch`)
        return library.main(argv)
    ap = argparse.ArgumentParser(prog="inkframe sound", description="Build music.wav, sfx.wav, mix.wav, sound-manifest.json and credits.md for a video")
    ap.add_argument("video", nargs="?", help="the video folder (default: VIDEO_DIR)")
    ap.add_argument("--music", choices=["synth", "library"], help="where the music comes from, for this run")
    ap.add_argument("--no-music", action="store_true", help="no music at all (beds and cues stay)")
    ap.add_argument("--sfx", choices=["synth", "library"], help="where cues and beds come from, for this run")
    ap.add_argument("--no-sfx", action="store_true", help="no cues and no beds")
    ap.add_argument("--repick", action="store_true", help="forget the recorded choices and pick again")
    ap.add_argument("--dry-run", action="store_true", help="validate and print the plan, write nothing")
    args = ap.parse_args(argv)
    if args.video and not Path(args.video).is_dir():
        print(f"sound: FAIL {args.video} is not a video folder", file=sys.stderr)
        return 1
    video = args.video or os.environ.get("VIDEO_DIR")
    if not video:
        print("sound: FAIL no video folder (pass one, or set VIDEO_DIR)", file=sys.stderr)
        return 1
    cli = {}
    if args.no_music or args.music:
        cli["music"] = False if args.no_music else args.music
    if args.no_sfx or args.sfx:
        cli["sfx"] = False if args.no_sfx else args.sfx
    from _ctx import ctx

    c = ctx(video)
    profile_sound = ((c.cfg.get("profiles") or {}).get(c.profile) or {}).get("sound")
    try:
        run(video, cli, args.repick, args.dry_run, c.module("sound"), profile_sound, c.cfg.get("sound"))
    except ss.ScriptError as e:
        for line in e.errors:
            print(f"sound: FAIL {line}", file=sys.stderr)
        return 1
    except (MixError, library.LibraryError, dsp.AudioError) as e:
        print(f"sound: FAIL {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
