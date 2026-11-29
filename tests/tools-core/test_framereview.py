"""tools/framereview.py: the full-resolution review sheet and the gate qa.review (lesson L21 of the first channel:
contact errors hidden by 480 px contact sheets)."""
import json
import shutil
import subprocess

import pytest

import framereview as fr

FFMPEG = shutil.which("ffmpeg")


def make_video(tmp_path, seconds=3.0):
    v = tmp_path / "vid"
    v.mkdir()
    (v / "script.json").write_text(json.dumps({"title": "T"}))
    tl = {"fps": 30, "scenes": [{"id": "lab", "start": 0.0, "end": seconds, "beats": [
        {"text": "A head on a pillow.", "start": 0.0, "dur": 1.4, "words": []},
        {"text": "Wires to the monitor.", "start": 1.5, "dur": 1.4, "words": []}]}]}
    (v / "timeline.json").write_text(json.dumps(tl))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color=c=navy:s=320x180:d={seconds}", "-pix_fmt", "yuv420p", str(v / "video.mp4")], check=True)
    return v


def tick(review, note="ok"):
    lines = review.read_text().splitlines()
    out = []
    for ln in lines:
        if fr.ROW.match(ln):
            ln = ln.replace("[ ] viewed", "[x] viewed").replace("[ ] contact", "[x] contact").replace("[ ] logic", "[x] logic")
            ln = ln.rstrip().rstrip("|").rstrip() + f" {note} |"
            ln = ln.replace("[x] logic |  " + note, "[x] logic | " + note)
        out.append(ln)
    review.write_text("\n".join(out) + "\n")


def test_row_done_rules():
    assert fr.row_done(" 0-1 | x | f | [x] viewed | [x] contact | [x] logic | ok ") == (True, False)
    assert fr.row_done(" 0-1 | x | f | [x] viewed | [ ] contact | [x] logic | ok ") == (False, False)
    assert fr.row_done(" 0-1 | x | f | [x] viewed | [x] contact | [x] logic |  ") == (False, False)  # a note is required
    assert fr.row_done(" 0-1 | x | f | [x] viewed | [x] contact | [x] logic | FIX: head beside pillow ") == (False, True)


def test_beats_end_at_the_next_beat_or_the_scene_end():
    tl = {"scenes": [{"id": "a", "end": 9.0, "beats": [{"start": 1.0, "text": "x"}, {"start": 4.0, "text": "y"}]}]}
    assert [(b[0], b[1], b[2], b[3]) for b in fr.beats(tl)] == [("a", 0, 1.0, 4.0), ("a", 1, 4.0, 9.0)]


@pytest.mark.skipif(not FFMPEG, reason="ffmpeg not installed")
def test_export_then_gate_fails_until_every_beat_is_reviewed(tmp_path, capsys):
    v = make_video(tmp_path)
    assert fr.gate(v, None) == 1  # no sheet yet
    assert fr.export(v, None) == 0
    assert len(list((v / "build" / "qa" / "fullres").glob("*.png"))) == 6  # 3 full-size frames per beat
    review = v / "build" / "qa" / "review.md"
    assert "lab[0]" in review.read_text() and "A head on a pillow." in review.read_text()
    assert fr.gate(v, None) == 1  # unticked rows
    tick(review)
    assert fr.gate(v, None) == 0
    assert "PASS qa.review: 2 beats" in capsys.readouterr().out


@pytest.mark.skipif(not FFMPEG, reason="ffmpeg not installed")
def test_an_open_fix_fails_and_a_new_render_voids_the_review(tmp_path):
    v = make_video(tmp_path)
    fr.export(v, None)
    review = v / "build" / "qa" / "review.md"
    tick(review, note="FIX: wires end in the air")
    assert fr.gate(v, None) == 1
    tick(review)  # already ticked rows keep their note; rewrite cleanly
    review.write_text(review.read_text().replace("FIX: wires end in the air ok", "ok"))
    assert fr.gate(v, None) == 0
    # a new render: the stamp no longer matches, the review must be redone
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=320x180:d=3.2", "-pix_fmt", "yuv420p", str(v / "video.mp4")], check=True)
    assert fr.gate(v, None) == 1


@pytest.mark.skipif(not FFMPEG, reason="ffmpeg not installed")
def test_re_export_for_the_same_render_keeps_the_reviewed_rows(tmp_path):
    v = make_video(tmp_path)
    fr.export(v, None)
    review = v / "build" / "qa" / "review.md"
    tick(review)
    fr.export(v, None)
    assert fr.gate(v, None) == 0
