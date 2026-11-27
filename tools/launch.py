"""Headless launcher for an agent run: the assistant's way to start the engine.

Usage (or through the CLI: inkframe run ...):
  python tools/launch.py <kind> [--video v] [--topic slug] [--pitch file] [--set key=value ...]
                                [--name run-name] [--effort e] [--dry]
      start a run of a known kind from its prompt template (list them: python tools/launch.py kinds).
      A project template <data>/ops/prompts/<kind>.md wins over the engine's kit/ops/prompts/<kind>.md.
      {video}, {topic}, {pitch} and every --set key are filled in; the filled prompt is kept as
      <runs>/<name>-prompt.md
  python tools/launch.py <name> <prompt-file> [effort] [--dry]
      start a run from your own prompt file
  python tools/launch.py kinds          the run kinds and what each needs
  python tools/launch.py status         running and finished runs of this project

A run survives a closed terminal (it is detached) and, where the system has `caffeinate`, keeps
the machine awake (setting keepAwake). In <project>/<runsDir> it writes <name>.lock while it runs
(created atomically, holding the supervisor's pid), <name>.log (the agent's output) and <name>.exit
at the end. A second run with the same name is refused while the lock's process is alive; a lock
whose process is gone is stale and taken over. --dry (or DRY=1) prints the command and starts
nothing: it never writes over a running run's files and never touches a lock.

Settings of the `ops` module: `agent` (the agent CLI, default claude), `model` (empty = the CLI's
default), `effort`, `permissionMode` (default = the CLI's own mode with its prompts; `bypass` = no
permission prompts at all, a deliberate choice of the owner because fetched third-party text could
then try to steer the agent; any other value is passed as --permission-mode), `allowedTools`,
`extraArgs`, `outputFormat`, `runsDir`, `keepAwake`, `keepEnv`, `agentEnv`, `pinModel`.
`agentEnv` ({name: value}) adds variables to the agent's environment. `pinModel` (default false) with a
`model` set keeps the whole run on that one model: the model aliases, the background model and every
subagent resolve to it and the advisor tool is off (PIN_VARS; read by the claude agent CLI).

Bypassing permissions is refused for the run kinds that read fetched or untrusted data
(the setting `untrustedKinds`, default UNTRUSTED_KINDS) and for a run from your own prompt file. The agent runs with a reduced environment: every variable ending in _API_KEY
and every voice provider key variable is removed, except the names in `keepEnv` (by default
ANTHROPIC_API_KEY, which the agent CLI may use to sign in).
"""
from __future__ import annotations

import datetime as dt
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
from _ctx import ctx  # noqa: E402

NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")
VALUE_OPTS = ("--video", "--topic", "--pitch", "--set", "--name", "--effort")
# Run kinds whose agent reads fetched or untrusted data (web pages, feeds, comments, analytics):
# never with permissions bypassed. The ops setting "untrustedKinds" replaces this list; a run from
# your own prompt file counts as untrusted too, since nothing says what it reads.
UNTRUSTED_KINDS = frozenset({"topic", "scan", "analytics", "ritual", "publish-check", "report"})
BYPASS_FLAGS = ("--dangerously-skip-permissions", "--allow-dangerously-skip-permissions")
PID = re.compile(r"\bpid (\d+)\b")
# With ops.pinModel (and ops.model set) every one of these is set to the model, so no part of a run
# (aliases, background tasks, subagents, teammates) switches to another model; the advisor tool,
# which consults a second model, is turned off. Variable names of the claude agent CLI.
PIN_VARS = ("ANTHROPIC_MODEL", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL",
            "ANTHROPIC_DEFAULT_HAIKU_MODEL", "ANTHROPIC_DEFAULT_FABLE_MODEL", "ANTHROPIC_SMALL_FAST_MODEL",
            "CLAUDE_CODE_SUBAGENT_MODEL")
PIN_FLAGS = {"CLAUDE_CODE_SUBAGENT_MODEL_FORCE": "1", "CLAUDE_CODE_DISABLE_ADVISOR_TOOL": "1"}


# An untrusted-data run (strict) fails closed: only these permission modes, only these extra options.
STRICT_MODES = ("default", "acceptEdits", "plan")
STRICT_EXTRA = ("--max-turns", "--add-dir", "--append-system-prompt", "--fallback-model", "--disallowedTools")


def build_command(m: dict, prompt: str, effort: str | None = None, strict: bool = False) -> list[str]:
    """The agent command line for a prompt, from the ops settings. The prompt comes last, after
    `--`, so prompt text starting with a dash is never read as an option and a variadic option
    (such as --allowedTools) never swallows it. `strict` (an untrusted-data run) always names the
    permission mode, so a defaultMode in the project's agent settings files cannot loosen it."""
    cmd = [m.get("agent") or "claude", "-p"]
    if m.get("model"):
        cmd += ["--model", str(m["model"])]
    eff = effort or m.get("effort")
    if eff:
        cmd += ["--effort", str(eff)]
    mode = (m.get("permissionMode") or "default").strip()
    if mode == "bypass":
        cmd.append("--dangerously-skip-permissions")
    elif mode != "default" or strict:
        cmd += ["--permission-mode", mode]
    if m.get("allowedTools"):
        cmd += ["--allowedTools", ",".join(m["allowedTools"])]
    if m.get("outputFormat"):
        cmd += ["--output-format", str(m["outputFormat"])]
        if m["outputFormat"] == "stream-json":
            cmd.append("--verbose")
    return cmd + [str(a) for a in (m.get("extraArgs") or [])] + ["--", prompt]


def bypasses_permissions(cmd: list[str]) -> bool:
    """Does this agent command line turn the permission prompts off (from any setting)?"""
    opts = cmd[:cmd.index("--")] if "--" in cmd else cmd
    for i, a in enumerate(opts):
        if a in BYPASS_FLAGS or a == "--permission-mode=bypassPermissions":
            return True
        if a == "--permission-mode" and i + 1 < len(opts) and opts[i + 1] == "bypassPermissions":
            return True
    return False


def child_env(c, m: dict, base: dict | None = None) -> dict:
    """The agent's environment: `base` (default os.environ) without any *_API_KEY variable and
    without the voice provider key variables. The names in the `keepEnv` setting stay: by default
    ANTHROPIC_API_KEY, because the agent CLI (claude) may sign in with it instead of a stored login.
    Then the `agentEnv` variables, then (with `pinModel` and a `model`) the model pins."""
    env = dict(os.environ if base is None else base)
    keep = set(m.get("keepEnv") or [])
    providers = (c.voice().get("providers") or {}).values()
    drop = {p.get("env") for p in providers if isinstance(p, dict) and p.get("env")}
    out = {k: v for k, v in env.items() if k in keep or not (k.endswith("_API_KEY") or k in drop)}
    out.update({str(k): str(v) for k, v in (m.get("agentEnv") or {}).items()})
    if m.get("pinModel") and m.get("model"):
        out.update({k: str(m["model"]) for k in PIN_VARS})
        out.update(PIN_FLAGS)
    return out


def keep_awake_prefix(m: dict) -> list[str]:
    return ["caffeinate", "-dimsu"] if m.get("keepAwake") and shutil.which("caffeinate") else []


def template_dirs(c) -> list[Path]:
    return [c.data("ops", "prompts"), c.home / "kit" / "ops" / "prompts"]


def kinds(c) -> dict[str, Path]:
    """{kind: template path}; a project template shadows the engine's."""
    out = {}
    for d in reversed(template_dirs(c)):
        for f in sorted(d.glob("*.md")) if d.is_dir() else []:
            out[f.stem] = f
    return out


def template_meta(text: str) -> tuple[dict, str]:
    """(front matter, body) of a prompt template: `needs` lists the placeholders it requires."""
    fm, body = kitlib.front_matter(text)
    fm["needs"] = [x.strip() for x in fm.get("needs", "").split(",") if x.strip()]
    return fm, body


def fill(body: str, values: dict) -> tuple[str, list[str]]:
    """(filled prompt, placeholders left empty)."""
    missing = []

    def sub(m):
        k = m.group(1)
        if values.get(k):
            return str(values[k])
        missing.append(k)
        return m.group(0)
    return re.sub(r"\{([a-z_]+)\}", sub, body), sorted(set(missing))


def lock_path(runs: Path, name: str) -> Path:
    return runs / f"{name}.lock"


def pid_alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:  # it exists, owned by someone else
        return True
    return True


def live_lock(runs: Path, name: str) -> str | None:
    """The text of the lock when a run of this name is going, None when there is no lock or it is
    stale (its pid is gone). A lock without a readable pid (an older lock, or one being written
    right now) counts as live."""
    try:
        text = lock_path(runs, name).read_text().strip()
    except FileNotFoundError:
        return None
    m = PID.search(text)
    pid = int(m.group(1)) if m else 0
    if pid > 0 and not pid_alive(pid):
        return None
    return text or "being written"


def create_lock(runs: Path, name: str) -> int | None:
    """Create the lock atomically and return its fd, or None when another run holds it. A stale
    lock is removed and the creation tried once more; losing that race to another launcher refuses."""
    lock = lock_path(runs, name)
    for attempt in (1, 2):
        try:
            return os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            if attempt == 2 or live_lock(runs, name) is not None:
                return None
            lock.unlink(missing_ok=True)
    return None


def supervise(runs: Path, name: str, cmd: list[str], cwd: Path, env: dict | None = None) -> int:
    """Run the agent to its end: output to <name>.log, exit code to <name>.exit, then drop the lock."""
    code = 1
    try:
        with (runs / f"{name}.log").open("w") as log:
            code = subprocess.run(cmd, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT).returncode
    except OSError as e:
        (runs / f"{name}.log").write_text(f"could not start the agent: {e}\n")
        code = 127
    finally:
        (runs / f"{name}.exit").write_text(f"exit {code} {dt.datetime.now():%Y-%m-%d %H:%M:%S}\n")
        lock_path(runs, name).unlink(missing_ok=True)
    return code


def refuse_running(runs: Path, name: str) -> bool:
    """Print the refusal and return True when a run of this name is going."""
    held = live_lock(runs, name)
    if held is not None:
        print(f"FAIL: a run named {name} is already going ({lock_path(runs, name)}: {held}); not starting a second one")
    return held is not None


def is_untrusted(m: dict, kind: str | None) -> bool:
    """A run kind that reads fetched data, or a run from an own prompt file (kind None)."""
    untrusted = set(m["untrustedKinds"]) if isinstance(m.get("untrustedKinds"), list) else UNTRUSTED_KINDS
    return kind is None or kind in untrusted


def strict_problem(m: dict) -> str | None:
    """Why the ops settings cannot run an untrusted-data run (fail closed), or None."""
    mode = (m.get("permissionMode") or "default").strip()
    if mode not in STRICT_MODES and mode != "bypass" and mode != "bypassPermissions":
        return f"permissionMode '{mode}' is not one of {', '.join(STRICT_MODES)}"
    for a in (str(x) for x in (m.get("extraArgs") or [])):
        if a.startswith("-") and a.split("=", 1)[0] not in STRICT_EXTRA:
            return f"extraArgs option '{a}' is not one of {', '.join(STRICT_EXTRA)}"
    return None


def refuse_bypass(m: dict, kind: str | None, effort: str | None = None) -> bool:
    """Print the refusal and return True when an untrusted-data kind (or a run from an own prompt
    file, kind None) would run with permissions bypassed, or with settings that are not known safe."""
    if not is_untrusted(m, kind):
        return False
    why = strict_problem(m)
    if why:
        what = f"run kind '{kind}'" if kind else "a run from your own prompt file"
        print(f"FAIL: {what} may read fetched data, so it runs only with known settings: {why}")
        return True
    if bypasses_permissions(build_command(m, "", effort, strict=True)):
        what = f"run kind '{kind}' reads fetched data" if kind else "a run from your own prompt file may read fetched data"
        print(f"FAIL: {what}; it never runs with permissions bypassed "
              "(set ops.permissionMode to default or a prompting mode, and keep the skip flags out of extraArgs)")
        return True
    return False


def start(c, name: str, prompt_file: Path, effort: str | None, dry: bool, strict: bool = True) -> int:
    m = c.module("ops")
    if not NAME.fullmatch(name):
        print(f"FAIL: run name '{name}' must be letters, digits, dot, dash or underscore")
        return 2
    efforts = m.get("efforts") or []
    if effort and efforts and effort not in efforts:
        print(f"FAIL: effort must be one of: {', '.join(efforts)}")
        return 2
    if not prompt_file.is_file():
        print(f"FAIL: no prompt file: {prompt_file}")
        return 1
    runs = c.project / (m.get("runsDir") or ".runs")
    lock = lock_path(runs, name)
    if refuse_running(runs, name):
        return 1
    shown = keep_awake_prefix(m) + build_command(m, f"$(cat {prompt_file})", effort, strict)
    if dry:
        print("would run: " + " ".join(shown) + f" > {runs / (name + '.log')}")
        return 0
    runs.mkdir(parents=True, exist_ok=True)
    fd = create_lock(runs, name)
    if fd is None:
        if not refuse_running(runs, name):
            print(f"FAIL: another launcher took the lock {lock} first; not starting a second run")
        return 1
    try:
        (runs / f"{name}.exit").unlink(missing_ok=True)
        child = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "--supervise", str(runs), name, str(prompt_file), effort or "",
                                  "strict" if strict else ""],
                                 cwd=c.project, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 start_new_session=True)
    except BaseException:
        os.close(fd)
        lock.unlink(missing_ok=True)
        raise
    # The lock holds the supervisor's pid: it lives as long as the run, unlike this launcher.
    with os.fdopen(fd, "w") as f:
        f.write(f"pid {child.pid} start {dt.datetime.now():%Y-%m-%d %H:%M:%S} model {m.get('model') or 'default'} "
                f"effort {effort or m.get('effort') or 'default'}\n")
    print(f"started {name} (pid {child.pid}); log {runs / (name + '.log')}, lock {lock}")
    return 0


def status(c) -> int:
    runs = c.project / (c.setting("ops", "runsDir") or ".runs")
    names = sorted({p.stem for p in runs.glob("*.lock")} | {p.stem for p in runs.glob("*.exit")}) if runs.is_dir() else []
    for n in names:
        lock, done = lock_path(runs, n), runs / f"{n}.exit"
        print(f"{n:<28} " + (f"RUNNING ({lock.read_text().strip()})" if lock.exists() else done.read_text().strip()))
    if not names:
        print(f"no runs in {runs}")
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    c = ctx()
    if argv[:1] == ["--supervise"] and len(argv) >= 5:
        runs, name, prompt_file, effort = Path(argv[1]), argv[2], Path(argv[3]), argv[4] or None
        strict = argv[5:6] != [""]  # an old two-field call, or "strict": checked again here, right before the agent starts
        m = c.module("ops")
        if strict and (strict_problem(m) or bypasses_permissions(build_command(m, "", effort, strict=True))):
            (runs / f"{name}.log").write_text("refused: an untrusted-data run would start with permissions bypassed or unknown settings\n")
            (runs / f"{name}.exit").write_text(f"exit 2 {dt.datetime.now():%Y-%m-%d %H:%M:%S}\n")
            lock_path(runs, name).unlink(missing_ok=True)
            return 2
        try:
            cmd = keep_awake_prefix(m) + build_command(m, prompt_file.read_text(), effort, strict)
        except OSError as e:
            (runs / f"{name}.log").write_text(f"could not read the prompt file: {e}\n")
            (runs / f"{name}.exit").write_text(f"exit 126 {dt.datetime.now():%Y-%m-%d %H:%M:%S}\n")
            lock_path(runs, name).unlink(missing_ok=True)
            return 126
        return supervise(runs, name, cmd, c.project, child_env(c, m))
    dry = "--dry" in argv or os.environ.get("DRY", "") not in ("", "0")
    pos = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] not in VALUE_OPTS)]
    if not pos:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    known = kinds(c)
    if pos[0] == "kinds":
        for k, f in known.items():
            fm, _ = template_meta(f.read_text())
            print(f"{k:<16} {fm.get('description', '')}" + (f" (needs: {', '.join(fm['needs'])})" if fm["needs"] else "") + f"  [{f}]")
        return 0
    if pos[0] == "status":
        return status(c)
    if len(pos) >= 2:  # <name> <prompt-file> [effort]
        if refuse_bypass(c.module("ops"), None, pos[2] if len(pos) > 2 else kitlib.opt(argv, "--effort")):
            return 2
        return start(c, pos[0], kitlib.in_project(c.project, pos[1]), pos[2] if len(pos) > 2 else kitlib.opt(argv, "--effort"), dry)
    kind = pos[0]
    if kind not in known:
        print(f"FAIL: '{kind}' is not a run kind ({', '.join(known) or 'none'}) and no prompt file was given")
        return 2
    if refuse_bypass(c.module("ops"), kind, kitlib.opt(argv, "--effort")):  # first: nothing else is read or written
        return 2
    fm, body = template_meta(known[kind].read_text())
    values = {"video": kitlib.opt(argv, "--video", ""), "topic": kitlib.opt(argv, "--topic", ""), "pitch": kitlib.opt(argv, "--pitch", ""),
              "project": c.name, "owner": c.owner_label.lower(), "date": dt.date.today().isoformat()}
    for i, a in enumerate(argv):
        if a == "--set" and i + 1 < len(argv) and "=" in argv[i + 1]:
            k, v = argv[i + 1].split("=", 1)
            values[k.strip()] = v
    prompt, missing = fill(body, values)
    need = [k for k in fm["needs"] if not values.get(k)] or missing
    if need:
        print(f"FAIL: run kind '{kind}' needs: {', '.join(need)} (--video, --topic, --pitch or --set key=value)")
        return 2
    name = kitlib.opt(argv, "--name") or "-".join(x for x in (kind, values["video"] or values["topic"]) if x)
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", name).strip("-")
    runs = c.project / (c.setting("ops", "runsDir") or ".runs")
    if refuse_running(runs, name):  # before the prompt file: a running run keeps its own
        return 1
    prompt_file = runs / f"{name}-prompt.md"
    if not dry or not prompt_file.parent.is_dir():
        runs.mkdir(parents=True, exist_ok=True)
    prompt_file.write_text(prompt)
    return start(c, name, prompt_file, kitlib.opt(argv, "--effort"), dry, is_untrusted(c.module("ops"), kind))


if __name__ == "__main__":
    sys.exit(main())
