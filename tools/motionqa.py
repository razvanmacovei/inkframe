"""Motion QA per beat: does every beat actually move (not only the golden stills).

Usage: inkframe motionqa <video> [--file f] [--samples N] [--json] [--render]

For every beat of timeline.json, samples N frames (tokens motion.beatSamples, default 5) spread across
the beat, from after the previous beat's exit tail (tokens enterExit.beatTail) to the next beat. The
frames come from the render (video.mp4, else build/picture.mp4; --file picks another file) at 1/8 size,
grayscale, the caption band and everything below it masked, exactly as `inkframe qa` measures motion
density (tools/qa.py masked_diff). With --render, and no render needed, the sampled frames are drawn as
stills with one bundle (kit/draw/stills.mjs) instead.

Per beat: the max step (the largest difference between consecutive samples and against the first
sample) and the mean step (of consecutive samples), in 0..255 levels. Verdicts (theme tokens `motion`):
  FAIL  static (max step under beatStaticStep) and longer than beatStaticFailS seconds
  WARN  static but shorter, or low motion (max step under beatLowStep)
  HOLD  the beat is marked "hold": true (or a reason string) in script.json: an intended still
  PASS  otherwise

Writes build/qa/motion-beats.txt (one row per beat: id, time range, max step, verdict) and, with
--json, build/qa/motion-beats.json. Exit 1 when a beat FAILS or there is nothing to measure (no
timeline.json, no render), 2 on a bad token.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import popcheck  # noqa: E402
import preflight  # noqa: E402
from _ctx import ctx, motion_token_errors  # noqa: E402
from qa import masked_diff  # noqa: E402

DEFAULTS = {"beatSamples": 5, "beatStaticStep": 1.0, "beatLowStep": 2.5, "beatStaticFailS": 3.0}
OUT_TXT, OUT_JSON = "motion-beats.txt", "motion-beats.json"


# ----------------------------------------------------------------------------- pure parts
def thresholds(tokens: dict) -> dict:
    """The per-beat thresholds from the merged tokens, the engine defaults under them."""
    m = (tokens or {}).get("motion") or {}
    out = {k: m.get(k, v) for k, v in DEFAULTS.items()}
    out["beatSamples"] = int(out["beatSamples"])
    return out


def as_beat(b) -> dict:
    return b if isinstance(b, dict) else {"text": str(b)}


def held(beat: dict) -> str | None:
    """The reason a beat may hold still ("hold": true or a non-empty string), else None."""
    h = beat.get("hold")
    if h is True:
        return "hold"
    return h.strip() if isinstance(h, str) and h.strip() else None


def beat_windows(tl: dict, script: dict | None, tail_frames: int = 12) -> list[dict]:
    """One entry per timeline beat: id, scene, index, start, end (the next beat's start, else the scene
    end), the sampling range (after the previous beat's exit tail, to one frame before the end), the
    hold reason from script.json and the text."""
    fps = float(tl.get("fps") or 30)
    by_scene = {sc.get("id"): [as_beat(b) for b in sc.get("beats") or []] for sc in (script or {}).get("scenes") or []}
    out = []
    for sc in tl.get("scenes") or []:
        beats = sc.get("beats") or []
        planned = by_scene.get(sc.get("id"), [])
        for i, b in enumerate(beats):
            start = float(b.get("start", 0.0))
            spoken_end = start + float(b.get("dur", 0.0))
            end = float(beats[i + 1]["start"]) if i + 1 < len(beats) else max(float(sc.get("end", spoken_end)), spoken_end)
            lo, hi = start + tail_frames / fps, end - 1.0 / fps
            if hi - lo < 2.0 / fps:  # a beat shorter than the tail: sample all of it
                lo, hi = start, max(start, end - 1.0 / fps)
            plan = planned[i] if i < len(planned) else {}
            out.append({"id": f"{sc.get('id')}[{i}]", "scene": sc.get("id"), "index": i, "start": round(start, 3),
                        "end": round(end, 3), "from": lo, "to": hi, "hold": held(plan), "text": b.get("text") or plan.get("text", "")})
    return out


def sample_frames(w: dict, n: int, fps: float, last_frame: int | None = None) -> list[int]:
    """n frame numbers spread evenly over the beat's sampling range (distinct, in order)."""
    n = max(2, n)
    span = w["to"] - w["from"]
    frames = [round((w["from"] + span * k / (n - 1)) * fps) for k in range(n)]
    if last_frame is not None:
        frames = [min(f, last_frame) for f in frames]
    return sorted(set(frames))


def beat_steps(samples: list, width: int, rows: int) -> tuple[float, float]:
    """(max step, mean step) of a beat's samples: consecutive differences and differences against the
    first sample; the mean is over consecutive differences. One sample or none: (0, 0)."""
    if len(samples) < 2:
        return 0.0, 0.0
    consecutive = [masked_diff(a, b, width, rows) for a, b in zip(samples, samples[1:])]
    first = [masked_diff(samples[0], s, width, rows) for s in samples[2:]]
    return max(consecutive + first), sum(consecutive) / len(consecutive)


def verdict(max_step: float, seconds: float, hold: str | None, th: dict) -> tuple[str, str]:
    """(PASS | WARN | FAIL | HOLD, note) of one beat."""
    if hold:
        return "HOLD", f"intended still ({hold})"
    if max_step < th["beatStaticStep"]:
        if seconds > th["beatStaticFailS"]:
            return "FAIL", f"static for {seconds:.1f}s (max step {max_step:.2f} < {th['beatStaticStep']:g}, longer than {th['beatStaticFailS']:g}s)"
        return "WARN", f"static (max step {max_step:.2f} < {th['beatStaticStep']:g}) but only {seconds:.1f}s"
    if max_step < th["beatLowStep"]:
        return "WARN", f"low motion (max step {max_step:.2f} < {th['beatLowStep']:g})"
    return "PASS", ""


def overall(rows: list[dict]) -> str:
    vs = {r["verdict"] for r in rows}
    return "fail" if "FAIL" in vs else "warn" if "WARN" in vs else "pass"


def report_lines(rows: list[dict], source: str, th: dict) -> list[str]:
    head = (f"motion per beat ({source}): {len(rows)} beats, {th['beatSamples']} samples each; static under "
            f"{th['beatStaticStep']:g}, low under {th['beatLowStep']:g}, FAIL when static longer than {th['beatStaticFailS']:g}s")
    lines = [head, f"{'beat':<16} {'time':>15} {'max':>6} {'mean':>6}  verdict  note"]
    for r in rows:
        rng = f"{r['start']:6.2f}-{r['end']:6.2f}s"
        lines.append(f"{r['id']:<16} {rng:>15} {r['maxStep']:6.2f} {r['meanStep']:6.2f}  {r['verdict']:<7}  {r['note']}".rstrip())
    return lines


# ----------------------------------------------------------------------------- frames
def frames_from_video(src: Path, wanted: set[int], width: int, height: int) -> dict[int, bytes]:
    """The wanted frame numbers of a video, grayscale at width x height, in one decoding pass."""
    if not wanted:
        return {}
    n, last, got = width * height, max(wanted), {}
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(src), "-fps_mode", "passthrough", "-vf", f"scale={width}:{height},format=gray",
                          "-f", "rawvideo", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    try:
        for i in range(last + 1):
            buf = p.stdout.read(n)
            if len(buf) < n:
                break
            if i in wanted:
                got[i] = buf
    finally:
        p.stdout.close()
        p.kill()
        p.wait()
    return got


def frames_from_stills(c, wanted: set[int], width: int, height: int, scale: float = 0.25) -> dict[int, bytes]:
    """The wanted frames drawn as stills with one bundle (kit/draw/stills.mjs), grayscale at width x height."""
    from PIL import Image
    tmp = Path(tempfile.mkdtemp(prefix="inkframe-motionqa-"))
    try:
        cmd = ["node", str(c.home / "kit" / "draw" / "stills.mjs"), "--video", str(c.video), "--out", str(tmp),
               "--frames", ",".join(map(str, sorted(wanted))), "--scale", str(scale)]
        if c.theme_dir:
            cmd += ["--theme", str(c.theme_dir)]
        r = subprocess.run(cmd, capture_output=True, text=True, cwd=c.home)
        if r.returncode != 0:
            raise RuntimeError(f"stills failed: {(r.stderr or r.stdout).strip()[-800:]}")
        return {f: Image.open(tmp / f"full-{f}.png").convert("L").resize((width, height), Image.BICUBIC).tobytes() for f in wanted}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ----------------------------------------------------------------------------- the check
def render_file(video: Path, name: str | None) -> Path | None:
    """The render to measure: --file, else video.mp4, else build/picture.mp4; None when there is none."""
    for f in ([video / name] if name else [video / "video.mp4", video / "build" / "picture.mp4"]):
        if f.is_file():
            return f
    return None


def measure(video: Path, c, th: dict, name: str | None = None, use_stills: bool = False) -> dict:
    """Measure every beat. Returns the report dict (also what --json writes); raises SystemExit with a
    clear message when there is nothing to measure."""
    tl_file = video / "timeline.json"
    if not tl_file.is_file():
        raise SystemExit(f"motionqa: {video.name} has no timeline.json yet. Run: inkframe voice {video.name}")
    tl = json.loads(tl_file.read_text())
    script = json.loads((video / "script.json").read_text()) if (video / "script.json").is_file() else {}
    src = None if use_stills else render_file(video, name)
    if not use_stills and src is None:
        wanted = name or "video.mp4 or build/picture.mp4"
        raise SystemExit(f"motionqa: no render yet ({wanted} missing in {video.name}). Run: inkframe render {video.name}, "
                         f"or measure stills without a render: inkframe motionqa {video.name} --render")
    tokens = c.tokens()
    fps = float(tl.get("fps") or 30)
    W, H, mask_y = popcheck.frame_geometry(tokens, script.get("format") == "short")
    SW, SH, rows = W // 8, H // 8, mask_y // 8
    tail = int(((tokens.get("enterExit") or {}).get("beatTail")) or 0)
    wins = beat_windows(tl, script, tail)
    last = max(0, round(float(tl.get("total") or 0) * fps) - 1) or None
    per_beat = [sample_frames(w, th["beatSamples"], fps, last) for w in wins]
    wanted = {f for fs in per_beat for f in fs}
    frames = frames_from_stills(c, wanted, SW, SH) if use_stills else frames_from_video(src, wanted, SW, SH)
    rows_out = []
    for w, fs in zip(wins, per_beat):
        samples = [frames[f] for f in fs if f in frames]
        mx, mean = beat_steps(samples, SW, rows)
        seconds = w["end"] - w["start"]
        v, note = verdict(mx, seconds, w["hold"], th)
        if len(samples) < 2:
            v, note = "FAIL", f"could not read the beat's frames ({len(samples)} of {len(fs)}): is the render shorter than the timeline?"
        rows_out.append({"id": w["id"], "scene": w["scene"], "index": w["index"], "start": w["start"], "end": w["end"],
                         "seconds": round(seconds, 3), "frames": fs, "maxStep": round(mx, 3), "meanStep": round(mean, 3),
                         "verdict": v, "note": note, "hold": w["hold"], "text": w["text"]})
    source = "stills" if use_stills else str(src.relative_to(video) if src.is_relative_to(video) else src.resolve())
    return {"video": video.name, "source": source, "samples": th["beatSamples"],
            "thresholds": th, "verdict": overall(rows_out), "beats": rows_out}


def fresh_report(video: Path) -> dict | None:
    """The last --json report when it is newer than the render it measured, timeline.json and script.json
    (the "hold" marks), else None (stale or missing: measure again)."""
    f = video / "build" / "qa" / OUT_JSON
    try:
        rep = json.loads(f.read_text())
    except (OSError, ValueError):
        return None
    source = str(rep.get("source") or "")
    src = None if source == "stills" else video / source
    if src is not None and not src.is_file():
        return None
    if source in ("video.mp4", "build/picture.mp4") and render_file(video, None) != src:
        return None  # it measured the picture, and the final video.mp4 exists now
    newest = max((p.stat().st_mtime for p in (src, video / "timeline.json", video / "script.json") if p is not None and p.is_file()), default=0)
    return rep if f.stat().st_mtime >= newest else None


def write_report(video: Path, rep: dict, as_json: bool) -> list[Path]:
    out = video / "build" / "qa"
    out.mkdir(parents=True, exist_ok=True)
    lines = report_lines(rep["beats"], rep["source"], rep["thresholds"])
    lines.insert(0, f"motionqa: {rep['verdict']}")
    files = [out / OUT_TXT]
    files[0].write_text("\n".join(lines) + "\n")
    if as_json:
        files.append(out / OUT_JSON)
        files[1].write_text(json.dumps(rep, indent=1) + "\n")
    return files


def main(argv: list[str]) -> int:
    args = [a for a in argv if not a.startswith("--")]
    opt = lambda k: argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else None  # noqa: E731
    args = [a for a in args if a not in {opt("--file"), opt("--samples")}]
    c = ctx(args[0] if args else None)
    if c.video is None:
        print("FAIL motionqa: no video (give a video folder or set VIDEO_DIR)")
        return 1
    video = Path(c.video).resolve()
    bad = motion_token_errors(c.tokens())
    if bad:
        print("motionqa: bad theme tokens: " + "; ".join(bad), file=sys.stderr)
        return 2
    th = thresholds(c.tokens())
    if opt("--samples"):
        try:
            th["beatSamples"] = int(opt("--samples"))
        except ValueError:
            print(f"motionqa: --samples must be a whole number (got {opt('--samples')})", file=sys.stderr)
            return 2
        if th["beatSamples"] < 2:
            print("motionqa: --samples must be at least 2", file=sys.stderr)
            return 2
    use_stills = "--render" in argv
    if not use_stills:
        preflight.need_ffmpeg("inkframe motionqa")
    try:
        rep = measure(video, c, th, opt("--file"), use_stills)
    except SystemExit as e:
        print(f"FAIL {e}")
        return 1
    except RuntimeError as e:
        print(f"FAIL motionqa: {e}")
        return 1
    files = write_report(video, rep, "--json" in argv)
    for line in report_lines(rep["beats"], rep["source"], rep["thresholds"]):
        print(line)
    for r in rep["beats"]:
        if r["verdict"] in ("FAIL", "WARN"):
            print(f"{r['verdict']} {r['id']} {r['start']:.1f}-{r['end']:.1f}s: {r['note']}")
    n = {k: sum(r["verdict"] == k for r in rep["beats"]) for k in ("PASS", "WARN", "FAIL", "HOLD")}
    summary = f"{n['PASS']} moving, {n['WARN']} warned, {n['FAIL']} static, {n['HOLD']} held -> " + ", ".join(str(f.relative_to(video)) for f in files)
    if rep["verdict"] == "fail":
        print(f"FAIL motionqa: {summary}. Give each static beat visible action (a move, a build, a reaction), "
              "or mark an intended still \"hold\": true in script.json")
        return 1
    print(f"PASS motionqa{' with warnings' if rep['verdict'] == 'warn' else ''}: {summary}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
