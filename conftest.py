"""Shared pytest setup for every Python test in the repo.

`tools/` and `sound/` are on the import path (pytest.ini). Every test starts without the
variables the CLI sets, so a tool under test never reads the config of a real project by accident;
a test that wants a project sets INKFRAME_CONFIG itself (see the `project` fixture).
"""
import json
import os
from pathlib import Path

import pytest

HOME = Path(__file__).resolve().parent


@pytest.fixture(autouse=True)
def _clean_inkframe_env(monkeypatch):
    for k in ("INKFRAME_CONFIG", "INKFRAME_PROJECT", "VIDEO_DIR", "INKFRAME_THEME"):
        monkeypatch.delenv(k, raising=False)


@pytest.fixture
def project(tmp_path, monkeypatch):
    """A temp project with a resolved config. Returns make(config=None, script=None) -> (project, video).

    `config` is merged over a minimal resolved config and written to .inkframe/resolved.json;
    `script` (a dict) is written to videos/demo/script.json and VIDEO_DIR points at that folder.
    """
    def make(config=None, script=None, video="demo"):
        proj = tmp_path / "proj"
        (proj / ".inkframe").mkdir(parents=True, exist_ok=True)
        cfg = {"home": str(HOME), "project": str(proj), "name": "Test Project",
               "paths": {"videos": "videos", "data": "channel"}, "profile": "default",
               "profiles": {"default": {}}, "modules": {}}
        cfg.update(config or {})
        f = proj / ".inkframe" / "resolved.json"
        f.write_text(json.dumps(cfg))
        monkeypatch.setenv("INKFRAME_CONFIG", str(f))
        monkeypatch.setenv("INKFRAME_PROJECT", str(proj))
        vdir = proj / "videos" / video
        vdir.mkdir(parents=True, exist_ok=True)
        if script is not None:
            (vdir / "script.json").write_text(json.dumps(script))
        monkeypatch.setenv("VIDEO_DIR", str(vdir))
        return proj, vdir
    return make
