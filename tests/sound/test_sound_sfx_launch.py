"""The synth kinds added from the cue set of explainer-video (MIT, see NOTICE.md): only the cues the
synth lacked, each deterministic, bounded and resolvable as a bare cue name."""
import hashlib

import numpy as np
import pytest

import dsp
import library
import mix
import sfx
import soundscript as ss

NEW = {"marker": 0.28, "keystroke": 0.055, "riser": 0.85, "sub-drop": 0.58, "radar-ping": 0.52, "glitch": 0.14, "shutter": 0.12}
# upstream cue -> the kind that already did its job (not added twice)
COVERED = {"paper_flip": "paper", "whoosh": "whoosh", "pop": "pop", "click": "click", "chime": "ding",
           "data_tick": "tick", "stamp": "thud"}


def wav_bytes(x, path):
    dsp.write_wav(path, x * dsp.lin(-6))
    return path.read_bytes()


def test_only_the_missing_cues_were_added():
    assert set(NEW) <= set(sfx.KINDS)
    assert set(COVERED.values()) <= set(sfx.KINDS)
    renamed = {cue for cue, kind in COVERED.items() if cue != kind}
    assert not renamed & set(sfx.KINDS)  # no duplicate under the upstream name


@pytest.mark.parametrize("kind", sorted(NEW))
def test_a_new_kind_renders_deterministically_at_its_length(kind, tmp_path):
    x = sfx.render(kind, take=0, seed=3)
    assert x.ndim == 1 and np.isfinite(x).all()
    assert len(x) / dsp.SR == pytest.approx(NEW[kind], rel=0.16)
    assert dsp.peak(x) == pytest.approx(1.0) and dsp.peak(x * dsp.lin(-6)) < 1.0   # under 0 dBFS as written
    assert float(np.sqrt(np.mean(x ** 2))) > 0.02                               # not silent
    assert hashlib.sha256(x.tobytes()).digest() == hashlib.sha256(sfx.render(kind, take=0, seed=3).tobytes()).digest()
    assert wav_bytes(x, tmp_path / "a.wav") == wav_bytes(sfx.render(kind, take=0, seed=3), tmp_path / "b.wav")           # byte-identical files
    assert not np.array_equal(x, sfx.render(kind, take=0, seed=4)) or len(x) != len(sfx.render(kind, take=0, seed=4))


@pytest.mark.parametrize("kind", sorted(NEW))
def test_a_new_kind_is_a_bare_cue_name_and_resolves_to_synth(kind):
    lock, profiles = library.load_lock(), library.load_profiles()
    assert ss.classify_cue(kind, lock, profiles) == ("synth", kind)
    assert ss.classify_cue(f"synth:{kind}", lock, profiles) == ("synth", kind)
    r = mix.Resolver(lock, profiles, {"music": "synth", "sfx": "synth"}, dict(ss.DEFAULTS), seed=1)
    got = r._synth_cue(kind, {})
    assert got["source"] == "synth" and got["db"] == sfx.KINDS[kind][1] and got["align"] == sfx.KINDS[kind][3]


def test_the_riser_peaks_late_and_the_boom_hits_at_once():
    x = sfx.render("riser")
    assert sfx.trigger_index("riser", x) / len(x) > 0.6
    assert sfx.trigger_index("sub-drop", sfx.render("sub-drop")) / dsp.SR < 0.01
