"""launch module: launchkit.py (the template scaffold and the beat-plan gate), the template and the launch profile."""
import json
from pathlib import Path

import launchkit
import scriptcheck

HOME = Path(__file__).resolve().parents[2]
KIT = HOME / "kit" / "launch"
TEMPLATE = json.loads((KIT / "template" / "script.json").read_text())
PROFILE = json.loads((KIT / "profile.json").read_text())
M = json.loads((KIT / "module.json").read_text())["defaults"]


def roles(script):
    return [b.get("launch") for sc in script["scenes"] for b in sc["beats"]]


def test_the_template_walks_the_launch_beats():
    assert roles(TEMPLATE) == ["hook", "problem", "reveal", "feature", "feature", "feature", "proof", "offer", "cta"]
    assert TEMPLATE["launch"] is True and launchkit.plan_results(TEMPLATE, M) == []
    shots = (KIT / "template" / "shots" / "index.tsx").read_text()
    for sc in TEMPLATE["scenes"]:
        assert f"export const {sc['id']}: SceneDef" in shots
    assert launchkit.OFFER_LINE in shots and "from 'inkframe/launch'" in shots


def test_plan_warnings():
    assert launchkit.plan_results({"scenes": []}, M) == []  # not a launch video
    s = json.loads(json.dumps(TEMPLATE))
    s["scenes"][3]["beats"] = s["scenes"][3]["beats"][:2]
    assert any("2 feature beats" in w for w in launchkit.plan_results(s, M))
    s = json.loads(json.dumps(TEMPLATE))
    s["scenes"] = [s["scenes"][-1]] + s["scenes"][:-1]
    assert any("out of order" in w for w in launchkit.plan_results(s, M))
    s = json.loads(json.dumps(TEMPLATE))
    del s["scenes"][4]
    s["scenes"][0]["beats"].append({"text": "x", "launch": "teaser"})
    s["scenes"][1]["beats"].append("a plain beat")
    w = " | ".join(launchkit.plan_results(s, M))
    assert "no proof beat" in w and "unknown launch role(s) teaser" in w and "1 beat(s) without" in w


def test_the_template_passes_the_script_check_under_the_launch_profile(project):
    proj, video = project(config={"profiles": {"default": {}, "launch": PROFILE}, "modules": {"script": True, "launch": True}},
                          script={**TEMPLATE, "profile": "launch"})
    fails, warns, notes = scriptcheck.check(video)
    assert fails == [], fails
    # the profile only names real settings of the script module
    defaults = json.loads((HOME / "kit" / "script" / "module.json").read_text())["defaults"]
    for group, values in PROFILE["script"].items():
        assert group in defaults, group
        assert set(values) <= set(defaults[group]), (group, set(values) - set(defaults[group]))


def test_new_scaffolds_from_the_template(project, capsys):
    proj, _ = project(config={"profiles": {"default": {}, "launch": PROFILE}, "modules": {"launch": True}})
    assert launchkit.main(["new", "my-launch"]) == 0
    d = proj / "videos" / "my-launch"
    s = json.loads((d / "script.json").read_text())
    assert s["theme"] == "bento-keynote" and s["profile"] == "launch" and roles(s) == roles(TEMPLATE)
    assert (d / "shots" / "index.tsx").read_text() == (KIT / "template" / "shots" / "index.tsx").read_text()
    assert launchkit.main(["new", "my-launch"]) == 1  # never overwrites
    assert launchkit.main(["new", str(d)]) == 1  # the CLI passes an existing video as its folder
    assert launchkit.main(["new", "Bad Name"]) == 2
    assert launchkit.main(["new", "x", "--theme", "no-such-theme"]) == 2


def test_new_versus_and_a_project_without_the_profile(project, capsys):
    proj, _ = project(config={"modules": {"launch": True}})
    assert launchkit.main(["new", "vs", "--versus", "--theme", "terminal"]) == 0
    out = capsys.readouterr().out
    assert "kit/launch/profile.json" in out
    d = proj / "videos" / "vs"
    s = json.loads((d / "script.json").read_text())
    assert s["theme"] == "terminal" and "profile" not in s
    offer = next(sc for sc in s["scenes"] if sc["id"] == "offer")
    assert offer["beats"][0]["launch"] == "offer" and "versus" in offer["beats"][0]["visual"]
    shots = (d / "shots" / "index.tsx").read_text()
    assert "const OFFER = 'versus' as" in shots and launchkit.OFFER_LINE not in shots
    assert launchkit.plan_results(s, M) == []


def test_gate(project, capsys):
    project(script={"title": "T", "scenes": [{"id": "a", "beats": ["One line."]}]})
    assert launchkit.main(["--gate"]) == 0 and "not a launch video" in capsys.readouterr().out
    proj, video = project(script={**TEMPLATE, "scenes": TEMPLATE["scenes"][:3]})
    assert launchkit.main(["--gate"]) == 0
    out = capsys.readouterr().out
    assert out.startswith("WARN:") and "no feature, proof, offer, cta beat" in out
    assert launchkit.main(["check", str(video)]) == 0
