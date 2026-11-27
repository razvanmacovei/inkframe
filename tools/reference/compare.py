"""Compare two metrics summaries (ours against a reference). Pure: no config, no files.

The summaries are the JSON that `run.py measure` writes. Every numeric value both sides have is one
row, named by its dotted path (`cuts.cuts_per_min`, `palette.mean_sat`). A row is off when the
relative difference |ours - reference| / |reference| is over the tolerance. Text, lists (the
palette colors) and values only one side has are skipped. So are `every` and `caption_box`: they
say how a video was measured and are not properties of the video. When they differ between the
two summaries the numbers are less comparable, which parameter_notes() reports.
"""
from __future__ import annotations

PARAMETERS = ('every', 'caption_box')


def numeric_leaves(d: dict, prefix: str = '') -> dict[str, float]:
    """{dotted key: number} for every int or float in a nested dict (bools are not numbers here)."""
    out = {}
    for k, v in d.items():
        key = f'{prefix}{k}'
        if isinstance(v, dict):
            out.update(numeric_leaves(v, key + '.'))
        elif isinstance(v, (int, float)) and not isinstance(v, bool) and v == v:  # v == v: not NaN
            out[key] = v
    return out


def compare_metrics(ours: dict, ref: dict, tolerance: float) -> list[dict]:
    """Rows {key, ours, ref, ratio, ok} for every numeric metric both summaries have, in our order.

    ratio = ours / ref (None when the reference is 0). ok when the relative difference is at most
    `tolerance`; against a reference of 0 only an exact 0 is ok."""
    a, b = numeric_leaves(ours), numeric_leaves(ref)
    rows = []
    for key, x in a.items():
        if key in PARAMETERS or key not in b:
            continue
        y = b[key]
        if y == 0:
            ratio, ok = None, x == 0
        else:
            ratio, ok = x / y, abs(x - y) / abs(y) <= tolerance
        rows.append({'key': key, 'ours': x, 'ref': y, 'ratio': ratio, 'ok': bool(ok)})
    return rows


def parameter_notes(ours: dict, ref: dict) -> list[str]:
    """One note per measurement parameter that both summaries record with different values."""
    return [f'{k} differs (ours {ours[k]}, reference {ref[k]}): the two were not measured the same way'
            for k in PARAMETERS if k in ours and k in ref and ours[k] != ref[k]]


def table(rows: list[dict]) -> str:
    """The rows as an aligned text table."""
    width = max([len(r['key']) for r in rows] + [len('metric')])
    lines = [f"{'metric':{width}s} {'ours':>10s} {'reference':>10s} {'ratio':>7s}"]
    for r in rows:
        ratio = '      -' if r['ratio'] is None else f"{r['ratio']:7.2f}"
        lines.append(f"{r['key']:{width}s} {r['ours']:10.4g} {r['ref']:10.4g} {ratio}  {'ok' if r['ok'] else 'off'}")
    return '\n'.join(lines)
