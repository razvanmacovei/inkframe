"""The reviewer (tools/renderreview.py, `inkframe reviewer`): one report on a finished render with the
render duration, motion QA per beat, the `inkframe check` results and key frames."""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pytest

import motionqa
import renderreview

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")

# two scenes, every beat moving (testsrc2 for 7 s); the second scene's beat may be made static
TIMELINE = {"fps": 30, "total": 7.0, "audioDur": 7.0, "scenes": [
    {"id": "intro", "chapter": "Intro", "start": 0.0, "end": 3.0, "beats": [{"text": "Why does it spin?", "start": 0.0, "dur": 2.5, "words": []}]},
    {"id": "answer", "chapter": "Answer", "start": 3.0, "end": 7.0, "beats": [{"text": "So it spins.", "start": 3.0, "dur": 2.5, "words": []}]},
]}
SCRIPT = {"title": "Why does it spin?", "format": "long", "scenes": [
    {"id": "intro", "chapter": "Intro", "beats": [{"text": "Why does it spin?"}]},
    {"id": "answer", "chapter": "Answer", "beats": [{"text": "So it spins."}]},
]}


def make_render(path, static_tail=False, seconds=7):
    src = ["-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=3", "-f", "lavfi", "-i", f"smptebars=s=320x180:r=30:d={seconds - 3}",
           "-filter_complex", "[0][1]concat=n=2:v=1"] if static_tail else ["-f", "lavfi", "-i", f"testsrc2=s=320x180:r=30:d={seconds}"]
    subprocess.run(["ffmpeg", "-v", "error", "-y", *src, "-pix_fmt", "yuv420p", str(path)], check=True)


@pytest.fixture
def video(project):
    def make(modules=None, static_tail=False, seconds=7, render=True):
        _, v = project(script=SCRIPT, config={"modules": modules or {}})
        (v / "timeline.json").write_text(json.dumps(TIMELINE))
        if render:
            make_render(v / "video.mp4", static_tail, seconds)
        return v
    return make


def report(v):
    return (v / "build" / "review" / "report.md").read_text(), json.loads((v / "build" / "review" / "report.json").read_text())


def test_key_times_first_scene_midpoints_last():
    assert renderreview.key_times(TIMELINE) == [("00-first", "first frame", 0.0), ("01-intro", "scene intro midpoint", 1.5),
                                                 ("02-answer", "scene answer midpoint", 5.0), ("99-last", "last frame", None)]


def test_overall_fails_only_on_motion_or_checks():
    ok, warn, fail, skip = ({"status": s} for s in ("pass", "warn", "fail", "skip"))
    assert renderreview.overall(ok, ok, ok) == "pass"
    assert renderreview.overall(ok, skip, ok) == "pass"
    assert renderreview.overall(ok, ok, warn) == "warn"
    assert renderreview.overall(warn, ok, ok) == "warn"
    assert renderreview.overall(fail, ok, ok) == "fail"
    assert renderreview.overall(ok, fail, ok) == "fail"


@needs_ffmpeg
def test_a_clean_render_passes_with_frames_and_no_check_module(video, capsys):
    v = video()
    assert renderreview.main([str(v)]) == 0
    md, rep = report(v)
    assert md.splitlines()[0] == "reviewer: pass" and rep["verdict"] == "pass"
    assert rep["render"]["file"] == "video.mp4" and abs(rep["render"]["seconds"] - 7.0) < 0.1 and rep["render"]["timeline"] == 7.0
    assert [b["verdict"] for b in rep["motion"]["beats"]] == ["PASS", "PASS"] and rep["motion"]["reused"] is False
    assert rep["checks"]["status"] == "skip" and "script module is off" in rep["checks"]["note"]
    files = sorted(p.name for p in (v / "build" / "review" / "frames").iterdir())
    assert files == ["00-first.jpg", "01-intro.jpg", "02-answer.jpg", "99-last.jpg"]
    assert "![scene intro midpoint](frames/01-intro.jpg)" in md and "| intro[0] |" in md
    # motion QA wrote its own report, so the next review reuses it
    assert (v / "build" / "qa" / "motion-beats.json").is_file()
    assert renderreview.main([str(v)]) == 0
    assert report(v)[1]["motion"]["reused"] is True
    assert "PASS reviewer: read build/review/report.md" in capsys.readouterr().out


@needs_ffmpeg
def test_a_static_beat_fails_the_review(video):
    v = video(static_tail=True)
    assert renderreview.main([str(v)]) == 1
    md, rep = report(v)
    assert md.startswith("reviewer: fail") and rep["motion"]["status"] == "fail"
    assert [b["verdict"] for b in rep["motion"]["beats"]] == ["PASS", "FAIL"]


@needs_ffmpeg
def test_a_stale_motion_report_is_measured_again(video):
    v = video()
    assert motionqa.main([str(v), "--json"]) == 0
    assert motionqa.fresh_report(v) is not None
    later = time.time() + 5
    make_render(v / "video.mp4", static_tail=True)
    os.utime(v / "video.mp4", (later, later))
    assert motionqa.fresh_report(v) is None
    assert renderreview.main([str(v)]) == 1
    rep = report(v)[1]
    assert rep["motion"]["reused"] is False and rep["motion"]["beats"][1]["verdict"] == "FAIL"


@needs_ffmpeg
def test_a_duration_mismatch_warns(video):
    v = video(seconds=9)
    assert renderreview.main([str(v)]) == 0
    md, rep = report(v)
    assert rep["verdict"] == "warn" and rep["render"]["status"] == "warn" and "timeline.json says 7.00s" in rep["render"]["note"]
    assert md.startswith("reviewer: warn")


def test_no_render_fails_with_the_how_to(video, capsys):
    v = video(render=False)
    assert renderreview.main([str(v)]) == 1
    md, rep = report(v)
    assert md.startswith("reviewer: fail") and rep["render"]["file"] is None
    assert "no render yet" in rep["motion"]["note"] and "inkframe render demo" in rep["render"]["note"]
    assert all(f["file"] is None for f in rep["frames"])


@needs_ffmpeg
def test_the_checks_are_the_inkframe_check_results(video):
    v = video(modules={"script": True})
    code = renderreview.main([str(v)])
    md, rep = report(v)
    ch = rep["checks"]
    assert ch["command"] == "check" and ch["status"] in ("warn", "fail")
    # the same lists `inkframe check <video> --json` prints
    r = subprocess.run([sys.executable, str(Path(renderreview.__file__).parent / "scriptcheck.py"), str(v), "--json"],
                       capture_output=True, text=True, env=os.environ)
    direct = json.loads(r.stdout.strip().splitlines()[-1])
    assert ch["fails"] == direct["fails"] and ch["warns"] == direct["warns"]
    assert (code == 1) == (ch["status"] == "fail")
    for f in ch["fails"]:
        assert f"- FAIL: {f}" in md


def test_review_still_works(video):
    """`inkframe review` (the script advisors, tools/review.py) is a different command and stays as it was."""
    import review
    v = video(render=False)
    assert review.main(["status", str(v)]) in (0, 1)
