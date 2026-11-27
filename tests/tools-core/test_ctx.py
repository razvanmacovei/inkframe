"""tools/_ctx.py: defaults, module settings, profile overrides, tokens, voice config."""
import json
import re
from pathlib import Path

from _ctx import HOME, apply_letterbox_to_layout, ctx, fit_layout_to_letterbox, layer_tokens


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


# ---------------------------------------------------------------- the base theme of a video
def _tokens(name):
    return json.loads((HOME / "themes" / name / "tokens.json").read_text())


def test_no_base_theme_keeps_the_project_tokens(project):
    project({"tokens": {"palette": {"paper": "#010203"}}}, script={"title": "t", "scenes": []})
    c = ctx()
    assert c.base_theme is None and c.base_theme_dir() is None
    assert c.tokens() == {"palette": {"paper": "#010203"}}       # what the CLI resolved, as before
    assert c.theme_dirs() == [HOME / "themes" / "default"]


def test_script_base_theme_layers_under_the_project_theme(project, tmp_path):
    theme = tmp_path / "theme"
    theme.mkdir()
    (theme / "tokens.json").write_text(json.dumps({"palette": {"ink": "#111111"},
                                                   "bases": {"survival-diorama": {"palette": {"yellow": "#abcdef"}}, "chalkboard": {"palette": {"red": "#000000"}}}}))
    project({"themeDir": str(theme), "tokens": {"stale": True}}, script={"title": "t", "theme": "survival-diorama", "scenes": []})
    c = ctx()
    assert c.base_theme == "survival-diorama"
    t = c.tokens()
    base = _tokens("survival-diorama")
    assert t["palette"]["paper"] == base["palette"]["paper"]          # the base over the default
    assert t["palette"]["ink"] == "#111111"                            # the project over the base
    assert t["palette"]["yellow"] == "#abcdef"                         # the project's section for this base
    assert t["palette"]["red"] == base["palette"]["red"]               # another base's section is ignored
    assert "bases" not in t and "stale" not in t
    assert t["type"] == _tokens("default")["type"]                     # untouched keys from the default
    assert c.theme_dirs() == [theme.resolve(), HOME / "themes" / "survival-diorama", HOME / "themes" / "default"]


def test_profile_base_theme_and_script_wins(project):
    cfg = {"profile": "night", "profiles": {"default": {}, "night": {"theme": "midnight-noir"}}}
    _, video = project(cfg, script={"title": "t", "scenes": []})
    assert ctx().base_theme == "midnight-noir"
    assert ctx().tokens()["palette"]["paper"] == _tokens("midnight-noir")["palette"]["paper"]
    (video / "script.json").write_text(json.dumps({"title": "t", "theme": "chalkboard", "scenes": []}))
    assert ctx().base_theme == "chalkboard"


def test_base_theme_files_come_through_the_layers(project):
    # pixel-quest brings its own fonts: the metrics and the theme files of the video come from it
    project(script={"title": "t", "theme": "pixel-quest", "scenes": []})
    c = ctx()
    assert c.theme_file("fonts/metrics.json") == HOME / "themes" / "pixel-quest" / "fonts" / "metrics.json"
    assert c.theme_file("chapter-card.json") == HOME / "themes" / "default" / "chapter-card.json"
    assert c.theme_file("nope.json") is None
    import textfit
    assert textfit.metrics_file(c) == HOME / "themes" / "pixel-quest" / "fonts" / "metrics.json"


def test_project_theme_that_is_the_base_folder_is_one_layer(project):
    base = HOME / "themes" / "survival-diorama"
    project({"themeDir": str(base)}, script={"title": "t", "theme": "survival-diorama", "scenes": []})
    c = ctx()
    assert c.theme_dirs() == [base, HOME / "themes" / "default"]
    import _ctx
    raw = _ctx._deep_merge(_tokens("default"), _tokens("survival-diorama"))
    assert c.tokens() == fit_layout_to_letterbox(raw)
    assert c.tokens()["layout"]["long"]["safe"][1] == 92  # below the 92 px letterbox
    assert raw["layout"]["long"]["safe"][1] == 50         # the files themselves stay as authored


def test_unknown_base_theme_names_the_valid_ids(project):
    import pytest
    project(script={"title": "t", "theme": "no-such-theme", "scenes": []})
    with pytest.raises(ValueError, match=r"no-such-theme.*valid ids: .*survival-diorama"):
        ctx().tokens()
    project(script={"title": "t", "theme": "../default", "scenes": []})
    with pytest.raises(ValueError, match="not an engine theme"):
        ctx().base_theme_dir()


def test_layout_long_is_inset_by_letterbox_bars():
    long = {"_doc": "grid", "safe": [60, 50, 1860, 900], "title": [140, 50, 1780, 280],
            "mascot": [90, 300, 760, 900], "center": [360, 260, 1560, 870]}
    assert apply_letterbox_to_layout(long, 0) is long
    fitted = apply_letterbox_to_layout(long, 92)
    assert fitted["safe"] == [60, 92, 1860, 900]
    assert fitted["title"] == [140, 92, 1780, 280]
    assert fitted["mascot"] == [90, 300, 760, 900]
    assert fitted["_doc"] == "grid"
    assert apply_letterbox_to_layout({"safe": [60, 50, 1860, 1040]}, 92)["safe"] == [60, 92, 1860, 988]


def test_layer_tokens_insets_safe_and_title_when_the_theme_draws_bars():
    dflt = {"layout": {"long": {"safe": [60, 50, 1860, 900], "title": [140, 50, 1780, 280]},
                       "short": {"safe": [140, 120, 940, 1250]}},
            "framing": {"letterbox": 0}}
    assert layer_tokens(dflt, None, None, None) == dflt
    merged = layer_tokens(dflt, {"framing": {"letterbox": 92}}, None, "survival-diorama")
    assert merged["layout"]["long"]["safe"] == [60, 92, 1860, 900]
    assert merged["layout"]["long"]["title"] == [140, 92, 1780, 280]
    assert merged["layout"]["short"]["safe"] == [140, 120, 940, 1250]
    assert dflt["layout"]["long"]["safe"] == [60, 50, 1860, 900]  # defaults are not mutated
    assert fit_layout_to_letterbox(dflt) is dflt
