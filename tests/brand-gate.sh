#!/bin/bash
# Inkframe is brand-free: no channel, owner or mascot name of any project that uses it.
# The terms are stored only as sha256 hashes (tests/brand-terms.txt); tests/brand_gate.py does the
# work. Extra files given as arguments are checked too (untracked files are not scanned otherwise).
cd "$(dirname "$0")/.." || exit 2
py=.venv/bin/python
[ -x "$py" ] || py=python3
exec "$py" tests/brand_gate.py "$@"
