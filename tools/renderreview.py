"""The reviewer: one report on a finished render, read before publishing.

Usage: inkframe reviewer <video> [--file f]

(Not `inkframe review`, which stamps the script advisors before the voice: tools/review.py.)

Writes <video>/build/review/report.md and report.json:
  verdict   the first line, `reviewer: pass|warn|fail`
  render    the file (video.mp4, else build/picture.mp4; --file picks another), its duration against
            timeline.json "total" (WARN beyond the qa setting durationToleranceS)
  motion    the motion QA verdict of every beat (tools/motionqa.py); measured again when
            build/qa/motion-beats.json is missing or older than the render, timeline.json or script.json
  checks    the results of `inkframe check <video>`: the command named "check" of an enabled module,
            run with --json (the story and script rules; skipped when no module provides it)
  frames    key frames in build/review/frames/: the first frame, one at the midpoint of every scene,
            the last frame, linked from the report

FAIL (exit 1) only when motion QA or the checks FAIL (no render to measure is a motion QA FAIL);
a duration mismatch or any WARN makes the verdict `warn`.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import motionqa  # noqa: E402
import preflight  # noqa: E402
from _ctx import ctx, motion_token_errors  # noqa: E402

# ----------------------------------------------------------------------------- parts
def probe_seconds(f: Path) -> float | None:
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(f)],
                             capture_output=True, text=True, check=True).stdout
        return float(json.loads(out)["format"]["duration"])
    except (subprocess.CalledProcessError, KeyError, ValueError, OSError):
        return None


def render_part(video: Path, name: str | None, tl: dict, tolerance: float) -> dict:
    f = motionqa.render_file(video, name)
    total = float(tl.get("total") or 0) if tl else None
    if f is None:
        return {"status": "fail", "file": None, "seconds": None, "timeline": total,
                "note": f"no render yet: run inkframe render {video.name}"}
    secs = probe_seconds(f)
    part = {"file": str(f.relative_to(video)), "seconds": secs, "timeline": total, "status": "pass", "note": ""}
    if secs is None:
        part.update(status="warn", note="could not read the duration (ffprobe)")
    elif total is not None and abs(secs - total) > tolerance:
        part.update(status="warn", note=f"the render is {secs:.2f}s, timeline.json says {total:.2f}s "
                                        f"(off by {secs - total:+.2f}s, tolerance {tolerance:g}s): render again")
    return part


def motion_part(video: Path, c, name: str | None) -> dict:
    """The motion QA report: the fresh one on disk, else a new measurement (written like motionqa --json)."""
    rep = None if name else motionqa.fresh_report(video)
    reused = rep is not None
    if rep is None:
        bad = motion_token_errors(c.tokens())
        if bad:
            return {"status": "fail", "reused": False, "beats": [], "note": "bad theme tokens: " + "; ".join(bad)}
        try:
            rep = motionqa.measure(video, c, motionqa.thresholds(c.tokens()), name)
        except SystemExit as e:
            return {"status": "fail", "reused": False, "beats": [], "note": str(e)}
        motionqa.write_report(video, rep, as_json=True)
    return {"status": rep["verdict"], "reused": reused, "source": rep.get("source"), "thresholds": rep.get("thresholds"),
            "beats": rep["beats"], "note": ""}


def check_command(c) -> list[str] | None:
    """The `run` of the command named "check" of an enabled module (what `inkframe check` runs), or None."""
    for mf in sorted((c.home / "kit").glob("*/module.json")):
        m = json.loads(mf.read_text())
        if not c.enabled(m["name"]):
            continue
        for cmd in m.get("commands") or []:
            if cmd.get("name") == "check":
                return list(cmd["run"])
    return None


def checks_part(video: Path, c) -> dict:
    run = check_command(c)
    if run is None:
        return {"status": "skip", "command": None, "fails": [], "warns": [], "notes": [],
                "note": "no enabled module provides `inkframe check` (the script module is off)"}
    runner = {"python": sys.executable}.get(run[0], run[0])
    argv = [runner, str(c.home / run[1]), *run[2:], str(video), "--json"]
    r = subprocess.run(argv, capture_output=True, text=True, cwd=c.home)
    try:
        res = json.loads(r.stdout.strip().splitlines()[-1])
    except (IndexError, ValueError):
        return {"status": "warn", "command": "check", "fails": [], "warns": [], "notes": [],
                "note": f"inkframe check did not report (exit {r.returncode}): {(r.stderr or r.stdout).strip()[-300:]}"}
    return {"status": res.get("verdict", "fail" if r.returncode else "pass"), "command": "check", "fails": res.get("fails", []),
            "warns": res.get("warns", []), "notes": res.get("notes", []), "note": ""}


def key_times(tl: dict) -> list[tuple[str, str, float | None]]:
    """(file stem, label, seconds) of the key frames: the first, each scene's midpoint, the last (None: the end)."""
    out = [("00-first", "first frame", 0.0)]
    for k, sc in enumerate(tl.get("scenes") or [], 1):
        mid = (float(sc.get("start", 0)) + float(sc.get("end", 0))) / 2
        out.append((f"{k:02d}-{sc.get('id')}", f"scene {sc.get('id')} midpoint", round(mid, 2)))
    out.append(("99-last", "last frame", None))
    return out


def extract_frames(video: Path, src: Path | None, tl: dict) -> list[dict]:
    out_dir = video / "build" / "review" / "frames"
    shutil.rmtree(out_dir, ignore_errors=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    frames = []
    for stem, label, t in key_times(tl):
        f = out_dir / f"{stem}.jpg"
        if src is not None:
            # the last frame: decode the final quarter second and keep the last image (-update 1)
            pick = ["-sseof", "-0.25", "-i", str(src), "-update", "1"] if t is None else ["-ss", f"{t:.2f}", "-i", str(src), "-frames:v", "1"]
            subprocess.run(["ffmpeg", "-v", "error", "-y", *pick, "-q:v", "3", str(f)], capture_output=True)
        frames.append({"label": label, "t": t, "file": f"frames/{f.name}" if f.exists() else None})
    return frames


def overall(motion: dict, checks: dict, render: dict) -> str:
    """fail when motion QA or the checks fail; warn when any part warns (or the render part fails on
    its own); else pass. A skipped part is clean."""
    if motion["status"] == "fail" or checks["status"] == "fail":
        return "fail"
    return "warn" if any(p["status"] in ("warn", "fail") for p in (motion, checks, render)) else "pass"


def markdown(video: Path, rep: dict) -> str:
    r, m, ch = rep["render"], rep["motion"], rep["checks"]
    L = [f"reviewer: {rep['verdict']}", "", f"# Render review: {video.name}", ""]
    L += ["## Render", ""]
    if r["file"]:
        dur = f"{r['seconds']:.2f}s" if r["seconds"] is not None else "unknown"
        tl = f"{r['timeline']:.2f}s" if r["timeline"] is not None else "unknown"
        L.append(f"- file: `{r['file']}`, {dur} (timeline.json total {tl}): {r['status'].upper()}")
    else:
        L.append(f"- FAIL: {r['note']}")
    if r["file"] and r["note"]:
        L.append(f"- {r['note']}")
    L += ["", f"## Motion QA per beat: {m['status'].upper()}", ""]
    if m["beats"]:
        how = "from the last motionqa run" if m["reused"] else "measured now"
        L.append(f"Measured on `{m.get('source')}`, {how} (build/qa/motion-beats.txt).")
        L += ["", "| beat | time | max step | verdict | note |", "|---|---|---|---|---|"]
        for b in m["beats"]:
            L.append(f"| {b['id']} | {b['start']:.1f}-{b['end']:.1f}s | {b['maxStep']:.2f} | {b['verdict']} | {b['note']} |")
    else:
        L.append(f"- {m['note']}")
    L += ["", f"## Story and script checks: {ch['status'].upper()}", ""]
    if ch["note"]:
        L.append(f"- {ch['note']}")
    L += [f"- FAIL: {x}" for x in ch["fails"]] + [f"- WARN: {x}" for x in ch["warns"]]
    if ch["command"] and not ch["fails"] and not ch["warns"]:
        L.append("- every check passed")
    L += ["", "## Key frames", ""]
    for f in rep["frames"]:
        at = "end" if f["t"] is None else f"{f['t']:.2f}s"
        L.append(f"- {f['label']} ({at}): " + (f"![{f['label']}]({f['file']})" if f["file"] else "not extracted (no render)"))
    return "\n".join(L) + "\n"


def review(video: Path, c, name: str | None = None) -> dict:
    tl_file = video / "timeline.json"
    tl = json.loads(tl_file.read_text()) if tl_file.is_file() else {}
    tolerance = float(c.setting("qa", "durationToleranceS", 0.5) or 0.5)
    render = render_part(video, name, tl, tolerance)
    motion = motion_part(video, c, name)
    checks = checks_part(video, c)
    src = video / render["file"] if render["file"] else None
    frames = extract_frames(video, src, tl)
    rep = {"video": video.name, "render": render, "motion": motion, "checks": checks, "frames": frames}
    rep["verdict"] = overall(motion, checks, render)
    out = video / "build" / "review"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(rep, indent=1) + "\n")
    (out / "report.md").write_text(markdown(video, rep))
    return rep


def main(argv: list[str]) -> int:
    name = argv[argv.index("--file") + 1] if "--file" in argv and argv.index("--file") + 1 < len(argv) else None
    args = [a for a in argv if not a.startswith("--") and a != name]
    c = ctx(args[0] if args else None)
    if c.video is None:
        print("FAIL reviewer: no video (give a video folder or set VIDEO_DIR)")
        return 1
    preflight.need_ffmpeg("inkframe reviewer")
    video = Path(c.video).resolve()
    rep = review(video, c, name)
    print(f"reviewer: {rep['verdict']}")
    for key in ("render", "motion", "checks"):
        p = rep[key]
        print(f"  {key:<7} {p['status'].upper()}" + (f"  {p['note']}" if p.get("note") else ""))
    for b in rep["motion"]["beats"]:
        if b["verdict"] in ("FAIL", "WARN"):
            print(f"{b['verdict']} motion {b['id']}: {b['note']}")
    for x in rep["checks"]["fails"]:
        print(f"FAIL check: {x}")
    print(f"report: {video / 'build' / 'review' / 'report.md'}")
    if rep["verdict"] == "fail":
        print("FAIL reviewer: fix the FAIL lines above, render again and rerun inkframe reviewer")
        return 1
    print(f"PASS reviewer{' with warnings' if rep['verdict'] == 'warn' else ''}: read build/review/report.md before publishing")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
