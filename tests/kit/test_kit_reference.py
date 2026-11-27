"""reference module: the measurement methods on small synthetic arrays, the comparison and the gate.

No ffmpeg and no network: frames are numpy arrays, and where a video would be decoded the test
hands the tool a prepared summary instead. The tool files have generic names (cuts, compare,
metrics, run), so they are loaded by path under names of their own.
"""
import importlib
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

HOME = Path(__file__).resolve().parents[2]
TOOLS = HOME / "tools" / "reference"
FILES = ("vframes", "cuts", "density", "palette", "lineweight", "metrics", "contactsheet", "pair", "compare", "run")
DEFAULT_BOX = (0.22, 0.74, 0.78, 0.93)

if str(TOOLS) not in sys.path:
    sys.path.append(str(TOOLS))  # appended: only `vframes` is ever imported by name from there


def load(name):
    """A tool file as a module. vframes is the one instance the tools themselves import."""
    if name == "vframes":
        return importlib.import_module("vframes")
    key = f"ref_{name}"
    if key not in sys.modules:
        spec = importlib.util.spec_from_file_location(key, TOOLS / f"{name}.py")
        mod = importlib.util.module_from_spec(spec)
        sys.modules[key] = mod
        spec.loader.exec_module(mod)
    return sys.modules[key]


def with_settings(project, **settings):
    return project(config={"modules": {"reference": {"enabled": True, **settings}}})


# ----------------------------------------------------------------------------- imports
@pytest.mark.parametrize("name", FILES)
def test_file_imports(name):
    assert load(name) is not None


def test_importing_reads_no_config_and_runs_nothing(tmp_path):
    """A fresh interpreter with no project and no env: every file imports while the config reader
    and every way to start a process are booby-trapped."""
    code = f"""
import importlib.util, subprocess, sys
sys.path.append({str(HOME / 'tools')!r}); sys.path.append({str(TOOLS)!r})
import _ctx
def trap(*a, **k): raise AssertionError('called at import')
_ctx.ctx = _ctx.Ctx = subprocess.run = subprocess.Popen = trap
for name in {FILES!r}:
    spec = importlib.util.spec_from_file_location('ref_' + name, {str(TOOLS)!r} + '/' + name + '.py')
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
print('imported', len({FILES!r}))
"""
    env = {k: v for k, v in os.environ.items() if not k.startswith("INKFRAME_") and k != "VIDEO_DIR"}
    env["PATH"] = ""  # no ffmpeg to find
    r = subprocess.run([sys.executable, "-B", "-c", code], cwd=tmp_path, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert r.stdout.strip() == f"imported {len(FILES)}"
    assert list(tmp_path.iterdir()) == []


def test_no_em_dash_in_any_file():
    em = chr(8212)
    files = [TOOLS / f"{n}.py" for n in FILES] + [HOME / "kit" / "reference" / "README.md", Path(__file__)]
    assert [f.name for f in files if em in f.read_text(encoding="utf-8")] == []


# ----------------------------------------------------------------------------- cuts
def test_detect_finds_a_hard_cut():
    cuts = load("cuts")
    d = np.full(120, 1.0)
    d[50] = 80.0
    assert cuts.detect(d) == [50]


def test_detect_rejects_sustained_motion_by_the_ratio_rule():
    cuts = load("cuts")
    d = np.full(120, 1.0)
    d[40:80] = 12.0  # over the threshold on every frame, but no frame stands out from its neighbours
    assert cuts.detect(d) == []
    d[60] = 30.0  # 2.5x the motion around it: still under the 3x ratio
    assert cuts.detect(d) == []
    d[60] = 40.0
    assert cuts.detect(d) == [60]


def test_detect_reports_one_cut_per_transition():
    cuts = load("cuts")
    d = np.full(120, 1.0)
    d[50], d[52], d[90] = 80.0, 60.0, 70.0  # 52 is within 6 frames of the bigger 50
    assert cuts.detect(d) == [50, 90]


def test_detect_threshold_is_a_parameter():
    cuts = load("cuts")
    d = np.full(60, 0.2)
    d[30] = 8.0
    assert cuts.detect(d) == [] and cuts.detect(d, threshold=7.0) == [30]


def test_shot_stats():
    cuts = load("cuts")
    s = cuts.shot_stats([30, 90], 150, 30.0)  # shots of 1 s, 2 s and 2 s
    assert (s["duration_s"], s["cuts"], s["shots"]) == (5.0, 2, 3)
    assert s["cuts_per_min"] == 24.0
    assert (s["mean_shot_s"], s["median_shot_s"], s["longest_shot_s"]) == (1.67, 2.0, 2.0)
    assert s["p95_shot_s"] == 2.0 and s["longest_shot_starts_s"] == 1.0
    assert cuts.shot_stats([], 60, 30.0)["shots"] == 1


# ----------------------------------------------------------------------------- vframes
def test_label_components_is_four_connected():
    vf = load("vframes")
    mask = np.array([[1, 1, 0, 0],
                     [0, 0, 1, 0],
                     [1, 0, 0, 1],
                     [1, 0, 0, 1]], bool)
    labels, n = vf.label_components(mask)
    assert n == 4  # the diagonal neighbours (0,1) and (1,2) are not joined
    assert (labels == 0).sum() == (~mask).sum()
    assert labels[0, 0] == labels[0, 1] and labels[2, 0] == labels[3, 0] and labels[2, 3] == labels[3, 3]
    assert len({labels[0, 0], labels[1, 2], labels[2, 0], labels[2, 3]}) == 4
    assert vf.label_components(np.zeros((3, 3), bool))[1] == 0


def test_caption_mask_default_box():
    vf = load("vframes")
    assert vf.caption_box() == DEFAULT_BOX
    m = vf.caption_mask(100, 200)
    assert not m[74:93, 44:156].any()
    assert m.sum() == 100 * 200 - 19 * 112
    assert m[73, 100] and m[93, 100] and m[80, 43] and m[80, 156]


def test_caption_mask_configured_box(project):
    vf = load("vframes")
    with_settings(project, captionBox=[0, 0.5, 1, 1])
    assert vf.caption_box() == (0.0, 0.5, 1.0, 1.0)
    m = vf.caption_mask(10, 10)
    assert m[:5].all() and not m[5:].any()
    assert vf.caption_mask(10, 10, box=(0, 0, 0.5, 1))[:, 5:].all()  # an explicit box wins


def test_caption_box_null_masks_nothing_and_a_bad_box_is_refused(project):
    vf = load("vframes")
    with_settings(project, captionBox=None)
    assert vf.caption_mask(10, 10).all()
    with_settings(project, captionBox=[0.5, 0.2, 0.1, 0.9])
    with pytest.raises(SystemExit, match="captionBox"):
        vf.caption_box()


def test_caption_box_follows_the_profile(project):
    vf = load("vframes")
    project(config={"modules": {"reference": True}, "profile": "tall",
                    "profiles": {"tall": {"reference": {"captionBox": [0.1, 0.6, 0.9, 0.8]}}}})
    assert vf.caption_box() == (0.1, 0.6, 0.9, 0.8)


def test_letterbox_bars():
    vf = load("vframes")
    a = np.full((100, 200, 3), 128, np.uint8)
    a[:10] = 0
    a[-12:] = 3
    assert vf.letterbox_bars(a) == (10, 12, 0, 0)
    a = np.full((100, 200, 3), 128, np.uint8)
    a[:, :20] = 0
    a[:1] = 0  # one dark row is under 2% of the height: not a bar
    assert vf.letterbox_bars(a) == (0, 0, 20, 0)
    assert vf.letterbox_bars(np.zeros((90, 160, 3), np.uint8)) == (30, 30, 53, 53)  # capped at a third


def test_find_input_looks_in_the_project_then_in_the_reference_folder(project, tmp_path):
    vf = load("vframes")
    proj, _ = with_settings(project, dir="refs")
    (proj / "channel" / "refs").mkdir(parents=True)
    (proj / "channel" / "refs" / "ref.metrics.json").write_text("{}")
    (proj / "notes.json").write_text("{}")
    assert vf.reference_dir() == proj / "channel" / "refs"
    assert vf.find_input("ref.metrics.json") == proj / "channel" / "refs" / "ref.metrics.json"
    assert vf.find_input("notes.json") == proj / "notes.json"
    assert vf.find_input(str(tmp_path / "abs.json")) == tmp_path / "abs.json"
    assert vf.find_input("nowhere.json") == Path("nowhere.json")


def test_load_font_always_returns_a_font():
    vf = load("vframes")
    assert vf.load_font(14) is not None and vf.load_font(20, bold=True) is not None


# ----------------------------------------------------------------------------- density
def drawing(n_shapes):
    """A light 960x540 sheet with n flat rectangles in the top half (clear of the caption box)."""
    a = np.full((540, 960, 3), 235, np.uint8)
    colors = [(200, 60, 50), (40, 120, 160), (230, 180, 40), (70, 150, 80), (120, 80, 160), (30, 30, 30)]
    for i in range(n_shapes):
        x = 40 + i * 150
        a[60:200, x:x + 100] = colors[i % len(colors)]
    return a


def test_density_counts_flat_shapes():
    density = load("density")
    empty, few, more = (density.measure(drawing(n), box=DEFAULT_BOX) for n in (0, 2, 6))
    assert empty == {"regions": 0, "edge_density": 0.0, "colors": 1}  # the sheet itself is background
    assert (few["regions"], more["regions"]) == (2, 6)
    assert more["edge_density"] > few["edge_density"] > 0
    assert more["colors"] > few["colors"] > 1


def test_density_leaves_the_caption_box_out(project):
    density = load("density")
    a = drawing(2)
    a[420:480, 300:600] = (200, 60, 50)  # a shape inside the default caption box
    assert density.measure(a)["regions"] == 2
    with_settings(project, captionBox=None)
    assert density.measure(a)["regions"] == 3
    assert density.params(DEFAULT_BOX)["caption_box"] == list(DEFAULT_BOX)


def test_density_summary_is_the_median_over_frames():
    density = load("density")
    frames = [{"regions": r, "edge_density": 0.1, "colors": 5} for r in (2, 4, 9)]
    assert density.summary(frames)["regions"]["median"] == 4.0


# ----------------------------------------------------------------------------- lineweight
def lines(width):
    """White paper, 1080 px high, with black vertical and horizontal lines of one width."""
    a = np.full((1080, 400, 3), 255, np.uint8)
    for x in (30, 150, 270, 350):
        a[40:700, x:x + width] = 0
    for y in (100, 300, 500):
        a[y:y + width, 60:140] = 0
    return a


@pytest.mark.parametrize("width", [4, 8])
def test_lineweight_measures_a_known_width(width):
    lineweight = load("lineweight")
    m, runs = lineweight.measure(lines(width), box=DEFAULT_BOX)
    assert abs(m["median_px"] - width) <= 1
    assert abs(lineweight.pooled([runs, runs])["median_px"] - width) <= 1


def test_lineweight_without_lines_has_no_width():
    lineweight = load("lineweight")
    m, runs = lineweight.measure(np.full((1080, 200, 3), 255, np.uint8), box=DEFAULT_BOX)
    assert m["runs"] == 0 and "median_px" not in m
    assert lineweight.pooled([runs]) == {} and lineweight.pooled([]) == {}


def test_run_lengths_drops_runs_that_touch_the_border_or_the_mask():
    lineweight = load("lineweight")
    dark = np.array([[1, 1, 0, 1, 1, 1, 0, 0, 1],
                     [0, 1, 1, 0, 0, 1, 1, 1, 0]], bool)
    valid = np.ones_like(dark)
    assert sorted(lineweight.run_lengths(dark, valid)) == [2, 3, 3]
    valid[1, 4] = False  # the pixel before the second run of row 1 is masked
    assert sorted(lineweight.run_lengths(dark, valid)) == [2, 3]


# ----------------------------------------------------------------------------- palette
def test_kmeans_two_colors():
    palette = load("palette")
    x = np.array([[250, 10, 10]] * 600 + [[10, 10, 250]] * 400, np.uint8)
    cols, share = palette.kmeans(x, k=2)
    assert np.allclose(cols, [[250, 10, 10], [10, 10, 250]])
    assert np.allclose(share, [0.6, 0.4])
    again, _ = palette.kmeans(x, k=2)
    assert np.array_equal(cols, again)  # seeded: the same data gives the same palette
    cols, share = palette.kmeans(x)  # fewer colors than the 12 clusters: the spare ones get no share
    assert len(cols) == 12 and np.allclose(share[:3], [0.6, 0.4, 0.0])


def test_frame_stats():
    palette = load("palette")
    red = palette.frame_stats(np.array([[255, 0, 0]] * 10, np.uint8))
    assert red == {"mean_sat": 1.0, "mean_val": 1.0, "sat_share": 1.0, "accent_share": 1.0, "luma_std": 0.0}
    gray = palette.frame_stats(np.array([[128, 128, 128]] * 10, np.uint8))
    assert (gray["mean_sat"], gray["sat_share"], gray["accent_share"]) == (0.0, 0.0, 0.0)
    navy = palette.frame_stats(np.array([[0, 0, 80]] * 10, np.uint8))  # saturated but dark: not an accent
    assert (navy["sat_share"], navy["accent_share"]) == (1.0, 0.0)
    mixed = palette.frame_stats(np.array([[255, 255, 255], [0, 0, 0]] * 5, np.uint8))
    assert mixed["mean_val"] == 0.5 and mixed["luma_std"] == 127.5


def test_palette_measure_reads_a_generator_once():
    palette = load("palette")
    half = np.zeros((270, 480, 3), np.uint8)
    half[:, :240] = (250, 10, 10)
    half[:, 240:] = (10, 10, 250)
    r = palette.measure(((f"f{i}", half) for i in range(2)), box=(0, 0, 0, 0))
    assert [f["frame"] for f in r["frames"]] == ["f0", "f1"]
    assert {p["hex"] for p in r["palette"] if p["share"] > 0} == {"#fa0a0a", "#0a0afa"}
    assert r["summary"]["mean_sat"]["median"] == pytest.approx(0.96, abs=0.001)
    assert r["params"]["caption_box"] == [0, 0, 0, 0]


# ----------------------------------------------------------------------------- compare
def test_compare_metrics_ok_within_tolerance_and_off_beyond():
    compare = load("compare")
    ours = {"cuts": {"cuts_per_min": 11.0, "mean_shot_s": 9.0}, "lineweight": {"median_px": 4}}
    ref = {"cuts": {"cuts_per_min": 10.0, "mean_shot_s": 6.0}, "lineweight": {"median_px": 4.0}}
    rows = {r["key"]: r for r in compare.compare_metrics(ours, ref, 0.25)}
    assert list(rows) == ["cuts.cuts_per_min", "cuts.mean_shot_s", "lineweight.median_px"]
    assert rows["cuts.cuts_per_min"] == {"key": "cuts.cuts_per_min", "ours": 11.0, "ref": 10.0, "ratio": 1.1, "ok": True}
    assert rows["cuts.mean_shot_s"]["ok"] is False and rows["cuts.mean_shot_s"]["ratio"] == 1.5
    assert rows["lineweight.median_px"]["ok"] is True
    assert [r["ok"] for r in compare.compare_metrics(ours, ref, 0.05)] == [False, False, True]
    assert all(r["ok"] for r in compare.compare_metrics(ours, ref, 0.6))


def test_compare_metrics_skips_what_one_side_lacks_and_what_is_not_a_metric():
    compare = load("compare")
    ours = {"video": "ours.mp4", "every": 3, "caption_box": [0, 0, 0, 0], "flag": True, "flat": 2.0,
            "density": {"regions": 50, "colors": 20}, "palette": {"mean_sat": 0.3, "colors": [{"hex": "#fff", "share": 1.0}]},
            "lineweight": {}}
    ref = {"video": "ref.mp4", "every": 5, "caption_box": [0, 0, 1, 1], "flag": True, "flat": 2.0,
           "density": {"regions": 60}, "palette": {"mean_sat": 0.3, "colors": []},
           "lineweight": {"median_px": 4.0}, "extra": {"x": 1}}
    assert [r["key"] for r in compare.compare_metrics(ours, ref, 0.25)] == ["flat", "density.regions", "palette.mean_sat"]
    notes = compare.parameter_notes(ours, ref)
    assert len(notes) == 2 and notes[0].startswith("every differs")
    assert compare.parameter_notes(ours, ours) == [] and compare.parameter_notes(ours, {}) == []


def test_compare_metrics_against_a_zero_reference():
    compare = load("compare")
    rows = compare.compare_metrics({"a": 0, "b": 0.1}, {"a": 0, "b": 0}, 0.25)
    assert rows == [{"key": "a", "ours": 0, "ref": 0, "ratio": None, "ok": True},
                    {"key": "b", "ours": 0.1, "ref": 0, "ratio": None, "ok": False}]
    assert "off" in compare.table(rows) and "ok" in compare.table(rows)


# ----------------------------------------------------------------------------- pair
def test_pair_compose_puts_the_reference_left_and_ours_right():
    pair = load("pair")
    ref = Image.new("RGB", (1920, 1080), (200, 0, 0))
    ours = Image.new("RGB", (480, 270), (0, 0, 200))
    out = pair.compose(ref, ours, "12 s", "3.5 s", "a label")
    assert out.size == (1920, 620)
    assert out.getpixel((480, 80 + 270)) == (200, 0, 0) and out.getpixel((960 + 480, 80 + 270)) == (0, 0, 200)
    header = np.asarray(out)[:80]
    assert (header[:, :960] > 200).any() and (header[:, 960:] > 200).any()  # both halves are titled


def test_pair_from_images_finds_a_bare_reference_name(project, tmp_path, capsys):
    pair = load("pair")
    proj, video = with_settings(project)
    refs = proj / "channel" / "references"
    refs.mkdir(parents=True)
    Image.new("RGB", (320, 180), (200, 0, 0)).save(refs / "ref.png")
    Image.new("RGB", (320, 180), (0, 0, 200)).save(video / "ours.png")
    out = tmp_path / "pairs" / "p.png"
    assert pair.main([str(video / "ours.png"), "0", "ref.png", "0", str(out)]) == 0
    assert Image.open(out).size == (1920, 620) and capsys.readouterr().out.strip() == str(out)
    with pytest.raises(SystemExit, match="no file"):
        pair.main([str(video / "ours.png"), "0", "missing.png", "0", str(out)])


# ----------------------------------------------------------------------------- run: measure, compare
SUMMARY = {"video": "video.mp4", "every": 3, "caption_box": list(DEFAULT_BOX),
           "cuts": {"cuts_per_min": 10.0, "mean_shot_s": 6.0, "median_shot_s": 5.0, "p95_shot_s": 12.0, "longest_shot_s": 15.0},
           "density": {"regions": 60.0, "edge_density": 0.08, "colors": 20.0},
           "palette": {"mean_sat": 0.3, "mean_val": 0.7, "accent_share": 0.05, "luma_std": 50.0,
                       "colors": [{"hex": "#e9dcc3", "share": 1.0}]},
           "lineweight": {"median_px": 4.0, "mode_px": 3}}


def off_by(summary, section, key, factor):
    out = json.loads(json.dumps(summary))
    out[section][key] *= factor
    return out


def test_measure_video_writes_one_summary_from_one_pass_over_the_frames(tmp_path, monkeypatch):
    run = load("run")
    video = tmp_path / "clip.mp4"
    video.write_bytes(b"")
    passes = []

    shapes = [2, 6]

    def frames(paths, every, start=None, end=None):
        passes.append((paths, every, start, end))
        for i, n in enumerate(shapes):
            yield f"clip.mp4@{i * every:.1f}s", drawing(n)

    monkeypatch.setattr(run, "iter_inputs", frames)
    monkeypatch.setattr(run.tool("cuts"), "measure", lambda v, s, e, box=None: {**SUMMARY["cuts"], "cuts": 4, "shots": 5})
    s = run.measure_video(video, 2.0, 1.0, 9.0)
    assert passes == [([str(video)], 2.0, 1.0, 9.0)]
    assert list(s) == ["video", "every", "caption_box", "cuts", "density", "palette", "lineweight"]
    assert (s["video"], s["every"], s["caption_box"]) == ("clip.mp4", 2.0, list(DEFAULT_BOX))
    assert s["cuts"] == SUMMARY["cuts"]
    assert s["density"]["regions"] == 4.0 and set(s["density"]) == {"regions", "edge_density", "colors"}
    assert list(s["palette"]) == ["mean_sat", "mean_val", "accent_share", "luma_std", "colors"]
    assert set(s["palette"]["colors"][0]) == {"hex", "share"} and len(s["palette"]["colors"]) == 12
    assert set(s["lineweight"]) == {"median_px", "mode_px"}
    json.dumps(s)
    shapes[:] = [0]  # an empty sheet: nothing drawn, so no line width is invented and nothing is NaN
    s = run.measure_video(video, 2.0)
    assert s["lineweight"] == {} and s["density"]["regions"] == 0.0
    assert s["palette"]["colors"][0] == {"hex": "#ebebeb", "share": 1.0}
    assert "NaN" not in json.dumps(s)
    with pytest.raises(SystemExit, match="not a video"):
        run.measure_video(tmp_path / "still.png", 2.0)


def test_measure_command_defaults(project, tmp_path, monkeypatch, capsys):
    run = load("run")
    with_settings(project, every=7)
    video = tmp_path / "clip.mp4"
    video.write_bytes(b"")
    seen = {}
    monkeypatch.setattr(run, "measure_video", lambda v, every, start=None, end=None: seen.update(every=every) or SUMMARY)
    assert run.main(["measure", str(video)]) == 0
    assert seen == {"every": 7.0}
    assert json.loads((tmp_path / "clip.metrics.json").read_text()) == SUMMARY
    assert run.main(["measure", str(video), "--every", "2", "--out", str(tmp_path / "out" / "m.json")]) == 0
    assert seen == {"every": 2.0} and (tmp_path / "out" / "m.json").is_file()
    assert capsys.readouterr().out.strip().endswith(str(tmp_path / "out" / "m.json"))


def test_compare_command_is_a_report_and_always_exits_zero(project, tmp_path, capsys):
    run = load("run")
    proj, _ = with_settings(project)
    refs = proj / "channel" / "references"
    refs.mkdir(parents=True)
    (refs / "ref.metrics.json").write_text(json.dumps(SUMMARY))
    ours = tmp_path / "ours.json"
    ours.write_text(json.dumps(off_by(SUMMARY, "density", "regions", 2)))
    assert run.main(["compare", str(ours), "ref.metrics.json"]) == 0
    out = capsys.readouterr().out
    row = next(l for l in out.splitlines() if l.startswith("density.regions"))
    assert row.split()[1:] == ["120", "60", "2.00", "off"]
    assert "13 of 14 metrics within 25% of the reference" in out
    assert run.main(["compare", str(ours), "ref.metrics.json", "--tolerance", "1.5"]) == 0
    assert "14 of 14 metrics within 150%" in capsys.readouterr().out


def test_run_dispatch(capsys):
    run = load("run")
    assert run.main(["nope"]) == 2
    assert run.main([]) == 2 and run.main(["help"]) == 0
    assert "measure VIDEO.mp4" in capsys.readouterr().out
    with pytest.raises(SystemExit):  # the tool's own argparse answers
        run.main(["cuts", "--help"])
    assert "--threshold" in capsys.readouterr().out


# ----------------------------------------------------------------------------- run: gate
def gate_project(project, ours=None, target=SUMMARY, **settings):
    """A project with a target, a (fake) video.mp4 and, with `ours`, a fresh cached summary of it."""
    proj, video = with_settings(project, target="ref.metrics.json", **settings)
    refs = proj / "channel" / "references"
    refs.mkdir(parents=True, exist_ok=True)
    if target is not None:
        (refs / "ref.metrics.json").write_text(json.dumps(target))
    mp4 = video / "video.mp4"
    mp4.write_bytes(b"")
    os.utime(mp4, (1000, 1000))
    if ours is not None:
        (video / "build").mkdir(exist_ok=True)
        (video / "build" / "reference-metrics.json").write_text(json.dumps(ours))
    return proj, video


def forbid_measuring(run, monkeypatch):
    def boom(*a, **k):
        raise AssertionError("the video was measured")
    monkeypatch.setattr(run, "measure_video", boom)


def test_gate_passes_when_no_target_is_set(project, capsys):
    run = load("run")
    assert run.main(["gate"]) == 0  # no project at all
    assert capsys.readouterr().out == "PASS: no reference target set\n"
    with_settings(project)
    assert run.main(["gate"]) == 0
    assert capsys.readouterr().out == "PASS: no reference target set\n"


def test_gate_warns_when_there_is_no_video_yet(project, capsys):
    run = load("run")
    with_settings(project, target="ref.metrics.json")
    assert run.main(["gate"]) == 0
    out = capsys.readouterr().out.splitlines()
    assert out[0] == "WARN: no video.mp4 yet" and out[-1].startswith("PASS")


def test_gate_passes_clean_when_every_metric_matches(project, monkeypatch, capsys):
    run = load("run")
    gate_project(project, ours=SUMMARY)
    forbid_measuring(run, monkeypatch)  # the cached summary is newer than the video
    assert run.main(["gate"]) == 0
    assert capsys.readouterr().out == "PASS: 14 of 14 metrics within 25% of ref.metrics.json\n"


def test_gate_warns_once_per_metric_that_is_off_and_never_fails(project, monkeypatch, capsys):
    run = load("run")
    ours = off_by(off_by(SUMMARY, "cuts", "cuts_per_min", 0.5), "lineweight", "median_px", 2)
    gate_project(project, ours=ours)
    forbid_measuring(run, monkeypatch)
    assert run.main(["gate"]) == 0
    out = capsys.readouterr().out.splitlines()
    assert [l.split()[1] for l in out[:-1]] == ["cuts.cuts_per_min", "lineweight.median_px"]
    assert all(l.startswith("WARN: ") for l in out[:-1])
    assert "ours 5, reference 10 (x0.50)" in out[0]
    assert out[-1] == "PASS with warnings: 12 of 14 metrics within 25% of ref.metrics.json"


def test_gate_tolerance_is_a_setting(project, monkeypatch, capsys):
    run = load("run")
    gate_project(project, ours=off_by(SUMMARY, "cuts", "cuts_per_min", 0.5), tolerance=0.6)
    forbid_measuring(run, monkeypatch)
    assert run.main(["gate"]) == 0
    assert capsys.readouterr().out == "PASS: 14 of 14 metrics within 60% of ref.metrics.json\n"


@pytest.mark.parametrize("stale", ["older", "every", "box"])
def test_gate_measures_again_when_the_cached_summary_is_stale(project, monkeypatch, capsys, stale):
    run = load("run")
    cached = off_by(SUMMARY, "cuts", "cuts_per_min", 0.5)
    settings = {"every": 5} if stale == "every" else {"captionBox": [0, 0.8, 1, 1]} if stale == "box" else {}
    _, video = gate_project(project, ours=cached, **settings)
    cache = video / "build" / "reference-metrics.json"
    if stale == "older":
        os.utime(cache, (500, 500))
    fresh = {**SUMMARY, "every": run.sample_every(), "caption_box": list(run.caption_box())}
    calls = []
    monkeypatch.setattr(run, "measure_video", lambda v, every, start=None, end=None: calls.append((v, every)) or fresh)
    assert run.main(["gate"]) == 0
    assert calls == [(video / "video.mp4", run.sample_every())]
    assert json.loads(cache.read_text()) == fresh
    assert "cuts.cuts_per_min" not in capsys.readouterr().out


def test_gate_measures_into_build_when_there_is_no_cache(project, monkeypatch, capsys):
    run = load("run")
    _, video = gate_project(project)
    monkeypatch.setattr(run, "measure_video", lambda v, every, start=None, end=None: SUMMARY)
    assert run.main(["gate"]) == 0
    assert json.loads((video / "build" / "reference-metrics.json").read_text()) == SUMMARY
    assert capsys.readouterr().out.startswith("PASS: 14 of 14")


def test_gate_warns_and_exits_zero_whatever_goes_wrong(project, monkeypatch, capsys):
    run = load("run")
    gate_project(project, target=None)  # the target file is missing
    forbid_measuring(run, monkeypatch)
    assert run.main(["gate"]) == 0
    assert "WARN: reference target" in capsys.readouterr().out

    gate_project(project)  # the target is there, measuring blows up (no ffmpeg, a broken video...)
    for error in (FileNotFoundError("ffmpeg"), SystemExit("measure: no frames"), ValueError("bad")):
        def broken(*a, _e=error, **k):
            raise _e
        monkeypatch.setattr(run, "measure_video", broken)
        assert run.main(["gate"]) == 0
        out = capsys.readouterr().out.splitlines()
        assert out[0].startswith("WARN: reference check did not run") and out[-1].startswith("PASS")


def test_gate_target_may_be_an_absolute_path(project, tmp_path, monkeypatch, capsys):
    run = load("run")
    target = tmp_path / "elsewhere.json"
    target.write_text(json.dumps(SUMMARY))
    _, video = with_settings(project, target=str(target))
    (video / "video.mp4").write_bytes(b"")
    monkeypatch.setattr(run, "measure_video", lambda v, every, start=None, end=None: SUMMARY)
    assert run.main(["gate"]) == 0
    assert capsys.readouterr().out == "PASS: 14 of 14 metrics within 25% of elsewhere.json\n"


# ----------------------------------------------------------------------------- metrics, contactsheet
def test_metrics_splits_per_frame_values_by_shot_type(tmp_path, capsys):
    metrics = load("metrics")
    (tmp_path / "shots.csv").write_text("t,type,chars\n0,W,1\n3,W,0\n6,C,2\n9,K,0\n")
    frames = [{"frame": f"v.mp4@{t:.1f}s", "regions": r, "edge_density": 0.1, "colors": 5}
              for t, r in ((0, 10), (3, 30), (6, 50), (9, 2))]
    (tmp_path / "d.json").write_text(json.dumps({"params": {}, "frames": frames, "summary": {}}))
    out = tmp_path / "m.json"
    assert metrics.main(["--labels", str(tmp_path / "shots.csv"), "--density", str(tmp_path / "d.json"), "--out", str(out)]) == 0
    m = json.loads(out.read_text())
    assert m["samples"] == 4 and m["shot_mix"]["W"] == {"n": 2, "share": 0.5}
    by = m["density"]["by_type"]["regions"]
    assert (by["W"]["median"], by["C"]["median"], by["K"]["median"]) == (20.0, 50.0, 2.0)
    assert by["scenes_no_cards"]["n"] == 3
    assert m["characters"]["share_all"] == 0.5
    assert metrics.frame_time("v.mp4@12.5s") == 12.5 and metrics.frame_time("still.png") is None


def test_contactsheet_stamp():
    contactsheet = load("contactsheet")
    assert contactsheet.stamp(75.0, 3) == "1:15 (75s)"
    assert contactsheet.stamp(61.5, 0.5) == "1:01 (61.5s)"
