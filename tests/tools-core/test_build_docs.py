"""tools/build_docs.py: the .srt takes the caption chunks of the composition (src/captions-cli.ts)."""

import build_docs
from _ctx import ctx


def timeline():
    words = lambda text, t0: [{"w": w, "s": t0 + 0.3 * i, "e": t0 + 0.3 * i + 0.25} for i, w in enumerate(text.split())]
    beats = [("Every frame here is drawn in code.", 0.4), ("A mascot walks in and waves.", 3.0)]
    return {"fps": 30, "total": 6.0, "scenes": [{"id": "a", "chapter": "A", "start": 0.4, "end": 5.0,
            "beats": [{"text": t, "start": s, "dur": 2.4, "words": words(t, s)} for t, s in beats]}]}


def test_srt_cues_are_the_composition_chunks(project):
    _, video = project(script={"title": "t", "scenes": []})
    cues = build_docs.engine_captions(ctx(video), timeline(), False)
    assert cues, "the engine caption CLI should run here"
    text = " ".join(c[2].replace("\n", " ") for c in cues)
    assert text.split() == "Every frame here is drawn in code. A mascot walks in and waves.".split()
    assert all(a[1] <= b[0] for a, b in zip(cues, cues[1:])) and all(s < e for s, e, _ in cues)
    assert cues[0][0] <= 0.4 + 1e-6
