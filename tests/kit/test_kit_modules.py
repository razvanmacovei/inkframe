"""Cross-cutting checks of the kit: manifests, imports without a project, module independence,
brand-free and era-free sources, documented settings, and gates that never crash."""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

HOME = Path(__file__).resolve().parents[2]
TOOLS = HOME / "tools"
KIT = HOME / "kit"
PY = sys.executable

# Which module owns which tool file. `kitlib` and `_ctx` are shared and may be imported by all.
OWNERS = {
    "topics.py": "topic", "scan.py": "topic",
    "scriptcheck.py": "script", "review.py": "script",
    "hookbank.py": "hooks", "assets.py": "assets", "thumbcheck.py": "thumbnail",
    "publishkit.py": "publish", "meta.py": "publish",
    "shorts.py": "shorts", "schedule.py": "schedule", "analytics.py": "analytics",
    "owner.py": "owner", "preview.py": "preview", "launch.py": "ops", "launchkit.py": "launch",
}
REFERENCE = sorted(p.name for p in (TOOLS / "reference").glob("*.py"))
MODULES = ["topic", "script", "hooks", "assets", "thumbnail", "publish", "shorts", "schedule", "analytics", "owner",
           "preview", "reference", "ops", "launch"]
STAGES = ["check", "voice", "sound", "assets", "typecheck", "design", "render", "motionqa", "docs", "qa", "reviewer", "publish"]
SHARED = {"_ctx", "kitlib", "pacing", "shortform"}


def manifest(name: str) -> dict:
    return json.loads((KIT / name / "module.json").read_text())


def kit_sources() -> list[Path]:
    files = [TOOLS / f for f in OWNERS] + [TOOLS / "kitlib.py", TOOLS / "lint-rules.json"] + [TOOLS / "reference" / f for f in REFERENCE]
    for m in MODULES:
        files += sorted((KIT / m).rglob("*.md")) + [KIT / m / "module.json"]
    files += sorted((HOME / "skills").rglob("*.md"))
    return files


def clean_env(tmp: Path) -> dict:
    env = {k: v for k, v in os.environ.items() if not k.startswith("INKFRAME") and k not in ("VIDEO_DIR", "DRY")}
    env["HOME"] = str(tmp)  # nothing may be read from or written to a user folder
    return env


# ------------------------------------------------------------------ manifests
@pytest.mark.parametrize("name", MODULES)
def test_manifest_is_complete(name):
    m = manifest(name)
    assert m["name"] == name and m["description"] and isinstance(m["defaults"], dict)
    assert set(m) >= {"requires", "defaults", "commands", "gates", "skills"}
    for req in m["requires"]:
        assert req in MODULES
    for cmd in m["commands"]:
        assert cmd["name"] and cmd["help"] and "args" in cmd
        assert cmd["run"][0] in ("python", "node", "tsx") and (HOME / cmd["run"][1]).is_file(), cmd["run"]
    for g in m["gates"]:
        assert g["stage"] in STAGES and g["severity"] in ("fail", "warn") and g.get("when", "after") in ("before", "after")
        assert g["id"].startswith(name + ".") and (HOME / g["run"][1]).is_file()
        assert OWNERS.get(Path(g["run"][1]).name, name) == name  # a module's gates run its own tools
    for s in m["skills"]:
        assert (HOME / "skills" / s / "SKILL.md").is_file(), s
    assert (KIT / name / "README.md").is_file()


def test_names_are_unique_across_modules():
    cmds = [c["name"] for n in MODULES for c in manifest(n)["commands"]]
    gates = [g["id"] for n in MODULES for g in manifest(n)["gates"]]
    assert len(cmds) == len(set(cmds)) and len(gates) == len(set(gates))


def test_spend_gates_run_before_the_voice():
    voice = [g for n in MODULES for g in manifest(n)["gates"] if g["stage"] == "voice"]
    assert {g["id"] for g in voice} == {"script.voice-gate", "preview.approved"}
    assert all(g.get("when") == "before" for g in voice)


def test_every_skill_belongs_to_one_module_or_to_core():
    listed = [s for n in MODULES for s in manifest(n)["skills"]]
    assert len(listed) == len(set(listed))
    table = (HOME / "skills" / "README.md").read_text()
    core = set(re.findall(r"^\| `([a-z-]+)` \| core \|", table, re.M))
    assert core == {"create-video", "voiceover", "animate-shots", "render-video"}
    on_disk = {p.parent.name for p in (HOME / "skills").glob("*/SKILL.md")}
    assert on_disk == set(listed) | core
    for name in on_disk:
        head = (HOME / "skills" / name / "SKILL.md").read_text().split("---")[1]
        assert f"name: {name}" in head and "description:" in head


@pytest.mark.parametrize("name", MODULES)
def test_every_setting_is_documented(name):
    readme = (KIT / name / "README.md").read_text()
    missing = [k for k in manifest(name)["defaults"] if f"`{k}`" not in readme and f"`{k}." not in readme]
    assert not missing, f"kit/{name}/README.md does not document: {missing}"


# ------------------------------------------------------------------ no hidden project
@pytest.mark.parametrize("tool", sorted(OWNERS) + ["kitlib.py"] + [f"reference/{f}" for f in REFERENCE])
def test_tool_imports_with_no_project_config(tool, tmp_path):
    path = TOOLS / tool
    code = ("import importlib.util, sys\n"
            f"sys.path[:0] = [{str(TOOLS)!r}, {str(path.parent)!r}]\n"
            f"spec = importlib.util.spec_from_file_location('tool_under_test', {str(path)!r})\n"
            "mod = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(mod)\n")
    r = subprocess.run([PY, "-c", code], cwd=tmp_path, env=clean_env(tmp_path), capture_output=True, text=True)
    assert r.returncode == 0, r.stderr[-800:]
    assert list(tmp_path.iterdir()) == [], "importing a tool must not write anything"


def test_gates_never_crash_without_a_video(tmp_path):
    """A gate exits 0 or 1. Any other code is a crash for the CLI."""
    for name in MODULES:
        for g in manifest(name)["gates"]:
            cmd = [PY] + [str(HOME / g["run"][1])] + g["run"][2:]
            r = subprocess.run(cmd, cwd=HOME, env={**clean_env(tmp_path), "INKFRAME_PROJECT": str(tmp_path)}, capture_output=True, text=True)
            assert r.returncode in (0, 1), (g["id"], r.returncode, r.stderr[-400:])
            assert re.search(r"^(PASS|WARN|FAIL)", r.stdout, re.M), (g["id"], r.stdout[-200:])


def test_gates_never_crash_on_an_empty_video(tmp_path):
    video = tmp_path / "videos" / "demo"
    video.mkdir(parents=True)
    (video / "script.json").write_text(json.dumps({"title": "T", "scenes": [{"id": "a", "chapter": "A", "beats": ["One line."]}]}))
    env = {**clean_env(tmp_path), "INKFRAME_PROJECT": str(tmp_path), "VIDEO_DIR": str(video)}
    for name in MODULES:
        for g in manifest(name)["gates"]:
            r = subprocess.run([PY, str(HOME / g["run"][1])] + g["run"][2:], cwd=HOME, env=env, capture_output=True, text=True)
            assert r.returncode in (0, 1), (g["id"], r.returncode, r.stderr[-400:])


# ------------------------------------------------------------------ module independence
def imports_of(path: Path) -> set[str]:
    src = path.read_text()
    names = set(re.findall(r"^\s*import\s+([A-Za-z_][\w]*)", src, re.M)) | set(re.findall(r"^\s*from\s+([A-Za-z_][\w]*)\s+import", src, re.M))
    return names


def test_no_tool_imports_another_modules_tool():
    tool_modules = {f[:-3]: mod for f, mod in OWNERS.items()}
    core_tools = {p.stem for p in TOOLS.glob("*.py")} - set(tool_modules) - SHARED
    for f, mod in OWNERS.items():
        for name in imports_of(TOOLS / f):
            assert name not in tool_modules or name == f[:-3], f"{f} ({mod}) imports {name}.py ({tool_modules.get(name)})"
            assert name not in core_tools, f"{f} imports the core tool {name}.py"
    siblings = {f[:-3] for f in REFERENCE}
    for f in REFERENCE:
        for name in imports_of(TOOLS / "reference" / f):
            assert name not in tool_modules and name not in core_tools, f"reference/{f} imports {name}.py"
            assert name in siblings or name in SHARED or name not in {p.stem for p in TOOLS.glob("*.py")}
    assert not (imports_of(TOOLS / "kitlib.py") & (set(tool_modules) | core_tools | {"_ctx"}))  # kitlib stays pure


# ------------------------------------------------------------------ brand-free, era-free
def test_kit_sources_are_brand_free_and_era_free():
    em = chr(8212)
    sys.path.insert(0, str(HOME / "tests"))
    import brand_gate  # the hashed term lists: no forbidden term is ever written out here
    words, exact, sub = brand_gate.load(HOME / "tests" / "brand-terms.txt")
    kwords, _, _ = brand_gate.load(HOME / "tests" / "kit-terms.txt")
    era = re.compile("upgrade_" + "rules|tight_" + "format|enforce_" + "from|system_" + "rules|FROM_" + "VIDEO|from 00" + r"\d|\[0-9\]\[0-9\]")
    for f in kit_sources():
        text = f.read_text()
        assert em not in text, f"{f}: em dash"
        hits = brand_gate.scan_text(text, words, exact, sub)
        # the kit-only terms; the Python package tool ("pip install", "pip freeze") is not a hit
        hits += brand_gate.scan_text(re.sub(r"\bpip (install|freeze)\b", "", text, flags=re.I), kwords, set(), {})
        assert not hits, f"{f}: {hits[:3]}"
        if f.suffix == ".py":
            assert not era.search(text), f"{f}: {era.search(text).group(0)}"
