"""assets module: the asset manifest check against the library."""
import json

import assets

LIB = {"component": {"Lamp", "Desk", "Mascot"}, "pose": {"Expr:surprised", "Arms:point", "Legs:walk"}, "background": {"room"}}
KITS = {"a-first": {"Corridor"}, "b-second": {"Kettle"}}
MANIFEST = """# Assets

| Kind | Name | Source | Used in | Notes |
|---|---|---|---|---|
| mascot-pose | surprised / point | library | open | |
| prop | `Lamp` | library | open | |
| background | room | library | open | |
| prop | Corridor | kit:a-first | mid | |
| prop | Kettle | kit:b | mid | prefix |
| prop | Teapot | new | end | |

## Sets
| Set | Scenes | Layers | Props | Notes |
|---|---|---|---|---|
| workshop | open, end | wall, window, floor | bench, vise, lamp, shelf | |
| kitchen | mid | wall, counter, floor | kettle, sink, clock, mug | |
"""
KINDS = ["mascot-pose", "prop", "background", "character", "effect", "text"]


def test_rows_and_sources():
    rows = assets.rows_of(MANIFEST, KINDS)
    assert len(rows) == 6
    fails, warns, counts = assets.check_rows(rows, LIB, KITS, "export const Teapot = () => null;")
    assert fails == [] and warns == [] and counts == {"library": 3, "kit": 2, "new": 1}


def test_row_failures():
    md = """| prop | Ghost | library | x | |
| mascot-pose | surprised / flying | library | x | |
| background | moon | library | x | |
| prop | Kettle | kit:a-first | x | |
| prop | Kettle | kit:zzz | x | |
| prop | Desk | new | x | |
| prop | Planned | new | x | |
| prop | Odd | stock | x | |"""
    fails, warns, _ = assets.check_rows(assets.rows_of(md, KINDS), LIB, KITS, "export const Other = 1; <Desk />")
    for needle in ("'Ghost' is marked library", "'surprised / flying'", "'moon'", "the kit of a-first does not export",
                   "no video folder 'zzz'", "'Planned' is planned as new", "source 'stock'"):
        assert any(needle in f for f in fails), needle
    assert any("already exports Desk" in w for w in warns)


def test_sets_table():
    script = {"scenes": [{"id": "open", "set": "workshop"}, {"id": "mid", "set": "kitchen"}, {"id": "x", "set": "garden"}]}
    st = {"minLayers": 3, "minProps": 4, "flatBackgrounds": ["paper"]}
    fails = assets.sets_check(MANIFEST, script, st)
    assert fails == ["scene x: set 'garden' has no row in the Sets table"]
    thin = "## Sets\n| Set | Scenes | Layers | Props | Notes |\n|---|---|---|---|---|\n| paper | a | one | chair | |\n"
    fails = assets.sets_check(thin, {"scenes": []}, st)
    assert any("flat background" in f for f in fails) and any("1 layer(s)" in f for f in fails) and any("1 environment prop(s)" in f for f in fails)
    assert "no `## Sets` table" in assets.sets_check("nothing", {}, st)[0]


def test_library_reads_engine_and_tokens(project):
    project()
    from _ctx import ctx
    lib = assets.library(ctx())
    assert lib["pose"] and all(":" in p for p in lib["pose"])  # from the drawing library or the theme tokens


def test_gate_manifest_required_and_short_exempt(project, capsys):
    proj, video = project(script={"title": "t", "scenes": []})
    assert assets.main(["--gate"]) == 1
    assert "FAIL: no assets.md manifest" in capsys.readouterr().out
    proj, video = project(config={"modules": {"assets": {"required": False}}}, script={"title": "t", "scenes": []})
    assert assets.main(["--gate"]) == 0
    proj, short = project(script={"title": "t", "format": "short", "scenes": []}, video="s")
    assert assets.main(["--gate"]) == 0


def test_gate_with_kits_of_other_videos(project, capsys):
    proj, video = project(config={"modules": {"assets": {"sets": {"required": False}}}}, script={"title": "t", "scenes": []}, video="b-second")
    other = proj / "videos" / "a-first"
    (other / "shots").mkdir(parents=True)
    (other / "script.json").write_text(json.dumps({"scenes": []}))
    (other / "shots" / "kit.tsx").write_text("export const Corridor = () => null;\n")
    (video / "assets.md").write_text("| Kind | Name | Source | Used in | Notes |\n|---|---|---|---|---|\n| prop | Corridor | kit:a | open | |\n")
    assert assets.main([str(video)]) == 0
    assert "kit 1" in capsys.readouterr().out
