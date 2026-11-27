"""Generate script.md, captions.srt and chapters.txt from the script, the timeline (real audio
timings) and the shot comments in the video's shots/. The captions are the chunks the composition
draws (src/captions-cli.ts), timed on their show windows, so the file matches the picture.

Usage: inkframe docs <video>

Shot convention it relies on: inside each `export const <id>: SceneDef = {` block, every shot is
preceded by a comment `// <beat index> <what we see>`.
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _ctx import ctx  # noqa: E402


def words_of(name: str) -> str:
    """"AlarmClock" -> "alarm clock"."""
    return re.sub(r"(?<!^)(?=[A-Z])", " ", name).lower()


def ts(t: float, srt: bool = False) -> str:
    h, m, s = int(t // 3600), int(t % 3600 // 60), t % 60
    if srt:
        return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s - int(s)) * 1000)) % 1000:03d}"
    return f"{m}:{int(s):02d}" if h == 0 else f"{h}:{m:02d}:{int(s):02d}"


def wrap(tokens: list[str], width: int = 42) -> list[str]:
    lines, cur = [], ""
    for t in tokens:
        if len(cur) + len(t) + (1 if cur else 0) > width and cur:
            lines.append(cur)
            cur = t
        else:
            cur = f"{cur} {t}" if cur else t
    if cur:
        lines.append(cur)
    return lines


def beat_cues(beat: dict, max_chars: int = 86, width: int = 44) -> list[list]:
    """The caption cues of one beat: [start, end, text], each at most 2 lines of `width` characters."""
    toks, ew = beat["text"].split(), beat["words"]
    n_t, n_e = len(toks), len(ew)
    if not toks or not ew:
        return []
    n = max(1, math.ceil(len(beat["text"]) / max_chars))
    while True:  # balanced split: n cues of roughly equal length
        target = len(beat["text"]) / n
        groups, cur, acc = [], [], 0
        for t in toks:
            if cur and acc + len(t) / 2 > target * (len(groups) + 1) and len(groups) < n - 1:
                groups.append(cur)
                cur = []
            cur.append(t)
            acc += len(t) + 1
        groups.append(cur)
        if all(len(wrap(g, width)) <= 2 for g in groups) or n >= n_t:
            break
        n += 1
    cues, idx = [], 0
    for g in groups:
        i0, i1 = idx, idx + len(g) - 1
        e0 = min(n_e - 1, round(i0 * (n_e - 1) / max(1, n_t - 1)))
        e1 = min(n_e - 1, round(i1 * (n_e - 1) / max(1, n_t - 1)))
        cues.append([ew[e0]["s"], ew[e1]["e"] + 0.15, "\n".join(wrap(g, width))])
        idx += len(g)
    return cues


def captions(timeline: dict) -> list[list]:
    cues = [c for sc in timeline["scenes"] for b in sc["beats"] for c in beat_cues(b)]
    for a, b in zip(cues, cues[1:]):  # no overlaps
        if a[1] > b[0] - 0.02:
            a[1] = b[0] - 0.02
    return cues


def engine_captions(c, timeline: dict, short: bool) -> list[list] | None:
    """The caption chunks the composition draws (src/captions-cli.ts: same code as the picture, so the
    .srt and the burned-in captions agree), as [start, end, text] on their show windows. None when the
    engine cannot be run (no node_modules): the caller falls back to captions()."""
    tsx = Path(c.home) / "node_modules" / ".bin" / "tsx"
    cli = Path(c.home) / "src" / "captions-cli.ts"
    if not (tsx.exists() and cli.exists()):
        return None
    req = {"timeline": timeline, "tokens": c.tokens(), "themeDir": str(c.theme_dir), "themeDirs": [str(d) for d in c.theme_dirs()], "short": short}
    r = subprocess.run([str(tsx), str(cli)], input=json.dumps(req), capture_output=True, text=True, cwd=str(c.home))
    if r.returncode != 0:
        print("WARN: the engine caption chunks failed, using the per-beat cues instead:\n" + (r.stderr or r.stdout)[-600:])
        return None
    cues = [[max(0.0, float(ch["show"][0])), float(ch["show"][1]), ch["text"]] for ch in json.loads(r.stdout)["chunks"]]
    for a, b in zip(cues, cues[1:]):  # no overlaps in the file
        if a[1] > b[0] - 0.02:
            a[1] = b[0] - 0.02
    return cues


def chapters(timeline: dict) -> list[str]:
    """One line per scene; the first is always 0:00."""
    return [f"{ts(0 if i == 0 else sc['start'])} {sc['chapter']}" for i, sc in enumerate(timeline["scenes"])]


def shot_visuals(video: Path, c) -> dict[str, list[str]]:
    """What each shot draws, from the shot code: the comment, the background, the drawn objects, the text."""
    index = next((p for p in (video / "shots/index.ts", video / "shots/index.tsx") if p.exists()), None)
    # scene ids that are not valid identifiers are mapped in shots/index.ts, for example `switch: sw`
    var_to_id = {v: k for k, v in re.findall(r"\b(\w+): (\w+)\b", index.read_text())} if index else {}
    props_file = c.home / "src" / "draw" / "props.tsx"
    library = set(re.findall(r"^export const ([A-Z]\w*)", props_file.read_text(), re.M)) if props_file.exists() else set()
    kit = video / "shots" / "kit.tsx"
    if kit.exists():
        library |= set(re.findall(r"^export const ([A-Z]\w*)", kit.read_text(errors="ignore"), re.M))
    mascot = {t: "the mascot" for t in c.mascot_tags()}
    out: dict[str, list[str]] = {}
    for part in sorted(p for p in (video / "shots").glob("*.tsx") if p.name != "thumbnails.tsx"):
        blocks = re.split(r"\nexport const (\w+): SceneDef = \{", part.read_text())
        for k in range(1, len(blocks), 2):
            sid, body = var_to_id.get(blocks[k], blocks[k]), blocks[k + 1]
            mbg = re.search(r"^\s*bg: '(\w+)',\n\s*shots:", body, re.M)
            scene_bg = mbg.group(1) if mbg else None
            chunks = re.split(r"\n\s*// (\d+) ([^\n]*)", body)
            descs = []
            for j in range(1, len(chunks), 3):
                note, code = chunks[j + 1].strip(), chunks[j + 2]
                mb = re.search(r"bg: '(\w+)'", code)
                bg = mb.group(1) if mb else scene_bg
                comps = []
                for comp in re.findall(r"<([A-Z]\w*)", code):
                    noun = mascot.get(comp) or ("a character" if comp == "Character" else words_of(comp) if comp in library else None)
                    if noun and noun not in comps:
                        comps.append(noun)
                big = re.findall(r'<(?:Word|Pill|PillS|Title)[^>]*?text="([^"]+)"', code)
                labels = re.findall(r'<(?:Label|Card|Tag|Note)[^>]*?text=(?:"([^"]+)"|\{\[([^\]]+)\]\})', code)
                lab = [a or b.replace("'", "").replace(", ", " / ") for a, b in labels]
                desc = (note[0].upper() + note[1:] + ".") if note else ""
                if bg:
                    desc += f" Background: {words_of(bg)}."
                if comps:
                    desc += " Drawn: " + ", ".join(comps) + "."
                if big:
                    desc += " Big text: " + ", ".join(f'"{w}"' for w in big) + "."
                if lab:
                    desc += " Labels: " + ", ".join(f'"{w}"' for w in lab) + "."
                descs.append(desc.strip().replace("|", "/"))
            out[sid] = descs
    return out


def narrator(tts: dict) -> str:
    kind = tts.get("engine") or "voice"
    extra = tts.get("model") or tts.get("rate") or (f"speed {tts['speed']}" if tts.get("speed") is not None else "")
    text = f"{tts.get('provider') or kind} (`{tts.get('voice', '')}`" + (f", {extra}" if extra else "") + ")"
    return text + (", FALLBACK voice" if tts.get("fallback") else "")


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        raise SystemExit(__doc__)
    video = Path(argv[0]).resolve()
    c = ctx(video)
    script = json.loads((video / "script.json").read_text())
    if not (video / "timeline.json").exists():
        raise SystemExit("timeline.json missing. Run: inkframe voice " + video.name)
    tl = json.loads((video / "timeline.json").read_text())
    # beats may be plain strings or {"text", "visual"}; the planned visual is the fallback
    planned = {sc["id"]: [("" if isinstance(b, str) else b.get("visual", "")) for b in sc["beats"]] for sc in script["scenes"]}
    n_beats = sum(len(sc["beats"]) for sc in script["scenes"])
    n_words = sum(len((b if isinstance(b, str) else b["text"]).split()) for sc in script["scenes"] for b in sc["beats"])
    visuals = shot_visuals(video, c)

    ch = chapters(tl)
    if script.get("format") == "short":
        ch = ["(Short: no chapters)"]
    else:
        (video / "chapters.txt").write_text("\n".join(ch) + "\n")

    total = tl["total"]
    md = [f"# {script.get('title', video.name)}", "",
          f"Project: **{c.name}**. Narrator: {narrator(tl.get('tts') or {})}. Runtime: **{ts(total)}** ({n_words} words, {n_beats} beats). "
          "Each beat is one narration line and one new visual.", ""]
    for i, sc in enumerate(tl["scenes"]):
        md += [f"## {i + 1:02d}. {sc['chapter']}  `[{ts(sc['start'])} to {ts(sc['end'])}]`", "", "| Time | Narration | Visual |", "|---|---|---|"]
        vis = visuals.get(sc["id"], [])
        plan = planned.get(sc["id"], [])
        for j, b in enumerate(sc["beats"]):
            v = vis[j] if j < len(vis) else (plan[j] if j < len(plan) else "").replace("|", "/")
            md.append(f"| {ts(b['start'])} | {b['text']} | {v} |")
        md.append("")
    (video / "script.md").write_text("\n".join(md))

    cues = engine_captions(c, tl, script.get("format") == "short")
    if cues is None:
        cues = captions(tl)
    (video / "captions.srt").write_text("\n".join(f"{k}\n{ts(s, True)} --> {ts(e, True)}\n{txt}\n" for k, (s, e, txt) in enumerate(cues, 1)))

    print("chapters:")
    print("\n".join(ch))
    print(f"total {ts(total)}  words {n_words}  cues {len(cues)}")
    missing = {sc["id"]: (len(visuals.get(sc["id"], [])), len(sc["beats"])) for sc in script["scenes"] if len(visuals.get(sc["id"], [])) != len(sc["beats"])}
    print("visual/beat mismatches:", missing or "none")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
