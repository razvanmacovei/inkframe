"""owner module: inbox, pitch validation and pick, approval stamps, feedback log, the Shorts gate.
preview module: the preview window plan and the gate tied to the owner's approval."""
import datetime as dt
import json

import pytest

import kitlib
import owner
import preview

PITCH = """# Pitch 2026-01-05

## 1. How does a zipper work?
Typed, rising, two outliers.

## 2. Why does bread rise?
One outlier short.

## 3. Why is glass clear?
No rising signal.

## Notes
Not an idea.
"""


# ------------------------------------------------------------------ inbox
def test_inbox_add_and_triage(tmp_path):
    f = tmp_path / "inbox" / "INBOX.md"
    assert owner.inbox_add(f, "A link | with a pipe", source="chat", action="score it", date="2026-01-05") == 1
    assert owner.inbox_add(f, "Second idea") == 2
    rows = owner.inbox_rows(f.read_text())
    assert [(r["n"], r["status"]) for r in rows] == [(1, "new"), (2, "new")]
    assert rows[0]["what"] == "A link / with a pipe" and rows[0]["date"] == "2026-01-05"
    assert owner.inbox_triage(f, 1, "done", "became a scorecard", today=dt.date(2026, 1, 6))
    assert not owner.inbox_triage(f, 9, "done")
    rows = owner.inbox_rows(f.read_text())
    assert rows[0]["status"] == "done" and rows[0]["triaged"] == "2026-01-06, became a scorecard" and rows[1]["status"] == "new"
    with pytest.raises(SystemExit):
        owner.inbox_triage(f, 2, "rejected")  # a rejection needs the reason
    with pytest.raises(SystemExit):
        owner.inbox_triage(f, 2, "lost", statuses=("new", "done"))


def test_inbox_cli_uses_config_owner_path(project, capsys):
    proj, _ = project(config={"owner": {"label": "The editor", "inbox": "desk/in.md"}})
    assert owner.main(["inbox", "add", "An idea", "--source", "voice note", "--action", "scorecard"]) == 0
    assert (proj / "desk" / "in.md").is_file()
    assert owner.main(["inbox", "triage", "1", "parked", "--note", "look again in spring"]) == 0
    assert owner.main(["inbox", "list", "--status", "new"]) == 0
    assert "0 row(s) with status new" in capsys.readouterr().out


# ------------------------------------------------------------------ pitches
def test_pitch_validation_exactly_n():
    assert owner.validate_pitch(PITCH, 3) == []
    assert [t for _, t, _ in owner.pitch_ideas(PITCH)] == ["How does a zipper work?", "Why does bread rise?", "Why is glass clear?"]
    assert "exactly 2" in owner.validate_pitch(PITCH, 2)[0]
    four = PITCH.replace("## Notes", "## 5. A fourth\nBody.\n\n## Notes")
    fails = owner.validate_pitch(four, 3)
    assert any("4 idea(s)" in f for f in fails) and any("numbered [1, 2, 3, 5]" in f for f in fails)
    assert any("no body" in f for f in owner.validate_pitch("# P\n\n## 1. A\n\n## 2. B\nx\n\n## 3. C\ny\n", 3))


def test_pitch_pick_and_status(project, capsys):
    proj, _ = project()
    folder = proj / "channel" / "pitches"
    folder.mkdir(parents=True)
    (folder / "2026-01-05.md").write_text(PITCH)
    assert owner.main(["pitch", "check", "latest"]) == 0
    assert "pitched: " in (folder / "2026-01-05.md").read_text()
    assert owner.main(["pitch", "status", "2026-01-05"]) == 1
    assert owner.main(["pitch", "pick", "2026-01-05.md", "--default"]) == 1  # no default configured
    assert owner.main(["pitch", "pick", "2026-01-05.md", "2", "--note", "bread first"]) == 0
    assert owner.main(["pitch", "status", "latest"]) == 0
    assert "pick 2 (Why does bread rise?)" in capsys.readouterr().out
    assert owner.validate_pitch((folder / "2026-01-05.md").read_text(), 3) == []  # the stamps do not break the format


def test_pitch_default_after_timeout():
    m = {"pickTimeoutHours": 24, "defaultToFirst": True}
    text = owner._set_field(PITCH, "pitched", "2026-01-05 09:00")
    early = owner.pitch_state(text, m, dt.datetime(2026, 1, 5, 21, 0))
    assert not early["timed_out"] and early["hours_left"] == 12
    assert owner.pitch_state(text, m, dt.datetime(2026, 1, 6, 9, 0))["timed_out"]
    assert not owner.pitch_state(text, {**m, "defaultToFirst": False}, dt.datetime(2026, 2, 1))["timed_out"]
    assert owner.pitch_state(owner._set_field(text, "pick", "3 | 2026-01-05 10:00 | The owner | "), m, dt.datetime(2026, 2, 1))["pick"] == 3


# ------------------------------------------------------------------ approvals and the Shorts gate
def short_script(line="A zipper locks itself."):
    return {"title": "Zip", "format": "short", "scenes": [{"id": "short", "chapter": "x", "beats": [{"text": line}]}]}


def test_approve_and_shorts_gate(project, capsys):
    proj, video = project(script={"title": "Long", "scenes": [{"id": "a", "chapter": "A", "beats": ["One line."]}]})
    for name in ("one", "two"):
        (video / "shorts" / name).mkdir(parents=True)
        (video / "shorts" / name / "script.json").write_text(json.dumps(short_script()))
    assert owner.main(["gate", "shorts"]) == 1
    assert "no approval recorded" in capsys.readouterr().out
    assert owner.main(["approve", "demo", "shorts", "--by", "The owner", "--note", "both fine"]) == 0
    status = json.loads((video / "status.json").read_text())
    assert status["approvals"]["shorts"]["verdict"] == "approved" and set(status["approvals"]["shorts"]["hashes"]) == {"one", "two"}
    assert owner.main(["gate", "shorts"]) == 0
    (video / "shorts" / "two" / "script.json").write_text(json.dumps(short_script("A new first line.")))
    assert owner.main(["gate", "shorts"]) == 1  # edited after the approval
    out = capsys.readouterr().out
    assert "Short two: approved on an older narration" in out and "Short one" not in out.split("FAIL")[1]
    assert owner.main(["approve", str(video / "shorts" / "two"), "shorts"]) == 0  # one Short on its own
    assert owner.main(["gate", "shorts"]) == 0


def test_reject_blocks_and_needs_a_note(project):
    _, video = project(script={"title": "Long", "scenes": []})
    (video / "shorts" / "one").mkdir(parents=True)
    (video / "shorts" / "one" / "script.json").write_text(json.dumps(short_script()))
    with pytest.raises(SystemExit):
        owner.main(["reject", "demo", "shorts"])
    assert owner.main(["reject", "demo", "shorts", "--note", "the first frame is empty"]) == 0
    ok, why = owner.short_approved(video / "shorts" / "one", {"statusFile": "status.json"})
    assert not ok and "the first frame is empty" in why


def test_unknown_approval_kind_is_refused(project):
    project(script={"title": "Long", "scenes": []})
    with pytest.raises(SystemExit):
        owner.main(["approve", "demo", "anything"])


def test_gate_passes_without_shorts(project, capsys):
    project(script={"title": "Long", "scenes": []})
    assert owner.main(["gate", "shorts"]) == 0
    assert "PASS: no Shorts to approve" in capsys.readouterr().out


# ------------------------------------------------------------------ feedback
def test_feedback_is_append_only(tmp_path):
    f = tmp_path / "FEEDBACK.md"
    assert owner.feedback_add(f, "Faster hook.", source="review of demo", date="2026-01-05") == "F1"
    first = f.read_text()
    assert owner.feedback_add(f, "Bigger thumbnail text.") == "F2"
    assert f.read_text().startswith(first.rstrip("\n")) and "### F2, " in f.read_text()


# ------------------------------------------------------------------ preview
def preview_script():
    beat = lambda n: {"text": " ".join(["word"] * n), "visual": "v"}
    return {"title": "T", "beatGap": 0.0, "leadIn": 0.0, "scenes": [
        {"id": "open", "chapter": "A", "beats": [beat(30), beat(30), beat(30)]},  # 10 s each at 3 words a second
        {"id": "rest", "chapter": "B", "beats": [beat(30)]}]}


def test_preview_window_plan():
    p = preview.plan(preview_script(), 20, 3.0)
    assert p["beat_ids"] == ["open[0]", "open[1]"] and p["words"] == 60 and p["estimated_seconds"] == 20.0
    assert p["estimated_credits"] == p["characters"] and p["total_beats"] == 4
    assert preview.plan(preview_script(), 25, 3.0)["beat_ids"] == ["open[0]", "open[1]", "open[2]"]
    assert preview.plan(preview_script(), 0, 3.0)["beat_ids"] == ["open[0]"]  # never empty
    assert preview.plan(preview_script(), 20, 3.0, credits_per_char=0.5)["estimated_credits"] == p["characters"] // 2


def test_preview_gate_needs_the_owner_stamp_on_the_current_opening(project, capsys, monkeypatch):
    cfg = {"modules": {"preview": {"seconds": 20, "wordsPerSecond": 3.0}, "owner": True}}
    _, video = project(config=cfg, script=preview_script())
    assert preview.main(["--gate"]) == 1
    assert preview.main([str(video), "--plan-only"]) == 0
    plan = json.loads((video / "build" / "preview-plan.json").read_text())
    assert plan["beat_ids"] == ["open[0]", "open[1]"] and plan["approval"] == "preview"
    assert owner.main(["approve", "demo", "preview"]) == 0
    assert preview.main(["--gate"]) == 0
    s = preview_script()
    s["scenes"][1]["beats"][0]["text"] = "the rest of the script changed"
    (video / "script.json").write_text(json.dumps(s))
    assert preview.main(["--gate"]) == 0  # outside the window: the approval holds
    s["scenes"][0]["beats"][0]["text"] = "a new first line " + "word " * 26
    (video / "script.json").write_text(json.dumps(s))
    assert preview.main(["--gate"]) == 1
    assert "the opening changed" in capsys.readouterr().out
    monkeypatch.setenv("INKFRAME_PREVIEW", "1")
    assert preview.main(["--gate"]) == 0  # the partial preview voice call itself
    monkeypatch.delenv("INKFRAME_PREVIEW")
    monkeypatch.setenv("INKFRAME_DRY_RUN", "1")
    assert preview.main(["--gate"]) == 0


def test_preview_gate_rejection_and_shorts(project, capsys):
    _, video = project(script=preview_script())
    preview.main([str(video), "--plan-only"])
    owner.main(["reject", "demo", "preview", "--note", "too slow"])
    assert preview.main(["--gate"]) == 1 and "too slow" in capsys.readouterr().out
    _, short = project(script=short_script(), video="s")
    assert preview.main(["--gate"]) == 0


def test_narration_hash_prefix():
    s = preview_script()
    assert kitlib.narration_hash(s, beats=2) != kitlib.narration_hash(s)
    t = json.loads(json.dumps(s))
    t["scenes"][1]["beats"][0]["text"] = "different"
    assert kitlib.narration_hash(s, beats=2) == kitlib.narration_hash(t, beats=2)


def test_a_short_typed_relative_to_the_project_is_found(project, monkeypatch, tmp_path):
    proj, video = project(script={"title": "Long", "scenes": []})
    short = video / "shots-none"  # make sure the lookup is by path, not by luck
    d = video / "shorts" / "one"
    d.mkdir(parents=True)
    (d / "script.json").write_text(json.dumps(short_script()))
    monkeypatch.delenv("VIDEO_DIR")
    monkeypatch.chdir(tmp_path)  # the CLI runs tools from the engine folder, never from the project
    found, rest = kitlib.find_video(["videos/demo/shorts/one", "shorts"], proj / "videos")
    assert found == d.resolve() and rest == ["shorts"]
    assert owner.main(["approve", "videos/demo/shorts/one", "shorts"]) == 0
    assert json.loads((d / "status.json").read_text())["approvals"]["shorts"]["verdict"] == "approved"


def test_preview_makes_the_clip_through_the_cli_in_order(project, capsys):
    cfg = {"modules": {"preview": {"seconds": 20, "wordsPerSecond": 3.0}, "owner": True}}
    _, video = project(config=cfg, script=preview_script())
    calls = []

    def fake(argv, env):
        calls.append((argv[argv.index("--project") + 2:], env.get("INKFRAME_PREVIEW")))
        if argv[-2:-1] == ["render"] or "render" in argv:
            clip = video / "build" / "preview" / "video.mp4"
            clip.parent.mkdir(parents=True, exist_ok=True)
            clip.write_bytes(b"mp4")
        return 0

    assert preview.main([str(video)], run=fake) == 0
    cut = str(video / "build" / "preview")
    assert calls == [(["voice", str(video), "--beats", "open[0],open[1]"], "1"), (["sound", cut], None), (["render", cut], None)]
    assert (video / "build" / "preview.mp4").read_bytes() == b"mp4"
    assert "inkframe owner approve demo preview" in capsys.readouterr().out
    # a failing step stops the run and nothing is copied
    (video / "build" / "preview.mp4").unlink()
    calls.clear()
    assert preview.main([str(video)], run=lambda argv, env: calls.append(argv) or (3 if "sound" in argv else 0)) == 1
    assert len(calls) == 2 and not (video / "build" / "preview.mp4").exists()


def test_inbox_and_feedback_follow_the_module_settings_unless_the_config_names_them(tmp_path):
    from _ctx import Ctx
    base = {"home": str(tmp_path), "project": str(tmp_path), "paths": {"data": str(tmp_path / "ch")}, "owner": {"label": "The owner"},
            "modules": {"owner": {"enabled": True, "inbox": "notes/IN.md"}}, "profiles": {"default": {"owner": {"feedback": "fb/LOG.md"}}}}
    c = Ctx(base)
    assert owner.owner_file(c, "inbox") == tmp_path / "ch" / "notes" / "IN.md"
    assert owner.owner_file(c, "feedback") == tmp_path / "ch" / "fb" / "LOG.md"     # the profile reaches it too
    c = Ctx({**base, "owner": {"label": "The owner", "inbox": str(tmp_path / "top" / "INBOX.md")}})
    assert owner.owner_file(c, "inbox") == tmp_path / "top" / "INBOX.md"
