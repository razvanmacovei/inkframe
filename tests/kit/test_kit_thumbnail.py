"""thumbnail module: the source checks, the concepts table and the pixel judgments (no ffmpeg in tests)."""
import numpy as np

import thumbcheck

M = {"files": ["thumbnail", "thumbnail-alt1", "thumbnail-alt2"], "textTags": ["Big", "PillS"], "pillTags": ["PillS"],
     "maxWords": 3, "pillMaxWords": 2, "plainChars": "^[A-Z0-9 ?!.,']+$", "bigMin": 150, "bigFail": 120, "requireMascot": True,
     "strongExpressions": ["surprised", "worried", "happy"], "mildExpressions": ["happy"], "mascotAreaMin": 0.45,
     "mascotAreaTarget": 0.60, "noTitleWords": True, "signatureTags": [], "requireNumber": False, "numberTags": ["Timer"],
     "canvas": [1920, 1080], "_tags": ["Mascot", "LiveMascot", "Character"], "_box": {"halfWidth": 110, "top": 426, "headRadius": 126},
     "contrastMin": 140, "stdMin": 35, "edgeMax": 0.32, "diffMin": 30, "diffWarn": 45, "warmMin": 0, "coolMax": 1}
TITLES = ["How Does a Zipper Work?", "Why Do Zippers Get Stuck?", "How Does a Zipper Lock?"]


def thumb(n, text="TINY WEDGE", expr="surprised", size=200, s=5.5, extra=""):
    return (f"export const Thumb{n}: React.FC = () => (<ThumbFrame>\n  <Mascot x={{700}} y={{1300}} s={{{s}}} expr=\"{expr}\" />\n"
            f"  <Big text=\"{text}\" x={{1300}} y={{400}} size={{{size}}} />\n  {extra}\n</ThumbFrame>);\n")


def test_good_thumbnails_pass():
    tsx = thumb(1) + thumb(2, "ONE TOOTH", "worried") + thumb(3, "SNAP")
    assert thumbcheck.code_checks(tsx, TITLES, M) == ([], [])


def test_words_text_size_title_repeat_and_plain_chars():
    tsx = (thumb(1, "FAR TOO MANY WORDS") + thumb(2, "ZIPPERS", size=100) + thumb(3, "café"))
    fails, _ = thumbcheck.code_checks(tsx, TITLES, M)
    assert any("4 words, at most 3" in f for f in fails)
    assert any("text size 100 is unreadable" in f for f in fails)
    assert any("repeats title word(s) ['zippers']" in f for f in fails)
    assert any("characters outside the plain set" in f for f in fails)


def test_mascot_expression_and_area():
    tsx = thumb(1, expr="neutral") + thumb(2, expr="happy") + thumb(3, s=1.0)
    fails, warns = thumbcheck.code_checks(tsx, TITLES, M)
    assert any("thumbnail: the expression ['neutral']" in f for f in fails)
    assert any("thumbnail-alt1: the mascot is happy" in w for w in warns)
    assert any("thumbnail-alt2: the mascot covers" in f for f in fails)
    nested = "export const Thumb1 = () => (<ThumbFrame><g transform=\"x\"><Mascot x={1} y={2} expr=\"surprised\" /></g></ThumbFrame>);"
    area, why = thumbcheck.mascot_area(nested, M["_tags"], M["_box"])
    assert area is None and "inside a <g> group" in why


def test_mascot_area_geometry():
    block = '<Mascot x={960} y={1080} s={2.0} expr="surprised" />'
    area, _ = thumbcheck.mascot_area(block, ["Mascot"], M["_box"])
    assert abs(area - (440 * 852) / (1920 * 1080)) < 1e-9
    head, _ = thumbcheck.mascot_area('<Mascot x={960} y={540} s={2.0} headOnly />', ["Mascot"], M["_box"])
    assert abs(head - (504 * 504) / (1920 * 1080)) < 1e-9


def test_optional_series_rules_are_off_by_default_and_configurable():
    tsx = thumb(1) + thumb(2, "ONE TOOTH") + thumb(3, "SNAP")
    m = {**M, "signatureTags": ["Cutaway"], "requireNumber": True}
    fails, _ = thumbcheck.code_checks(tsx, TITLES, m)
    assert sum("signature" in f for f in fails) == 3 and sum("no concrete number" in f for f in fails) == 3
    ok = thumb(1, "3 TEETH", extra="<ZipCutaway />") + thumb(2, "ONE", extra="<Cutaway /><Timer />") + thumb(3, "9 MM", extra="<Cutaway />")
    assert thumbcheck.code_checks(ok, TITLES, m)[0] == []


def test_titles_must_exist_first():
    tsx = thumb(1) + thumb(2, "ONE TOOTH") + thumb(3, "SNAP")
    assert any("write the titles before the thumbnails" in f for f in thumbcheck.code_checks(tsx, [], M)[0])
    kit = "## Titles\n1. **How Does a Zipper Work?** (RECOMMENDED)\n2. Why Do Zippers Get Stuck?\n3. How Does a Zipper Lock? (23)\n4. Extra One?\n\n## Description\n"
    assert thumbcheck.kit_titles(kit) == TITLES


def test_concepts_table():
    good = """## Thumbnail concepts
| File | Concept | Big subject | Emotion | Words | What it adds |
|---|---|---|---|---|---|
| `thumbnail.png` | the wedge | a giant slider | surprised | TINY WEDGE | how small the part is |
| `thumbnail-alt1.png` | one tooth | a single tooth | worried | ONE TOOTH | what fails |
| `thumbnail-alt2.png` | the snap | two rows meeting | smug | SNAP | the sound |

## Description
"""
    assert thumbcheck.concept_checks(good, 3) == ([], [])
    assert thumbcheck.concept_checks("## Titles\n", 3)[0]
    same = good.replace("one tooth", "the wedge").replace("ONE TOOTH", "ONE TOOTH TOO MANY HERE")
    fails, _ = thumbcheck.concept_checks(same, 3)
    assert any("share a concept" in f for f in fails) and any("more than 3 words" in f for f in fails)


def test_pixel_judgments():
    flat = np.full((94, 168, 3), 128.0)
    f, _, _ = thumbcheck.judge_pixels("t", flat, None, M)
    assert any("low contrast" in x for x in f)
    split = np.zeros((94, 168, 3))
    split[:, 84:] = 255.0
    assert thumbcheck.judge_pixels("t", split, split, M)[0] == []
    rng = np.random.default_rng(0)
    noise = rng.integers(0, 2, (94, 168, 1)) * np.ones((1, 1, 3)) * 255.0
    assert any("busy" in w for w in thumbcheck.judge_pixels("t", noise, None, M)[1])
    inv = 255.0 - split
    f, w, _ = thumbcheck.judge_pairs({"a": split, "b": split.copy(), "c": inv}, M)
    assert len(f) == 1 and "a and b differ by 0" in f[0]


def test_warm_ring_rule():
    orange = np.zeros((94, 168, 3))
    orange[...] = (240, 140, 60)
    navy = np.zeros((94, 168, 3))
    navy[...] = (30, 40, 110)
    assert thumbcheck.ring_warmth(orange)[0] > 0.9 and thumbcheck.ring_warmth(navy)[1] > 0.9
    m = {**M, "warmMin": 0.45, "coolMax": 0.35, "contrastMin": 0, "stdMin": 0}
    assert any("not warm" in x for x in thumbcheck.judge_pixels("t", navy, None, m)[0])


def test_settings_take_mascot_geometry_from_tokens(project):
    project()
    from _ctx import ctx
    m = thumbcheck.settings(ctx())
    assert "Character" in m["_tags"] and m["_box"]["top"] > m["_box"]["headRadius"] > 0 and m["maxWords"] == 3


def test_gate_passes_for_a_short(project, capsys):
    project(script={"title": "t", "format": "short", "scenes": []})
    assert thumbcheck.main(["--gate"]) == 0
    assert "PASS: a Short has no thumbnails" in capsys.readouterr().out
