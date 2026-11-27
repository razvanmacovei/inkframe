"""The opening preview: a short first look for the owner before the full production spend.

Usage (or through the CLI: inkframe preview <video>):
  python tools/preview.py <video> [--seconds N] [--plan-only]
      plan the preview: which beats fall inside the first N seconds (setting preview.seconds,
      default 20), their word and character counts and the estimated voice credits. Writes
      <video>/build/preview-plan.json (setting preview.plan). Then makes the clip, through the
      engine's own commands (the kit calls the core, never the reverse):
        1. inkframe voice <video> --beats <beat_ids>   with INKFRAME_PREVIEW=1, so this gate lets the
           partial call through (the script's other voice gates still run). The beats are voiced
           into <video>/build/preview/, a cut of the video that shares its voice cache: the full
           voice later pays nothing for them, and the video's own timeline is untouched;
        2. inkframe sound <video>/build/preview        the sound step on that range;
        3. inkframe render <video>/build/preview       the picture and the mix;
      and copies the result to <video>/build/preview.mp4. The assistant shows it to the owner and
      records the answer: inkframe owner approve <video> preview. --plan-only stops after the plan.
  python tools/preview.py --gate
      the gate `preview.approved`, a before gate on the `voice` stage (video from VIDEO_DIR): the
      rest of the script is not voiced until the owner approved the preview of the CURRENT opening.
      Passes for a Short, in a dry run, and for the partial preview voice call itself
      (INKFRAME_PREVIEW set by the caller).

The plan carries a hash of the title and the narration of the preview beats. `owner approve` stores
that hash in the approval stamp, so editing the opening after the approval voids it, while edits to
the rest of the script do not.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kitlib  # noqa: E402
import pacing  # noqa: E402
from _ctx import ctx  # noqa: E402


def words_per_second(c) -> float:
    """preview.wordsPerSecond, else the script module's rate, else 3.1."""
    return float(c.setting("preview", "wordsPerSecond") or c.setting("script", "wordsPerSecond") or 3.1)


def plan(script: dict, seconds: float, wps: float, card: dict | None = None, credits_per_char: float = 1.0, timing: dict | None = None) -> dict:
    """The beats whose estimated start falls inside the window (always at least the first beat).
    `timing` is pacing.timing(script, core settings): the pauses the voice step will use."""
    bt = kitlib.beat_times(script, wps, card, timing)
    inside = [x for x in bt if x[3] < seconds] or bt[:1]
    beats = [{"id": f"{sid}[{i}]", "scene": sid, "index": i, "start": round(t0, 2), "text": b.get("text", ""),
              "visual": b.get("visual", "")} for sid, i, b, t0 in inside]
    chars = sum(len(b["text"]) for b in beats)
    last = inside[-1] if inside else None
    end = (last[3] + kitlib.n_words(last[2].get("text", "")) / wps) if last else 0.0
    return {"seconds": seconds, "words_per_second": round(wps, 3), "beats": beats, "beat_ids": [b["id"] for b in beats],
            "words": sum(kitlib.n_words(b["text"]) for b in beats), "characters": chars,
            "estimated_credits": int(round(chars * credits_per_char)), "estimated_seconds": round(end, 1),
            "total_beats": len(bt), "hash": kitlib.narration_hash(script, beats=len(beats))}


def plan_for(video: Path, seconds: float | None = None) -> dict | None:
    c = ctx(video)
    script = kitlib.load_json(video / "script.json")
    if not isinstance(script, dict) or not script.get("scenes"):
        return None
    m = c.module("preview")
    p = plan(script, float(seconds or m.get("seconds") or 20), words_per_second(c), kitlib.card_rules(c.theme_dirs(), c.home),
             float(m.get("creditsPerCharacter") or 1.0), pacing.timing(script, c.module("core")))
    return {"video": video.name, "approval": m.get("approval") or "preview", **p}


def gate(video: Path) -> int:
    c = ctx(video)
    m = c.module("preview")
    what = m.get("approval") or "preview"
    script = kitlib.load_json(video / "script.json", {}) or {}
    if kitlib.is_short(script):
        return kitlib.emit([], [], "a Short has no separate preview")
    if kitlib.dry_run():
        return kitlib.emit([], [], "dry run: nothing is spent, the preview approval is not required")
    if os.environ.get("INKFRAME_PREVIEW", "") not in ("", "0"):
        return kitlib.emit([], [], "this is the preview voice call itself")
    p = plan_for(video)
    if p is None:
        return kitlib.emit([f"{video.name}/script.json is missing, unreadable or has no scenes"], [])
    stamp = kitlib.approval(video, what, c.setting("owner", "statusFile", "status.json"))
    name, label = video.name, c.owner_label
    if not stamp:
        return kitlib.emit([f"no '{what}' approval yet: plan the opening preview (inkframe preview {name}), show it to "
                            f"{label.lower()}, then record the answer (inkframe owner approve {name} {what})"], [])
    if stamp.get("verdict") == "rejected":
        return kitlib.emit([f"{label} rejected the preview on {stamp.get('date')}: {stamp.get('note') or 'no note'}. "
                            "Fix the opening and show it again"], [])
    if stamp.get("plan_hash") != p["hash"]:
        return kitlib.emit([f"the opening changed after the '{what}' approval (approved {stamp.get('plan_hash') or 'without a plan'}, "
                            f"now {p['hash']}): run inkframe preview {name} and show it again"], [])
    return kitlib.emit([], [], f"preview approved by {stamp.get('by')} on {stamp.get('date')}")


def _run(argv: list[str], env: dict) -> int:
    return subprocess.run(argv, env=env).returncode


def make(c, video: Path, p: dict, run=_run) -> int:
    """Voice, mix and render the preview beats through the CLI. Returns the exit code."""
    cli = [str(Path(c.home) / "bin" / "inkframe"), "--project", str(c.project)]
    cut = video / "build" / "preview"
    env = {k: v for k, v in os.environ.items() if k not in ("VIDEO_DIR", "INKFRAME_DRY_RUN")}
    steps = [
        ("voice", [*cli, "voice", str(video), "--beats", ",".join(p["beat_ids"])], {**env, "INKFRAME_PREVIEW": "1"}),
        ("sound", [*cli, "sound", str(cut)], env),
        ("render", [*cli, "render", str(cut)], env),
    ]
    for name, argv, e in steps:
        print(f"preview: {name} ...", flush=True)
        code = run(argv, e)
        if code != 0:
            print(f"FAIL: preview {name} step failed (exit {code}); nothing was approved or shown")
            return 1
    clip = cut / "video.mp4"
    if not clip.exists():
        print(f"FAIL: the render left no {clip}")
        return 1
    out = video / "build" / "preview.mp4"
    shutil.copyfile(clip, out)
    print(f"preview ready: {out}")
    print(f"next: show it to {c.owner_label.lower()}, then record the answer: inkframe owner approve {video.name} {p['approval']}"
          f"  (or: inkframe owner reject {video.name} {p['approval']} --note \"why\")."
          f" Until then the full voice stays blocked.")
    return 0


def main(argv: list[str] | None = None, run=_run) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    c = ctx()
    video, rest = kitlib.find_video([a for a in argv if a != "--gate"], c.path("videos"))
    if "--gate" in argv:
        if video is None:
            print("FAIL: no video given (VIDEO_DIR)")
            return 1
        return gate(video)
    if video is None:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    seconds = kitlib.opt(rest, "--seconds")
    p = plan_for(video, float(seconds) if seconds else None)
    if p is None:
        print(f"FAIL: {video.name}/script.json is missing, unreadable or has no scenes")
        return 1
    out = video / (ctx(video).setting("preview", "plan") or "build/preview-plan.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(p, indent=2, ensure_ascii=False) + "\n")
    print(f"{video.name}: preview of the first {p['seconds']:g} s = {len(p['beats'])} of {p['total_beats']} beats "
          f"({', '.join(p['beat_ids'])}), {p['words']} words, about {p['estimated_seconds']} s, "
          f"about {p['estimated_credits']} voice credits")
    print(f"wrote {out}")
    if "--plan-only" in rest or kitlib.dry_run():
        print(f"after the owner has seen it: inkframe owner approve {video.name} {p['approval']}")
        return 0
    return make(c, video, p, run)


if __name__ == "__main__":
    sys.exit(main())
