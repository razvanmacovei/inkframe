"""tools/textfit.py: the label fit math, on the default theme's font metrics."""
import pytest

import textfit


@pytest.fixture(autouse=True)
def _loaded():
    textfit.load()


def test_measure_scales_with_size_and_length():
    assert textfit.measure("HELLO", 60) == pytest.approx(textfit.measure("HELLO", 30) * 2)
    assert textfit.measure("HELLO WORLD", 60) > textfit.measure("HELLO", 60) > 0
    assert textfit.measure("", 60) == 0
    assert textfit.measure("WWW", 60) > textfit.measure("III", 60)      # real glyph widths, not a count of letters


def test_layout_adds_the_pill_padding():
    R = textfit.RULES["pill"]
    L = textfit.layout(["HELLO"], 60, "pill")
    pad = 60 * R["hRatio"] / 2 + R["sw"] / 2 + R["amp"] + R["margin"] * 60
    assert L["w"] == pytest.approx(textfit.measure("HELLO", 60) + 2 * pad) and L["h"] == pytest.approx(60 * R["hRatio"])
    two = textfit.layout(["HELLO", "WORLD"], 60, "pill")
    assert two["h"] == pytest.approx(60 * R["hRatio"] + 60 * R["lineGap"]) and two["wrapped"]


def test_a_short_label_fits_as_is():
    L = textfit.fit_pill("YES", 60)
    assert (L["size"], L["shrunk"], L["wrapped"], L["overflow"], L["lines"]) == (60, False, False, False, ["YES"])


def test_a_label_shrinks_then_wraps_then_overflows():
    text = "NEXT FEW MINUTES"
    natural = textfit.layout([text], 64, "pill")["w"]
    shrunk = textfit.fit_pill(text, 64, max_w=natural * 0.95)
    assert shrunk["shrunk"] and not shrunk["wrapped"] and shrunk["size"] < 64 and shrunk["w"] <= natural * 0.95
    wrapped = textfit.fit_pill(text, 64, max_w=natural * 0.6)
    assert wrapped["wrapped"] and not wrapped["overflow"] and len(wrapped["lines"]) == 2 and wrapped["w"] <= natural * 0.6
    hopeless = textfit.fit_pill(text, 64, max_w=120)
    assert hopeless["overflow"]
    one_word = textfit.fit_pill("SUPERCALIFRAGILISTIC", 64, max_w=300)
    assert one_word["overflow"] and one_word["lines"] == ["SUPERCALIFRAGILISTIC"]


def test_split_two_balances_the_lines():
    assert textfit.split_two("ONE", 60) is None
    a, b = textfit.split_two("A VERY LONG LABEL HERE", 60)
    assert f"{a} {b}" == "A VERY LONG LABEL HERE"
    assert abs(textfit.measure(a, 60) - textfit.measure(b, 60)) < textfit.measure("VERY LONG", 60)


def test_extract_reads_pills_from_the_shots(tmp_path):
    shots = tmp_path / "shots"
    shots.mkdir()
    (shots / "part1.tsx").write_text('''
      <Pill text="NEXT FEW MINUTES" x={960} y={300} size={64} />
      <PillS text={'YOURS'} size={78} maxW={900} />
      <Pill text={label} x={1} y={2} />
    ''')
    specs, dynamic = textfit.extract(tmp_path)
    assert [(s["kind"], s["text"], s["size"], s["x"], s["maxW"]) for s in specs] == [("pill", "NEXT FEW MINUTES", 64.0, 960.0, None), ("pillS", "YOURS", 78.0, None, 900.0)]
    assert dynamic == ["part1.tsx:4"]
