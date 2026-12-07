"""Motion QA per beat (tools/motionqa.py): moving vs static beats on a tiny generated render, the
"hold" opt-out, thresholds from the theme tokens, and the no-render message."""
import json
import shutil
import subprocess

import pytest

import motionqa
from _ctx import motion_token_errors, spring_errors

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")

# 0-4 s moving (testsrc2), 4-12.5 s still (smptebars); beats: moving, static 4 s, static held 3.5 s, static 1 s
TIMELINE = {"fps": 30, "total": 12.5, "audioDur": 12.5, "scenes": [{"id": "a", "chapter": "A", "start": 0.0, "end": 12.5, "beats": [
    {"text": "It moves.", "start": 0.0, "dur": 3.5, "words": []},
    {"text": "It stops.", "start": 4.0, "dur": 3.5, "words": []},
    {"text": "A held still.", "start": 8.0, "dur": 2.5, "words": []},
    {"text": "A short pause.", "start": 11.5, "dur": 0.8, "words": []},
]}]}


def script(hold=True):
    beats = [{"text": "It moves."}, {"text": "It stops."}, {"text": "A held still.", **({"hold": True} if hold else {})}, {"text": "A short pause."}]
    return {"title": "T", "format": "long", "scenes": [{"id": "a", "chapter": "A", "beats": beats}]}


def make_render(path):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=4", "-f", "lavfi", "-i",
                    "smptebars=s=320x180:r=30:d=8.5", "-filter_complex", "[0][1]concat=n=2:v=1", "-pix_fmt", "yuv420p", str(path)],
                   check=True)


@pytest.fixture
def video(project):
    def make(hold=True, tokens=None, render=True):
        _, v = project(script=script(hold), config={"tokens": tokens} if tokens else None)
        (v / "timeline.json").write_text(json.dumps(TIMELINE))
        if render:
            make_render(v / "video.mp4")
        return v
    return make


# ----------------------------------------------------------------------------- pure parts
def test_beat_windows_skip_the_exit_tail_and_run_to_the_next_beat():
    w = motionqa.beat_windows(TIMELINE, script(), tail_frames=12)
    assert [x["id"] for x in w] == ["a[0]", "a[1]", "a[2]", "a[3]"]
    assert (w[1]["start"], w[1]["end"]) == (4.0, 8.0)
    assert w[1]["from"] == pytest.approx(4.4) and w[1]["to"] == pytest.approx(8.0 - 1 / 30)
    assert w[3]["end"] == 12.5  # the last beat runs to the scene end
    assert [x["hold"] for x in w] == [None, None, "hold", None]
    frames = motionqa.sample_frames(w[1], 5, 30)
    assert len(frames) == 5 and frames[0] == 132 and frames[-1] == 239


def test_hold_accepts_true_or_a_reason():
    assert motionqa.held({"hold": True}) == "hold"
    assert motionqa.held({"hold": "the punchline lands on silence"}) == "the punchline lands on silence"
    assert motionqa.held({"hold": False}) is None and motionqa.held({"hold": ""}) is None and motionqa.held({}) is None


def test_verdicts_follow_the_thresholds():
    th = motionqa.thresholds({})
    assert th == {"beatSamples": 5, "beatStaticStep": 1.0, "beatLowStep": 2.5, "beatStaticFailS": 3.0}
    assert motionqa.verdict(0.2, 4.0, None, th)[0] == "FAIL"
    assert motionqa.verdict(0.2, 2.0, None, th)[0] == "WARN"
    assert motionqa.verdict(1.5, 9.0, None, th)[0] == "WARN"
    assert "low motion" in motionqa.verdict(1.5, 9.0, None, th)[1]
    assert motionqa.verdict(6.0, 9.0, None, th) == ("PASS", "")
    assert motionqa.verdict(0.0, 9.0, "hold", th)[0] == "HOLD"


def test_beat_steps_measure_against_the_first_sample_too():
    a, b = bytes([0] * 8), bytes([10] * 8)
    # a drift that comes back: consecutive steps see it, and the first sample sees the far point
    mx, mean = motionqa.beat_steps([a, b, a], 4, 2)
    assert mx == 10 and mean == 10
    assert motionqa.beat_steps([a], 4, 2) == (0.0, 0.0)
    assert motionqa.overall([{"verdict": "PASS"}, {"verdict": "HOLD"}]) == "pass"
    assert motionqa.overall([{"verdict": "WARN"}, {"verdict": "PASS"}]) == "warn"
    assert motionqa.overall([{"verdict": "WARN"}, {"verdict": "FAIL"}]) == "fail"


def test_token_errors_are_clear():
    assert motion_token_errors({"motion": {"beatSamples": 5, "beatStaticStep": 1, "beatLowStep": 2.5, "beatStaticFailS": 3}}) == []
    errs = motion_token_errors({"motion": {"beatSamples": 1, "beatStaticFailS": -2, "beatLowStep": "x"}})
    assert "motion.beatSamples must be greater than 1 (got 1)" in errs
    assert "motion.beatStaticFailS must be greater than 0 (got -2)" in errs
    assert 'motion.beatLowStep must be a number (got "x")' in errs
    assert motion_token_errors({"motion": {"beatStaticStep": 3, "beatLowStep": 2}}) == [
        "motion.beatLowStep (2) must be at least motion.beatStaticStep (3)"]
    assert spring_errors({"damping": 0, "presets": {"slide": {"mass": 99}}}) == [
        "motion.spring.damping must be greater than 0 (got 0)", "motion.spring.presets.slide.mass is 99, over the sane maximum 50"]


def test_every_engine_theme_has_valid_motion_tokens():
    from _ctx import HOME, _load_tokens
    for d in sorted((HOME / "themes").iterdir()):
        if (d / "tokens.json").is_file():
            assert motion_token_errors(_load_tokens(d)) == [], d.name


# ----------------------------------------------------------------------------- on a render
@needs_ffmpeg
def test_moving_static_held_and_short_beats(video, capsys):
    v = video()
    code = motionqa.main([str(v), "--json"])
    out = capsys.readouterr().out
    assert code == 1, out
    rep = json.loads((v / "build" / "qa" / "motion-beats.json").read_text())
    verdicts = {b["id"]: b["verdict"] for b in rep["beats"]}
    assert verdicts == {"a[0]": "PASS", "a[1]": "FAIL", "a[2]": "HOLD", "a[3]": "WARN"}, rep["beats"]
    assert rep["verdict"] == "fail" and rep["source"] == "video.mp4"
    moving = rep["beats"][0]
    assert moving["maxStep"] > 2.5 and len(moving["frames"]) == 5
    assert rep["beats"][1]["maxStep"] < 1.0
    txt = (v / "build" / "qa" / "motion-beats.txt").read_text().splitlines()
    assert txt[0] == "motionqa: fail"
    assert any(line.startswith("a[1]") and "FAIL" in line and "4.00-  8.00s" in line for line in txt), txt
    assert "FAIL a[1] 4.0-8.0s: static for 4.0s" in out


@needs_ffmpeg
def test_without_the_hold_the_held_beat_fails(video):
    v = video(hold=False)
    assert motionqa.main([str(v), "--json"]) == 1
    rep = json.loads((v / "build" / "qa" / "motion-beats.json").read_text())
    assert rep["beats"][2]["verdict"] == "FAIL"


@needs_ffmpeg
def test_thresholds_come_from_the_tokens(video):
    from _ctx import _load_tokens, HOME
    tokens = _load_tokens(HOME / "themes" / "default")
    tokens["motion"]["beatStaticFailS"] = 10.0
    v = video(tokens=tokens)
    assert motionqa.main([str(v)]) == 0  # the 4 s static beat is now a WARN
    assert not (v / "build" / "qa" / "motion-beats.json").exists()  # json only with --json
    lines = (v / "build" / "qa" / "motion-beats.txt").read_text()
    assert lines.startswith("motionqa: warn") and "FAIL when static longer than 10s" in lines
    tokens["motion"]["beatSamples"] = 0
    v2 = video(tokens=tokens)
    assert motionqa.main([str(v2)]) == 2  # a bad token is a config error


@needs_ffmpeg
def test_samples_flag_and_picture_fallback(video):
    v = video()
    (v / "video.mp4").rename(v / "build.mp4")
    (v / "build").mkdir(exist_ok=True)
    (v / "build.mp4").rename(v / "build" / "picture.mp4")
    assert motionqa.main([str(v), "--samples", "3", "--json"]) == 1
    rep = json.loads((v / "build" / "qa" / "motion-beats.json").read_text())
    assert rep["source"] == "build/picture.mp4" and rep["samples"] == 3
    assert all(len(b["frames"]) == 3 for b in rep["beats"])
    assert motionqa.main([str(v), "--samples", "1"]) == 2


@needs_ffmpeg
def test_file_outside_the_video_reports_the_absolute_path(video, tmp_path):
    v = video(render=False)
    outside = tmp_path / "elsewhere" / "cut.mp4"
    outside.parent.mkdir()
    make_render(outside)
    assert motionqa.main([str(v), "--file", str(outside), "--json"]) == 1
    rep = json.loads((v / "build" / "qa" / "motion-beats.json").read_text())
    assert rep["source"] == str(outside)
    assert motionqa.fresh_report(v) == rep  # the absolute source still resolves


def test_no_render_says_so_and_fails(video, capsys):
    v = video(render=False)
    assert motionqa.main([str(v)]) == 1
    out = capsys.readouterr().out
    assert "FAIL motionqa: no render yet" in out and "inkframe render demo" in out and "--render" in out
    (v / "timeline.json").unlink()
    assert motionqa.main([str(v)]) == 1
    assert "has no timeline.json yet" in capsys.readouterr().out


def test_render_flag_uses_the_stills_path(video, monkeypatch):
    v = video(render=False)
    seen = {}

    def fake_stills(c, wanted, w, h, scale=0.25):
        seen["wanted"] = sorted(wanted)
        # beat a[1] (frames 132..239) is static, everything else moves
        return {f: bytes([0 if 120 <= f < 240 else (f * 7) % 256] * (w * h)) for f in wanted}

    monkeypatch.setattr(motionqa, "frames_from_stills", fake_stills)
    assert motionqa.main([str(v), "--render", "--json"]) == 1
    rep = json.loads((v / "build" / "qa" / "motion-beats.json").read_text())
    assert rep["source"] == "stills" and seen["wanted"]
    assert [b["verdict"] for b in rep["beats"]] == ["PASS", "FAIL", "HOLD", "PASS"]
