"""The reference module's dispatcher: measure a reference video and ours the same way, and compare.

Usage:
  inkframe reference <subcommand> ...        (or: python tools/reference/run.py <subcommand> ...)

  cuts | density | palette | lineweight | metrics | contactsheet | pair
      one measurement tool; the arguments go to it unchanged (add --help for its own usage)
  measure VIDEO.mp4 [--out FILE.json] [--every N] [--start S] [--end S]
      cuts, density, palette and line weight of one video in ONE summary JSON
      (default: next to the video, <stem>.metrics.json)
  compare OURS.json REFERENCE.json [--tolerance T]
      a table of every metric both summaries have: ours, the reference, the ratio, ok or off
  gate
      the qa gate: measures <video folder>/video.mp4 and warns for every metric that is off the
      target (setting `target`). It informs, it never fails.

An input path that does not exist as given is looked up under the project and then under the
reference folder (setting `dir`, under the data path). Outputs are written where you say.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.append(str(HERE))
from vframes import (VIDEO_EXT, caption_box, ctx, find_input, iter_inputs, reference_dir,  # noqa: E402
                     sample_every, setting)
from kitlib import emit, load_json  # noqa: E402

TOOLS = ('cuts', 'density', 'palette', 'lineweight', 'metrics', 'contactsheet', 'pair')
CUT_KEYS = ('cuts_per_min', 'mean_shot_s', 'median_shot_s', 'p95_shot_s', 'longest_shot_s')
PALETTE_KEYS = ('mean_sat', 'mean_val', 'accent_share', 'luma_std')
LINE_KEYS = ('median_px', 'mode_px')
GATE_CACHE = 'reference-metrics.json'


def tool(name: str):
    """A sibling file of this folder, loaded by path under a name of its own: `cuts`, `metrics` or
    `compare` could be anybody's module on the import path."""
    key = f'inkframe_reference_{name}'
    if key not in sys.modules:
        spec = importlib.util.spec_from_file_location(key, HERE / f'{name}.py')
        mod = importlib.util.module_from_spec(spec)
        sys.modules[key] = mod
        try:
            spec.loader.exec_module(mod)
        except BaseException:
            del sys.modules[key]
            raise
    return sys.modules[key]


# ----------------------------------------------------------------------------- measure
def measure_video(video: Path, every: float, start: float | None = None, end: float | None = None) -> dict:
    """The summary of one video. The sampled frames are decoded once and fed to all three frame tools."""
    if video.suffix.lower() not in VIDEO_EXT:
        raise SystemExit(f'measure: {video} is not a video ({", ".join(sorted(VIDEO_EXT))})')
    if not video.is_file():
        raise SystemExit(f'measure: no file {video}')
    cuts, density, palette, lineweight = (tool(n) for n in ('cuts', 'density', 'palette', 'lineweight'))
    box = caption_box()
    shots = cuts.measure(str(video), start, end, box=box)
    dens, tones, pixels, runs = [], [], [], []
    for _, rgb in iter_inputs([str(video)], every, start, end):
        dens.append(density.measure(rgb, box=box))
        tone, sample = palette.frame_measure(rgb, box)
        tones.append(tone)
        pixels.append(sample)
        runs.append(lineweight.measure(rgb, box)[1])
    if not dens:
        raise SystemExit(f'measure: no frames sampled from {video}')
    pal = palette.finish(tones, pixels, box)
    lines = lineweight.pooled(runs)  # no keys at all when the video has no outlines
    return {'video': video.name, 'every': every, 'caption_box': list(box),
            'cuts': {k: shots[k] for k in CUT_KEYS},
            'density': {k: round(s['median'], 6) for k, s in density.summary(dens).items()},
            'palette': {**{k: round(pal['summary'][k]['median'], 6) for k in PALETTE_KEYS}, 'colors': pal['palette']},
            'lineweight': {k: lines[k] for k in LINE_KEYS if k in lines}}


def write_summary(summary: dict, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(summary, indent=1) + '\n')


def cmd_measure(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog='reference measure', description='One summary JSON of a video: cuts, density, palette, line weight.')
    ap.add_argument('video')
    ap.add_argument('--out', help='the JSON to write (default: next to the video, <stem>.metrics.json)')
    ap.add_argument('--every', type=float, help='seconds between sampled frames (default: the setting)')
    ap.add_argument('--start', type=float)
    ap.add_argument('--end', type=float)
    a = ap.parse_args(argv)
    video = find_input(a.video)
    summary = measure_video(video, a.every or sample_every(), a.start, a.end)
    out = Path(a.out) if a.out else video.with_suffix('.metrics.json')
    write_summary(summary, out)
    for section in ('cuts', 'density', 'palette', 'lineweight'):
        print(f'{section:10s} ' + '  '.join(f'{k} {v:g}' for k, v in summary[section].items() if k != 'colors'))
    print(out)
    return 0


# ----------------------------------------------------------------------------- compare
def load_summary(path: Path) -> dict:
    data = load_json(path)
    if not isinstance(data, dict):
        raise SystemExit(f'{path}: missing or not a metrics JSON (write one with: reference measure VIDEO.mp4)')
    return data


def cmd_compare(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog='reference compare', description='Our metrics against the reference metrics.')
    ap.add_argument('ours')
    ap.add_argument('reference')
    ap.add_argument('--tolerance', type=float, help='largest relative difference that is ok (default: the setting)')
    a = ap.parse_args(argv)
    compare = tool('compare')
    tolerance = float(setting('tolerance')) if a.tolerance is None else a.tolerance
    ours, ref = load_summary(find_input(a.ours)), load_summary(find_input(a.reference))
    rows = compare.compare_metrics(ours, ref, tolerance)
    print(compare.table(rows))
    for note in compare.parameter_notes(ours, ref):
        print('note:', note)
    print(f"{sum(r['ok'] for r in rows)} of {len(rows)} metrics within {tolerance:.0%} of the reference")
    return 0  # a report: an off metric is information, not an error


# ----------------------------------------------------------------------------- gate
def our_metrics(video: Path, every: float) -> dict:
    """The summary of our video.mp4, from build/ when that copy is newer than the video and was
    measured with the same settings."""
    cache = video.parent / 'build' / GATE_CACHE
    if cache.is_file() and cache.stat().st_mtime > video.stat().st_mtime:
        cached = load_json(cache)
        if isinstance(cached, dict) and cached.get('every') == every and cached.get('caption_box') == list(caption_box()):
            return cached
    summary = measure_video(video, every)
    write_summary(summary, cache)
    return summary


def check_target() -> tuple[list[str], str]:
    """(warnings, pass note) of the qa gate."""
    target = setting('target')
    if not target:
        return [], 'no reference target set'
    folder = ctx().video
    video = folder / 'video.mp4' if folder else None
    if not video or not video.is_file():
        return ['no video.mp4 yet'], ''
    ref_file = Path(target).expanduser()
    if not ref_file.is_absolute():
        ref_file = reference_dir() / ref_file
    ref = load_json(ref_file)
    if not isinstance(ref, dict):
        return [f'reference target {ref_file} is missing or not a metrics JSON'], ''
    compare = tool('compare')
    tolerance = float(setting('tolerance'))
    ours = our_metrics(video, sample_every())
    rows = compare.compare_metrics(ours, ref, tolerance)
    off = [f"{r['key']} is off the reference: ours {r['ours']:g}, reference {r['ref']:g}"
           + ('' if r['ratio'] is None else f" (x{r['ratio']:.2f})") for r in rows if not r['ok']]
    note = f'{len(rows) - len(off)} of {len(rows)} metrics within {tolerance:.0%} of {ref_file.name}'
    return off, note


def cmd_gate(argv: list[str]) -> int:
    """Never fails and never raises: a gate may only exit 0 or 1, and this one informs."""
    try:
        warns, note = check_target()
    except (Exception, SystemExit) as e:  # noqa: BLE001
        warns, note = [f'reference check did not run: {type(e).__name__}: {e}'], ''
    return emit([], warns, note)


# ----------------------------------------------------------------------------- dispatch
COMMANDS = {'measure': cmd_measure, 'compare': cmd_compare, 'gate': cmd_gate}


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else list(argv)
    if not argv or argv[0] in ('-h', '--help', 'help'):
        print(__doc__.strip())
        return 0 if argv else 2
    sub, rest = argv[0], argv[1:]
    if sub in COMMANDS:
        return COMMANDS[sub](rest)
    if sub in TOOLS:
        return tool(sub).main(rest)
    print(f'reference: unknown subcommand "{sub}" (one of: {", ".join(TOOLS + tuple(COMMANDS))})', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main())
