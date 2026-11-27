"""shorts module: scaffolding, the fingerprint similarity against the last N Shorts, distinctness, metadata rules."""
import json

import shorts

SIM = {"minShared": 2, "jaccardWithShared": 0.4, "jaccard": 0.5}
GAGS = ["failed-button", "wrong-tool", "scale-swap"]
M = {"gagTypes": GAGS, "similarity": SIM, "genericDrawings": ["mascot"], "compareLast": 10}


def fp(hook="contrarian", gag="wrong-tool", drawings=("zipper", "slider", "mascot")):
    return {"hook": hook, "gag": gag, "drawings": list(drawings)}


def add_short(proj, video, name, fingerprint, line="A zipper locks itself.", visual="a zipper", facts=("row 1",)):
    d = proj / "videos" / video / "shorts" / name
    d.mkdir(parents=True)
    (proj / "videos" / video / "script.json").write_text(json.dumps({"title": video, "scenes": []}))
    (d / "script.json").write_text(json.dumps({"title": name, "format": "short", "fingerprint": fingerprint, "facts": list(facts),
                                               "scenes": [{"id": "short", "chapter": "x", "beats": [{"text": line, "visual": visual}]}]}))
    return d


def test_read_fingerprint_validation():
    ok, err = shorts.read_fingerprint({"fingerprint": fp(drawings=["Zip Teeth", " slider "])}, GAGS)
    assert err is None and ok["drawings"] == ["zip-teeth", "slider"]
    assert "no fingerprint" in shorts.read_fingerprint({}, GAGS)[1]
    assert "fingerprint.hook is empty" in shorts.read_fingerprint({"fingerprint": fp(hook="TODO")}, GAGS)[1]
    assert "gag 'pratfall' is not one of" in shorts.read_fingerprint({"fingerprint": fp(gag="pratfall")}, GAGS)[1]
    assert shorts.read_fingerprint({"fingerprint": fp(gag="pratfall")}, [])[1] is None  # an empty list accepts any gag
    assert "drawings is empty" in shorts.read_fingerprint({"fingerprint": fp(drawings=["TODO"])}, GAGS)[1]


def test_drawing_overlap():
    g = {"mascot"}
    assert shorts.drawings_similar(["zipper", "slider", "mascot"], ["zipper", "slider", "teeth"], SIM, g)[0]  # 2 shared of 3
    assert not shorts.drawings_similar(["zipper", "a", "b", "c"], ["zipper", "d", "e", "f"], SIM, g)[0]  # 1 of 7
    assert not shorts.drawings_similar(["mascot", "zipper"], ["mascot", "kettle"], SIM, g)[0]  # the mascot does not count
    assert shorts.drawings_similar(["zipper"], ["zipper"], SIM, g)[0]  # jaccard 1.0
    assert not shorts.drawings_similar(["zipper", "slider"], ["zipper", "slider", "a", "b", "c", "d"], {**SIM, "jaccardWithShared": 0.5}, g)[0]


def test_too_similar_needs_two_of_three():
    a = fp()
    assert shorts.too_similar(a, fp(), SIM, {"mascot"})
    assert shorts.too_similar(a, fp(gag="scale-swap"), SIM, {"mascot"})  # hook and drawings
    assert shorts.too_similar(a, fp(drawings=["kettle", "steam"]), SIM, {"mascot"})  # hook and gag
    assert shorts.too_similar(a, fp(hook="question", gag="scale-swap"), SIM, {"mascot"}) is None  # drawings only
    assert shorts.too_similar(a, fp(hook="question", drawings=["kettle"]), SIM, {"mascot"}) is None  # gag only


def test_unique_against_the_last_n(project):
    proj, _ = project()
    add_short(proj, "a-first", "01-old", fp())
    add_short(proj, "b-second", "01-other", fp(hook="question", gag="scale-swap", drawings=["kettle", "steam"]), line="x", visual="y", facts=["r2"])
    new = add_short(proj, "c-third", "01-new", fp(), line="z", visual="w", facts=["r3"])
    everyone = shorts.all_shorts(proj / "videos", "shorts")
    assert [s.parent.parent.name for s in everyone] == ["a-first", "b-second", "c-third"]
    fails, notes = shorts.unique_checks([new], everyone, M)
    assert len(fails) == 1 and "too similar to a-first/01-old" in fails[0] and "compared with 2 other" in notes[0]
    assert shorts.unique_checks([new], everyone, {**M, "compareLast": 1})[0] == []  # only the most recent other Short
    (proj / "videos" / "a-first" / "shorts" / "01-old" / "SUPERSEDED.md").write_text("replaced")
    assert shorts.unique_checks([new], shorts.all_shorts(proj / "videos", "shorts"), M)[0] == []


def test_distinct_within_a_video(project):
    proj, _ = project()
    a = add_short(proj, "v", "01-a", fp())
    b = add_short(proj, "v", "02-b", fp(gag="scale-swap", drawings=["kettle"]))
    fails = shorts.distinct_checks([a, b])
    for needle in ("same hook type 'contrarian'", "share fact rows ['row 1']", "open with the same line", "same first frame"):
        assert any(needle in f for f in fails), needle
    c = add_short(proj, "v", "03-c", fp(hook="question"), line="Bread rises twice.", visual="dough", facts=["row 9"])
    assert shorts.distinct_checks([a, c]) == []


def test_metadata_rules():
    md = """# Shorts of v

### 01. A zipper locks itself
```
The slider is a wedge. Full video: https://example.org/v
#zipper #shorts
```

### 02-b second one
```
#one #two #three
```

### 03. Superseded cut
"""
    fails, warns = shorts.metadata_checks(md, ["01-a", "02-b", "04-missing"], 2)
    assert fails == ["Short 02-b: description has 3 hashtags (max 2): #one, #two, #three"]
    assert warns == ["the Shorts metadata has no block for 04-missing (a heading that names the folder)"]


def test_scaffold_inherits_voice_and_is_native(project, capsys):
    proj, video = project(script={"title": "Long", "voice": {"id": "v1", "speed": 1.05}, "profile": "brief", "beatGap": 0.15,
                                  "music": False, "scenes": []})
    assert shorts.main(["new", str(video), "01-the-tiny-wedge"]) == 0
    d = video / "shorts" / "01-the-tiny-wedge"
    s = json.loads((d / "script.json").read_text())
    assert s["format"] == "short" and s["parent"] == "demo" and s["voice"] == {"id": "v1", "speed": 1.05}
    assert s["profile"] == "brief" and s["beatGap"] == 0.15 and s["leadIn"] == 0 and s["endCard"] == 0 and "short_kind" not in s
    assert "@engine/types" in (d / "shots" / "index.tsx").read_text()
    assert shorts.main(["new", str(video), "01-the-tiny-wedge"]) == 1  # already exists
    assert shorts.main(["new", str(video), "Bad Name"]) == 2
    assert shorts.main(["new", str(d), "x"]) == 1  # a Short cannot have Shorts


def test_gates(project, capsys):
    proj, video = project(script={"title": "Long", "scenes": []})
    assert shorts.main(["unique", "--gate"]) == 0 and "no Shorts to check" in capsys.readouterr().out
    assert shorts.main(["fingerprint", "--gate"]) == 0
    assert shorts.main(["new", "demo", "01-a"]) == 0
    short = video / "shorts" / "01-a"
    assert shorts.main(["fingerprint", str(short), "--gate"]) == 1  # the scaffold still says TODO
    assert shorts.main(["unique", "--gate"]) == 1
    s = json.loads((short / "script.json").read_text())
    s["fingerprint"] = fp(gag="wrong-tool")
    (short / "script.json").write_text(json.dumps(s))
    assert shorts.main(["fingerprint", str(short), "--gate"]) == 0
    assert shorts.main(["unique", "--gate"]) == 0
    assert "WARN: metadata.md not found" in capsys.readouterr().out


def test_scaffold_uses_the_portrait_zones_unless_the_theme_keeps_the_crop():
    import json as _json
    from pathlib import Path as _Path

    import shorts

    tok = _json.loads((_Path(__file__).resolve().parents[2] / "themes" / "default" / "tokens.json").read_text())
    native = shorts.shots_template(tok)
    assert "from '@engine/portrait'" in native and str(tok["short"]["zones"]["content"]) in native
    compat = shorts.shots_template({**tok, "short": {**tok["short"], "backgrounds": "cover"}})
    assert "@engine/portrait" not in compat and "layout.short.safe" in compat


def test_scaffold_inherits_the_base_theme_and_the_mascot_props(project, capsys):
    _, video = project(script={"title": "Long", "theme": "survival-diorama", "mascot": {"outfit": "parka", "colors": {"coat": "#5d6f86"}},
                               "scenes": []})
    assert shorts.main(["new", str(video), "01-cold-night"]) == 0
    s = json.loads((video / "shorts" / "01-cold-night" / "script.json").read_text())
    assert s["theme"] == "survival-diorama" and s["mascot"] == {"outfit": "parka", "colors": {"coat": "#5d6f86"}}
    _, plain = project(script={"title": "Plain", "scenes": []}, video="plain")
    assert shorts.main(["new", str(plain), "01-x"]) == 0
    s = json.loads((plain / "shorts" / "01-x" / "script.json").read_text())
    assert "theme" not in s and "mascot" not in s
