"""QA a rendered video: stream checks with ffprobe, runtime bounds, loudness, frame checks, motion
density, pops, label fit, contact, and one frame per beat tiled into contact sheets.

Usage: inkframe qa <video> [--file video.mp4] [--at 0.6]

Writes <video>/build/qa/sheet_NN.jpg (12 beats per sheet, 8 for a Short), build/qa/index.txt (which
tile is which beat), build/qa/motion.txt, build/qa/pops.txt and build/qa/labels.png.

Checks (thresholds are settings of the qa module, overridable per project and per profile; motion
and pop thresholds are theme tokens):
  streams    H.264, the composition's resolution and frame rate, yuv420p, AAC audio
  duration   the file matches timeline.json "total" (a stale render fails)
  runtime    long video: FAIL under longMinS, WARN over longWarnS; Short: FAIL outside
             shortMinS..shortMaxS
  voice      WARN when the narration is the fallback voice or not the project's default voice
  pacing     WARN on a beat longer than maxBeatS and on a first word later than firstWordMaxS
             (a Short: FAIL when the first word is later than shortFirstWordMaxS)
  cards      long video: every chapter title card lasts long enough to read (tools/cards.py)
  loudness   WARN outside lufsMin..lufsMax or above truePeakMax
  frames     frame 0 is not empty; the last frames still move; a Short's last frame matches frame 0
             (the loop seam)
  motion     no static hold longer than tokens motion.staticMaxS; events per minute per scene;
             composition cadence (tokens "reference"), long videos, when compositionCadence is on
  pops       no pop-ins or abrupt exits (tools/popcheck.py), when pops is on
  labels     every Pill / PillS holds its text (tools/textfit.py)
  contact    the bike rig: hands and feet reach the pedals and grips (tools/contact.mjs); WARN on a
             LiveMascot `over` prop placed from x, y, s only (held props are not measured)
  text       no em dash in the video's files; WARN on glyphs outside Latin-1 in the shots
Exit code 1 when a hard check fails.

Frame metrics (grayscale, downscaled 8x, mean absolute difference in 0..255 levels). The caption
band and everything below it is masked out, because captions are on at frame 0 and off at the end.
  seam   = diff(frame 0, last frame)          a Short: FAIL above loopMax
  motion = largest diff(last frame, each of the 8 frames before it)  FAIL below motionMin, unless
           script.json has "still_ending": "<why the ending may hold still>" (then a WARN)
  blank  = standard deviation of frame 0        under blankMin it is an empty background
"""
from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cards  # noqa: E402
import preflight  # noqa: E402
import popcheck  # noqa: E402
from _ctx import ctx  # noqa: E402


class Report:
    def __init__(self):
        self.fails, self.warns = [], []

    def check(self, ok, msg, hard=True):
        if not ok:
            (self.fails if hard else self.warns).append(msg)


def masked_diff(x, y, width: int, rows: int) -> float:
    """The motion metric of every render check: the mean absolute difference (0..255 levels) of two
    grayscale frames (raw bytes, row major, `width` pixels wide) over their first `rows` rows, the
    picture above the caption band (tools/motionqa.py uses it per beat)."""
    import numpy as np
    n = width * rows
    a = np.frombuffer(bytes(x[:n]), dtype=np.uint8).astype(np.int16)
    b = np.frombuffer(bytes(y[:n]), dtype=np.uint8).astype(np.int16)
    return float(np.abs(a - b).sum()) / n


def mmss(t: float) -> str:
    return f"{int(t // 60)}:{int(t % 60):02d}"


# ------------------------------------------------------------------ pure checks (tested without a render)
def stream_checks(probe: dict, w: int, h: int, fps: int, total: float, qa: dict, rep: Report) -> dict:
    """Codec, resolution, frame rate, pixel format, audio and duration, from an ffprobe result."""
    v = next((s for s in probe["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in probe["streams"] if s["codec_type"] == "audio"), None)
    dur = float(probe["format"]["duration"])
    size_mb = int(probe["format"].get("size", 0)) / 1e6
    if v is None:
        rep.check(False, "the file has no video stream")
        return {"dur": dur, "size_mb": size_mb, "video": None, "audio": a}
    rep.check(v["codec_name"] == "h264", "video codec is not H.264")
    rep.check((v["width"], v["height"]) == (w, h), f"resolution is {v['width']}x{v['height']}, not {w}x{h}")
    rep.check(v["r_frame_rate"] == f"{fps}/1", f"frame rate is {v['r_frame_rate']}, not {fps} fps")
    rep.check(v.get("pix_fmt") in ("yuv420p", "yuvj420p"), f"pixel format {v.get('pix_fmt')} may not play everywhere")
    rep.check(a is not None and a["codec_name"] == "aac", "audio is missing or not AAC")
    tol = float(qa.get("durationToleranceS", 0.5))
    rep.check(abs(dur - total) < tol, f"duration {dur:.2f}s differs from timeline total {total:.2f}s (stale render?)")
    return {"dur": dur, "size_mb": size_mb, "video": v, "audio": a}


def runtime_checks(dur: float, short: bool, size_mb: float, qa: dict, rep: Report) -> list[str]:
    """The runtime bounds of the profile. Returns notes to print."""
    notes = []
    if short:
        lo, hi = float(qa.get("shortMinS", 20)), float(qa.get("shortMaxS", 35))
        rep.check(lo <= dur <= hi, f"Short runtime {dur:.1f}s is outside {lo:g} to {hi:g} seconds")
        cap = float(qa.get("shortMaxMb", 40))
        rep.check(size_mb <= cap, f"Short file is {size_mb:.0f} MB, over {cap:g} MB (raise the CRF)", hard=False)
        return notes
    lo, target, warn = qa.get("longMinS"), qa.get("longTargetMaxS"), qa.get("longWarnS")
    if lo is not None:
        rep.check(dur >= float(lo), f"runtime {mmss(dur)} is under {mmss(float(lo))} (add a real section or fact, not padding or a slower voice)")
    if warn is not None:
        rep.check(dur <= float(warn), f"runtime {mmss(dur)} is over {mmss(float(warn))}: cut the weakest beats", hard=False)
    if target is not None and warn is not None and float(target) < dur <= float(warn):
        notes.append(f"note: runtime {mmss(dur)} is above the {mmss(float(target))} target (warn from {mmss(float(warn))})")
    return notes


def pacing_checks(tl: dict, short: bool, qa: dict, rep: Report) -> None:
    beats = [b for s in tl["scenes"] for b in s["beats"]]
    if not beats:
        rep.check(False, "the timeline has no beats")
        return
    longest = max(b["dur"] for b in beats)
    cap = float(qa.get("maxBeatS", 9))
    rep.check(longest <= cap, f"longest beat is {longest:.1f}s (over {cap:g}s): split it so a new visual lands sooner", hard=False)
    first = beats[0]["start"]
    rep.check(first <= float(qa.get("firstWordMaxS", 0.6)), f"narration starts at {first:.2f}s, later than {qa.get('firstWordMaxS', 0.6)}s: the hook must land immediately", hard=False)
    if short:
        lim = float(qa.get("shortFirstWordMaxS", 0.15))
        rep.check(first <= lim, f"Short: first word at {first:.2f}s, want it on frame 1 (under {lim}s; leadIn 0, then inkframe voice)")


def card_checks(tl: dict, rules: dict, qa: dict, rep: Report, fps: int = 30) -> list[str]:
    """Long videos: every chapter title card must stay up long enough to read."""
    notes = []
    scenes = tl["scenes"]
    need_n = int(qa.get("minChapters", 2))
    if len(scenes) < need_n:
        rep.check(False, f"long video has {len(scenes)} chapter(s), want at least {need_n} (no title card to read)")
    written = {c["sceneId"]: c for c in tl.get("chapterCards") or []}
    for sc in scenes[1:]:
        got = cards.rendered_card(sc, written.get(sc["id"]), rules)
        need = cards.chapter_card_seconds(sc["chapter"], rules)
        if got["duration"] + 1 / fps < need:
            rep.check(False, f"chapter card {sc['id']} ({sc['chapter']!r}) lasts {got['duration']:.2f}s, need at least {need:.2f}s "
                             f"({rules['secondsPerWord']} s per word + {rules['baseSeconds']} s, min {rules['minSeconds']} s): run inkframe voice again")
        else:
            notes.append(f"chapter card {sc['id']}: {got['duration']:.2f}s (min {need:.2f}s)  {sc['chapter']}")
    return notes


def voice_checks(tl: dict, rep: Report) -> None:
    tts = tl.get("tts") or {}
    rep.check(not tts.get("fallback"), f"narration uses the FALLBACK voice ('{tts.get('provider')}'): note it in the video's status and tell the owner", hard=False)
    rep.check(tts.get("channel_voice", True) or tts.get("fallback"), f"narration provider '{tts.get('provider')}' (voice {tts.get('voice')}) is not the project's "
              "default voice: allowed only for a documented decision", hard=False)


def static_holds(steps: list[float], sfps: float, static_step: float, excepted: list[tuple[float, float]]) -> tuple[float, float]:
    """(length, start) in seconds of the longest run of sampled steps under `static_step`."""
    def exc(t):
        return any(a - 0.3 <= t <= b + 0.3 for a, b in excepted)
    run_start, worst, worst_at = None, 0.0, 0.0
    for i, x in enumerate(steps):
        t = i / sfps
        if x < static_step and not exc(t):
            if run_start is None:
                run_start = t
            length = t + 1 / sfps - run_start
            if length > worst:
                worst, worst_at = length, run_start
        else:
            run_start = None
    return worst, worst_at


def event_rates(steps: list[float], sfps: float, event_step: float, scenes: list[dict],
                excepted: list[tuple[float, float]] = ()) -> list[tuple[str, float, int, float]]:
    """(scene id, events per minute, events, seconds) per scene: an event is a sampled step >= event_step.
    A step whose interval touches a card (`excepted`, with the same 0.3 s guard as static_holds) is not
    an event of the scene: a chapter or end card starting at the scene's edge is not the scene's motion."""
    def touches_card(i):
        t0, t1 = i / sfps, (i + 1) / sfps
        return any(a - 0.3 <= t1 and t0 <= b + 0.3 for a, b in excepted)
    out = []
    for sc in scenes:
        a, b = int(sc["start"] * sfps), int(sc["end"] * sfps)
        ev = sum(1 for i in range(a, min(b, len(steps))) if steps[i] >= event_step and not touches_card(i))
        secs = sc["end"] - sc["start"]
        out.append((sc["id"], ev / max(1e-6, secs / 60), ev, secs))
    return out


def composition_cadence(steps: list[float], sfps: float, comp_step: float, excepted: list[tuple[float, float]]) -> tuple[int, float, float, float]:
    """(new compositions, mean seconds per composition, longest stretch, where it starts)."""
    def exc(t):
        return any(a - 0.3 <= t <= b + 0.3 for a, b in excepted)
    comp = [i / sfps for i, x in enumerate(steps) if x >= comp_step and not exc(i / sfps)]
    total_s = len(steps) / sfps
    span = total_s - sum(min(b, total_s) - a for a, b in excepted if a < total_s)
    edges = sorted(set([0.0, total_s] + comp + [x for ab in excepted for x in ab if x <= total_s]))
    gaps = [(b - a, a) for a, b in zip(edges, edges[1:]) if not any(ea <= (a + b) / 2 <= eb for ea, eb in excepted)]
    longest, at = max(gaps) if gaps else (0.0, 0.0)
    return len(comp), span / (len(comp) + 1), longest, at


def odd_glyphs(video: Path) -> list[str]:
    """Characters outside Latin-1 in the shots: the fonts may not have them."""
    odd = []
    for f in sorted((video / "shots").glob("*.tsx")):
        for ln, line in enumerate(f.read_text(errors="ignore").splitlines(), 1):
            bad = sorted({ch for ch in line if ord(ch) > 0xFF and ch not in "‘’“”…"})
            if bad:
                odd.append(f"{f.name}:{ln}: {' '.join(f'U+{ord(ch):04X}' for ch in bad)}")
    return odd


# ------------------------------------------------------------------ main
def main(argv: list[str]) -> int:
    if not argv or argv[0].startswith("--"):
        raise SystemExit(__doc__)
    video = Path(argv[0]).resolve()
    preflight.need_ffmpeg("inkframe qa")
    c = ctx(video)
    qa = c.module("qa")
    tokens = c.tokens()
    name = argv[argv.index("--file") + 1] if "--file" in argv else "video.mp4"
    frac = float(argv[argv.index("--at") + 1]) if "--at" in argv else float(qa.get("sheetAt", 0.6))
    mp4 = video / name
    if not (video / "timeline.json").exists():
        raise SystemExit(f"timeline.json missing. Run: inkframe voice {video.name}")
    if not mp4.exists():
        raise SystemExit(f"{mp4} is missing. Run: inkframe render {video.name}")
    tl = json.loads((video / "timeline.json").read_text())
    script = json.loads((video / "script.json").read_text())
    short = script.get("format") == "short"
    W, H, mask_y = popcheck.frame_geometry(tokens, short)
    fps = int(tl.get("fps") or (tokens.get("timing") or {}).get("fps") or 30)
    rules = cards.rules(c)
    rep = Report()

    probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(mp4)]))
    info = stream_checks(probe, W, H, fps, tl["total"], qa, rep)
    dur, v, a = info["dur"], info["video"], info["audio"]
    print(f"{mp4.name}: {dur:.1f}s ({mmss(dur)}), {info['size_mb']:.0f} MB, profile {c.profile}")
    if v:
        print(f"  video: {v['codec_name']} {v.get('profile', '')} {v['width']}x{v['height']} {v['r_frame_rate']} fps {v.get('pix_fmt', '')}")
    if a:
        print(f"  audio: {a['codec_name']} {a['sample_rate']} Hz {a['channels']} ch")
    for n in runtime_checks(dur, short, info["size_mb"], qa, rep):
        print("  " + n)
    voice_checks(tl, rep)
    pacing_checks(tl, short, qa, rep)
    if not short:
        for n in card_checks(tl, rules, qa, rep, fps):
            print("  " + n)

    # em dashes are banned everywhere, including narration and captions
    for f in [*video.glob("*.md"), *video.glob("*.srt"), *video.glob("*.json"), *(video / "shots").glob("*.ts*")]:
        if chr(8212) in f.read_text(errors="ignore"):
            rep.fails.append(f"em dash found in {f.name}")
    odd = odd_glyphs(video)
    rep.check(not odd, "characters outside Latin-1 in the shots (subscripts, symbols) may render as broken glyphs: " + "; ".join(odd[:6]), hard=False)

    # loudness
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    summary = err[err.rfind("Summary:"):]
    try:
        lufs = float(summary.split("I:")[1].split("LUFS")[0])
        peak = float(summary.split("Peak:")[1].split("dBFS")[0])
        print(f"  loudness: {lufs:.1f} LUFS integrated, true peak {peak:.1f} dBFS")
        rep.check(float(qa.get("lufsMin", -15.5)) <= lufs <= float(qa.get("lufsMax", -12.5)),
                  f"loudness {lufs:.1f} LUFS is outside {qa.get('lufsMin', -15.5)} to {qa.get('lufsMax', -12.5)}", hard=False)
        rep.check(peak <= float(qa.get("truePeakMax", -1.0)), f"true peak {peak:.1f} dBFS is too hot (over {qa.get('truePeakMax', -0.9)})", hard=False)
    except (IndexError, ValueError):
        rep.warns.append("could not parse loudness")

    # frame checks: frame 0 not empty, the ending still moves, a Short loops cleanly
    SW, SH = W // 8, H // 8
    mask_rows = mask_y // 8

    def gray_frames(*ff):
        out = subprocess.run(["ffmpeg", "-v", "error", *ff, "-vf", f"scale={SW}:{SH},format=gray", "-f", "rawvideo", "-"],
                             capture_output=True, check=True).stdout
        n = SW * SH
        return [out[i:i + n] for i in range(0, len(out) - n + 1, n)]

    def diff(x, y):
        return masked_diff(x, y, SW, mask_rows)

    def spread(x):
        px = x[:SW * mask_rows]
        m = sum(px) / len(px)
        return math.sqrt(sum((p - m) ** 2 for p in px) / len(px))

    loop_max, motion_min, blank_min = float(qa.get("loopMax", 6.0)), float(qa.get("motionMin", 0.8)), float(qa.get("blankMin", 8.0))
    try:
        f0 = gray_frames("-i", str(mp4), "-frames:v", "1")[0]
        tail = gray_frames("-sseof", "-0.6", "-i", str(mp4))
        mid = gray_frames("-ss", f"{dur / 2:.2f}", "-i", str(mp4), "-frames:v", "1")[0]
        last = tail[-1]
        # a frozen ending holds the exact same frame; line boil alone changes it every few frames
        motion = max(diff(last, t) for t in tail[-9:-1])
        blank, seam, ref = spread(f0), diff(f0, last), diff(f0, mid)
        print(f"  frames: frame 0 spread {blank:.1f}, ending motion {motion:.2f}, seam (frame 0 vs last) {seam:.2f}, frame 0 vs middle {ref:.2f}")
        rep.check(blank >= blank_min, f"frame 0 is nearly empty (spread {blank:.1f} < {blank_min}): draw the premise at frame 0, without a pop-in", hard=short)
        if motion < motion_min:
            why = script.get("still_ending")
            if why:
                rep.warns.append(f"the ending holds still (motion {motion:.2f}); allowed by script.json still_ending: {why}")
            else:
                rep.fails.append(f"the last frames are frozen (motion {motion:.2f} < {motion_min}): keep something moving "
                                 "(blink, bob, a looping motion), or explain it in script.json \"still_ending\"")
        if short:
            rep.check(seam <= loop_max, f"loop seam: the last frame differs from frame 0 by {seam:.2f} (> {loop_max}): end on the "
                      "frame-0 composition so the replay is seamless")
    except (subprocess.CalledProcessError, IndexError, ValueError) as e:
        rep.fails.append(f"frame checks could not read frames: {e}")

    # motion density: sample the render at motion.sampleFps, grayscale at 1/8 size, caption band masked;
    # a step is the mean absolute difference between consecutive samples
    M = tokens.get("motion") or {}
    motion_lines = []
    excepted = [] if short else [*cards.card_intervals(tl, rules), (tl["scenes"][-1]["end"], tl["total"])]
    steps, sfps = [], float(M.get("sampleFps", 2))
    try:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp4), "-vf", f"fps={sfps:g},scale={SW}:{SH},format=gray", "-f", "rawvideo", "-"],
                             capture_output=True, check=True).stdout
        n1 = SW * SH
        samples = [raw[i:i + n1] for i in range(0, len(raw) - n1 + 1, n1)]
        steps = [diff(samples[i], samples[i + 1]) for i in range(len(samples) - 1)]
        static_max = float(M.get("staticMaxS", 8.0))
        worst, worst_at = static_holds(steps, sfps, float(M.get("staticStep", 1.0)), excepted)
        motion_lines.append(f"longest static hold {worst:.1f}s at {int(worst_at // 60)}:{worst_at % 60:04.1f} (limit {static_max}s, steps under {M.get('staticStep', 1.0)})")
        rates = event_rates(steps, sfps, float(M.get("eventStep", 6.0)), tl["scenes"], excepted)
        for sid, rate, ev, secs in rates:
            motion_lines.append(f"  {sid:<12} {rate:5.1f} events/min ({ev} in {secs:.0f}s)")
        print("  motion: " + motion_lines[0])
        for line in motion_lines[1:]:
            print("  " + line)
        rep.check(worst <= static_max, f"static hold of {worst:.1f}s at {int(worst_at // 60)}:{worst_at % 60:04.1f}: nothing changed on screen for over "
                  f"{static_max}s (add a reaction, a move, a build step)")
        lo, target = float(M.get("minEventsPerMinute", 8)), float(M.get("targetEventsPerMinute", 10))
        for sid, rate, ev, secs in rates:
            if secs < 8:
                continue
            rep.check(rate >= lo, f"scene {sid}: {rate:.1f} motion events/min, under {lo:g}")
            rep.check(rate >= target, f"scene {sid}: {rate:.1f} motion events/min, under the target {target:g}", hard=False)
    except (subprocess.CalledProcessError, IndexError, ZeroDivisionError) as e:
        rep.warns.append(f"motion density could not be measured: {e}")

    # composition cadence (long videos): a new composition is a sampled step of at least reference.compositionStep
    RT = tokens.get("reference") or {}
    if not short and qa.get("compositionCadence", True) and steps and "compositionStep" in RT:
        n_comp, mean_c, long_c, long_at = composition_cadence(steps, sfps, float(RT["compositionStep"]), excepted)
        line = (f"compositions: {n_comp} new, one every {mean_c:.1f}s on average (max {RT['compositionMeanMaxS']}s, target "
                f"{RT['compositionMeanTargetS']}s), longest {long_c:.1f}s at {int(long_at // 60)}:{long_at % 60:04.1f} (max {RT['compositionMaxS']}s)")
        motion_lines.append(line)
        print("  " + line)
        rep.check(mean_c <= RT["compositionMeanMaxS"], f"one new composition every {mean_c:.1f}s (over {RT['compositionMeanMaxS']}s): move the camera "
                  "through the set, change place or build a diagram")
        rep.check(mean_c <= RT["compositionMeanTargetS"], f"one new composition every {mean_c:.1f}s, over the target {RT['compositionMeanTargetS']}s", hard=False)
        rep.check(long_c <= RT["compositionMaxS"], f"{long_c:.1f}s in one composition at {int(long_at // 60)}:{long_at % 60:04.1f}: over {RT['compositionMaxS']}s")

    # pop-ins and abrupt exits: one-frame spikes in the frame-to-frame difference at full frame rate
    pops_txt = None
    if qa.get("pops", True):
        try:
            pr = popcheck.analyse(video, name, c=c)
            sp = pr["spikes"]
            n_cut = sum(1 for s_ in sp if s_["kind"].startswith("hard"))
            print(f"  pops: {len(sp)} spikes ({n_cut} hard cuts between beats, {len(sp) - n_cut} pop-ins or abrupt exits), median step {pr['median']:.2f}")
            for s_ in sp:
                t_ = s_["t"]
                rep.fails.append(f"{s_['kind']} at {int(t_ // 60)}:{t_ % 60:05.2f} (step {s_['step']:.1f} vs local {s_['base']:.1f}): enter and exit with motion")
            pops_txt = "\n".join(f"{int(s_['t'] // 60)}:{s_['t'] % 60:05.2f}  step {s_['step']:5.1f}  local {s_['base']:4.1f}  {s_['kind']}" for s_ in sp)
        except Exception as e:  # noqa: BLE001
            rep.warns.append(f"pop check could not run: {e}")

    # one frame per beat -> contact sheets
    out = video / "build/qa"
    shutil.rmtree(out, ignore_errors=True)
    (out / "f").mkdir(parents=True)
    (out / "motion.txt").write_text("\n".join(motion_lines) + "\n")
    if pops_txt is not None:
        (out / "pops.txt").write_text(pops_txt + "\n")
    beats = [(s["id"], i, b) for s in tl["scenes"] for i, b in enumerate(s["beats"])]
    per = 8 if short else 12
    index = []
    for n, (sid, i, b) in enumerate(beats):
        t = min(b["start"] + b["dur"] * frac, max(0.0, dur - 0.05))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", str(mp4), "-frames:v", "1",
                        "-vf", "scale=360:-1" if short else "scale=480:-1", str(out / "f" / f"{n:03d}.jpg")], check=True)
        index.append(f"{n:03d}  sheet {n // per + 1:02d} tile {n % per + 1:>2}  {int(t // 60)}:{t % 60:05.2f}  {sid}[{i}]  {b['text']}")
    if beats:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "1", "-i", str(out / "f" / "%03d.jpg"),
                        "-vf", ("tile=4x2" if short else "tile=4x3") + ":padding=6:color=white", str(out / "sheet_%02d.jpg")], check=True)
    (out / "index.txt").write_text("\n".join(index) + "\n")
    print(f"  {len(beats)} beat frames -> {len(sorted(out.glob('sheet_*.jpg')))} contact sheets in {out}")

    # label fit (static plus a pixel check of a spot render) and contact, each in its own process
    home = c.home
    r = subprocess.run([sys.executable, str(home / "tools/textfit.py"), str(video)], capture_output=True, text=True)
    print("  " + "\n  ".join(line for line in r.stdout.splitlines() if line.startswith(("labels:", "  spot"))))
    rep.fails += ["label: " + line[6:] for line in r.stdout.splitlines() if line.startswith("FAIL: ")]
    rep.warns += ["label: " + line[6:] for line in r.stdout.splitlines() if line.startswith("WARN: ")]
    if r.returncode not in (0, 1):
        rep.fails.append("label check crashed: " + (r.stderr or r.stdout)[-400:])
    # through tsx: the check imports the rig geometry from a TypeScript file
    r = subprocess.run(["node", str(home / "node_modules" / "tsx" / "dist" / "cli.mjs"), "tools/contact.mjs", str(video)], cwd=home, capture_output=True, text=True)
    print("  " + (r.stdout.strip().splitlines() or ["contact: no output"])[-1])
    rep.fails += ["contact: " + line[6:] for line in r.stdout.splitlines() if line.startswith("FAIL: ")]
    rep.warns += ["contact: " + line[6:] for line in r.stdout.splitlines() if line.startswith("WARN: ")]
    if r.returncode not in (0, 1):
        rep.fails.append("contact check crashed: " + (r.stderr or r.stdout)[-400:])

    print("\nLook at every contact sheet and check:")
    print("  1. each tile shows the visual its beat describes (build/qa/index.txt maps tiles to beats)")
    if short:
        band = (tokens.get("space") or {}).get("shortBand") or {}
        print(f"  2. Short safe area: captions in the band y {band.get('top', 1280)} to {band.get('bottom', 1480)}, nothing important below it")
        print("     or near the right edge; heads not cropped; the hook visual is on screen at 0.5 s")
    else:
        print(f"  2. no text cut off at the edges, no labels under the captions (keep content above y={mask_y})")
    print("  3. no empty or near-empty frames, no exposed canvas edges, no overlapping elements")
    print("  4. captions readable and the highlighted word matches the narration")
    print("  5. contact: every character touches what it uses (feet on the floor, hands on handles, seated on the seat).")
    print("     Open build/qa/labels.png too: every pill holds its text with fill on both sides.")
    print("Then extract full-size frames for anything suspicious:")
    print(f"  ffmpeg -ss <t> -i {name} -frames:v 1 build/qa/full_<t>.jpg")
    for w in rep.warns:
        print("WARN:", w)
    for f in rep.fails:
        print("FAIL:", f)
    print("\nRESULT:", "FAIL" if rep.fails else ("PASS with warnings" if rep.warns else "PASS"))
    return 1 if rep.fails else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
