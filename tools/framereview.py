"""Full-resolution frame review and scene-logic review (gate `qa.review`).

Small contact sheets hide contact errors: on a 480 px tile a head 20 px off its pillow, or a wire that stops
short of its plug, is a few pixels. Video 010 of the first channel shipped both (2026-11-29, lesson L21).
This step makes the agent look at the frames at full size and write down, per beat, what it saw.

Usage (or through the CLI: inkframe framereview <video> ...):
  python tools/framereview.py export <video> [--file f]
      extract full-resolution frames of every beat (just after it starts, the middle, just before it ends)
      from the render to build/qa/fullres/<scene>-<beat>-{a,m,z}.png, and (re)write build/qa/review.md: one
      row per beat with its time, its narration line and its frames, every box unchecked. Rows already
      checked for the same render are kept.
  python tools/framereview.py gate [<video>]
      the gate (qa stage): FAIL when review.md is missing, was written for another render (the render's
      size and mtime are stamped in its first line), or a row is not done. A row is done when the agent
      opened its frames ([x] viewed), checked contact and physics ([x] contact: heads on pillows, bodies on
      their supports, hands on what they hold, feet on the floor, wires attached at both ends, nothing
      floating or interpenetrating, plausible scale and occlusion) and checked the drawing against the
      narration line ([x] logic). A row marked FIX must carry a note; the gate fails while any FIX is open.

Row format (one per beat; the agent edits only the boxes and the note):
  | cold[0] | 0.40-3.69 | A door slams ... | cold-0-{a,m,z}.png | [x] viewed | [x] contact | [x] logic | ok |
"""
from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _ctx import ctx  # noqa: E402

HEAD = "<!-- framereview render="
ROW = re.compile(r"^\| (?P<beat>[\w-]+\[\d+\]) \|(?P<rest>.*)\|\s*$")


def render_stamp(mp4: Path) -> str:
    st = mp4.stat()
    return f"{st.st_size}:{int(st.st_mtime)}"


def beats(tl: dict) -> list[tuple[str, int, float, float, str]]:
    out = []
    for sc in tl["scenes"]:
        bs = sc["beats"]
        for i, b in enumerate(bs):
            end = bs[i + 1]["start"] if i + 1 < len(bs) else sc.get("end", b["start"] + b.get("dur", 1.0))
            out.append((sc["id"], i, float(b["start"]), float(end), b.get("text", "")))
    return out


def row_done(rest: str) -> tuple[bool, bool]:
    """(done, open_fix) for the cells after the beat."""
    cells = [c.strip() for c in rest.split("|")]
    boxes = [c for c in cells if c.startswith("[")]
    note = cells[-1] if cells else ""
    done = len(boxes) >= 3 and all(c.lower().startswith("[x]") for c in boxes)
    fix = note.upper().startswith("FIX")
    return done and not fix and bool(note), fix


def export(video: Path, file: Path | None) -> int:
    import json

    mp4 = file or video / "video.mp4"
    if not mp4.exists():
        print(f"FAIL framereview: no render at {mp4}")
        return 1
    tl = json.loads((video / "timeline.json").read_text())
    out = video / "build" / "qa" / "fullres"
    out.mkdir(parents=True, exist_ok=True)
    review = video / "build" / "qa" / "review.md"
    stamp = render_stamp(mp4)
    kept: dict[str, str] = {}
    if review.exists():
        lines = review.read_text().splitlines()
        if lines and lines[0].startswith(HEAD) and stamp in lines[0]:
            for ln in lines:
                m = ROW.match(ln)
                if m:
                    kept[m["beat"]] = ln
    rows = []
    for sid, i, s, e, text in beats(tl):
        times = {"a": min(e, s + 0.3), "m": (s + e) / 2, "z": max(s, e - 0.3)}
        for k, t in times.items():
            png = out / f"{sid}-{i}-{k}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(mp4), "-frames:v", "1", str(png)], check=True)
        key = f"{sid}[{i}]"
        line = text.replace("|", "/").strip()
        rows.append(kept.get(key) or f"| {key} | {s:.2f}-{e:.2f} | {line[:90]} | fullres/{sid}-{i}-{{a,m,z}}.png | [ ] viewed | [ ] contact | [ ] logic |  |")
    head = [
        f"{HEAD}{stamp} -->",
        "# Full-resolution frame review",
        "",
        "Open every frame at full size (1920x1080 or 1080x1920), never only the contact sheets. Per beat tick:",
        "viewed (all three frames opened), contact (heads on pillows, bodies on mattresses and seats, hands on held",
        "items, feet on the floor, objects on a support, wires attached at both ends, nothing floating or",
        "interpenetrating, plausible scale and occlusion) and logic (the drawing shows what the narration line says).",
        "Note `ok`, or `FIX: <what>` and fix it (self-fixing loop: docs/contact.md), then re-export.",
        "",
        "| beat | time | narration | frames | viewed | contact | logic | note |",
        "|---|---|---|---|---|---|---|---|",
    ]
    review.write_text("\n".join(head + rows) + "\n")
    print(f"framereview: {len(rows)} beats, {3 * len(rows)} full-resolution frames in {out}; review sheet {review}")
    return 0


def gate(video: Path, file: Path | None) -> int:
    mp4 = file or video / "video.mp4"
    review = video / "build" / "qa" / "review.md"
    if not mp4.exists():
        print("WARN qa.review: no render yet")
        return 0
    if not review.exists():
        print(f"FAIL qa.review: no full-resolution review for this render. Run: inkframe framereview export {video.name}, open every frame, tick the rows")
        return 1
    lines = review.read_text().splitlines()
    if not lines or not lines[0].startswith(HEAD) or render_stamp(mp4) not in lines[0]:
        print("FAIL qa.review: review.md was written for another render (re-export after every render and review again)")
        return 1
    todo, fixes, n = [], [], 0
    for ln in lines:
        m = ROW.match(ln)
        if not m:
            continue
        n += 1
        done, fix = row_done(m["rest"])
        if fix:
            fixes.append(m["beat"])
        elif not done:
            todo.append(m["beat"])
    if not n:
        print("FAIL qa.review: review.md has no beat rows")
        return 1
    if fixes:
        print(f"FAIL qa.review: {len(fixes)} beat(s) marked FIX: {', '.join(fixes[:12])}")
    if todo:
        print(f"FAIL qa.review: {len(todo)} of {n} beats not reviewed at full resolution: {', '.join(todo[:12])}{' ...' if len(todo) > 12 else ''}")
    if fixes or todo:
        return 1
    print(f"PASS qa.review: {n} beats reviewed at full resolution (viewed, contact, scene logic) for this render")
    return 0


def main(argv: list[str]) -> int:
    args = list(argv)
    if not args or args[0] not in ("export", "gate"):
        print(__doc__)
        return 2
    cmd = args.pop(0)
    file = None
    if "--file" in args:
        i = args.index("--file")
        file = Path(args[i + 1]).resolve()
        del args[i : i + 2]
    c = ctx()
    video = Path(args[0]).resolve() if args else (c.video or Path(os.environ.get("VIDEO_DIR", ".")).resolve())
    return export(video, file) if cmd == "export" else gate(video, file)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
