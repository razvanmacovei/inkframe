"""Voice a video: one clip per beat with word timings, then one narration track and the timeline
the composition reads.

Usage: inkframe voice <video> [--redo scene[:beat]] [--beats ids] [--force] [--no-fallback] [--dry-run] [--provider name]
       inkframe voice check [--live] [--provider name]

Reads   <video>/script.json
Writes  <video>/voice/clips/*              per-beat clips by position (what the timeline reads)
        <video>/voice/cache/<hash>.*       content-addressed cache (small, keep it)
        <video>/build/wav/<clips>/         trimmed intermediates (scratch)
        <video>/audio/narration.wav        the full narration, 48 kHz mono (regenerable)
        <video>/timeline.json              start and length of every scene, beat and word

It writes no music and no sound effects: that is the sound step.

Providers come from the voice config (ctx().voice()). Picked by --provider, else the script, else
voice.default. Settings resolve in this order, later wins:
  1. the provider's defaults (core module)          4. the video: script.json "voice"
  2. the project: voice.providers.<name>            5. one beat: {"text": ..., "voice": {"speed": 0.9}}
  3. the video's profile: profiles.<p>.voice           (speed, stability, style, similarity_boost)
script.json names its voice in a "voice" object:
    "voice": {"provider": "elevenlabs", "voice": "<id>", "model": "...", "voice_settings": {...}}
(the flat keys "provider", "voice", "model", "voice_settings", "rate", "speed" are read too).
Those fields apply only to the provider the script itself names: with --provider the provider's own
voice is used. A run on anything but the project's default voice is announced with a banner and
written into timeline.json as "channel_voice": false (inkframe qa warns).

Keys: a provider that needs a key reads it from the environment (the CLI loads it from the
provider's key file). When it is missing the run stops before anything else and says which
variable, which file and the one-line format. Nothing here asks for a key, prints one or writes one.
`inkframe voice check` reports every provider (key or model present, credits left); --live makes
one tiny real request that proves the key and the word alignment.

Pronunciations: "voice.pronunciations" in the project config and "pronunciations" in script.json
map a written word to its spoken form ({"GIF": "jif"}). The spoken form is what the provider gets
and what the cache key holds; the timeline and the captions keep the written word.

Voice cache: every clip is stored under a hash of its full key (provider, voice, effective settings,
spoken text), not under its position. Splitting, merging, reordering or moving beats never pays
twice for a line already voiced with the same voice and settings, and changing one beat's settings
re-voices only that beat. The neighbour text sent for prosody is not part of the key.
--redo scene (or scene:beat, beat counted from 0; repeatable) forces a new take of those beats;
--force re-synthesizes everything.

Fallback: when a request fails for good (network, quota, a server error after retries), the WHOLE
video is voiced with voice.fallback instead, never a mix. Fallback clips go to
voice/clips-<provider>-fallback/, so clips already paid for are kept. --no-fallback aborts instead.
A provider that is not set up (no key, no voice id, no model) never falls back: the run stops.

Shorts (script.json "format": "short", folder <video>/shorts/<name>/): the parent video's clips
and cache, and those of the other Shorts of the same video, are read-only cache sources. A Short
that reuses lines of its long video copies their text exactly and keeps the parent's voice fields,
so those beats cost nothing. Nothing is written into the parent folder.

Timing (seconds): script.json "beatGap", "sceneGap", "leadIn", "endCard" win over the core module
settings of the same names; a Short takes its defaults from core "short" (no lead-in, no end card,
a short last gap: it loops). In a long video the pause before each new chapter is sized for the
chapter title card (tools/cards.py) and the card timings go into timeline.json "chapterCards".
After voicing, the real runtime is printed against the profile's bounds (qa module settings). The
voice speed is never changed to fit a runtime.

--beats scene[i],scene[j] (or scene:i; the beat_ids of the preview plan) voices only those beats,
which must open their scenes (beats 0..k of each scene named), into a separate video folder
<video>/build/preview/: a script.json cut to those beats (no end card), shots/ linked to the video's,
and voice/cache linked to the video's cache, so the full voice later pays nothing for them. The
video's own timeline.json, narration and clips are never touched. `inkframe preview` uses it.

--dry-run: print which beats would be synthesized, their characters and the estimated cost, then
exit. No network, no credits, no files written.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cards  # noqa: E402
import pacing  # noqa: E402
import preflight  # noqa: E402
import voice_base  # noqa: E402
from _ctx import _deep_merge, ctx  # noqa: E402

AUDIO_EXTS = ("mp3", "wav")
VOICE_KEYS = ("provider", "voice", "model", "voice_settings", "rate", "speed", "lang", "say")


def banner(lines):
    bar = "!" * 78
    print("\n" + bar, file=sys.stderr)
    for ln in lines:
        print("!!  " + ln, file=sys.stderr)
    print(bar + "\n", file=sys.stderr)


def dur(path: Path) -> float:
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)])
    return float(out.strip())


# ---------------------------------------------------------------- script
def raw_text(b) -> str:
    """A beat's text as written in script.json, rhythm marks included."""
    return b if isinstance(b, str) else b["text"]


def beat_text(b) -> str:
    """A beat's text without its rhythm marks: what is spoken, captioned and shown."""
    return pacing.strip_marks(raw_text(b))[0]


def flatten(script: dict) -> list[dict]:
    """Every beat of the script in order: {"sid", "i", "text" (marks stripped), "voice" (the beat's
    override, or {})}, plus "raw" (as written) when the text has rhythm marks and "pace" when set."""
    out = []
    for sc in script["scenes"]:
        for i, b in enumerate(sc["beats"]):
            ov = b.get("voice") if isinstance(b, dict) else None
            row = {"sid": sc["id"], "i": i, "text": beat_text(b), "voice": ov if isinstance(ov, dict) else {}}
            if raw_text(b) != row["text"]:
                row["raw"] = raw_text(b)
            if isinstance(b, dict) and b.get("pace"):
                row["pace"] = b["pace"]
            out.append(row)
    return out


def base_speed(settings: dict) -> float:
    """The speed a provider voices at before any beat override (edge-tts speeds are relative: 1.0)."""
    if settings.get("kind") == "edge":
        return 1.0
    vs = settings.get("voice_settings") if isinstance(settings.get("voice_settings"), dict) else {}
    return float(vs.get("speed") or settings.get("speed") or 1.0)


def pace_override(b: dict, settings: dict, r: dict) -> dict:
    """The beat's voice override, with "pace": "slow" as a speed factor (rhythm slowSpeed) on the
    provider's own speed. A beat that sets its own voice speed keeps it."""
    ov = dict(b.get("voice") or {})
    if b.get("pace") == "slow" and "speed" not in ov:
        ov["speed"] = round(base_speed(settings) * float(r["slowSpeed"]), 3)
    return ov


def pronunciations(script: dict, voice_cfg: dict) -> dict:
    """Written word -> spoken form: the project's table, then the script's own."""
    own = script.get("pronunciations")
    if not isinstance(own, dict) and isinstance(script.get("voice"), dict):
        own = script["voice"].get("pronunciations")
    return {**(voice_cfg.get("pronunciations") or {}), **(own if isinstance(own, dict) else {})}


def speak(text: str, table: dict) -> tuple[str, list[tuple[str, str]]]:
    """(the text to send to the provider, segments). Segments are (written, spoken) pairs that cover
    the text in order; the two are the same string where nothing was replaced. Whole words only
    (an entry never matches inside a longer word), longest entry first, case-sensitive. A replaced
    segment is always the whole whitespace-delimited token around the entry ("GIF's" -> "jif's",
    "GIF-based" -> "jif-based", "(GIF)." -> "(jif)."), so the captions keep one word per token."""
    keys = sorted((k for k in table if k), key=len, reverse=True)
    if not keys:
        return text, [(text, text)]
    rx = re.compile("|".join(r"(?<!\w)" + re.escape(k) + r"(?!\w)" for k in keys))
    spans: list[list[int]] = []  # each match widened to the whitespace around it, overlaps merged
    for m in rx.finditer(text):
        a, b = m.start(), m.end()
        while a > 0 and not text[a - 1].isspace():
            a -= 1
        while b < len(text) and not text[b].isspace():
            b += 1
        if spans and a <= spans[-1][1]:
            spans[-1][1] = max(spans[-1][1], b)
        else:
            spans.append([a, b])
    segs, pos = [], 0
    for a, b in spans:
        if a > pos:
            segs.append((text[pos:a], text[pos:a]))
        segs.append((text[a:b], rx.sub(lambda m: str(table[m.group(0)]), text[a:b])))
        pos = b
    if pos < len(text):
        segs.append((text[pos:], text[pos:]))
    return "".join(sp for _, sp in segs), segs


def _tokens(s: str) -> list[str]:
    return [t for t in s.split() if any(ch.isalnum() for ch in t)]


def _bare(token: str) -> str:
    idx = [i for i, ch in enumerate(token) if ch.isalnum()]
    return token[idx[0]:idx[-1] + 1] if idx else token


def remap_words(segments: list[tuple[str, str]], words: list[dict]) -> list[dict]:
    """Word timings of the SPOKEN text -> word timings of the WRITTEN text (what captions show).
    A replaced stretch keeps its time span, shared among its written words by length."""
    if all(a == b for a, b in segments) or not words:
        return words
    n = len(words)
    scale = n / max(1, sum(len(_tokens(sp)) for _, sp in segments))
    out, pos = [], 0
    for written, spoken_ in segments:
        k = len(_tokens(spoken_))
        ia, ib = min(n - 1, round(pos * scale)), min(n, max(round(pos * scale) + 1, round((pos + k) * scale)))
        pos += k
        wt = _tokens(written)
        if not wt:
            continue
        if written == spoken_ and ib - ia == len(wt):
            out += words[ia:ib]
            continue
        s0, s1 = (words[ia]["s"], words[ib - 1]["e"]) if k else (words[ia]["s"], words[ia]["s"])
        weights = [len(_bare(w)) + 1.5 for w in wt]
        t = s0
        for w, wgt in zip(wt, weights):
            d = (s1 - s0) * wgt / sum(weights)
            out.append({"w": _bare(w), "s": round(t, 3), "e": round(t + d, 3)})
            t += d
    return out


def prepare(beats: list[dict], mod, settings: dict, table: dict, r: dict | None = None) -> list[dict]:
    """Per beat, for one provider: its effective settings, the spoken text and the cache key.
    `r` is the rhythm settings (a "slow" beat is voiced at rhythm slowSpeed)."""
    r = r or pacing.RHYTHM_DEFAULTS
    out = []
    for b in beats:
        eff = voice_base.beat_settings(mod, settings, pace_override(b, settings, r))
        spoken, segs = speak(b["text"], table)
        out.append({**b, "settings": eff, "spoken": spoken, "segments": segs, "key": mod.key(spoken, eff)})
    return out


PREVIEW_DIR = ("build", "preview")


def parse_beat_ids(values: list[str], script: dict) -> dict[str, int]:
    """--beats "a[0],a[1],b:0" -> {scene id: number of opening beats}. The beats of a scene must be
    0..k with none missing: the preview is the opening of each scene it touches."""
    sizes = {sc["id"]: len(sc["beats"]) for sc in script["scenes"]}
    want: dict[str, set[int]] = {}
    for item in ",".join(values).split(","):
        item = item.strip()
        if not item:
            continue
        m = re.fullmatch(r"([^\[\]:]+)(?:\[(\d+)\]|:(\d+))", item)
        if not m:
            raise SystemExit(f"--beats {item}: want scene[i] or scene:i")
        sid, i = m.group(1), int(m.group(2) or m.group(3))
        if sid not in sizes:
            raise SystemExit(f'--beats {item}: no scene "{sid}" (scenes: {", ".join(sizes)})')
        if i >= sizes[sid]:
            raise SystemExit(f"--beats {item}: scene {sid} has beats 0 to {sizes[sid] - 1}")
        want.setdefault(sid, set()).add(i)
    if not want:
        raise SystemExit("--beats needs at least one beat id")
    for sid, idx in want.items():
        if idx != set(range(len(idx))):
            raise SystemExit(f"--beats: the beats of scene {sid} must open it (0 to {len(idx) - 1}), got {sorted(idx)}")
    return {sid: len(idx) for sid, idx in want.items()}


def preview_folder(video: Path, script: dict, keep: dict[str, int]) -> tuple[Path, dict]:
    """The preview's own video folder under <video>/build/preview: the script cut to `keep`, shots/
    and voice/cache linked to the video's. Returns (folder, its script)."""
    out = video.joinpath(*PREVIEW_DIR)
    cut = {k: v for k, v in script.items() if k != "scenes"}
    cut["scenes"] = [{**sc, "beats": sc["beats"][:keep[sc["id"]]]} for sc in script["scenes"] if sc["id"] in keep]
    cut["endCard"] = 0
    out.mkdir(parents=True, exist_ok=True)
    (out / "script.json").write_text(json.dumps(cut, indent=1))
    (video / "voice/cache").mkdir(parents=True, exist_ok=True)
    (out / "voice").mkdir(exist_ok=True)
    for link, target in ((out / "shots", Path("../../shots")), (out / "voice/cache", Path("../../../voice/cache"))):
        if link.is_symlink() or link.exists():
            if link.is_symlink() and Path(os.readlink(link)) == target:
                continue
            if link.is_dir() and not link.is_symlink():
                shutil.rmtree(link)
            else:
                link.unlink()
        link.symlink_to(target, target_is_directory=True)
    return out, cut


def parse_redo(values: list[str], script: dict) -> set[tuple[str, int | None]]:
    """--redo scene, scene:beat (from 0), comma lists -> {(scene id, beat index or None)}."""
    sizes = {sc["id"]: len(sc["beats"]) for sc in script["scenes"]}
    out = set()
    for item in (x.strip() for v in values for x in v.split(",")):
        if not item:
            continue
        sid, _, beat = item.partition(":")
        if sid not in sizes:
            raise SystemExit(f'--redo {item}: no scene "{sid}" (scenes: {", ".join(sizes)})')
        if beat and (not beat.isdigit() or int(beat) >= sizes[sid]):
            raise SystemExit(f"--redo {item}: scene {sid} has beats 0 to {sizes[sid] - 1}")
        out.add((sid, int(beat) if beat else None))
    return out


def script_voice(script: dict) -> dict:
    """The voice fields of a script: its "voice" object, or the flat keys."""
    v = script.get("voice")
    if isinstance(v, dict):
        return {k: v[k] for k in VOICE_KEYS if k in v}
    out = {k: script[k] for k in VOICE_KEYS if k in script and k != "voice"}
    if isinstance(v, str):
        out["voice"] = v
    return out


def pick_provider(script: dict, voice_cfg: dict, override: str | None = None) -> tuple[str, dict, bool]:
    """(provider name, its settings for this video, is it the project's default voice)."""
    sv = script_voice(script)
    providers = voice_cfg.get("providers") or {}
    want = override or sv.get("provider") or voice_cfg.get("default")
    if want not in providers:
        raise SystemExit(f'unknown voice provider "{want}". Providers: '
                         + ", ".join(f"{k} ({v.get('kind')})" for k, v in providers.items()))
    # the script's voice fields belong to the provider the script names (or to the default when it names none)
    own = sv.get("provider") == want or (sv.get("provider") is None and want == voice_cfg.get("default"))
    settings = {**_deep_merge(providers[want], {k: v for k, v in sv.items() if k != "provider"} if own else {}), "name": want}
    default = providers.get(voice_cfg.get("default")) or {}
    is_default = want == voice_cfg.get("default") and settings.get("voice") == default.get("voice")
    return want, settings, is_default


def timing(script: dict, core: dict) -> dict:
    """The pauses of this video: script.json wins over the core settings; a Short uses core "short"
    (tools/pacing.py, shared with the kit's runtime estimates)."""
    return pacing.timing(script, core)


# ---------------------------------------------------------------- content-addressed voice cache
def khash(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]


def _sib(stem: Path, ext: str) -> Path:
    return stem.parent / f"{stem.name}.{ext}"


def audio_of(stem: Path) -> Path | None:
    return next((p for p in (_sib(stem, x) for x in AUDIO_EXTS) if p.exists()), None)


def complete(stem: Path) -> bool:
    return audio_of(stem) is not None and _sib(stem, "json").exists() and _sib(stem, "txt").exists()


def _place(src: Path, dst: Path) -> None:
    """Hardlink (or copy) src to dst. dst is unlinked first so a shared inode is never overwritten."""
    if dst.exists() or dst.is_symlink():
        dst.unlink()
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def copy_clip(src: Path, dst: Path) -> None:
    """Copy a clip (audio, word timings, key) from one stem to another."""
    for x in AUDIO_EXTS:  # the destination may hold an older clip of another provider
        _sib(dst, x).unlink(missing_ok=True)
    a = audio_of(src)
    _place(a, _sib(dst, a.suffix[1:]))
    for x in ("json", "txt"):
        _place(_sib(src, x), _sib(dst, x))


def readonly_sources(video: Path) -> list[Path]:
    """Extra clip folders a Short may restore from without writing to them: the parent video's
    voice/cache and voice/clips, and the voice/clips of sibling Shorts."""
    if video.name == PREVIEW_DIR[-1] and video.parent.name == PREVIEW_DIR[0] and (video.parent.parent / "script.json").exists():
        clips = video.parent.parent / "voice/clips"  # the preview's video: its positional clips
        return [clips] if clips.is_dir() else []
    if video.parent.name != "shorts":
        return []
    parent = video.parent.parent
    out = [parent / "voice/cache", parent / "voice/clips"]
    out += sorted(d / "voice/clips" for d in video.parent.iterdir() if d.is_dir() and d != video)
    return [d for d in out if d.is_dir()]


def cache_index(video: Path, clips: Path, write: bool) -> dict[str, Path]:
    """{hash: clip stem}. Positional clips that are not cached yet are indexed too (and copied into
    the cache when `write`). Read-only sources (a Short's parent and siblings) come last."""
    cache = video / "voice/cache"
    idx: dict[str, Path] = {}
    if cache.exists():
        for meta in cache.glob("*.txt"):
            stem = cache / meta.stem
            if complete(stem):
                idx[meta.stem] = stem
    if clips.exists():
        for meta in clips.glob("*.txt"):
            stem = clips / meta.stem
            if not complete(stem):
                continue
            h = khash(meta.read_text())
            if h in idx:
                continue
            if write:
                cache.mkdir(parents=True, exist_ok=True)
                copy_clip(stem, cache / h)
                idx[h] = cache / h
            else:
                idx[h] = stem  # dry run: point at the positional clip itself
    for src in readonly_sources(video):
        for meta in src.glob("*.txt"):
            stem = src / meta.stem
            if complete(stem):
                idx.setdefault(khash(meta.read_text()), stem)
    return idx


def cache_put(video: Path, key: str, stem: Path) -> None:
    if not complete(stem) or _sib(stem, "txt").read_text() != key:
        return
    cache = video / "voice/cache"
    cache.mkdir(parents=True, exist_ok=True)
    copy_clip(stem, cache / khash(key))


# ---------------------------------------------------------------- planning and synthesis
def plan(video: Path, clips: Path, beats: list[dict], *, force=False, redo=frozenset(), dry=False) -> tuple[list[dict], int, int]:
    """(jobs to synthesize, clips kept in place, clips restored from the cache). `beats` come from
    prepare(). A beat whose line is in the cache is restored into its position for free (unless `dry`)."""
    idx = cache_index(video, clips, write=not dry)
    jobs, kept, restored = [], 0, 0
    for k, b in enumerate(beats):
        stem = clips / f"{b['sid']}_{b['i']:02d}"
        meta = _sib(stem, "txt")
        if not (force or (b["sid"], None) in redo or (b["sid"], b["i"]) in redo):
            if complete(stem) and meta.read_text() == b["key"]:
                kept += 1
                continue
            hit = idx.get(khash(b["key"]))
            if hit is not None:
                restored += 1
                if not dry:
                    clips.mkdir(parents=True, exist_ok=True)
                    copy_clip(hit, stem)
                    os.utime(audio_of(stem))  # newer than any stale wav built for this position
                continue
        if not dry:  # never write through a hardlink into the cache
            for x in (*AUDIO_EXTS, "json", "txt"):
                _sib(stem, x).unlink(missing_ok=True)
        jobs.append({"text": b["spoken"], "stem": stem, "key": b["key"], "settings": b["settings"],
                     "prev": beats[k - 1]["spoken"] if k > 0 else None,
                     "next": beats[k + 1]["spoken"] if k + 1 < len(beats) else None})
    return jobs, kept, restored


def synthesize_all(video: Path, jobs: list[dict], mod, settings: dict, name: str) -> voice_base.VoiceError | None:
    """Synthesize every job and store it in the cache. Returns the error that stopped the run, if any."""
    def one(j):
        stem = j["stem"]
        print(f"synth ({name})", stem.name)
        clip = mod.synthesize(j["text"], j["settings"], prev=j["prev"], next=j["next"], label=f"{video.name}/{stem.name}")
        _sib(stem, mod.EXT).write_bytes(clip.audio)
        _sib(stem, "json").write_text(json.dumps(clip.words))
        _sib(stem, "txt").write_text(j["key"])
        return clip.cost

    spent, err = 0, None
    with ThreadPoolExecutor(max_workers=int(settings.get("concurrency") or getattr(mod, "CONCURRENCY", 1))) as pool:
        futures = [pool.submit(one, j) for j in jobs]
        for f in futures:
            if f.cancelled():
                continue
            try:
                spent += f.result()
            except voice_base.VoiceError as e:
                err = err or e
                for g in futures:  # stop spending: the video falls back as a whole
                    g.cancel()
    for j in jobs:
        cache_put(video, j["key"], j["stem"])
    if spent:
        print(f"{name}: {spent} credits spent in this run")
    return err


# ---------------------------------------------------------------- timeline
def trim_points(words: list[dict], head: float, tail: float) -> tuple[float, float]:
    """Where to cut a clip: `head` before its first word, `tail` after its last."""
    return max(0.0, words[0]["s"] - head), words[-1]["e"] + tail


def assemble(scenes: list[dict], clip: dict, t: dict, card_rules: dict | None = None) -> dict:
    """The timeline math, with no audio work.

    scenes  [{"id", "chapter", "beats": [text, ...], "gaps": [seconds after beat i, ...] (optional),
             "endHold": seconds (optional, the least pause after the last beat)}]
    clip    {(scene id, beat index): {"dur": seconds of the trimmed clip, "words": [{"w","s","e"}] from its start}}
    t       timing(): beatGap, sceneGap, leadIn, endCard, chapterCards
    Returns {"scenes", "chapterCards", "end" (seconds, before the end card), "parts"}, where parts is
    the narration in order: ("clip", scene id, beat index) or ("silence", seconds).
    """
    now = t["leadIn"]
    parts: list[tuple] = [("silence", t["leadIn"])] if t["leadIn"] > 0 else []  # no zero-length silence
    scenes_out, chapter_cards = [], []
    for si, sc in enumerate(scenes):
        scene_start, beats = now, []
        nxt = scenes[si + 1] if si + 1 < len(scenes) else None
        for i, text in enumerate(sc["beats"]):
            info = clip[(sc["id"], i)]
            beats.append({"text": text, "start": round(now, 3), "dur": round(info["dur"], 3),
                          "words": [{"w": w["w"], "s": round(now + w["s"], 3), "e": round(now + w["e"], 3)} for w in info["words"]]})
            parts.append(("clip", sc["id"], i))
            now += info["dur"]
            last = i == len(sc["beats"]) - 1
            carded = last and nxt is not None and t["chapterCards"]
            gaps = sc.get("gaps") or []
            gap = cards.scene_gap_before(nxt["chapter"], t["sceneGap"], card_rules) if carded else t["sceneGap"] if last \
                else (gaps[i] if i < len(gaps) else t["beatGap"])
            if last:
                gap = max(gap, float(sc.get("endHold") or 0))
            if gap > 0:
                parts.append(("silence", gap))
            now += gap
            if carded:  # the card starts with this pause and holds into the next narration
                chapter_cards.append({"sceneId": nxt["id"], "title": nxt["chapter"], "index": si + 1, "start": round(now - gap, 3),
                                      "duration": round(cards.chapter_card_seconds(nxt["chapter"], card_rules), 3)})
        scenes_out.append({"id": sc["id"], "chapter": sc["chapter"], "start": round(scene_start, 3), "end": round(now, 3), "beats": beats})
    return {"scenes": scenes_out, "chapterCards": chapter_cards, "end": now, "parts": parts}


def splice_silence(path: Path, cuts: list[tuple[float, float]]) -> None:
    """Insert silence into a PCM wav in place: [(at seconds, length seconds)], cut points in order."""
    if not cuts:
        return
    with wave.open(str(path), "rb") as w:
        params, frames = w.getparams(), w.readframes(w.getnframes())
    width, rate = params.sampwidth * params.nchannels, params.framerate
    out, pos = bytearray(), 0
    for at, sec in sorted(cuts):
        k = min(len(frames), max(pos, int(round(at * rate)) * width))
        out += frames[pos:k] + b"\x00" * (int(round(sec * rate)) * width)
        pos = k
    out += frames[pos:]
    with wave.open(str(path), "wb") as w:
        w.setparams(params)
        w.writeframes(bytes(out))


def place_pauses(words: list[dict], pauses: list[tuple[int, float]]) -> tuple[list[dict], list[tuple[float, float]]]:
    """(the word timings with the inner pauses in, [(cut at seconds in the original clip, length)]).
    Each pause after word k is cut halfway between word k's end and word k + 1's start."""
    if not pauses:
        return words, []
    shift = {k: sec for k, sec in pauses}
    cuts, out, moved = [], [], 0.0
    for k, w in enumerate(words):
        out.append({**w, "s": round(w["s"] + moved, 3), "e": round(w["e"] + moved, 3)})
        if k in shift and k + 1 < len(words):
            cuts.append(((w["e"] + words[k + 1]["s"]) / 2, shift[k]))
            moved += shift[k]
    return out, cuts


def runtime_report(total: float, short: bool, qa: dict, profile: str) -> tuple[str, str]:
    """("ok" | "under" | "over" | "note", one plain line): the runtime against the profile's bounds."""
    mmss = lambda x: f"{int(x // 60)}:{int(x % 60):02d}"  # noqa: E731
    lo, hi = (qa.get("shortMinS"), qa.get("shortMaxS")) if short else (qa.get("longMinS"), qa.get("longWarnS"))
    kind = "Short" if short else "long video"
    head = f"runtime {mmss(total)} ({total:.1f}s)"
    never = "The voice speed is never changed to fit a runtime: change the script."
    if lo is not None and total < float(lo):
        return "under", f'{head}: UNDER the {mmss(float(lo))} minimum for a {kind} (profile "{profile}"). {never}'
    if hi is not None and total > float(hi):
        return "over", f'{head}: OVER the {mmss(float(hi))} limit for a {kind} (profile "{profile}"). {never}'
    target = None if short else qa.get("longTargetMaxS")
    if target is not None and total > float(target):
        return "note", f'{head}: inside the bounds, above the {mmss(float(target))} target (profile "{profile}").'
    rng = f"{mmss(float(lo))} to {mmss(float(hi))}" if lo is not None and hi is not None else "no bounds set"
    return "ok", f'{head}: inside the bounds for a {kind} ({rng}, profile "{profile}").'


def concat_line(p: Path) -> str:
    """One line of an ffmpeg concat list; a quote in the path is escaped as '\\''."""
    return "file '" + str(p).replace("'", "'\\''") + "'\n"


def drop_stale_mix(video: Path) -> bool:
    """A new narration makes audio/mix.wav stale unless the sound manifest says it was mixed from
    exactly these bytes. Removes the stale mix (inkframe sound rebuilds it). True when removed."""
    mix = video / "audio" / "mix.wav"
    if not mix.exists():
        return False
    try:
        recorded = (json.loads((video / "sound-manifest.json").read_text()).get("inputs") or {}).get("narration_sha256")
    except (OSError, ValueError):
        recorded = None
    if recorded and recorded == file_sha256(video / "audio" / "narration.wav"):
        return False
    mix.unlink()
    print("voice: removed audio/mix.wav, it was mixed from another narration (run inkframe sound for the new mix)")
    return True


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build_timeline(video: Path, script: dict, beats: list[dict], clips: Path, sr: int, t: dict, card_rules: dict, fps: int, tts: dict) -> dict:
    wavs = video / "build/wav" / clips.name
    aud = video / "audio"
    for d in (aud, wavs):
        d.mkdir(parents=True, exist_ok=True)
    r = t.get("rhythm") or pacing.RHYTHM_DEFAULTS
    scenes = [{"id": sc["id"], "chapter": sc["chapter"], "beats": [beat_text(b) for b in sc["beats"]],
               "gaps": pacing.scene_gaps(sc["beats"], t["beatGap"], r), "endHold": pacing.end_hold(sc["beats"], r)}
              for sc in script["scenes"]]
    clip = {}
    for b in beats:
        stem = clips / f"{b['sid']}_{b['i']:02d}"
        src, wav = audio_of(stem), wavs / f"{b['sid']}_{b['i']:02d}.wav"
        raw = json.loads(_sib(stem, "json").read_text())
        t0, t1 = trim_points(raw, t["head"], t["tail"])
        # captions show the written words: map the timings of the spoken text back onto them
        words = [{**w, "s": w["s"] - t0, "e": w["e"] - t0} for w in remap_words(b["segments"], raw)]
        # the rhythm: silence inside the clip at the beat's marks (and sentence ends, with rhythm auto)
        words, cuts = place_pauses(words, pacing.inner_pauses(b.get("raw", b["text"]), words, r))
        # the trimmed wav is keyed by its clip, the trim points (head and tail), the inner pauses and the sample rate
        trim_key = {"clip": src.name, "key": _sib(stem, "txt").read_text(), "head": t["head"], "tail": t["tail"],
                    "t0": round(t0, 3), "t1": round(t1, 3), "sr": sr}
        if cuts:
            trim_key["cuts"] = [[round(a, 3), round(x, 3)] for a, x in cuts]
        trim_key = json.dumps(trim_key, sort_keys=True)
        key_file = wav.with_suffix(".key")
        stale = not wav.exists() or wav.stat().st_mtime < src.stat().st_mtime
        if stale or not key_file.exists() or key_file.read_text() != trim_key:
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-ss", f"{t0:.3f}", "-to", f"{t1:.3f}",
                            "-af", "afade=t=out:st=%.3f:d=0.08" % max(0, t1 - t0 - 0.08),
                            "-ar", str(sr), "-ac", "1", "-c:a", "pcm_s16le", str(wav)], check=True)
            splice_silence(wav, cuts)
            key_file.write_text(trim_key)
        clip[(b["sid"], b["i"])] = {"dur": dur(wav), "words": [{"w": w["w"], "s": w["s"], "e": w["e"]} for w in words]}
    a = assemble(scenes, clip, t, card_rules)

    silences = {}

    def silence(sec):
        key = round(sec, 3)
        if key not in silences:
            p = wavs / f"sil_{sr}_{round(key * 1000)}.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"anullsrc=r={sr}:cl=mono", "-t", str(key),
                            "-c:a", "pcm_s16le", str(p)], check=True)
            silences[key] = p
        return silences[key]

    concat = [silence(p[1]) if p[0] == "silence" else wavs / f"{p[1]}_{p[2]:02d}.wav" for p in a["parts"]]
    lst = wavs / "concat.txt"
    lst.write_text("".join(concat_line(p) for p in concat))
    out = aud / "narration.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-ar", "48000", "-ac", "1", str(out)], check=True)
    drop_stale_mix(video)
    real, end = dur(out), a["end"]
    payload = {"fps": fps, "total": round(end + t["endCard"], 3), "audioDur": real, "leadIn": t["leadIn"], "tts": tts, "scenes": a["scenes"]}
    if a["chapterCards"]:
        payload["chapterCards"] = a["chapterCards"]
    (video / "timeline.json").write_text(json.dumps(payload, indent=1))
    total = end + t["endCard"]
    print(f"voice: {tts['provider']} ({tts['engine']}) {tts['voice']}" + ("  (FALLBACK)" if tts["fallback"] else ""))
    print(f"computed {end:.2f}s, wav {real:.2f}s, drift {real - end:+.3f}s, total with end card {int(total // 60)}:{total % 60:04.1f}")
    for s in a["scenes"]:
        print(f"  {s['id']:<11} {s['start']:7.2f} -> {s['end']:7.2f}  ({s['end'] - s['start']:.1f}s)")
    for c in a["chapterCards"]:
        print(f"  chapter card part {c['index']}: {c['duration']:.2f}s  {c['title']!r}  at {c['start']:.2f}s")
    return payload


# ---------------------------------------------------------------- main
def parse_args(argv: list[str]) -> tuple[list[str], dict]:
    """(positional arguments, options). Value flags may repeat (--redo a --redo b)."""
    valued, opts, pos = {"--only", "--redo", "--provider", "--beats"}, {}, []
    i = 0
    while i < len(argv):
        a = argv[i]
        name, eq, val = a.partition("=")
        if name in valued:
            if not eq:
                i += 1
                if i >= len(argv):
                    raise SystemExit(f"{name} needs a value")
                val = argv[i]
            opts.setdefault(name, []).append(val)
        elif a.startswith("--"):
            if a not in ("--force", "--no-fallback", "--dry-run", "--live"):
                raise SystemExit(f"unknown option {a}\n\n" + __doc__.split("\n\n")[1])
            opts[a] = True
        else:
            pos.append(a)
        i += 1
    return pos, opts


def voice_check(c, live: bool, only: str | None) -> int:
    """inkframe voice check: every provider, whether it is set up, credits left; --live proves one."""
    vcfg = c.voice()
    providers = vcfg.get("providers") or {}
    if only and only not in providers:
        raise SystemExit(f'unknown voice provider "{only}". Providers: {", ".join(providers)}')
    target = only or vcfg.get("default")
    bad = False
    for name, p in providers.items():
        if only and name != only:
            continue
        settings = {**p, "name": name}
        mod = voice_base.get(p.get("kind"))
        tag = " (default)" if name == vcfg.get("default") else " (fallback)" if name == vcfg.get("fallback") else ""
        reason = mod.check(settings)
        print(f"{name}{tag}: {p.get('label', p.get('kind'))}, voice {p.get('voice') or 'not set'}: " + ("ready" if reason is None else "NOT READY"))
        for line in (mod.status(settings) if hasattr(mod, "status") else []):
            print(f"  {line}")
        if reason is not None and name == target:
            bad = True
            for line in reason.split("\n"):
                print(f"  {line}")
    table = vcfg.get("pronunciations") or {}
    print(f"pronunciations: {len(table)} in the project config")
    if live and not bad:
        settings = {**providers[target], "name": target}
        mod = voice_base.get(settings.get("kind"))
        text, _ = speak("Testing the voice, one two three.", table)
        print(f"live check: one request to '{target}' ({len(text)} characters) ...")
        try:
            clip = mod.synthesize(text, settings, label="voice check")
        except voice_base.VoiceError as e:
            print(f"FAIL: {e}")
            return 1
        ok = len(clip.audio) > 1000 and len(clip.words) >= 5
        print(f"{'PASS' if ok else 'FAIL'}: {len(clip.audio):,} bytes of audio, {len(clip.words)} word timings"
              + (f", last word ends at {clip.words[-1]['e']:.2f}s" if clip.words else "") + (f", {clip.cost} credits" if clip.cost else ""))
        return 0 if ok else 1
    return 1 if bad else 0


def main(argv: list[str]) -> None:
    pos, opts = parse_args(argv)
    override = (opts.get("--provider") or [None])[-1]
    if pos[:1] == ["check"] or pos[-1:] == ["check"]:
        raise SystemExit(voice_check(ctx(), bool(opts.get("--live")), override))
    if len(pos) != 1:
        raise SystemExit(__doc__)
    force, no_fallback, dry = bool(opts.get("--force")), bool(opts.get("--no-fallback")), bool(opts.get("--dry-run"))
    # under the CLI a video always arrives resolved, with VIDEO_DIR set: anything else is a name that
    # matched no video (never voice a folder the CLI did not resolve, its gates did not run)
    if os.environ.get("INKFRAME_HOME") and not os.environ.get("VIDEO_DIR"):
        raise SystemExit(f'no video "{pos[0]}": want a folder with script.json (a path, or a folder name under the project\'s videos path)')
    video = Path(pos[0]).resolve()
    if not (video / "script.json").exists():
        raise SystemExit(f"{video} has no script.json")
    script = json.loads((video / "script.json").read_text())
    if opts.get("--beats"):
        video, script = preview_folder(video, script, parse_beat_ids(opts["--beats"], script))
        print(f"voice: the preview beats only, into {video}")
    c = ctx(video)
    redo = parse_redo((opts.get("--redo") or []) + (opts.get("--only") or []), script)
    beats = flatten(script)
    blank = [f"{b['sid']}:{b['i']}" for b in beats if not str(b["text"]).strip()]
    if blank:
        raise SystemExit(f"script.json: these beats have no text to voice (empty or only spaces): {', '.join(blank)}")
    t = timing(script, c.module("core"))
    vcfg = c.voice()
    table = pronunciations(script, vcfg)
    owner = c.owner_label
    name, settings, is_default = pick_provider(script, vcfg, override)
    mod = voice_base.get(settings.get("kind"))

    def report(jobs, kept, restored, pmod, psettings, label):
        need = sum(len(j["text"]) for j in jobs)
        cost = f", estimated cost: {pmod.estimate(need, psettings)}" if jobs and hasattr(pmod, "estimate") else ""
        print(f"voice cache ({label}): {kept} in place, {restored} restored from cache (free), {len(jobs)} to synthesize ({need:,} characters{cost})")
        return need

    reason = mod.check(settings)
    if dry:
        jobs, kept, restored = plan(video, video / "voice/clips", prepare(beats, mod, settings, table, t["rhythm"]), force=force, redo=redo, dry=True)
        report(jobs, kept, restored, mod, settings, name)
        for j in jobs:
            print(f"  would synthesize {j['stem'].name} ({len(j['text'])} characters): {j['text'][:70]}")
        if reason:
            print(f"note: a real run would stop here, '{name}' is not set up:\n  " + reason.replace("\n", "\n  "))
        print("dry run: nothing synthesized, nothing written, nothing spent.")
        return
    preflight.need_ffmpeg("inkframe voice")  # before a single credit is spent
    if reason:  # not set up (no key, no voice id, no model): stop before anything else, never fall back
        banner([f"VOICE PROVIDER '{name}' IS NOT SET UP. Nothing was generated and nothing was spent.", *reason.split("\n")])
        raise SystemExit(1)
    if not is_default:
        banner([f"VOICE PROVIDER '{name}' ({settings.get('label', settings.get('kind'))}, voice {settings.get('voice')}) IS NOT THE PROJECT'S DEFAULT VOICE.",
                "Allowed for tests and for a deliberate, documented decision only. inkframe qa will warn."])

    def voice_with(pname, pmod, psettings, clips) -> tuple[list[dict], str | None]:
        """Plan, check the budget, synthesize. Returns the prepared beats and why the provider failed (or None)."""
        clips.mkdir(parents=True, exist_ok=True)
        prepared = prepare(beats, pmod, psettings, table, t["rhythm"])
        jobs, kept, restored = plan(video, clips, prepared, force=force, redo=redo)
        need = report(jobs, kept, restored, pmod, psettings, pname)
        if not jobs:
            return prepared, None
        if hasattr(pmod, "precheck"):
            try:
                warn = pmod.precheck(need, psettings, owner)
            except voice_base.OutOfBudget as e:
                banner(e.lines)
                raise SystemExit(2) from e
            if warn:
                banner(warn)
        err = synthesize_all(video, jobs, pmod, psettings, pname)
        return prepared, (f"{pname} request failed: {err}" if err else None)

    clips = video / "voice/clips"
    prepared, failed = voice_with(name, mod, settings, clips)
    fell_back = False
    if failed:
        fb = vcfg.get("fallback")
        fb_settings = (vcfg.get("providers") or {}).get(fb) if fb else None
        if no_fallback or not fb or fb == name or fb_settings is None:
            banner([f"VOICE PROVIDER '{name}' FAILED" + (" and --no-fallback was given." if no_fallback else " and there is no fallback provider.") + " Aborting.", failed])
            raise SystemExit(1)
        fb_settings = {**fb_settings, "name": fb}
        fb_mod = voice_base.get(fb_settings.get("kind"))
        why_not = fb_mod.check(fb_settings)
        if why_not:
            banner([f"VOICE PROVIDER '{name}' FAILED: {failed}", f"and the fallback '{fb}' is not set up:", *why_not.split("\n")])
            raise SystemExit(1)
        banner([f"FALLING BACK TO '{fb}' ({fb_settings.get('label', fb_settings.get('kind'))}, voice {fb_settings.get('voice')}) FOR THE WHOLE VIDEO.",
                failed,
                f"This narration is NOT the voice the video asked for ('{name}'). Note it in the video's status and tell {c.owner_in_sentence}.",
                f"Clips already made with '{name}' are kept in voice/clips/; rerun inkframe voice when it works again."])
        clips = video / f"voice/clips-{fb}-fallback"
        prepared, failed = voice_with(fb, fb_mod, fb_settings, clips)
        if failed:
            banner([f"THE FALLBACK '{fb}' FAILED TOO. Aborting.", failed])
            raise SystemExit(1)
        name, mod, settings, fell_back = fb, fb_mod, fb_settings, True

    tts = {**mod.describe(settings), "provider": name, "fallback": fell_back, "channel_voice": bool(is_default and not fell_back)}
    fps = int(((c.tokens().get("timing") or {}).get("fps")) or 30)
    payload = build_timeline(video, script, prepared, clips, mod.SR, t, cards.rules(c), fps, tts)
    if opts.get("--beats"):
        print(f"runtime of the preview cut: {payload['total']:.1f}s (a cut of the video: no runtime bounds)")
    else:
        level, line = runtime_report(payload["total"], script.get("format") == "short", c.module("qa"), c.profile)
        print(line) if level in ("ok", "note") else banner([line])
    if fell_back:
        banner([f"REMINDER: this narration is the FALLBACK voice '{name}', not the voice the video asked for."])


if __name__ == "__main__":
    main(sys.argv[1:])
