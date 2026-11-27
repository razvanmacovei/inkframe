"""Caption check: rebuild the burned-in caption chunks of a video and report what reads badly.

    python tools/captioncheck.py <video>          (or VIDEO_DIR, as the draw module's gate)
    python tools/captioncheck.py <video> --list   also print every chunk with its show window

The chunks come from src/captions.ts through src/captions-cli.ts, the same code the composition
draws with (no second implementation). Reads timeline.json (the words and their timings) and
script.json (the format). Reports, one WARN line each:

  orphan       a one-word chunk that is not an emphasis
  stranded     a chunk that ends on an article, preposition, conjunction, auxiliary or possessive
               while the phrase goes on
  number-unit  a number split from its unit
  brief        a chunk on screen under captions.semantic.minReadS
  wide         a chunk wider than the caption band (more lines than captions.semantic.maxLines)

Exit 0 (the gate is "warn" while the rules are calibrated), 1 only when the chunks cannot be built.
`caption_chunks(c, timeline, short)` is the helper other tools use to get the same chunks.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _ctx import ctx  # noqa: E402


def caption_chunks(c, timeline: dict, short: bool, check: bool = False) -> dict:
    """The caption chunks of `timeline` as the composition shows them (see src/captions-cli.ts)."""
    req = {"timeline": timeline, "tokens": c.tokens(), "themeDir": str(c.theme_dir), "themeDirs": [str(d) for d in c.theme_dirs()], "short": bool(short), "check": check}
    tsx = c.home / "node_modules" / ".bin" / "tsx"
    r = subprocess.run([str(tsx), str(c.home / "src" / "captions-cli.ts")], input=json.dumps(req), capture_output=True, text=True, cwd=c.home)
    if r.returncode != 0:
        raise RuntimeError(f"captions-cli failed: {r.stderr.strip()[-800:]}")
    return json.loads(r.stdout)


def main(argv: list[str]) -> int:
    args = [a for a in argv if not a.startswith("--")]
    c = ctx(args[0] if args else None)
    if c.video is None:
        print("FAIL captions: no video (give a video folder or set VIDEO_DIR)")
        return 1
    tl_file = c.video / "timeline.json"
    if not tl_file.exists():
        print(f"PASS captions: no timeline.json yet in {c.video.name} (run inkframe voice first)")
        return 0
    timeline = json.loads(tl_file.read_text())
    short = c.script().get("format") == "short"
    try:
        out = caption_chunks(c, timeline, short, check=True)
    except (RuntimeError, OSError, json.JSONDecodeError) as e:
        print(f"FAIL captions: {e}")
        return 1
    chunks, issues = out["chunks"], out["issues"]
    words = [w["w"] for sc in timeline.get("scenes", []) for b in sc.get("beats", []) for w in b.get("words", [])]
    kept = [w["w"] for ch in chunks for w in ch["words"]]
    if kept != words:
        print(f"FAIL captions: the chunks lost or reordered words ({len(kept)} of {len(words)})")
        return 1
    if "--list" in argv:
        for i, ch in enumerate(chunks):
            print(f"  {i:4d}  {ch['show'][0]:7.2f} {ch['show'][1]:7.2f}  {ch['text']}")
    for i in issues:
        t = chunks[i["chunk"]]["start"]
        print(f"WARN captions {i['kind']}: {t:.2f}s \"{i['text']}\" ({i['detail']})")
    counts = {}
    for i in issues:
        counts[i["kind"]] = counts.get(i["kind"], 0) + 1
    summary = ", ".join(f"{n} {k}" for k, n in sorted(counts.items())) or "no issue"
    print(f"PASS captions: {len(chunks)} chunks, grouping {out['grouping']}, band {out['bandWidth']:.0f} px x {out['maxLines']} line(s), {summary}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
