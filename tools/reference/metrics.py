"""Combine the measurement JSONs of one video into one metrics file, split by shot type.

Usage:
  python tools/reference/metrics.py --labels shots.csv --out metrics.json
      [--density d.json] [--palette p.json] [--lineweight l.json] [--cuts c.json]
      [--loudness I,LRA,TP] [--note TEXT]
  inkframe reference metrics ...

--labels is a CSV with at least the columns `t` (seconds, the sample times of the `--every` run) and
`type` (W wide, M medium, C close-up, I insert, K card, T map/top-down, X black/end). Optional
columns `chars` (a number or `crowd`) and `tiled_floor` (Y/N) are tallied too. The per-frame JSONs
(density, palette without --no-frames, lineweight) must come from a `--every` run whose sample times
match the CSV. Writes the tools' summaries, the per-type median / p25 / p75 of every per-frame value,
the shot-type mix and the character / floor shares. Prints the per-type table. Deterministic.

Example: python tools/reference/metrics.py --labels references/shots.csv
  --density references/density.json --palette references/palette.json
  --lineweight references/lineweight.json --cuts references/cuts.json
  --loudness=-15.0,3.4,-1.4 --out references/shot-metrics.json
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

TYPES = 'WMCIKTX'
KEYS = {'density': ('regions', 'edge_density', 'colors'),
        'palette': ('mean_sat', 'mean_val', 'accent_share', 'luma_std', 'vignette', 'grain'),
        'lineweight': ('median_px',)}


def frame_time(label: str) -> float | None:
    m = re.search(r'@([0-9.]+)s$', label)
    return float(m.group(1)) if m else None


def stats(v: list[float]) -> dict:
    a = np.asarray(v, float)
    return {'n': int(a.size), 'median': round(float(np.median(a)), 4), 'p25': round(float(np.percentile(a, 25)), 4),
            'p75': round(float(np.percentile(a, 75)), 4)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--labels', required=True)
    ap.add_argument('--out', required=True)
    for k in ('density', 'palette', 'lineweight', 'cuts'):
        ap.add_argument(f'--{k}')
    ap.add_argument('--loudness', help='integrated LUFS, LRA, true peak, e.g. -15.0,3.4,-1.4')
    ap.add_argument('--note', default='')
    a = ap.parse_args(argv)

    with open(a.labels, newline='') as fh:
        rows = list(csv.DictReader(fh))
    if not rows:
        raise SystemExit(f'{a.labels}: no labelled samples')
    label_at = {round(float(r['t']), 1): r for r in rows}
    n = len(rows)
    out: dict = {'note': a.note, 'labels': a.labels, 'samples': n}
    mix = Counter(r['type'] for r in rows)
    out['shot_mix'] = {t: {'n': mix[t], 'share': round(mix[t] / n, 4)} for t in TYPES if mix[t]}
    if 'chars' in rows[0]:
        with_c = [r for r in rows if r['chars'] not in ('0', '')]
        scenes = [r for r in rows if r['type'] not in 'KX']
        out['characters'] = {'share_all': round(len(with_c) / n, 4),
                             'share_non_card': round(sum(r['chars'] not in ('0', '') for r in scenes) / max(len(scenes), 1), 4),
                             'counts': dict(Counter(r['chars'] for r in with_c))}
    if 'tiled_floor' in rows[0]:
        wide = [r for r in rows if r['type'] == 'W']
        out['tiled_floor'] = {'share_all': round(sum(r['tiled_floor'] == 'Y' for r in rows) / n, 4),
                              'share_wide': round(sum(r['tiled_floor'] == 'Y' for r in wide) / max(len(wide), 1), 4)}

    print(f'metrics: {n} labelled samples  mix ' + ' '.join(f"{t} {v['share'] * 100:.0f}%" for t, v in out['shot_mix'].items()))
    for tool, keys in KEYS.items():
        path = getattr(a, tool)
        if not path:
            continue
        d = json.loads(Path(path).read_text())
        frames = d.get('frames')
        if not frames:
            raise SystemExit(f'{path}: no per-frame values (run without --no-frames)')
        block = {'params': d.get('params'), 'summary': d.get('summary') or {k: d[k] for k in ('pooled', 'per_frame_median') if k in d},
                 'by_type': {}}
        for key in keys:
            groups: dict[str, list[float]] = {}
            for f in frames:
                t = frame_time(f['frame'])
                r = label_at.get(round(t, 1)) if t is not None else None
                if r is None or key not in f:
                    continue
                groups.setdefault(r['type'], []).append(f[key])
            block['by_type'][key] = {t: stats(groups[t]) for t in TYPES if t in groups}
            scene = [v for t in 'WMCIT' for v in groups.get(t, [])]
            if scene:
                block['by_type'][key]['scenes_no_cards'] = stats(scene)
            print(f'  {tool}.{key:13s} ' + '  '.join(f"{t} {s['median']:g}" for t, s in block['by_type'][key].items()))
        out[tool] = block
    if a.cuts:
        c = json.loads(Path(a.cuts).read_text())
        out['cuts'] = {k: v for k, v in c.items() if k not in ('tool', 'cut_times_s', 'cut_scores')}
    if a.loudness:
        i, lra, tp = (float(x) for x in a.loudness.split(','))
        out['loudness'] = {'integrated_lufs': i, 'lra_lu': lra, 'true_peak_dbfs': tp,
                           'command': 'ffmpeg -nostats -i VIDEO -vn -af ebur128=peak=true -f null -'}
    Path(a.out).write_text(json.dumps(out, indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
