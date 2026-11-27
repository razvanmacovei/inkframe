"""Mux the silent picture with the audio into the final file. No frame is rendered here.

Usage: inkframe mux <video> [--picture build/picture.mp4] [--out video.mp4] [--start seconds]
       (inkframe render runs this as its last step)

The picture is stream-copied. The audio is:
  audio/mix.wav     when the sound step produced it: used AS IS (already at the target loudness),
                    only encoded to AAC and padded or cut to the picture's length. It must match
                    the narration: sound-manifest.json "inputs.narration_sha256" is compared with
                    audio/narration.wav, and a mismatch (re-voiced since) fails: run inkframe sound;
  otherwise         a fallback mix of audio/narration.wav plus, when present, audio/music.wav (at
                    core "mix.musicGain") and audio/sfx.wav (at "mix.sfxGain"), with a static gain
                    so the integrated loudness lands on "mix.lufs" (-14 LUFS) and a limiter that
                    keeps the true peak under about -1.5 dBFS. The result is measured and printed.

--start is where the picture begins in the video's audio (a partial render, --frames=a-b).
Swapping the audio never needs a new render: run the sound step again, then `inkframe mux`.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import preflight  # noqa: E402
from _ctx import ctx  # noqa: E402


def measure(path: Path | str) -> dict:
    """Integrated loudness and true peak of a file's audio."""
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-vn",
                          "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    block = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", err)
    if not block:
        raise SystemExit("could not measure loudness:\n" + err[-800:])
    d = json.loads(block[-1])
    return {"lufs": float(d["input_i"]), "peak": float(d["input_tp"])}


def duration(path: Path | str) -> float:
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]).strip())


SILENT_LUFS = -70.0  # below this the mix is silence: there is nothing to normalize


def gain_to(target: float, measured: float) -> float:
    """The static gain in dB that moves `measured` LUFS onto `target`. A silent mix gets no gain."""
    if not math.isfinite(measured) or measured < SILENT_LUFS:
        return 0.0
    return target - measured


def fallback_filter(have_music: bool, have_sfx: bool, mix: dict, gain_db: float | None = None) -> tuple[str, int]:
    """The ffmpeg filter graph of the fallback mix (inputs: narration, then music, then sfx) and the
    number of audio inputs. With `gain_db` the mix is also brought to loudness and limited."""
    parts, labels, n = ["[1:a]aformat=channel_layouts=stereo[v]"], ["[v]"], 1
    if have_music:
        n += 1
        parts.append(f"[{n}:a]aformat=channel_layouts=stereo,volume={float(mix.get('musicGain', 0.06))}[m]")
        labels.append("[m]")
    if have_sfx:
        n += 1
        parts.append(f"[{n}:a]aformat=channel_layouts=stereo,volume={float(mix.get('sfxGain', 1.0))}[s]")
        labels.append("[s]")
    tail = "" if gain_db is None else f",volume={gain_db:.2f}dB,alimiter=limit={float(mix.get('limit', 0.82))}:attack=5:release=60:level=disabled"
    parts.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0{tail},apad[a]")
    return ";".join(parts), n


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def stale_mix(video: Path) -> str | None:
    """Why audio/mix.wav cannot be used with the current narration, or None when it can. The mix is
    current only when sound-manifest.json records the sha256 of exactly this audio/narration.wav."""
    aud = video / "audio"
    try:
        recorded = (json.loads((video / "sound-manifest.json").read_text()).get("inputs") or {}).get("narration_sha256")
    except OSError:
        return "sound-manifest.json is missing, so nothing says which narration audio/mix.wav was mixed from"
    except ValueError:
        return "sound-manifest.json is not valid JSON"
    if not recorded:
        return "sound-manifest.json records no narration_sha256 for audio/mix.wav"
    if not (aud / "narration.wav").exists():
        return "audio/narration.wav is missing (run inkframe voice)"
    if file_sha256(aud / "narration.wav") != recorded:
        return "audio/mix.wav was mixed from another narration (the video was voiced again since)"
    return None


def main(argv: list[str]) -> int:
    pos = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] not in ("--picture", "--out", "--start"))]
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d  # noqa: E731
    if len(pos) != 1:
        raise SystemExit(__doc__)
    video = Path(pos[0]).resolve()
    preflight.need_ffmpeg("inkframe mux")
    c = ctx(video)
    mix_cfg = c.setting("core", "mix") or {}
    bitrate = (c.setting("core", "render") or {}).get("audioBitrate", "192k")
    picture = Path(opt("--picture", video / "build" / "picture.mp4"))
    picture = picture if picture.is_absolute() else video / picture
    out = Path(opt("--out", video / "video.mp4"))
    out = out if out.is_absolute() else video / out
    start = float(opt("--start", 0) or 0)
    if not picture.exists():
        raise SystemExit(f"{picture} is missing: run inkframe render first (inkframe mux only redoes the audio step)")
    length = duration(picture)
    aud = video / "audio"
    encode = ["-c:v", "copy", "-c:a", "aac", "-b:a", str(bitrate), "-ar", "48000", "-t", f"{length:.3f}", "-movflags", "+faststart", str(out)]
    seek = ["-ss", f"{start:.3f}"] if start > 0 else []
    mix = aud / "mix.wav"
    if mix.exists():
        why = stale_mix(video)
        if why:
            raise SystemExit(f"mux: {why}: run inkframe sound {video.name}")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(picture), *seek, "-i", str(mix),
                        "-map", "0:v:0", "-map", "1:a:0", "-af", "apad", *encode], check=True)
        got = measure(out)
        print(f"mux: {picture.name} + audio/mix.wav (as is) -> {out}")
        print(f"final: {got['lufs']:.1f} LUFS, true peak {got['peak']:.1f} dBTP, {length:.2f}s")
        return 0
    narration = aud / "narration.wav"
    if not narration.exists():
        raise SystemExit("no audio/mix.wav and no audio/narration.wav: run inkframe voice (and the sound step) first")
    extra = [p for p in (aud / "music.wav", aud / "sfx.wav") if p.exists()]
    have_music, have_sfx = (aud / "music.wav").exists(), (aud / "sfx.wav").exists()
    inputs = [x for p in (narration, *extra) for x in (*seek, "-i", str(p))]
    target = float(mix_cfg.get("lufs", -14))
    # pass 1: measure the unnormalized mix over the picture's length
    graph, _ = fallback_filter(have_music, have_sfx, mix_cfg)
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(picture), *inputs, "-filter_complex",
                          graph + ";[a]loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json[o]", "-map", "[o]", "-t", f"{length:.3f}", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    block = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", err)
    if not block:
        raise SystemExit("could not measure the fallback mix:\n" + err[-800:])
    before = float(json.loads(block[-1])["input_i"])
    gain = gain_to(target, before)
    print(f"mux: no audio/mix.wav, falling back to narration" + (" + music" if have_music else "") + (" + sfx" if have_sfx else "")
          + f" (run the sound step for the real mix)")
    silent = not math.isfinite(before) or before < SILENT_LUFS
    print("raw mix: silent, no gain applied" if silent else f"raw mix: {before:.1f} LUFS, applying {gain:+.1f} dB")
    graph, _ = fallback_filter(have_music, have_sfx, mix_cfg, gain)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(picture), *inputs, "-filter_complex", graph,
                    "-map", "0:v:0", "-map", "[a]", *encode], check=True)
    after = measure(out)
    print(f"final: {after['lufs']:.1f} LUFS, true peak {after['peak']:.1f} dBTP, {length:.2f}s -> {out}")
    if not silent and abs(after["lufs"] - target) > 1.0:
        print("WARNING: more than 1 LU away from the target (the limiter is working hard); check the mix.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
