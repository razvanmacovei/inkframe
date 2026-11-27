"""The preview hand-off through bin/inkframe, with the placeholder voice (no network, no key, no render):
the full voice is blocked until the owner approved the preview, the partial preview voice call goes
through the gate with INKFRAME_PREVIEW=1, and the full voice later pays nothing for the preview beats."""
import json
import os
import shutil
import subprocess
from pathlib import Path

HOME = Path(__file__).resolve().parents[2]
CLI = str(HOME / "bin" / "inkframe")


def make_project(tmp_path: Path) -> Path:
    proj = tmp_path / "proj"
    (proj / "videos").mkdir(parents=True)
    src = HOME / "examples" / "minimal" / "videos" / "hello"
    shutil.copytree(src, proj / "videos" / "hello", ignore=shutil.ignore_patterns("audio", "build", "video.mp4"))
    cfg = json.loads((HOME / "examples" / "minimal" / "inkframe.config.json").read_text())
    cfg["voice"] = {"default": "placeholder", "fallback": False}
    cfg["modules"].update({"preview": {"enabled": True, "seconds": 7}, "owner": True})
    (proj / "inkframe.config.json").write_text(json.dumps(cfg))
    return proj


def cli(proj: Path, *args: str, preview: bool = False) -> subprocess.CompletedProcess:
    env = {k: v for k, v in os.environ.items() if not k.startswith("INKFRAME_") and k != "VIDEO_DIR"}
    if preview:
        env["INKFRAME_PREVIEW"] = "1"
    return subprocess.run([CLI, "--project", str(proj), *args], cwd=proj, env=env, capture_output=True, text=True, timeout=300)


def test_full_voice_waits_for_the_preview_approval(tmp_path):
    proj = make_project(tmp_path)
    video = proj / "videos" / "hello"
    timeline = (video / "timeline.json").read_text()

    blocked = cli(proj, "voice", "hello")
    assert blocked.returncode == 1, blocked.stdout + blocked.stderr
    assert "blocked by the gate preview.approved" in blocked.stderr
    assert (video / "timeline.json").read_text() == timeline and not (video / "voice").exists()

    plan = cli(proj, "preview", "hello", "--plan-only")
    assert plan.returncode == 0, plan.stdout + plan.stderr
    ids = json.loads((video / "build" / "preview-plan.json").read_text())["beat_ids"]
    assert ids and all(i.startswith("intro[") for i in ids)

    # the partial voice call of the preview: the gate lets it through, the video's own timeline is untouched
    part = cli(proj, "voice", "hello", "--beats", ",".join(ids), preview=True)
    assert part.returncode == 0, part.stdout + part.stderr
    cut = json.loads((video / "build" / "preview" / "timeline.json").read_text())
    assert [len(s["beats"]) for s in cut["scenes"]] == [len(ids)]
    assert (video / "timeline.json").read_text() == timeline
    assert len(list((video / "voice" / "cache").glob("*.txt"))) == len(ids)

    # still blocked without the approval; after it the full voice runs and the preview beats are free
    assert cli(proj, "voice", "hello").returncode == 1
    ok = cli(proj, "owner", "approve", "hello", "preview")
    assert ok.returncode == 0, ok.stdout + ok.stderr
    full = cli(proj, "voice", "hello")
    assert full.returncode == 0, full.stdout + full.stderr
    assert f"{len(ids)} restored from cache (free)" in full.stdout
    tl = json.loads((video / "timeline.json").read_text())
    assert [len(s["beats"]) for s in tl["scenes"]] == [3, 3] and tl["tts"]["provider"] == "placeholder"
