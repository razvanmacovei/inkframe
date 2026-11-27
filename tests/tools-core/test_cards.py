"""tools/cards.py: the chapter card timing math."""
import json

import pytest

import cards

R = cards.DEFAULTS


def test_card_seconds_grow_with_the_title_and_never_go_under_the_minimum():
    assert cards.chapter_card_seconds("Why", R) == 2.5                      # 0.3 + 1.2 < 2.5
    assert cards.chapter_card_seconds("So what is the answer?", R) == pytest.approx(2.7)
    assert cards.chapter_card_seconds("one two three four five six seven eight", R) == pytest.approx(3.6)
    assert cards.chapter_card_seconds("  spaced   out  ", R) == 2.5


def test_gap_before_a_scene_makes_room_for_its_card():
    assert cards.scene_gap_before("Why", 0.95, R) == pytest.approx(2.5 - 0.45)
    assert cards.scene_gap_before("Why", 3.0, R) == 3.0                     # the scene gap is a floor
    custom = {**R, "minSeconds": 1.0, "baseSeconds": 0.2, "secondsPerWord": 0.1}
    assert cards.scene_gap_before("Why", 0.95, custom) == 0.95


def test_rendered_card_prefers_the_written_timing():
    scene = {"id": "b", "chapter": "The answer", "start": 10.0, "beats": []}
    assert cards.rendered_card(scene, {"start": 7.9, "duration": 2.5}, R) == {"start": 7.9, "duration": 2.5, "title": "The answer"}
    got = cards.rendered_card(scene, None, R)
    assert got["duration"] == 2.5 and got["start"] == pytest.approx(10.0 - (2.5 - 0.45))


def test_gap_before_scene_and_intervals():
    prev = {"beats": [{"start": 1.0, "dur": 2.0}]}
    assert cards.gap_before_scene({"start": 5.5}, prev) == pytest.approx(2.5)
    assert cards.gap_before_scene({"start": 5.5}, None) == 0.0
    tl = {"scenes": [{"id": "a", "chapter": "A", "start": 0.4, "beats": []}, {"id": "b", "chapter": "B", "start": 9.0, "beats": []}],
          "chapterCards": [{"sceneId": "b", "start": 6.95, "duration": 2.5}]}
    assert cards.card_intervals(tl, R) == [(6.95, 9.45)]


def test_rules_come_from_the_theme(project, tmp_path):
    theme = tmp_path / "theme"
    theme.mkdir()
    (theme / "chapter-card.json").write_text(json.dumps({"minSeconds": 4.0, "_doc": "ignored"}))
    project({"themeDir": str(theme)})
    r = cards.rules()
    assert r["minSeconds"] == 4.0 and r["secondsPerWord"] == 0.3 and "_doc" not in r
    assert cards.chapter_card_seconds("Why", r) == 4.0
