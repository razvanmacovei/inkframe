"""inkframe motion <what> <video>: the motion module's commands.

  fields     validate lead, action, holds and hook on the beats of script.json   (fields.py)
  lint       static motion lints on the shot source                             (lint.py)
  check      render each declared layer alone: principal motion, simultaneity, relay (principal.py)
  opening    the opening and hook beats change inside the focal region          (opening.py)
  levels     write speech-levels.json from audio/narration.wav                  (levels.py)
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from motion import fields, levels, lint, opening, principal  # noqa: E402

CMDS = {"fields": fields.main, "lint": lint.main, "check": principal.main, "opening": opening.main, "levels": levels.main}


def main(argv: list[str]) -> int:
    if not argv or argv[0] not in CMDS:
        raise SystemExit(__doc__)
    return CMDS[argv[0]](argv[1:])


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
