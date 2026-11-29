"""The brand-free check: no channel, owner or mascot name of any project that uses Inkframe.

Usage: python3 tests/brand_gate.py [--only] [extra files ...]   (--only: the given files, not the tracked ones)

The forbidden terms are never stored in the repo: tests/brand-terms.txt holds only the sha256 of
each term, lowercased (BRAND_TERMS_FILE overrides the file, for tests). Every tracked text file
(plus any file given on the command line) is cut into tokens, and each candidate is hashed and
looked up:

  word <hash>        a word or a run of up to 3 words, lowercased and joined by one space. Words are
                     split on anything that is not a letter or a digit and on camelCase boundaries,
                     so "Foo Bar", "foo-bar", "foo_bar" and "FooBar" are all the 2-word run "foo bar";
                     a whole token (camelCase kept together, "foobar") is a candidate too.
  exact <hash>       a camelCase part with its case kept ("Foo" in "LiveFoo"): for a term whose
                     lowercase form is an ordinary word used elsewhere.
  sub <len> <hash>   any <len>-letter stretch inside a lowercased token ("foo" in "myfoohome").

Exit 0 on no match, 1 on a match (each hit as file:line and the matching text), 2 on a usage error.
"""
from __future__ import annotations

import hashlib
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TERMS = Path(os.environ.get("BRAND_TERMS_FILE") or ROOT / "tests" / "brand-terms.txt")
# LICENSE names the copyright holder, as the MIT license requires; it is the one file allowed to.
SKIP = {"package-lock.json", "tests/brand-terms.txt", "tests/kit-terms.txt", "LICENSE"}
MAX_N = 3

_split = re.compile(r"[^A-Za-z0-9]+")
_camel = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+")


def h(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def load(path: Path) -> tuple[set[str], set[str], dict[int, set[str]]]:
    words, exact, sub = set(), set(), {}
    for n, line in enumerate(path.read_text().splitlines(), 1):
        f = line.split()
        if not f or f[0].startswith("#"):
            continue
        if f[0] == "word" and len(f) == 2:
            words.add(f[1])
        elif f[0] == "exact" and len(f) == 2:
            exact.add(f[1])
        elif f[0] == "sub" and len(f) == 3 and f[1].isdigit():
            sub.setdefault(int(f[1]), set()).add(f[2])
        else:
            raise SystemExit(f"{path}:{n}: want 'word <sha256>', 'exact <sha256>' or 'sub <len> <sha256>'")
    return words, exact, sub


def scan_text(text: str, words: set[str], exact: set[str], sub: dict[int, set[str]]) -> list[tuple[int, str]]:
    """(line, matching text) for every hit in `text`."""
    hits = []
    seq: list[tuple[int, str]] = []  # (line, lowercased camel part), across the whole file
    for ln, line in enumerate(text.splitlines(), 1):
        for tok in _split.split(line):
            if not tok:
                continue
            low = tok.lower()
            if h(low) in words:
                hits.append((ln, tok))
            for k, want in sub.items():
                if any(h(low[i:i + k]) in want for i in range(len(low) - k + 1)):
                    hits.append((ln, tok))
            for part in _camel.findall(tok) or [tok]:
                if h(part) in exact:
                    hits.append((ln, tok))
                seq.append((ln, part.lower()))
    for i in range(len(seq)):
        for n in range(1, MAX_N + 1):
            run = seq[i:i + n]
            if len(run) < n:
                break
            if h(" ".join(p for _, p in run)) in words:
                hits.append((run[0][0], " ".join(p for _, p in run)))
    return sorted(set(hits))


def tracked() -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    return [p for p in out.decode().split("\0") if p and p not in SKIP]


def read_text(f: Path) -> str | None:
    try:
        data = f.read_bytes()
    except OSError:
        return None
    if b"\0" in data[:8192]:
        return None  # binary
    return data.decode("utf-8", errors="replace")


def main(argv: list[str]) -> int:
    if not TERMS.exists():
        print(f"brand gate: {TERMS} is missing", file=sys.stderr)
        return 2
    words, exact, sub = load(TERMS)
    only = "--only" in argv
    extra = [a for a in argv if a != "--only"]
    files = ([] if only else [(p, ROOT / p) for p in tracked()]) + [(a, Path(a).resolve()) for a in extra]
    hits = []
    for name, f in files:
        text = read_text(f)
        if text is None:
            continue
        hits += [f"{name}:{ln}: {what}" for ln, what in scan_text(text, words, exact, sub)]
    if hits:
        print("\n".join(hits[:60]))
        print(f"brand gate: FAIL ({len(hits)} hits)")
        return 1
    print("brand gate: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
