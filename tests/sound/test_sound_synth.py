import hashlib

import numpy as np
import pytest

import dsp
import beds
import music
import sfx

PORTED = {"sting", "whoosh", "whoosh-up", "swish", "pop", "tick", "blip", "thud", "ding"}


def digest(x):
    return hashlib.sha256(np.ascontiguousarray(x).tobytes()).hexdigest()


def test_the_ported_kinds_are_kept_and_at_least_twelve_are_new():
    assert PORTED <= set(sfx.KINDS)
    assert len(set(sfx.KINDS) - PORTED) >= 12
    for need in ("click", "tap", "slide", "rise", "fall", "boing", "sparkle", "paper", "scribble", "thump", "snap", "buzz"):
        assert need in sfx.KINDS


@pytest.mark.parametrize("kind", list(sfx.KINDS))
def test_every_kind_is_documented_sound_and_deterministic(kind):
    _, db, placement, align, text = sfx.KINDS[kind]
    assert -30 <= db <= -3 and placement in ("overlap", "pause") and align in ("onset", "peak") and text
    x = sfx.render(kind, take=1, seed=5)
    assert x.ndim == 1 and np.isfinite(x).all() and dsp.peak(x) == pytest.approx(1.0) and 0.02 < len(x) / dsp.SR < 2.0
    assert abs(x[-1]) < 1e-3                                    # ends at rest
    assert digest(x) == digest(sfx.render(kind, take=1, seed=5))  # same inputs, same samples
    assert 0 <= sfx.trigger_index(kind, x) < len(x)
    if kind != "sting":                                         # the signature mark never varies
        other = sfx.render(kind, take=2, seed=5)
        assert len(other) != len(x) or not np.array_equal(other, x)


def test_peak_aligned_kinds_trigger_inside_the_sound():
    x = sfx.render("whoosh")
    assert 0.15 < sfx.trigger_index("whoosh", x) / dsp.SR < 0.45
    assert sfx.trigger_index("pop", sfx.render("pop")) / dsp.SR < 0.01
    with pytest.raises(KeyError, match="unknown synth kind"):
        sfx.render("kazoo")


def test_five_moods_with_their_own_chords_tempo_and_texture():
    assert {"calm", "curious", "tense", "warm", "playful"} <= set(music.MOODS)
    assert len({m["bar"] for m in music.MOODS.values()}) == len(music.MOODS)
    assert len({str(m["chords"]) for m in music.MOODS.values()}) == len(music.MOODS)
    rendered = {name: music.render([{"start": 0, "end": 12, "mood": name}], 12, seed=3) for name in music.MOODS}
    for name, x in rendered.items():
        assert x.shape == (12 * dsp.SR, 2) and np.isfinite(x).all() and dsp.peak(x) <= 0.9 + 1e-9
        assert dsp.active_level_db(x) == pytest.approx(music.TARGET_RMS_DB, abs=3.0), name
    assert len({digest(x) for x in rendered.values()}) == len(rendered)


def test_music_is_deterministic_per_seed(tmp_path):
    segs = [{"start": 0, "end": 8, "mood": "curious"}, {"start": 8, "end": 16, "mood": "warm"}]
    a, b = music.render(segs, 16, seed=7), music.render(segs, 16, seed=7)
    assert digest(a) == digest(b)
    assert digest(a) != digest(music.render(segs, 16, seed=8))
    dsp.write_wav(tmp_path / "a.wav", a)
    dsp.write_wav(tmp_path / "b.wav", b)
    assert (tmp_path / "a.wav").read_bytes() == (tmp_path / "b.wav").read_bytes()  # same seed, same bytes


def test_a_mood_change_is_a_smooth_turn():
    segs = [{"start": 0, "end": 20, "mood": "calm"}, {"start": 20, "end": 40, "mood": "tense"}]
    x = music.render(segs, 40, seed=1)
    f = dsp.frame_rms_db(x, hop=0.5)
    around = f[36:45]                      # 18 s to 22.5 s
    assert around.min() > -27 and around.max() < -14   # no hole and no bump at the change
    only_calm = music.render([{"start": 0, "end": 40, "mood": "calm"}], 40, seed=1)
    assert np.allclose(x[: 15 * dsp.SR], only_calm[: 15 * dsp.SR] * (x[10 * dsp.SR, 0] / only_calm[10 * dsp.SR, 0]), atol=1e-6)


def test_music_off_stingers_and_motivated_silence():
    segs = [{"start": 0, "end": 10, "mood": "warm"}, {"start": 10, "end": 20, "mood": None}, {"start": 20, "end": 30, "mood": "warm"}]
    x = music.render(segs, 30, seed=2)
    assert dsp.peak(x[int(12 * dsp.SR):int(18 * dsp.SR)]) == 0.0
    cut = music.render(segs[:1], 10, seed=2, silences=[(4.0, 5.0, 0.3, 1.0)])
    assert dsp.peak(cut[int(4.0 * dsp.SR):int(5.0 * dsp.SR)]) < 1e-6 and dsp.peak(cut[int(7 * dsp.SR):int(8 * dsp.SR)]) > 0.01
    plain = music.render(segs[:1], 10, seed=2)
    hit = music.render(segs[:1], 10, seed=2, stingers=[{"t": 5.0, "kind": "reveal"}])
    assert np.array_equal(plain[: int(4.9 * dsp.SR)], hit[: int(4.9 * dsp.SR)])
    assert not np.array_equal(plain[int(5 * dsp.SR):int(6 * dsp.SR)], hit[int(5 * dsp.SR):int(6 * dsp.SR)])
    with pytest.raises(KeyError, match="unknown music mood"):
        music.render([{"start": 0, "end": 5, "mood": "angry"}], 5)


def test_chord_at_and_segment_merging():
    segs = [{"start": 0, "end": 10, "mood": "calm"}, {"start": 10, "end": 20, "mood": "calm"}, {"start": 20, "end": 30, "mood": None}]
    assert music.merge_segments(segs)[0] == {"start": 0, "end": 20, "mood": "calm"}
    assert music.chord_at(segs, 9.0) == ("calm", music.MOODS["calm"]["chords"][1])   # bars of 8 s
    assert music.chord_at(segs, 25.0) == (None, None)
    s = music.stinger(music.MOODS["warm"]["chords"][0], "payoff")
    assert s.ndim == 2 and dsp.peak(s) == pytest.approx(1.0) and digest(s) == digest(music.stinger(music.MOODS["warm"]["chords"][0], "payoff"))


@pytest.mark.parametrize("kind", list(beds.KINDS))
def test_beds_are_deterministic_and_fold_to_mono(kind):
    x = beds.render(kind, 6.0, seed=1)
    assert x.shape == (6 * dsp.SR, 2) and np.isfinite(x).all()
    assert digest(x) == digest(beds.render(kind, 6.0, seed=1)) and digest(x) != digest(beds.render(kind, 6.0, seed=2))
    assert dsp.active_level_db(x) == pytest.approx(-20.0, abs=0.5)
    assert dsp.mono_fold_loss_db(x) < 1.5
