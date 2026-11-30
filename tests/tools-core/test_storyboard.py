"""tools/storyboard.py: the shot list check (docs/storyboard.md)."""
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import storyboard as sbm  # noqa: E402

KNOWN = sbm.Known(props=["Clock", "AlarmClock", "Book"], backgrounds=["paper", "night"], source=set())


def run(beats, fmt="long", known=KNOWN):
    script = {"title": "t", "format": fmt, "scenes": [{"id": "intro", "chapter": "c", "beats": beats}]}
    rep, n_sb, n = sbm.check_script(script, "videos/x/script.json", known)
    return rep, n_sb, n


def lines(rep, level):
    return [m for lv, m in rep.lines if lv == level]


def beat(sb, **extra):
    return {"text": "a line", "storyboard": sb, **extra}


FULL = {
    "shot": "medium",
    "camera": {"move": "zoom-detail", "on": "diagram", "purpose": "show the gear"},
    "characters": [{"pose": ["think", "sit"], "expression": "curious", "position": "left"}, {"id": "dog", "expression": "happy"}],
    "action": "the mascot looks at the clock",
    "props": ["Clock", "alarm clock"],
    "background": "night",
    "intent": "the viewer sees time passing",
    "emotion": "curious",
    "transition": "dissolve",
    "fx": ["confetti", {"effect": "rain"}, {"effect": "poof", "at": "end", "place": "floor", "scale": 3}, {"effect": "hit-spark", "at": 1.5}],
    "_note": "a note is ignored",
}


# ------------------------------------------------------------------ valid and absent
def test_a_full_valid_storyboard_has_no_failure_and_no_warning():
    rep, n_sb, n = run([beat(FULL)])
    assert not lines(rep, "FAIL") and not lines(rep, "WARN"), rep.lines
    assert (n_sb, n) == (1, 1)
    assert lines(rep, "PASS") == ["videos/x/script.json: 1 of 1 beats carry a storyboard (100%)"]


def test_beats_without_storyboard_are_never_flagged():
    rep, n_sb, n = run(["a string beat", {"text": "an object beat", "shot": {"size": "wide"}}, {"text": "x", "visual": "y"}])
    assert [lv for lv, _ in rep.lines] == ["PASS"]
    assert "no beat carries a storyboard" in rep.lines[0][1]
    assert (n_sb, n) == (0, 3)


def test_coverage_counts_beats_with_a_storyboard():
    rep, n_sb, n = run([beat({"shot": "wide"}), "plain", beat({"shot": "insert"}), {"text": "x"}])
    assert (n_sb, n) == (2, 4)
    assert "2 of 4 beats carry a storyboard (50%)" in lines(rep, "PASS")[0]


def test_camera_as_a_string_and_the_close_up_alias():
    rep, *_ = run([beat({"shot": "close-up", "camera": "push-in"})])
    assert not lines(rep, "FAIL") and not lines(rep, "WARN")


def test_alias_is_compared_after_normalizing():
    rep, *_ = run([beat({"shot": "close-up"}, shot={"size": "closeup"})])
    assert not lines(rep, "WARN")


# ------------------------------------------------------------------ errors
def one_fail(sb, **extra):
    rep, *_ = run([beat(sb, **extra)])
    fails = lines(rep, "FAIL")
    assert len(fails) == 1, rep.lines
    assert fails[0].startswith('videos/x/script.json: scene "intro" beat 0: '), fails[0]
    return fails[0]


def test_unknown_key_with_suggestion():
    m = one_fail({"camra": "static"})
    assert 'unknown key "camra"' in m and "allowed: shot, camera" in m and 'did you mean "camera"?' in m


def test_storyboard_must_be_an_object():
    assert "storyboard must be an object" in one_fail("wide")
    assert "got null" in one_fail(None)


@pytest.mark.parametrize("sb,field,bad,hint", [
    ({"shot": "closup"}, "storyboard.shot", '"closup"', "closeup"),
    ({"camera": "push"}, "storyboard.camera", '"push"', "push-in"),
    ({"camera": {"move": "pan-lft"}}, "storyboard.camera.move", '"pan-lft"', "pan-left"),
    ({"characters": [{"expression": "hapy"}]}, "storyboard.characters[0].expression", '"hapy"', "happy"),
    ({"characters": [{"position": "centre"}]}, "storyboard.characters[0].position", '"centre"', "center"),
    ({"characters": [{"pose": "wavee"}]}, "storyboard.characters[0].pose", '"wavee"', "wave"),
    ({"emotion": "worry"}, "storyboard.emotion", '"worry"', "worried"),
    ({"transition": "dissolv"}, "storyboard.transition", '"dissolv"', "dissolve"),
    ({"fx": "rian"}, "storyboard.fx", '"rian"', "rain"),
    ({"fx": [{"effect": "confeti"}]}, "storyboard.fx[0].effect", '"confeti"', "confetti"),
    ({"fx": [{"effect": "rain", "place": "flor"}]}, "storyboard.fx[0].place", '"flor"', "floor"),
])
def test_unknown_enum_values_name_the_field_the_value_the_list_and_a_suggestion(sb, field, bad, hint):
    m = one_fail(sb)
    assert f"{field} {bad} is not allowed; allowed: " in m
    assert f'did you mean "{hint}"?' in m


def test_an_enum_lists_its_allowed_values():
    m = one_fail({"transition": "wipe"})
    assert "allowed: cut, dissolve" in m


@pytest.mark.parametrize("sb,needle", [
    ({"shot": 3}, "storyboard.shot must be a string, got a number 3"),
    ({"camera": 5}, "storyboard.camera must be a move name or {move, on?, purpose?}"),
    ({"camera": {"on": "diagram"}}, "storyboard.camera needs a move"),
    ({"camera": {"move": "static", "speed": 2}}, 'storyboard.camera has the unknown key "speed"'),
    ({"camera": {"move": "zoom-detail", "on": ""}}, "storyboard.camera.on must be a non-empty string"),
    ({"characters": {"id": "mascot"}}, "storyboard.characters must be a list"),
    ({"characters": ["mascot"]}, "storyboard.characters[0] must be an object"),
    ({"characters": [{"name": "dog"}]}, 'storyboard.characters[0] has the unknown key "name"'),
    ({"characters": [{"id": 4}]}, "storyboard.characters[0].id must be a non-empty string"),
    ({"characters": [{}, {"id": "mascot"}]}, 'two characters with the id "mascot"'),
    ({"characters": [{"pose": ["wave", "point"]}]}, "names two arm poses"),
    ({"characters": [{"pose": ["sit", "walk"]}]}, "names two leg poses"),
    ({"characters": [{"pose": ["wave", "sit", "up"]}]}, "holds one arm pose and one leg pose"),
    ({"action": ""}, "storyboard.action must be a non-empty string"),
    ({"intent": ["calm"]}, "storyboard.intent must be a non-empty string"),
    ({"background": 7}, "storyboard.background must be a non-empty string"),
    ({"props": "Clock"}, "storyboard.props must be a list of prop names"),
    ({"props": ["Clock", ""]}, "storyboard.props[1] must be a non-empty string"),
    ({"fx": [{"effect": "poof", "at": "soon"}]}, "storyboard.fx[0].at must be seconds from the beat start"),
    ({"fx": [{"effect": "poof", "at": -1}]}, "storyboard.fx[0].at must be seconds from the beat start"),
    ({"fx": [{"effect": "poof", "at": True}]}, "storyboard.fx[0].at must be seconds from the beat start"),
    ({"fx": [{"effect": "poof", "scale": 0}]}, "storyboard.fx[0].scale must be a number above 0"),
    ({"fx": [{"at": 1}]}, "storyboard.fx[0] needs an effect"),
    ({"fx": [{"effect": "poof", "where": "left"}]}, 'storyboard.fx[0] has the unknown key "where"'),
    ({"fx": [3]}, "storyboard.fx[0] must be an effect name or {effect, at?, place?, x?, y?, scale?}"),
])
def test_wrong_types_fail(sb, needle):
    rep, *_ = run([beat(sb)])
    fails = lines(rep, "FAIL")
    assert any(needle in m for m in fails), rep.lines


def test_the_location_names_scene_and_beat():
    script = {"scenes": [{"id": "a", "beats": ["x"]}, {"id": "b", "beats": ["y", beat({"shot": "huge"})]}]}
    rep, *_ = sbm.check_script(script, "f.json", KNOWN)
    assert lines(rep, "FAIL")[0].startswith('f.json: scene "b" beat 1: storyboard.shot "huge"')


# ------------------------------------------------------------------ warnings
def test_shot_size_disagreement_is_a_warning():
    rep, *_ = run([beat({"shot": "wide"}, shot={"size": "closeup"})])
    assert not lines(rep, "FAIL")
    assert any('storyboard.shot "wide" disagrees with shot.size "closeup"' in m for m in lines(rep, "WARN"))


def test_camera_against_shot_move_and_mascot_against_shot_mascot():
    rep, *_ = run([beat({"camera": "pull-out", "characters": [{}]}, shot={"size": "insert", "move": "push", "mascot": False})])
    warns = lines(rep, "WARN")
    assert any('storyboard.camera "pull-out" disagrees with shot.move "push"' in m for m in warns)
    assert any("plans the mascot in a shot marked shot.mascot false" in m for m in warns)


def test_unknown_props_and_backgrounds_are_warnings_with_a_suggestion():
    rep, *_ = run([beat({"props": ["Clok", "Lantern"], "background": "nite"}), beat({"props": ["Lantern"]})])
    assert not lines(rep, "FAIL")
    warns = lines(rep, "WARN")
    assert any('prop "Clok" (intro[0])' in m and 'did you mean "Clock"?' in m for m in warns)
    assert any('prop "Lantern" (intro[0], intro[1])' in m for m in warns)  # one line per name
    assert any('background "nite"' in m and 'did you mean "night"?' in m for m in warns)


def test_names_the_video_draws_itself_are_known():
    known = sbm.Known(props=[], backgrounds=[], source={sbm.norm("Lantern"), sbm.norm("cave-mouth")})
    rep, *_ = run([beat({"props": ["lantern"], "background": "cave mouth"})], known=known)
    assert not lines(rep, "WARN")


def test_camera_on_rules():
    rep, *_ = run([beat({"camera": {"move": "push-in", "on": "diagram"}}), beat({"camera": "zoom-detail"}),
                   beat({"camera": {"move": "zoom-detail", "on": "gizmo"}})])
    warns = lines(rep, "WARN")
    assert any("camera.on is used only by zoom-detail" in m for m in warns)
    assert any("zoom-detail without `on`" in m for m in warns)
    assert any('camera.on "gizmo" is not a layout zone' in m for m in warns)
    assert not lines(rep, "FAIL")


def test_short_zones_and_subjects_named_in_shots():
    rep, *_ = run([beat({"camera": {"move": "zoom-detail", "on": "subject"}})], fmt="short")
    assert not lines(rep, "WARN")
    known = sbm.Known(props=[], backgrounds=[], source={"gizmo"})
    rep, *_ = run([beat({"camera": {"move": "zoom-detail", "on": "gizmo"}})], known=known)
    assert not lines(rep, "WARN")


def test_chained_pushes_warn_and_a_pull_out_resets():
    rep, *_ = run([beat({"camera": "push-in"}), beat({"camera": "zoom-detail", "_": 1}), beat({"camera": "pull-out"}), beat({"camera": "push-in"})])
    chained = [m for m in lines(rep, "WARN") if "no chained punch-ins" in m]
    assert len(chained) == 1 and "beat 1" in chained[0]


def test_dissolve_on_a_shorts_first_beat_warns():
    rep, *_ = run([beat({"transition": "dissolve"}), beat({"transition": "dissolve"})], fmt="short")
    warns = [m for m in lines(rep, "WARN") if "loop seam" in m]
    assert len(warns) == 1 and "beat 0" in warns[0]


def test_fx_as_a_name_an_object_or_a_list():
    for fx in ("rain", {"effect": "iris", "at": "end"}, ["snow", {"effect": "campfire", "at": 0, "place": "left"}]):
        rep, *_ = run([beat({"fx": fx})])
        assert not lines(rep, "FAIL") and not lines(rep, "WARN"), (fx, rep.lines)


def test_fx_at_a_point_needs_both_coordinates():
    rep, *_ = run([beat({"fx": {"effect": "poof", "x": 1100, "y": 740}})])
    assert not lines(rep, "FAIL"), rep.lines
    rep, *_ = run([beat({"fx": {"effect": "poof", "x": 1100}})])
    assert any("both x and y" in m for m in lines(rep, "FAIL"))
    rep, *_ = run([beat({"fx": {"effect": "poof", "x": "left", "y": 2}})])
    assert any(".x must be a number" in m for m in lines(rep, "FAIL"))


def test_an_empty_storyboard_warns():
    rep, *_ = run([beat({})])
    assert any("storyboard is empty" in m for m in lines(rep, "WARN")) and not lines(rep, "FAIL")


# ------------------------------------------------------------------ the library and the lists
def test_library_lists_come_from_the_engine():
    assert {"Clock", "AlarmClock", "Book", "Gremlin"} <= set(sbm.library_props())
    assert {"paper", "night", "lab", "study"} <= set(sbm.library_backgrounds())


def ts_list(src: str, name: str) -> tuple:
    m = re.search(rf"export const {name} = \[([^\]]*)\] as const", src)
    assert m, name
    return tuple(re.findall(r"'([^']+)'", m.group(1)))


def test_the_lists_match_src_storyboard_ts_and_the_rig():
    ts = (ROOT / "src" / "storyboard.ts").read_text()
    for py, name in [(sbm.KEYS, "STORYBOARD_KEYS"), (sbm.CAMERA_MOVES, "CAMERA_MOVES"), (sbm.EXPRESSIONS, "EXPRESSIONS"),
                     (sbm.ARM_POSES, "ARM_POSES"), (sbm.LEG_POSES, "LEG_POSES"), (sbm.POSITIONS, "POSITIONS"),
                     (sbm.EMOTIONS, "EMOTIONS"), (sbm.TRANSITIONS, "TRANSITIONS"), (sbm.FX_EFFECTS, "FX_EFFECTS"),
                     (sbm.FX_PLACES, "FX_PLACES")]:
        assert py == ts_list(ts, name), name
    shot = (ROOT / "src" / "motion" / "shot.tsx").read_text()
    assert sbm.SHOT_SIZES == ts_list(shot, "SHOT_SIZES")
    assert re.search(r"SHOT_ALIASES: Record<string, ShotSize> = \{'close-up': 'closeup'\}", ts)
    char = (ROOT / "src" / "draw" / "Character.tsx").read_text()
    m = re.search(r"export type Expr =([^;]*);", char)
    assert set(sbm.EXPRESSIONS) == set(re.findall(r"'([^']+)'", m.group(1)))
    face = (ROOT / "src" / "motion" / "face.ts").read_text()
    assert set(sbm.EMOTIONS) == set(re.findall(r"(\w+): '", re.search(r"MOOD_EXPR[^{]*\{([^}]*)\}", face).group(1)))
    tokens = json.loads((ROOT / "themes" / "default" / "tokens.json").read_text())
    reg = (ROOT / "src" / "fx" / "pixelfx" / "registry.js").read_text()
    body = re.search(r"export const PIXELFX = \{([^}]*)\}", reg).group(1)
    assert set(sbm.FX_EFFECTS) == {m[0] or m[1] for m in re.findall(r'"([\w-]+)":|^\s*(\w+),', body, re.M)}
    assert set(sbm.LONG_ZONES) == {k for k in tokens["layout"]["long"] if not k.startswith("_")}
    assert set(sbm.SHORT_ZONES) == set(tokens["short"]["zones"])


def test_camera_bounds_match_the_motion_settings():
    mod = json.loads((ROOT / "kit" / "motion" / "module.json").read_text())["defaults"]
    src = (ROOT / "src" / "motion" / "defaults.ts").read_text()
    assert float(re.search(r"pushMax: ([0-9.]+)", src).group(1)) == mod["pushMax"]
    assert float(re.search(r"pushRareMax: ([0-9.]+)", src).group(1)) == mod["pushRareMax"]
    assert float(re.search(r"cameraLandS: ([0-9.]+)", src).group(1)) == mod["decisiveMaxS"]


# ------------------------------------------------------------------ every script.json of the repo
def test_every_script_json_in_the_repo_is_clean():
    files = sbm.scripts_under(ROOT)
    rels = {str(f.relative_to(ROOT)) for f in files}
    assert "kit/core/template/script.json" in rels
    assert "examples/motion-demo/videos/demo/script.json" in rels
    rep = sbm.check_all(ROOT)
    assert not lines(rep, "FAIL"), lines(rep, "FAIL")
    assert not lines(rep, "WARN"), lines(rep, "WARN")


def test_the_example_exercises_every_beat():
    rep = sbm.check_file(ROOT / "examples/motion-demo/videos/demo/script.json")
    assert "9 of 9 beats carry a storyboard" in lines(rep, "PASS")[0]


# ------------------------------------------------------------------ the CLI
def cli(*args, cwd=ROOT):
    return subprocess.run([sys.executable, str(ROOT / "tools" / "storyboard.py"), *args], cwd=cwd, capture_output=True, text=True,
                          env={"PATH": "/usr/bin:/bin", "INKFRAME_CWD": str(cwd)})


def test_cli_exits_1_on_a_failure_and_0_on_warnings(tmp_path):
    v = tmp_path / "videos" / "bad"
    v.mkdir(parents=True)
    (v / "script.json").write_text(json.dumps({"scenes": [{"id": "s", "beats": [beat({"camera": "dolly"})]}]}))
    r = cli(str(v), "--gate")
    assert r.returncode == 1 and r.stdout.startswith("FAIL ") and "storyboard.camera" in r.stdout
    (v / "script.json").write_text(json.dumps({"scenes": [{"id": "s", "beats": [beat({"props": ["Zeppelin"]})]}]}))
    r = cli(str(v))
    assert r.returncode == 0 and "WARN" in r.stdout
    r = cli("--all-in", str(tmp_path))
    assert r.returncode == 0 and "videos/bad/script.json" in r.stdout


def test_cli_all_in_resolves_from_the_callers_folder():
    r = cli("--all-in", "examples/minimal")
    assert r.returncode == 0, r.stdout + r.stderr
    assert r.stdout.count("PASS") == 3
    assert cli("--all-in", "no/such/folder").returncode == 2
