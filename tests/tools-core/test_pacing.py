"""tools/pacing.py: one set of pauses and one chapter card rule for the voice step and the kit's estimates."""
import json

import pytest

import cards
import kitlib
import pacing
import tts

LONG = {"title": "T", "format": "long", "scenes": [
    {"id": "a", "chapter": "One", "beats": ["One two three.", "Four five."]},
    {"id": "b", "chapter": "A much longer chapter title here", "beats": ["Six seven eight nine ten."]},
    {"id": "c", "chapter": "Three", "beats": ["Eleven."]}]}
SHORT = {**LONG, "format": "short"}


@pytest.mark.parametrize("script", [LONG, SHORT, {**LONG, "beatGap": 0.4, "sceneGap": 1.3, "leadIn": 0.1, "endCard": 2.0}])
@pytest.mark.parametrize("core", [{}, {"beatGap": 0.3, "sceneGap": 1.1, "chapterCards": False}, {"short": {"sceneGap": 0.2, "leadIn": 0.1, "endCard": 0}}])
def test_the_kit_estimate_and_the_voice_timeline_agree(script, core):
    wps = 2.5
    t = pacing.timing(script, core)
    assert t == tts.timing(script, core)
    rules = pacing.card_rules(None, None)
    clip = {(sc["id"], i): {"dur": kitlib.n_words(b) / wps, "words": []} for sc in script["scenes"] for i, b in enumerate(sc["beats"])}
    real = tts.assemble(script["scenes"], clip, t, rules)
    starts = [b["start"] for sc in real["scenes"] for b in sc["beats"]]
    est = [round(x[3], 3) for x in kitlib.beat_times(script, wps, rules, t)]
    assert est == pytest.approx(starts, abs=0.002)
    assert kitlib.estimate_seconds(script, wps, rules, None, t) == pytest.approx(real["end"] + t["endCard"], abs=0.01)


def test_the_built_in_defaults_are_the_core_module_defaults():
    core = json.loads((pacing.Path(pacing.__file__).resolve().parent.parent / "kit" / "core" / "module.json").read_text())["defaults"]
    for k, v in pacing.CORE_TIMING.items():
        assert core[k] == v, k


def test_card_rules_merge_the_default_theme_then_the_project_theme(tmp_path):
    home = tmp_path / "home"
    (home / "themes" / "default").mkdir(parents=True)
    (home / "themes" / "default" / "chapter-card.json").write_text(json.dumps({"minSeconds": 3.0, "_note": "x"}))
    theme = tmp_path / "theme"
    theme.mkdir()
    (theme / "chapter-card.json").write_text(json.dumps({"baseSeconds": 2.0}))
    r = pacing.card_rules(home, theme)
    assert r["minSeconds"] == 3.0 and r["baseSeconds"] == 2.0 and "_note" not in r
    assert kitlib.card_rules(theme, home) == r
    assert cards.scene_gap_before is pacing.scene_gap_before and kitlib.scene_gap_before("A b", r) == pacing.scene_gap_before("A b", 0.95, r)
