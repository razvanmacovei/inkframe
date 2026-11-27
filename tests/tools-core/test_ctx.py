"""tools/_ctx.py: defaults, module settings, profile overrides, tokens, voice config."""
import json
import re
from pathlib import Path

from _ctx import HOME, ctx


def test_defaults_without_a_config(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    c = ctx()
    assert c.home == HOME
    assert c.project == Path.cwd()
    assert c.video is None
    assert c.owner_label == "The owner" and c.owner_in_sentence == "the owner"
    assert c.profile == "default"
    assert c.path("videos") == c.project / "videos" and c.path("data") == c.project / "channel"
    assert c.enabled("core") and c.enabled("qa") and not c.enabled("thumbnail")
    assert "palette" in c.tokens()
    assert c.mascot_tags()  # the contract default when the theme names none


def test_module_settings_come_from_the_manifest_then_the_config(project):
    project({"modules": {"qa": {"enabled": True, "longMinS": 300}, "thumbnail": True, "script": False}})
    c = ctx()
    assert c.setting("qa", "longMinS") == 300            # the project's value
    assert c.setting("qa", "longWarnS") == 570           # the manifest default
    assert c.setting("qa", "nope", "fallback") == "fallback"
    assert c.setting("core", "beatGap") == 0.22
    assert c.enabled("thumbnail") and not c.enabled("script") and c.enabled("sound")


def test_the_profile_of_the_video_wins(project):
    cfg = {"profile": "tight", "modules": {"qa": {"enabled": True, "longMinS": 300}},
           "profiles": {"default": {}, "tight": {"qa": {"longMinS": 200}}, "deep": {"qa": {"longMinS": 600, "longWarnS": 1200}}}}
    _, video = project(cfg, script={"title": "t", "scenes": []})
    assert ctx().profile == "tight" and ctx().setting("qa", "longMinS") == 200   # the project default profile
    (video / "script.json").write_text(json.dumps({"profile": "deep", "scenes": []}))
    c = ctx()
    assert c.profile == "deep"
    assert c.setting("qa", "longMinS") == 600 and c.setting("qa", "longWarnS") == 1200
    assert c.setting("qa", "shortMaxS") == 35  # untouched keys keep the default
    (video / "script.json").write_text(json.dumps({"profile": "default", "scenes": []}))
    assert ctx().setting("qa", "longMinS") == 300


def test_owner_label_and_paths(project):
    proj, video = project({"owner": {"label": "Sam"}, "paths": {"videos": "v", "data": "/abs/data"}})
    c = ctx()
    assert c.owner_label == "Sam" and c.owner_in_sentence == "Sam"
    assert c.path("videos") == proj / "v" and c.path("data") == Path("/abs/data")
    assert c.data("topics", "a.md") == Path("/abs/data/topics/a.md")
    assert c.video == video.resolve()


def test_tokens_merge_the_project_theme_over_the_default(project, tmp_path):
    theme = tmp_path / "theme"
    theme.mkdir()
    (theme / "tokens.json").write_text(json.dumps({"palette": {"ink": "#000000", "brand": "#ff0000"}, "mascot": {"tags": ["Robo", "LiveRobo"]}}))
    project({"themeDir": str(theme)})
    c = ctx()
    t = c.tokens()
    assert t["palette"]["ink"] == "#000000" and t["palette"]["brand"] == "#ff0000"
    assert "paper" in t["palette"]            # default keys survive
    assert "motion" in t                      # default blocks survive
    assert c.mascot_tags() == ["Robo", "LiveRobo"]


def test_tokens_from_the_resolved_config_are_used_as_is(project):
    project({"tokens": {"palette": {"ink": "#123456"}}})
    assert ctx().tokens() == {"palette": {"ink": "#123456"}}


def test_voice_config_merges_core_defaults_project_and_profile(project):
    cfg = {"voice": {"default": "edge", "providers": {"edge": {"rate": "+5%"}, "mine": {"kind": "kokoro", "voice": "x"}}, "pronunciations": {"GIF": "jif"}},
           "profiles": {"default": {}, "slow": {"voice": {"providers": {"edge": {"rate": "-10%"}}}}}}
    _, video = project(cfg, script={"scenes": []})
    v = ctx().voice()
    assert v["default"] == "edge" and v["fallback"] == "edge"
    assert v["providers"]["edge"]["rate"] == "+5%" and v["providers"]["edge"]["kind"] == "edge"
    assert set(v["providers"]) >= {"elevenlabs", "edge", "kokoro", "mine"}
    assert v["providers"]["elevenlabs"]["voice"] == ""   # no voice id ships with the engine
    assert v["pronunciations"] == {"GIF": "jif"}
    assert Path(v["configDir"]).is_absolute()
    (video / "script.json").write_text(json.dumps({"profile": "slow", "scenes": []}))
    assert ctx().voice()["providers"]["edge"]["rate"] == "-10%"


def test_an_unknown_profile_name_is_warned_about_once(tmp_path, capsys):
    from _ctx import Ctx
    video = tmp_path / "v"
    video.mkdir()
    (video / "script.json").write_text('{"profile": "typo"}')
    c = Ctx({"home": str(tmp_path), "project": str(tmp_path), "profiles": {"default": {}, "tight": {}}}, video)
    assert c.profile == "typo" and c.profile == "typo"
    err = capsys.readouterr().err
    assert err.count('profile "typo"') == 1 and "defined: default, tight" in err
    (video / "script.json").write_text('{"profile": "tight"}')
    assert Ctx({"home": str(tmp_path), "project": str(tmp_path), "profiles": {"default": {}, "tight": {}}}, video).profile == "tight"
    assert capsys.readouterr().err == ""


def test_python_requirements_are_pinned_and_setup_installs_the_lock_file():
    from pathlib import Path
    home = Path(__file__).resolve().parents[2]
    lines = [ln.strip() for ln in (home / "requirements.txt").read_text().splitlines() if ln.strip() and not ln.startswith("#")]
    assert lines and all(re.fullmatch(r"[A-Za-z0-9._-]+==[0-9][\w.]*", ln) for ln in lines), lines
    for direct in ("numpy", "requests", "edge-tts", "pytest", "pillow"):
        assert any(ln.lower().startswith(direct + "==") for ln in lines), direct
    core = (home / "cli" / "core.ts").read_text()
    assert "must('npm', ['ci'," in core and "must('npm', ['install'" not in core
