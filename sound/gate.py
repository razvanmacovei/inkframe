"""The sound gates (declared in kit/sound/module.json). Both read the video from VIDEO_DIR,
print PASS / WARN / FAIL lines and exit 1 on any FAIL. Neither needs the network or the cache.

    python sound/gate.py script   sound stage, before the mixer: is the sound script valid
    python sound/gate.py mix      qa stage: loudness and peak of audio/mix.wav, the mono
                                  fold-down, and credits.md against sound-manifest.json
"""
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "synth"), str(HERE.parent / "tools")]
import credits  # noqa: E402
import dsp  # noqa: E402
import library  # noqa: E402
import mix as mixer  # noqa: E402
import soundscript as ss  # noqa: E402


def gate_script(video):
    """[(level, text)] for the sound script of a video."""
    out = []
    script_path = video / "script.json"
    if not script_path.exists():
        return [("FAIL", "sound.script: script.json is missing")]
    try:
        script = json.loads(script_path.read_text(encoding="utf-8"))
        plan = ss.parse(script)
    except ValueError as e:
        return [("FAIL", f"sound.script: script.json is not valid JSON: {e}")]
    except ss.ScriptError as e:
        return [("FAIL", f"sound.script: {line}") for line in e.errors]
    tl_path = video / "timeline.json"
    if tl_path.exists():
        errors, warnings = ss.check_timeline(plan, json.loads(tl_path.read_text(encoding="utf-8")))
        out += [("FAIL", f"sound.script: {e}") for e in errors] + [("WARN", f"sound.script: {w}") for w in warnings]
    cues = sum(len(b["cues"]) for s in plan["scenes"] for b in s["beats"]) + len(plan["cues"])
    cuts = sum(1 for s in plan["scenes"] for b in s["beats"] if b["cut"])
    if not any(level == "FAIL" for level, _ in out):
        out.append(("PASS", f"sound.script: {cues} cue(s), {cuts} cut(s), {sum(1 for s in plan['scenes'] if s['bed'])} bed(s), the sound script is valid"))
    return out


def gate_mix(video, cfg, measure=dsp.measure):
    """[(level, text)] for the finished mix of a video."""
    out = []
    mix_path, manifest_path, credits_path = video / "audio" / "mix.wav", video / "sound-manifest.json", video / "credits.md"
    if not mix_path.exists() or not manifest_path.exists():
        return [("FAIL", "sound.mix: audio/mix.wav or sound-manifest.json is missing (run: inkframe sound <video>)")]
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    lock = library.load_lock()
    narration = video / "audio" / "narration.wav"
    if narration.exists() and library.sha256_file(narration) != (manifest.get("inputs") or {}).get("narration_sha256"):
        out.append(("FAIL", "sound.mix: the narration changed after the mix was made (run: inkframe sound <video>)"))
    try:
        m = measure(mix_path)
    except dsp.AudioError as e:
        return out + [("FAIL", f"sound.mix: could not measure mix.wav: {e}")]
    target, tol = cfg["lufs"], cfg["lufsGateTolerance"]
    ok = abs(m["lufs"] - target) <= tol
    out.append(("PASS" if ok else "FAIL", f"sound.mix: loudness {m['lufs']:.1f} LUFS (target {target:g}, tolerance {tol:g})"))
    ok = m["true_peak"] <= cfg["truePeakMax"]
    out.append(("PASS" if ok else "FAIL", f"sound.mix: true peak {m['true_peak']:.1f} dBTP (must stay under {cfg['truePeakMax']:g})"))
    loss = (manifest.get("loudness") or {}).get("mono_loss_db")
    if loss is None:
        out.append(("WARN", "sound.mix: the manifest has no mono fold-down figure"))
    else:
        ok = loss <= cfg["monoLossMaxDb"]
        out.append(("PASS" if ok else "FAIL", f"sound.mix: mono fold-down loses {loss:.1f} dB (limit {cfg['monoLossMaxDb']:g})"))
    if not credits_path.exists():
        out.append(("FAIL", "sound.mix: credits.md is missing (run: inkframe sound <video>)"))
    else:
        problems = credits.check(manifest, credits_path.read_text(encoding="utf-8"), lock)
        need = sum(1 for a in manifest.get("assets") or [] if a.get("attribution_required"))
        out += [("FAIL", f"sound.mix: {p}") for p in problems] or [("PASS", f"sound.mix: credits.md matches the manifest ({need} asset(s) need credit)")]
    for w in manifest.get("warnings") or []:
        out.append(("WARN", f"sound.mix: {w}"))
    return out


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    which = argv[0] if argv else ""
    video = os.environ.get("VIDEO_DIR") or (argv[1] if len(argv) > 1 else None)
    if which not in ("script", "mix") or not video:
        print("FAIL sound gate: usage: gate.py script|mix with VIDEO_DIR set")
        return 1
    video = Path(video).resolve()
    if which == "script":
        lines = gate_script(video)
    else:
        from _ctx import ctx

        lines = gate_mix(video, mixer.settings_from(ctx(video).module("sound")))
    for level, text in lines:
        print(f"{level} {text}")
    return 1 if any(level == "FAIL" for level, _ in lines) else 0


if __name__ == "__main__":
    sys.exit(main())
