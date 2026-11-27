"""ops module: the headless launcher (command line from settings, run kinds, lock, supervise)."""
import sys

import launch

BASE = {"agent": "claude", "model": "", "effort": "medium", "permissionMode": "default", "outputFormat": "stream-json",
        "keepAwake": False}


def test_build_command_from_settings():
    assert launch.build_command(BASE, "do it") == ["claude", "-p", "--effort", "medium", "--output-format", "stream-json", "--verbose", "--", "do it"]
    cmd = launch.build_command({**BASE, "model": "some-model", "permissionMode": "bypass"}, "p", "high")
    assert cmd[2:7] == ["--model", "some-model", "--effort", "high", "--dangerously-skip-permissions"]
    cmd = launch.build_command({**BASE, "permissionMode": "acceptEdits", "allowedTools": ["Read", "Edit"], "outputFormat": "", "extraArgs": ["--x"]}, "p")
    assert cmd == ["claude", "-p", "--effort", "medium", "--permission-mode", "acceptEdits", "--allowedTools", "Read,Edit", "--x", "--", "p"]


def test_the_prompt_comes_last_after_a_double_dash():
    cmd = launch.build_command({**BASE, "allowedTools": ["Read"], "extraArgs": ["--x"]}, "--looks-like-a-flag")
    assert cmd[-2:] == ["--", "--looks-like-a-flag"] and cmd.count("--") == 1
    assert cmd.index("--x") < cmd.index("--") and cmd.index("--allowedTools") < cmd.index("--")


def test_fill_template():
    text, missing = launch.fill("Produce `{video}` for {owner}. Keep {this}.", {"video": "demo", "owner": "the owner"})
    assert text == "Produce `demo` for the owner. Keep {this}." and missing == ["this"]


def test_engine_run_kinds_and_project_override(project):
    proj, _ = project()
    from _ctx import ctx
    ks = launch.kinds(ctx())
    assert {"ritual", "produce", "publish-check", "report"} <= set(ks)
    assert launch.template_meta(ks["produce"].read_text())[0]["needs"] == ["video"]
    (proj / "channel" / "ops" / "prompts").mkdir(parents=True)
    (proj / "channel" / "ops" / "prompts" / "produce.md").write_text("---\ndescription: ours\nneeds: video\n---\nOur own {video}.\n")
    assert launch.kinds(ctx())["produce"].parent.parent.parent.name == "channel"


def test_dry_run_of_a_kind_prints_the_command(project, capsys):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, "model": "m1"}}})
    assert launch.main(["produce", "--dry"]) == 2  # needs a video
    assert "needs: video" in capsys.readouterr().out
    assert launch.main(["produce", "--video", "demo", "--dry"]) == 0
    out = capsys.readouterr().out
    assert out.startswith("would run: claude -p --model m1 --effort medium") and " -- $(cat " in out
    prompt = (proj / ".runs" / "produce-demo-prompt.md").read_text()
    assert "produce the video `demo`" in prompt and "{" not in prompt
    assert not (proj / ".runs" / "produce-demo.lock").exists()


def test_lock_refuses_a_second_run_and_bad_input(project, capsys):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False}}})
    p = proj / "prompt.md"
    p.write_text("hello")
    (proj / ".runs").mkdir()
    (proj / ".runs" / "weekly.lock").write_text("start earlier\n")
    assert launch.main(["weekly", str(p)]) == 1
    assert "already going" in capsys.readouterr().out
    assert launch.main(["other", str(proj / "missing.md")]) == 1
    assert launch.main(["bad name", str(p)]) == 2
    assert launch.main(["x", str(p), "extreme", "--dry"]) == 2


def test_supervise_writes_log_exit_and_drops_the_lock(tmp_path):
    (tmp_path / "job.lock").write_text("start\n")
    code = launch.supervise(tmp_path, "job", [sys.executable, "-c", "print('made it'); raise SystemExit(3)"], tmp_path)
    assert code == 3
    assert (tmp_path / "job.log").read_text().strip() == "made it"
    assert (tmp_path / "job.exit").read_text().startswith("exit 3 ")
    assert not (tmp_path / "job.lock").exists()
    assert launch.supervise(tmp_path, "gone", [str(tmp_path / "no-such-binary")], tmp_path) == 127


def test_supervisor_that_cannot_read_its_prompt_drops_the_lock(project):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False}}})
    runs = proj / ".runs"
    runs.mkdir()
    (runs / "job.lock").write_text("start\n")
    assert launch.main(["--supervise", str(runs), "job", str(proj / "gone.md"), ""]) == 126
    assert not (runs / "job.lock").exists() and (runs / "job.exit").read_text().startswith("exit 126 ")


def test_a_real_detached_run_leaves_log_and_exit_and_no_lock(project, capsys):
    import time
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, "agent": "echo", "outputFormat": "", "effort": ""}}})
    p = proj / "prompt.md"
    p.write_text("say this")
    assert launch.main(["weekly", str(p)]) == 0
    assert "started weekly" in capsys.readouterr().out
    runs = proj / ".runs"
    for _ in range(100):
        if (runs / "weekly.exit").exists() and not (runs / "weekly.lock").exists():
            break
        time.sleep(0.1)
    assert (runs / "weekly.exit").read_text().startswith("exit 0 ")
    # an own prompt file is an untrusted-data run: the permission mode is always named
    assert (runs / "weekly.log").read_text().strip() == "-p --permission-mode default -- say this"
    assert not (runs / "weekly.lock").exists()


# lock --------------------------------------------------------------------------------------------

class FakePopen:
    pid = 4242

    def __init__(self, *a, **k):
        FakePopen.calls.append(a[0])


def ops_project(project, **ops):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, **ops}}})
    p = proj / "prompt.md"
    p.write_text("hello")
    (proj / ".runs").mkdir(exist_ok=True)
    return proj, p


def fake_kill(alive):
    def kill(pid, sig):
        assert sig == 0
        if pid not in alive:
            raise ProcessLookupError(pid)
    return kill


def test_start_writes_an_exclusive_lock_with_the_supervisor_pid(project, monkeypatch, capsys):
    import os
    import stat
    proj, p = ops_project(project)
    FakePopen.calls = []
    monkeypatch.setattr(launch.subprocess, "Popen", FakePopen)
    assert launch.main(["weekly", str(p)]) == 0
    lock = proj / ".runs" / "weekly.lock"
    assert lock.read_text().startswith("pid 4242 start ")
    assert stat.S_IMODE(os.stat(lock).st_mode) == 0o600
    assert len(FakePopen.calls) == 1 and "--supervise" in FakePopen.calls[0]


def test_a_stale_lock_is_taken_over(project, monkeypatch, capsys):
    proj, p = ops_project(project)
    (proj / ".runs" / "weekly.lock").write_text("pid 999999 start earlier\n")
    FakePopen.calls = []
    monkeypatch.setattr(launch.os, "kill", fake_kill(alive=set()))
    monkeypatch.setattr(launch.subprocess, "Popen", FakePopen)
    assert launch.main(["weekly", str(p)]) == 0
    assert (proj / ".runs" / "weekly.lock").read_text().startswith("pid 4242 ")
    assert len(FakePopen.calls) == 1


def test_a_live_lock_is_refused(project, monkeypatch, capsys):
    proj, p = ops_project(project)
    lock = proj / ".runs" / "weekly.lock"
    lock.write_text("pid 777 start earlier\n")
    FakePopen.calls = []
    monkeypatch.setattr(launch.subprocess, "Popen", FakePopen)
    monkeypatch.setattr(launch.os, "kill", fake_kill(alive={777}))
    assert launch.main(["weekly", str(p)]) == 1
    assert "already going" in capsys.readouterr().out

    def owned_by_someone_else(pid, sig):
        raise PermissionError(pid)
    monkeypatch.setattr(launch.os, "kill", owned_by_someone_else)
    assert launch.main(["weekly", str(p)]) == 1
    assert lock.read_text() == "pid 777 start earlier\n" and FakePopen.calls == []


def test_losing_the_exclusive_create_race_refuses(project, monkeypatch, capsys):
    proj, p = ops_project(project)
    lock = proj / ".runs" / "weekly.lock"
    real_open = launch.os.open

    def racing_open(path, flags, mode=0o777):
        # another launcher creates the lock between our check and our exclusive create
        assert flags & launch.os.O_EXCL and flags & launch.os.O_CREAT
        if not lock.exists():
            lock.write_text("pid 888 start just now\n")
        return real_open(path, flags, mode)
    FakePopen.calls = []
    monkeypatch.setattr(launch.os, "open", racing_open)
    monkeypatch.setattr(launch.os, "kill", fake_kill(alive={888}))
    monkeypatch.setattr(launch.subprocess, "Popen", FakePopen)
    assert launch.main(["weekly", str(p)]) == 1
    assert "already going" in capsys.readouterr().out
    assert lock.read_text() == "pid 888 start just now\n" and FakePopen.calls == []


def test_a_stale_lock_retaken_by_another_launcher_refuses(tmp_path, monkeypatch):
    lock = tmp_path / "job.lock"
    lock.write_text("pid 999999 old\n")
    real_open = launch.os.open
    tries = []

    def racing_open(path, flags, mode=0o777):
        tries.append(path)
        if len(tries) == 2:  # after our unlink of the stale lock, another launcher wins
            lock.write_text("")
        return real_open(path, flags, mode)
    monkeypatch.setattr(launch.os, "open", racing_open)
    monkeypatch.setattr(launch.os, "kill", fake_kill(alive=set()))
    assert launch.create_lock(tmp_path, "job") is None and len(tries) == 2
    assert launch.live_lock(tmp_path, "job") == "being written"


def test_a_dry_run_leaves_a_running_record_untouched(project, monkeypatch, capsys):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False}}})
    runs = proj / ".runs"
    runs.mkdir()
    (runs / "produce-demo.lock").write_text("pid 555 start earlier\n")
    (runs / "produce-demo-prompt.md").write_text("the running prompt")
    (runs / "produce-demo.log").write_text("the running log")
    monkeypatch.setattr(launch.os, "kill", fake_kill(alive={555}))
    before = {f.name: f.read_text() for f in runs.iterdir()}
    assert launch.main(["produce", "--video", "demo", "--dry"]) == 1
    assert "already going" in capsys.readouterr().out
    assert launch.main(["produce", "--video", "demo"]) == 1  # a refused real run neither
    assert {f.name: f.read_text() for f in runs.iterdir()} == before


def test_a_dry_run_never_removes_a_stale_lock(project, monkeypatch, capsys):
    proj, p = ops_project(project)
    lock = proj / ".runs" / "weekly.lock"
    lock.write_text("pid 999999 old\n")
    monkeypatch.setattr(launch.os, "kill", fake_kill(alive=set()))
    assert launch.main(["weekly", str(p), "--dry"]) == 0
    assert "would run:" in capsys.readouterr().out
    assert lock.read_text() == "pid 999999 old\n"


# permissions ---------------------------------------------------------------------------------------

def untrusted_templates(proj):
    d = proj / "channel" / "ops" / "prompts"
    d.mkdir(parents=True, exist_ok=True)
    for k in ("topic", "scan", "analytics"):
        (d / f"{k}.md").write_text(f"---\ndescription: {k}\nneeds:\n---\nRead fetched data for {{project}}.\n")


def test_bypass_is_refused_for_untrusted_kinds(project, monkeypatch, capsys):
    for setting in ({"permissionMode": "bypass"}, {"permissionMode": "bypassPermissions"},
                    {"extraArgs": ["--dangerously-skip-permissions"]},
                    {"extraArgs": ["--permission-mode", "bypassPermissions"]}):
        proj, _ = project(config={"modules": {"ops": {"keepAwake": False, **setting}}})
        untrusted_templates(proj)
        FakePopen.calls = []
        monkeypatch.setattr(launch.subprocess, "Popen", FakePopen)
        (proj / "own.md").write_text("Read whatever.")
        assert launch.main(["mine", "own.md"]) == 2                      # an own prompt file: unknown reads, untrusted
        assert "own prompt file" in capsys.readouterr().out
        for kind in ("topic", "scan", "analytics", "ritual", "publish-check", "report"):
            for dry in ([], ["--dry"]):
                assert launch.main([kind, *dry]) == 2, (setting, kind, dry)
                out = capsys.readouterr().out
                assert "never runs with permissions bypassed" in out or "runs only with known settings" in out
                assert not (proj / ".runs" / f"{kind}-prompt.md").exists()
        assert FakePopen.calls == []


def test_bypass_is_allowed_for_other_kinds_and_untrusted_kinds_run_without_it(project, monkeypatch, capsys):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, "permissionMode": "bypass"}}})
    untrusted_templates(proj)
    FakePopen.calls = []
    monkeypatch.setattr(launch.subprocess, "Popen", FakePopen)
    assert launch.main(["produce", "--video", "demo"]) == 0
    assert launch.main(["produce", "--video", "demo", "--name", "p2", "--dry"]) == 0
    assert "--dangerously-skip-permissions" in capsys.readouterr().out
    proj2, _ = project(config={"modules": {"ops": {"keepAwake": False, "permissionMode": "bypass", "untrustedKinds": ["topic"]}}})
    assert launch.main(["ritual", "--dry"]) == 0                         # the setting replaces the list
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, "permissionMode": "acceptEdits"}}})
    assert launch.main(["topic"]) == 0
    assert len(FakePopen.calls) == 2


def test_bypasses_permissions_reads_the_options_only():
    assert launch.bypasses_permissions(launch.build_command({**BASE, "permissionMode": "bypass"}, "p"))
    assert launch.bypasses_permissions(launch.build_command({**BASE, "permissionMode": "bypassPermissions"}, "p"))
    assert not launch.bypasses_permissions(launch.build_command(BASE, "--dangerously-skip-permissions"))
    assert not launch.bypasses_permissions(launch.build_command({**BASE, "permissionMode": "plan"}, "p"))


# child environment ---------------------------------------------------------------------------------

def test_the_agent_gets_a_reduced_environment(project, monkeypatch):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, "agent": "fake-agent"}},
                              "voice": {"providers": {"other": {"env": "OTHER_VOICE_TOKEN"}}}})
    for k, v in {"ANTHROPIC_API_KEY": "dummy-a", "ELEVENLABS_API_KEY": "dummy-e", "YOUTUBE_API_KEY": "dummy-y",
                 "OTHER_VOICE_TOKEN": "dummy-o", "PATH_LIKE_SETTING": "kept"}.items():
        monkeypatch.setenv(k, v)
    runs = proj / ".runs"
    runs.mkdir()
    (runs / "job.lock").write_text("pid 1 start\n")
    (proj / "prompt.md").write_text("do it")
    seen = {}

    class Done:
        returncode = 0

    def fake_run(cmd, **kw):
        seen.update(cmd=cmd, env=kw["env"])
        return Done()
    monkeypatch.setattr(launch.subprocess, "run", fake_run)
    assert launch.main(["--supervise", str(runs), "job", str(proj / "prompt.md"), ""]) == 0
    env = seen["env"]
    assert not any(k.endswith("_API_KEY") and k != "ANTHROPIC_API_KEY" for k in env)
    assert "OTHER_VOICE_TOKEN" not in env and "ELEVENLABS_API_KEY" not in env
    assert env["ANTHROPIC_API_KEY"] == "dummy-a" and env["PATH_LIKE_SETTING"] == "kept"
    assert "INKFRAME_CONFIG" in env
    assert seen["cmd"][0] == "fake-agent" and seen["cmd"][-2:] == ["--", "do it"]
    assert not (runs / "job.lock").exists()


def test_keep_env_can_be_emptied(project):
    project(config={"modules": {"ops": {"keepEnv": []}}})
    from _ctx import ctx
    c = ctx()
    env = launch.child_env(c, c.module("ops"), {"ANTHROPIC_API_KEY": "x", "HOME": "/h"})
    assert env == {"HOME": "/h"}


def test_untrusted_runs_fail_closed_on_unknown_settings_and_name_their_mode(project, monkeypatch, capsys):
    for setting, ok in (({"extraArgs": ["--settings", "x.json"]}, False), ({"extraArgs": ["--mcp-config=x.json"]}, False),
                        ({"permissionMode": "dontAsk"}, False), ({"extraArgs": ["--max-turns", "40"]}, True),
                        ({"permissionMode": "plan"}, True)):
        proj, _ = project(config={"modules": {"ops": {"keepAwake": False, **setting}}})
        untrusted_templates(proj)
        assert (launch.main(["topic", "--dry"]) == 0) is ok, setting
        out = capsys.readouterr().out
        if ok:
            assert "--permission-mode" in out                      # named, so a settings file cannot loosen it
        else:
            assert "runs only with known settings" in out
    strict = launch.build_command(BASE, "p", strict=True)
    assert strict[strict.index("--permission-mode") + 1] == "default" and strict[-2:] == ["--", "p"]
    assert "--permission-mode" not in launch.build_command(BASE, "p")             # a trusted kind keeps the CLI's own mode


def test_the_supervisor_checks_again_right_before_the_agent_starts(project, monkeypatch):
    proj, _ = project(config={"modules": {"ops": {"keepAwake": False, "permissionMode": "bypass"}}})
    runs = proj / ".runs"
    runs.mkdir()
    (runs / "x-prompt.md").write_text("hi")
    (runs / "x.lock").write_text("pid 1 start\n")
    ran = []
    monkeypatch.setattr(launch, "supervise", lambda *a, **k: ran.append(a) or 0)
    assert launch.main(["--supervise", str(runs), "x", str(runs / "x-prompt.md"), "", "strict"]) == 2
    assert ran == [] and (runs / "x.exit").read_text().startswith("exit 2") and not (runs / "x.lock").exists()
    assert launch.main(["--supervise", str(runs), "x", str(runs / "x-prompt.md"), "", ""]) == 0 and len(ran) == 1


def test_pin_model_keeps_every_part_of_a_run_on_the_model(project):
    project(config={"modules": {"ops": {"model": "model-x", "pinModel": True, "agentEnv": {"EXTRA_SETTING": "1"}}}})
    from _ctx import ctx
    c = ctx()
    env = launch.child_env(c, c.module("ops"), {"HOME": "/h", "CLAUDE_CODE_SUBAGENT_MODEL": "other"})
    assert all(env[k] == "model-x" for k in launch.PIN_VARS)
    assert env["CLAUDE_CODE_SUBAGENT_MODEL_FORCE"] == "1" and env["CLAUDE_CODE_DISABLE_ADVISOR_TOOL"] == "1"
    assert env["EXTRA_SETTING"] == "1" and env["HOME"] == "/h"


def test_without_pin_model_the_environment_is_unchanged(project):
    project(config={"modules": {"ops": {"model": "model-x"}}})
    from _ctx import ctx
    c = ctx()
    env = launch.child_env(c, c.module("ops"), {"HOME": "/h"})
    assert env == {"HOME": "/h"}
