"""Render checks on declared layers (gates motion.principal, motion.simultaneity, motion.relay; stage qa).

Each layer that declares motion (`motion={{id, role, reason}}` or a <Lead>) is rendered alone (isolate
mode: everything else hidden, boil, blink, idle loops, parallax and cameras frozen) over its scene, every
`sampleEveryFrames` frames, at `isolateScale` (tools/motion/isolate.mjs). Then:

  principal     a sample step of a layer is motion when at least `paintMinPixels` pixels change by more
                than `paintDelta` in a channel (theirs: 8 pixels, 12 levels). A run of motion is split into
                moves where its step falls under `moveFloor` of its peak; only moves of at most
                `decisiveMaxS` earn credit (a sentence-long ease earns nothing). Layers whose role is not
                actor, prop or information, and layers whose painted box spans `wideShare` of the frame
                width, earn nothing. Rolling `windowS` windows stepped `stepS` (theirs: 2.25 s, 0.25 s):
                a stretch of more than `gapMaxS` (default 5 s) with no credited motion inside a scene
                fails, unless a declared hold (script beat `holds`) covers it. A standing mascot
                (role actor with no credited / declared action) does not fill or fail the gap;
                the check applies when a prop or information layer, or an acting mascot, is present.
  simultaneity  per beat, more than `simultaneityMax` layers starting a motion on the same sample with the
                same duration (within one sample) fails (ours: 2).
  relay         for each beat with a `lead`: the lead layer paints within `leadInMaxS` of its beat; at the
                next takeover the outgoing lead drops below `relayDropShare` of its ink within
                `relayExitMaxS` (exit or demote); no lead paints longer than `leadMaxS` without a hold.

Writes build/motion/report.json and build/motion/report.txt.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

try:
    from motion.common import Report, beats_of, ctx, declared_layers, fr, load_json, scene_seq_start, settings, shot_sources
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from motion.common import Report, beats_of, ctx, declared_layers, fr, load_json, scene_seq_start, settings, shot_sources

CREDITED = ("actor", "prop", "information")


# ------------------------------------------------------------------ pure analysis
def flatten(rgba: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(rgb over white as int16, alpha 0..1) of an RGBA frame."""
    a = rgba[..., 3:4].astype(np.float64) / 255
    rgb = rgba[..., :3].astype(np.float64) * a + 255 * (1 - a)
    return rgb.round().astype(np.int16), a[..., 0]


def changed_pixels(a: np.ndarray, b: np.ndarray, delta: int) -> int:
    """Pixels whose largest channel difference is over `delta` (a, b: rgb int arrays)."""
    return int((np.abs(a - b).max(axis=-1) > delta).sum())


def painted_width_share(alpha: np.ndarray, thr: float = 0.05) -> float:
    cols = np.where(alpha.max(axis=0) > thr)[0]
    return 0.0 if not len(cols) else (cols[-1] - cols[0] + 1) / alpha.shape[1]


def step_counts(frames: list[np.ndarray], delta: int) -> list[int]:
    """counts[i]: pixels changed from frames[i - 1] to frames[i] (counts[0] is 0)."""
    return [0] + [changed_pixels(frames[i - 1], frames[i], delta) for i in range(1, len(frames))]


def motion_steps(frames: list[np.ndarray], delta: int, min_px: int) -> list[bool]:
    """moving[i]: frames[i] differs from frames[i - 1] (moving[0] is False)."""
    return [c >= min_px for c in step_counts(frames, delta)]


def decisive_moves(counts: list[int], times: list[float], min_px: int, max_s: float, floor: float,
                   layer_share: float = 0.05, quiet: int = 2) -> list[tuple[float, float, bool]]:
    """Split a layer's motion into moves and say which ones are decisive.

    A step is active when it changes at least `min_px` pixels and at least `floor` of the largest step
    around it (its run) and `layer_share` of the layer's largest step: quieter steps are settles,
    follow-through and holds, not travel. A move is a stretch of active steps; `quiet` or more
    inactive steps in a row end it (a single dip does not). A move is decisive when it lasts at most
    `max_s`: a sentence-long ease is one long move and earns nothing; a pop, a drop, a gesture or a
    jump is short. Returns (start, duration, decisive) per move."""
    n = len(counts)
    top = max(counts) if counts else 0
    active = [False] * n
    i = 1
    while i < n:
        if counts[i] < min_px:
            i += 1
            continue
        j = i
        while j + 1 < n and counts[j + 1] >= min_px:
            j += 1
        peak = max(counts[i:j + 1])
        for k in range(i, j + 1):
            active[k] = counts[k] >= floor * peak and counts[k] >= layer_share * top
        i = j + 1
    out = []
    k = 1
    while k < n:
        if not active[k]:
            k += 1
            continue
        m = k
        gap = 0
        q = k + 1
        while q < n:
            if active[q]:
                m, gap = q, 0
            else:
                gap += 1
                if gap >= quiet:
                    break
            q += 1
        a = times[k - 1]
        d = times[m] - a
        out.append((a, d, d <= max_s + 1e-9))
        k = m + 1
    return out


def segments(moving: list[bool], times: list[float]) -> list[tuple[float, float]]:
    """(start, duration) of each run of motion; a run starts at the sample before its first moving step."""
    segs, i = [], 0
    while i < len(moving):
        if moving[i]:
            j = i
            while j + 1 < len(moving) and moving[j + 1]:
                j += 1
            a = times[i - 1] if i > 0 else times[i]
            segs.append((a, times[j] - a))
            i = j + 1
        else:
            i += 1
    return segs


def credited_gaps(motion_times: list[float], span: tuple[float, float], holds: list[tuple[float, float]], window: float, step: float) -> list[tuple[float, float]]:
    """Stretches (start, length) inside `span` with no credited motion, after removing declared holds.

    Motion at a sample time t counts for the window it falls in; a stretch is measured between motion
    times (and the span edges) on the `step` grid. Holds cut stretches: only the uncovered parts count.
    """
    a, z = span
    pts = sorted(t for t in motion_times if a <= t <= z)
    edges = [a, *pts, z]
    out = []
    for p, q in zip(edges, edges[1:]):
        # remove held parts of [p, q]
        parts = [(p, q)]
        for ha, hz in holds:
            nxt = []
            for u, v in parts:
                if hz <= u or ha >= v:
                    nxt.append((u, v))
                    continue
                if ha > u:
                    nxt.append((u, ha))
                if hz < v:
                    nxt.append((hz, v))
            parts = nxt
        for u, v in parts:
            if v - u > 0:
                out.append((u, v - u))
    return out


def rolling_windows(motion_times: list[float], span: tuple[float, float], window: float, step: float) -> list[tuple[float, bool]]:
    """(window start, has credited motion) for rolling windows over the span (theirs: 2.25 s, 0.25 s)."""
    out, t = [], span[0]
    while t + window <= span[1] + 1e-9:
        out.append((t, any(t <= m < t + window for m in motion_times)))
        t += step
    return out


def simultaneous(segs_by_layer: dict[str, list[tuple[float, float]]], beat_spans: list[tuple[str, float, float]], tol: float, max_n: int,
                 dur_share: float = 0.0) -> list[tuple[str, float, float, list[str]]]:
    """(beat, start, duration, layers) for every group of more than max_n layers that start a motion on
    the same sample (within tol) with the same duration: within tol, or within `dur_share` of the
    longer one (the paint test ends a small element's spring sooner than a big one's)."""
    found = []
    for name, a, z in beat_spans:
        starts = [(s, d, lid) for lid, segs in segs_by_layer.items() for s, d in segs if a <= s < z]
        used = set()
        for s, d, lid in starts:
            if (s, d, lid) in used:
                continue
            grp = [(s2, d2, l2) for s2, d2, l2 in starts
                   if abs(s2 - s) <= tol and (abs(d2 - d) <= tol or abs(d2 - d) <= dur_share * max(d, d2))]
            layers = sorted({g[2] for g in grp})
            if len(layers) > max_n:
                found.append((name, s, d, layers))
                used.update(grp)
    return found


def _first_dominant(series: list[tuple[float, float]], share: float):
    peak = max((v for _, v in series), default=0.0)
    on = [t for t, v in series if peak > 0 and v > share * peak]
    return min(on) if on else None


def relay_issues(leads: list[dict], ink: dict[str, list[tuple[float, float]]], s: dict) -> list[str]:
    """leads: [{beat, id, start, next_start, next_id, hold}] in order; ink: id -> [(t, ink)].

    A lead is dominant while its ink is over `relayDropShare` of its peak (a demoted lead is dimmed
    under it). The takeover is the moment the next lead becomes dominant (else the next beat's start)."""
    msgs = []
    lead_in = float(s.get("leadInMaxS", 1.0))
    exit_max = float(s.get("relayExitMaxS", 0.6))
    drop = float(s.get("relayDropShare", 0.5))
    lead_max = float(s.get("leadMaxS", 5.4))
    for L in leads:
        series = ink.get(L["id"])
        if not series:
            msgs.append(f"{L['beat']}: lead '{L['id']}' is not a declared layer (motion={{id}} or <Lead id>)")
            continue
        peak = max(v for _, v in series) or 0.0
        dom = sorted(t for t, v in series if peak > 0 and v > drop * peak)
        first = dom[0] if dom else None
        if first is None or first > L["start"] + lead_in:
            msgs.append(f"{L['beat']}: lead '{L['id']}' is not on screen within {lead_in}s of its beat")
        take = None
        if L.get("next_start") is not None:
            nxt = ink.get(L.get("next_id") or "")
            take = (_first_dominant(nxt, drop) if nxt else None) or L["next_start"]
            before = [v for t, v in series if take - 0.5 <= t < take]
            after = [v for t, v in series if take + exit_max - 0.1 <= t <= take + exit_max + 0.1]
            if before and after and max(before) > 0 and min(after) > drop * max(before):
                msgs.append(f"{L['beat']}: lead '{L['id']}' keeps {min(after) / max(before):.0%} of its ink {exit_max}s after the takeover: "
                            "exit it or demote it under the next lead")
        if dom and not L.get("hold"):
            # the longest continuous dominant stretch
            all_t = sorted(t for t, _ in series)
            dt = float(np.median(np.diff(all_t))) if len(all_t) > 1 else 1.0
            best, run0 = 0.0, dom[0]
            for p_, q in zip(dom, dom[1:] + [None]):
                if q is None or q - p_ > dt * 1.5:
                    best = max(best, p_ - run0)
                    if q is not None:
                        run0 = q
            if best > lead_max:
                msgs.append(f"{L['beat']}: lead '{L['id']}' leads {best:.1f}s (over {lead_max}s) without lead.hold")
    return msgs


# ------------------------------------------------------------------ render and run
def render_layers(video: Path, layers, tl: dict, s: dict, out: Path) -> dict[str, list[int]]:
    fps = int(tl.get("fps") or 30)
    step = int(s.get("sampleEveryFrames", 2))
    idx = {sc["id"]: i for i, sc in enumerate(tl["scenes"])}
    total = fr(tl["total"], fps)
    jobs = []
    for L in layers:
        if L.scene in idx:
            i = idx[L.scene]
            a = scene_seq_start(tl, i)
            nxt = tl["scenes"][i + 1] if i + 1 < len(tl["scenes"]) else None
            z = fr(nxt["start"], fps) if nxt else fr(tl["scenes"][i]["end"], fps) + 30
        else:
            a, z = 0, total
        jobs.append({"id": L.id, "frames": list(range(a, min(z, total), step))})
    job = out / "job.json"
    out.mkdir(parents=True, exist_ok=True)
    job.write_text(json.dumps({"video": str(video), "out": str(out / "iso"), "scale": float(s.get("isolateScale", 0.5)), "step": step, "layers": jobs}))
    node = shutil.which("node") or "node"
    subprocess.run([node, str(Path(__file__).resolve().parent / "isolate.mjs"), str(job)], check=True, cwd=str(Path(__file__).resolve().parents[2]))
    return {j["id"]: j["frames"] for j in jobs}


def load_frames(d: Path, frames: list[int]):
    from PIL import Image
    out = []
    for f in frames:
        p = d / f"{f}.png"
        if p.exists():
            out.append((f, np.asarray(Image.open(p).convert("RGBA"))))
    return out



def gap_applies_and_times(layers, motion_times: dict[str, list[float]], scene_id: str) -> tuple[bool, list[float]]:
    """Whether the principal gap applies in this scene, and the motion times that fill it.

    Prop and information layers always count (the check applies if any such layer is in the scene).
    Actor layers count only when they have credited decisive motion (a declared action). If the
    scene has only a standing mascot, the gap is not applied.
    """
    times: list[float] = []
    applies = False
    for L in layers:
        if L.scene != scene_id:
            continue
        if L.role in ("prop", "information"):
            applies = True
            times.extend(motion_times.get(L.id, []))
        elif L.role == "actor" and motion_times.get(L.id):
            applies = True
            times.extend(motion_times[L.id])
    return applies, sorted(times)


def analyse(video: Path, s: dict, rerender: bool = True) -> tuple[Report, Report, Report, dict]:
    tl = load_json(video / "timeline.json")
    script = load_json(video / "script.json") or {}
    if not tl:
        raise SystemExit(f"timeline.json missing. Run: inkframe voice {video.name}")
    fps = int(tl.get("fps") or 30)
    layers = declared_layers(shot_sources(video))
    out = video / "build" / "motion"
    rp, rs, rr = Report("motion.principal"), Report("motion.simultaneity"), Report("motion.relay")
    if not layers:
        for r in (rp, rs, rr):
            r.warn("no layer declares motion: nothing to measure (motion={{id, role, reason}})")
        return rp, rs, rr, {}
    frames_of = render_layers(video, layers, tl, s, out) if rerender else {L.id: sorted(int(p.stem) for p in (out / "iso" / L.id).glob("*.png")) for L in layers}
    delta, min_px = int(s.get("paintDelta", 12)), int(s.get("paintMinPixels", 8))
    wide = float(s.get("wideShare", 0.9))
    data = {}
    motion_times: dict[str, list[float]] = {}
    segs: dict[str, list[tuple[float, float]]] = {}
    ink: dict[str, list[tuple[float, float]]] = {}
    for L in layers:
        fr_ = load_frames(out / "iso" / L.id, frames_of.get(L.id, []))
        if not fr_:
            continue
        times = [f / fps for f, _ in fr_]
        flat = [flatten(x) for _, x in fr_]
        rgb = [r for r, _ in flat]
        counts = step_counts(rgb, delta)
        mv = [c >= min_px for c in counts]
        moves = decisive_moves(counts, times, min_px, float(s.get("decisiveMaxS", 1.0)), float(s.get("moveFloor", 0.25)))
        widths = [painted_width_share(al) for _, al in flat]
        ink[L.id] = [(t, float(al.sum())) for t, (_, al) in zip(times, flat)]
        credited = L.role in CREDITED
        # credit: the samples inside decisive moves (a stretched ease earns nothing)
        in_decisive = [any(a < t <= a + d + 1e-9 for a, d, ok in moves if ok) for t in times]
        cm = [t for t, m, w, dz in zip(times, mv, widths, in_decisive) if m and dz and credited and w < wide]
        motion_times[L.id] = cm
        segs[L.id] = segments(mv, times)
        data[L.id] = {"role": L.role, "scene": L.scene, "credited": credited, "moving_samples": sum(mv), "credited_samples": len(cm),
                      "max_width_share": round(max(widths), 3),
                      "stretched_moves": [[round(a, 3), round(d, 3)] for a, d, ok in moves if not ok], "segments": [[round(a, 3), round(d, 3)] for a, d in segs[L.id]]}
        if not credited:
            rp.warn(f"layer '{L.id}' has role '{L.role}': only actor, prop and information earn credit")
        elif max(widths) >= wide:
            rp.warn(f"layer '{L.id}' spans {max(widths):.0%} of the frame width: wide layers earn no credit")
    # holds, from script beats, in absolute seconds
    holds = []
    for sid, i, b in beats_of(script):
        sc = next((x for x in tl["scenes"] if x["id"] == sid), None)
        if not sc or i >= len(sc["beats"]):
            continue
        b0 = sc["beats"][i]["start"]
        for h in b.get("holds") or []:
            if isinstance(h, dict) and isinstance(h.get("until"), (int, float)):
                holds.append((b0 + float(h.get("from", 0)), b0 + float(h["until"])))
    gap_max = float(s.get("gapMaxS", 5))
    window, step = float(s.get("windowS", 2.25)), float(s.get("stepS", 0.25))
    scenes_report = {}
    for i, sc in enumerate(tl["scenes"]):
        span = (sc["start"], sc["end"])
        applies, scene_motion = gap_applies_and_times(layers, motion_times, sc["id"])
        if not applies:
            scenes_report[sc["id"]] = {"longest_gap_s": 0.0, "gap_at": span[0], "windows": 0, "empty_windows": 0,
                                       "credited_events": 0, "gap_skipped": "standing actor"}
            rp.ok(f"scene {sc['id']}: principal gap not applied (mascot has no declared action)")
            continue
        gaps = credited_gaps(scene_motion, span, holds, window, step)
        wins = rolling_windows(scene_motion, span, window, step)
        worst = max(gaps, key=lambda g: g[1]) if gaps else (span[0], 0.0)
        empty = sum(1 for _, ok in wins if not ok)
        scenes_report[sc["id"]] = {"longest_gap_s": round(worst[1], 2), "gap_at": round(worst[0], 2), "windows": len(wins), "empty_windows": empty,
                                   "credited_events": sum(1 for t in scene_motion if span[0] <= t <= span[1])}
        if worst[1] > gap_max:
            rp.fail(f"scene {sc['id']}: {worst[1]:.1f}s with no credited motion from {worst[0]:.1f}s (max {gap_max}s): "
                    "move a prop or an information layer, or declare a hold")
        else:
            rp.ok(f"scene {sc['id']}: longest gap {worst[1]:.1f}s")
    # simultaneity
    beat_spans_ = []
    for sc in tl["scenes"]:
        for i, b in enumerate(sc["beats"]):
            end = sc["beats"][i + 1]["start"] if i + 1 < len(sc["beats"]) else sc["end"]
            beat_spans_.append((f"{sc['id']}[{i}]", b["start"], end))
    tol = float(s.get("sampleEveryFrames", 2)) / fps + 1e-6
    sim = simultaneous(segs, beat_spans_, tol, int(s.get("simultaneityMax", 2)), float(s.get("simultaneityDurShare", 0.5)))
    for name, a, d, ls in sim:
        rs.fail(f"{name}: {len(ls)} layers ({', '.join(ls)}) start at {a:.2f}s with the same {d:.2f}s duration: give each its own delay and tail")
    if not sim:
        rs.ok(f"{len(segs)} layers, no shared pulse")
    # relay
    leads = []
    flat_beats = [(sid, i, b) for sid, i, b in beats_of(script)]
    for k, (sid, i, b) in enumerate(flat_beats):
        lead = b.get("lead")
        if not isinstance(lead, dict) or "id" not in lead:
            continue
        sc = next((x for x in tl["scenes"] if x["id"] == sid), None)
        if not sc or i >= len(sc["beats"]):
            continue
        nb = flat_beats[k + 1] if k + 1 < len(flat_beats) else None
        nxt = None
        if nb and nb[0] == sid and isinstance(nb[2].get("lead"), dict):
            nxt = sc["beats"][nb[1]]["start"]
        nid = nb[2]["lead"].get("id") if nxt is not None else None
        leads.append({"beat": f"{sid}[{i}]", "id": lead["id"], "start": sc["beats"][i]["start"], "next_start": nxt, "next_id": nid, "hold": lead.get("hold")})
    for m in relay_issues(leads, ink, s):
        rr.fail(m)
    if leads and not rr.lines:
        rr.ok(f"{len(leads)} leads hand over cleanly")
    if not leads:
        rr.warn("no beat declares a lead")
    report = {"layers": data, "scenes": scenes_report, "simultaneous": [list(x[:3]) + [x[3]] for x in sim], "holds": holds}
    (out / "report.json").write_text(json.dumps(report, indent=1))
    lines = [f"{k:<16} {v}" for k, v in scenes_report.items()] + [f"{k:<16} {v}" for k, v in data.items()]
    (out / "report.txt").write_text("\n".join(lines) + "\n")
    if s.get("keepFrames") is False:
        shutil.rmtree(out / "iso", ignore_errors=True)
    return rp, rs, rr, report


def main(argv: list[str]) -> int:
    only = argv[argv.index("--only") + 1] if "--only" in argv else None
    args = [a for k, a in enumerate(argv) if not a.startswith("--") and not (k > 0 and argv[k - 1] == "--only")]
    c = ctx(args[0] if args else None)
    if not c.video:
        raise SystemExit("usage: principal.py <video> [--only principal|simultaneity|relay] [--no-render]")
    s = settings(c)
    rp, rs, rr, _ = analyse(c.video, s, rerender="--no-render" not in argv)
    reps = {"principal": rp, "simultaneity": rs, "relay": rr}
    code = 0
    for k, r in reps.items():
        if only and k != only:
            continue
        code |= r.print()
    return code


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
