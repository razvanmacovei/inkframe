"""ffmpeg and ffprobe are checked before any work starts, with the install hint."""
import shutil

import pytest

import finalize
import preflight
import qa


def test_need_ffmpeg_names_what_is_missing_and_how_to_install(monkeypatch):
    monkeypatch.setattr(shutil, "which", lambda t: None if t == "ffprobe" else "/usr/bin/" + t)
    with pytest.raises(SystemExit, match=r"inkframe qa: ffprobe not found on PATH, nothing was done\. Install it: brew install ffmpeg"):
        preflight.need_ffmpeg("inkframe qa")
    monkeypatch.setattr(shutil, "which", lambda t: "/usr/bin/" + t)
    preflight.need_ffmpeg("x")


@pytest.mark.parametrize("main", [finalize.main, qa.main])
def test_mux_and_qa_stop_before_work_without_ffmpeg(monkeypatch, tmp_path, main):
    monkeypatch.setattr(shutil, "which", lambda t: None)
    (tmp_path / "script.json").write_text("{}")
    with pytest.raises(SystemExit, match="brew install ffmpeg"):
        main([str(tmp_path)])
