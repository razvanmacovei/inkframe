"""The brand gate matches hashed terms only (tests/brand_gate.py). Dummy terms, never real ones."""
import hashlib
import subprocess
import sys
from pathlib import Path

HOME = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(HOME / "tests"))
import brand_gate  # noqa: E402

h = lambda s: hashlib.sha256(s.encode()).hexdigest()  # noqa: E731
WORDS = {h("zorblax"), h("velvet quokka"), h("velvetquokka")}
EXACT = {h("Mib")}
SUB = {7: {h("zorblax")}}


def hits(text):
    return [w for _, w in brand_gate.scan_text(text, WORDS, EXACT, SUB)]


def test_words_runs_and_case():
    assert hits("a Zorblax here") and hits("ZORBLAX")
    for form in ("Velvet Quokka", "velvet-quokka", "velvet_quokka", "VelvetQuokka", "velvet\nquokka"):
        assert hits(form), form
    assert not hits("velvet is soft, a quokka smiles")


def test_substring_and_exact_case():
    assert hits("/Users/zorblaxmac/x")
    assert hits("LiveMib") and hits("Mib waves")
    assert not hits("mib is lowercase") and not hits("Mibble")


def test_the_cli_fails_on_a_planted_file_and_passes_without(tmp_path):
    terms = tmp_path / "terms.txt"
    terms.write_text(f"# dummy\nword {h('zorblax')}\n")
    env = {"BRAND_TERMS_FILE": str(terms), "PATH": "/usr/bin:/bin"}
    clean = tmp_path / "clean.txt"
    clean.write_text("nothing to see\n")
    bad = tmp_path / "bad.txt"
    bad.write_text("line one\nthe zorblax rig\n")
    run = lambda *a: subprocess.run([sys.executable, str(HOME / "tests" / "brand_gate.py"), "--only", *a], env=env, capture_output=True, text=True)  # noqa: E731
    assert run(str(clean)).returncode == 0
    r = run(str(bad))
    assert r.returncode == 1 and f"{bad}:2: zorblax" in r.stdout


def test_the_repo_lists_no_term_in_plain_text():
    for f in ("brand-terms.txt", "kit-terms.txt"):
        for line in (HOME / "tests" / f).read_text().splitlines():
            if line and not line.startswith("#"):
                assert len(line.split()[-1]) == 64, line
