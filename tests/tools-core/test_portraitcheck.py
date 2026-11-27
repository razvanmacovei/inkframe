"""tools/portraitcheck.py: the geometry of the portrait check (no render)."""
import json
from pathlib import Path

import numpy as np
import pytest

import portraitcheck as pc

HOME = Path(__file__).resolve().parents[2]
TOK = json.loads((HOME / "themes" / "default" / "tokens.json").read_text())


def test_safe_box_is_the_frame_minus_the_platform_margins():
    assert pc.safe_box(1080, 1920) == (65, 154, 950, 1574)
    assert pc.safe_box(1080, 1920, TOK["short"]["safeFrac"]) == tuple(TOK["short"]["zones"]["safe"])


def test_default_zones_nest_in_the_safe_area():
    z = TOK["short"]["zones"]
    safe = z["safe"]
    for name in ("content", "title", "subject", "diagram", "mascot", "captions"):
        b = z[name]
        assert safe[0] <= b[0] < b[2] <= safe[2] and safe[1] <= b[1] < b[3] <= safe[3], name
    box, size = pc.caption_band(TOK)
    assert list(box) == z["captions"] and size == TOK["short"]["captionSize"]
    assert z["content"][3] <= z["captions"][1]                      # content stays above the caption band
    assert z["diagram"][3] <= z["mascot"][1]                        # the diagram never overlaps the character
    compat = {**TOK, "short": {**TOK["short"], "backgrounds": "cover"}}
    band = TOK["space"]["shortBand"]
    assert pc.caption_band(compat) == ((band["left"], band["top"], 1080 - band["right"], band["bottom"]), TOK["type"]["captionShort"])


def _img(h=40, w=20, fill=0):
    return np.full((h, w, 3), fill, dtype=np.uint8)


def test_layer_mask_bbox_and_share_outside():
    bg, fg = _img(), _img()
    fg[10:20, 4:8] = 200                                            # a 4 x 10 layer
    m = pc.layer_mask(fg, bg)
    assert m.sum() == 40
    assert pc.bbox(m) == (4, 10, 8, 20)
    assert pc.bbox(m, k=0.5) == (8, 20, 16, 40)                     # probe scale back to frame pixels
    assert pc.share_outside(m, (0, 0, 20, 40)) == 0
    assert pc.share_outside(m, (0, 0, 6, 40)) == pytest.approx(0.5)
    assert pc.bbox(pc.layer_mask(bg, bg)) is None
    fg2 = bg.copy()
    fg2[0, 0] = pc.LEVEL                                            # under the level: boil and antialiasing
    assert not pc.layer_mask(fg2, bg).any()


def test_share_of_box():
    assert pc.share_of_box((0, 0, 10, 10), (0, 0, 20, 20)) == pytest.approx(0.25)
    assert pc.share_of_box((30, 30, 40, 40), (0, 0, 20, 20)) == 0


def test_moved_share_ignores_boil_and_counts_an_entrance():
    a = np.zeros((40, 20), dtype=bool)
    a[10:12, 2:18] = True                                           # a stroke
    jitter = np.roll(a, 1, axis=0)                                  # the same stroke, boiled by a pixel
    assert pc.moved_share(a, jitter, (0, 0, 20, 40)) == 0
    entered = a.copy()
    entered[20:30, 5:15] = True                                     # a 10 x 10 thing enters
    assert pc.moved_share(a, entered, (0, 0, 20, 40)) == pytest.approx(100 / 800)  # all 100 new pixels lie far from the old stroke
    assert pc.moved_share(a, entered, (0, 0, 20, 10)) == 0          # outside the region
    assert pc.dilate(np.eye(3, dtype=bool)).all()


def test_probe_frames_cover_frame_zero_and_every_beat():
    tl = {"fps": 30, "total": 4.0, "scenes": [{"id": "s", "beats": [{"start": 0, "dur": 2}, {"start": 2, "dur": 2}]}]}
    frames, beats = pc.probe_frames(tl)
    assert frames == [0, 1, 18, 48, 61, 78, 108]
    assert beats == [("s beat 0", 1, 48), ("s beat 1", 61, 108)]


def test_small_texts_at_phone_width():
    src = '<Title text="BIG" size={150} />\n<Tag text="tiny" x={1} size={20} />\n<Note size={27} />'
    out = pc.small_texts({"shots/index.tsx": src}, 1080, 360, 9)
    assert len(out) == 1 and "shots/index.tsx:2" in out[0] and "6.7 px" in out[0]


def test_a_long_video_passes(tmp_path, monkeypatch, capsys):
    (tmp_path / "script.json").write_text(json.dumps({"format": "long"}))
    monkeypatch.delenv("INKFRAME_CONFIG", raising=False)
    assert pc.main([str(tmp_path)]) == 0
    assert "is not a Short" in capsys.readouterr().out


def test_largest_shape_height_separates_shapes():
    m = np.zeros((100, 40), dtype=bool)
    m[10:20, 2:10] = True                                           # a 10 px tag
    m[30:90, 20:30] = True                                          # a 60 px character
    m[90:92, 20:22] = True                                          # its shoe, touching
    assert pc.largest_shape_height(m) == 62 + 2                     # the 1 px dilation grows it a row each way
    assert pc.largest_shape_height(m, k=0.5) == 128
    assert pc.largest_shape_height(np.zeros((5, 5), dtype=bool)) == 0


def test_longest_empty_run_and_caption_caps():
    rows = np.array([False] * 10 + [True] * 5 + [False] * 30 + [True] * 5)
    assert pc.longest_empty_run(rows, 0, 50) == 30
    assert pc.longest_empty_run(rows, 0, 12) == 10
    assert pc.longest_empty_run(rows, 0, 100, k=0.5) == 60
    metrics = json.loads((HOME / "themes" / "default" / "fonts" / "metrics.json").read_text())
    assert pc.caption_cap_px(TOK, metrics, 74) < 60 <= pc.caption_cap_px(TOK, metrics, TOK["short"]["captionSize"])
