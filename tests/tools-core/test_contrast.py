"""tools/contrast.py: the color math, the pixel measures, and every theme's token pairs (no render)."""
import json
from pathlib import Path

import numpy as np
import pytest

import contrast as ct

HOME = Path(__file__).resolve().parents[2]
THEMES = sorted(p for p in (HOME / "themes").iterdir() if (p / "tokens.json").exists())
DEFAULT = json.loads((HOME / "themes" / "default" / "tokens.json").read_text())


def merged(theme: Path) -> dict:
    def deep(a, b):
        out = dict(a)
        for k, v in b.items():
            out[k] = deep(out[k], v) if isinstance(out.get(k), dict) and isinstance(v, dict) else v
        return out

    own = json.loads((theme / "tokens.json").read_text())
    return DEFAULT if theme.name == "default" else deep(DEFAULT, own)


def test_ratio_is_the_wcag_contrast_ratio():
    assert ct.ratio("#ffffff", "#000000") == pytest.approx(21.0)
    assert ct.ratio("#777777", "#777777") == pytest.approx(1.0)
    # the WCAG reference: #767676 on white is just over 4.5:1
    assert ct.ratio("#767676", "#ffffff") == pytest.approx(4.54, abs=0.01)


def test_simulated_red_and_green_come_closer_under_deuteranopia():
    red, green = "#d0402f", "#3f9a3a"
    assert ct.ratio(ct.simulate(red, "deuteranopia"), ct.simulate(green, "deuteranopia")) < ct.ratio(red, green) + 0.5
    # grey stays grey
    assert ct.simulate("#808080", "protanopia") == pytest.approx((128, 128, 128), abs=2)


def test_caption_backing_prefers_the_box_then_a_stroke_then_the_paper():
    tok = {"palette": {"paper": "#ffffff", "white": "#ffffff", "ink": "#000000", "yellow": "#ffd23f"}, "line": {"captionStroke": 14}}
    assert ct.caption_backing(tok) == ((0, 0, 0), "stroke")
    tok["captions"] = {"style": {"strokeWidth": 0}}
    assert ct.caption_backing(tok) == ((255, 255, 255), "paper")
    tok["captions"]["style"]["box"] = {"fill": "#000000", "opacity": 0.5}
    assert ct.caption_backing(tok) == ((128, 128, 128), "box")


def test_caption_ratio_measures_glyphs_against_what_is_around_them():
    fg = np.full((60, 120, 3), 255, np.uint8)
    full = fg.copy()
    full[20:40, 10:110] = 0  # a black box
    full[26:34, 20:100] = 255  # white glyphs on it
    assert ct.caption_ratio(full, fg, "#ffffff") == pytest.approx(21.0)
    assert ct.caption_ratio(full, fg, "#ffd23f") is None  # no glyph of that color


def test_layer_ratio_compares_the_edge_with_the_ring_around_it():
    full = np.full((80, 80, 3), 40, np.uint8)
    iso = np.zeros((80, 80, 4), np.uint8)
    iso[20:60, 20:60] = (230, 230, 230, 255)
    full[20:60, 20:60] = 230
    r = ct.layer_ratio(iso, full, text=False)
    assert r == pytest.approx(ct.ratio((230, 230, 230), (40, 40, 40)), rel=0.01)


def test_a_label_on_its_own_tag_is_measured_against_the_tag():
    full = np.full((80, 120, 3), 120, np.uint8)  # mid grey around
    iso = np.zeros((80, 120, 4), np.uint8)
    iso[20:60, 10:110] = (255, 255, 255, 255)  # a white tag
    iso[35:45, 20:100:4] = (0, 0, 0, 255)  # black glyph strokes on it
    assert ct.layer_ratio(iso, full, text=True) == pytest.approx(21.0)


def test_bare_lettering_is_measured_against_its_surroundings():
    full = np.full((80, 120, 3), 30, np.uint8)  # a dark ground
    iso = np.zeros((80, 120, 4), np.uint8)
    iso[30:50, 10:110:6] = (240, 240, 240, 255)  # thin light strokes, two tones of chalk
    iso[30:50, 12:110:12] = (200, 200, 200, 255)
    assert ct.layer_ratio(iso, full, text=True) > 10


def test_declared_finds_actor_and_information_layers():
    src = "motion={{id: 'mascot', role: 'actor', reason: 'x'}} motion={{id: 'bulb', role: 'prop', reason: 'y'}} motion={{id: \"label\", role: \"information\", reason: \"z\"}}"
    assert ct.declared(src) == [("mascot", "actor"), ("label", "information")]


@pytest.mark.parametrize("theme", THEMES, ids=[t.name for t in THEMES])
def test_every_theme_passes_its_token_pairs(theme):
    bad = [f"{t['name']}: {t['ratio']:.2f}:1 < {t['min']}:1" for t in ct.token_checks(merged(theme)) if t["hard"] and not t["ok"]]
    assert not bad, f"{theme.name}: " + "; ".join(bad)


def test_a_non_hue_cue_satisfies_the_colorblind_highlight_pair():
    base = {"palette": {"white": "#ffffff", "yellow": "#ffd23f", "ink": "#1d1b22", "paper": "#f3ead4", "skin": "#fbe9d0"}}
    plain = [t for t in ct.token_checks(base) if t["name"].startswith("highlighted word vs the rest")]
    assert plain and not any(t["ok"] for t in plain)  # white and yellow: the hue alone does not survive
    cued = [t for t in ct.token_checks({**base, "captions": {"activeCue": "underline"}}) if t["name"].startswith("highlighted word vs the rest")]
    assert cued and all(t["ok"] and "underline cue" in t["name"] for t in cued)
