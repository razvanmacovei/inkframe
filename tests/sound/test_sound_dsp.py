import numpy as np
import pytest

import dsp

SR = dsp.SR


def tone(seconds, amp=0.3, freq=220.0):
    t = np.arange(int(seconds * SR)) / SR
    return amp * np.sin(2 * np.pi * freq * t)


def voice_with_pause():
    """Speech 1.0-3.0 s and 6.0-8.0 s, silence elsewhere, 10 s long."""
    v = np.zeros(10 * SR)
    for a in (1, 6):
        v[a * SR:(a + 2) * SR] = tone(2.0)
    return v


def test_db_helpers():
    assert dsp.lin(-6.0206) == pytest.approx(0.5, rel=1e-4) and dsp.to_db(0.5) == pytest.approx(-6.0206, abs=1e-3)
    assert dsp.cue_level_db(tone(1.0, 1.0)) == pytest.approx(-3.01, abs=0.05)
    click = np.zeros(SR)
    click[100:340] = 1.0  # 5 ms at full scale: a tenth of the 50 ms window
    assert dsp.cue_level_db(click) == pytest.approx(-10.0, abs=0.05)


def test_speech_level_ignores_the_silence():
    assert dsp.speech_level_db(voice_with_pause()) == pytest.approx(20 * np.log10(0.3 / np.sqrt(2)), abs=0.3)
    assert dsp.to_db(dsp.rms(voice_with_pause())) < dsp.speech_level_db(voice_with_pause()) - 3


def test_duck_gain_math():
    assert np.allclose(dsp.duck_gain_db(np.array([0.0, 0.5, 1.0]), 6.0), [0.0, -3.0, -6.0])
    assert np.allclose(dsp.lin(dsp.duck_gain_db(np.array([1.0]), 20.0)), 0.1)


def test_the_envelope_follows_the_voice():
    act = dsp.voice_activity(voice_with_pause(), SR, 0.01)
    at = lambda s: act[int(s * 100)]  # noqa: E731
    assert at(2.0) > 0.98 and at(7.0) > 0.98          # ducked while the voice speaks
    assert at(0.5) < 0.02 and at(5.5) < 0.02          # open in the lead-in and late in the long pause
    assert at(0.97) > 0.3                             # the look-ahead: already going down before the word
    assert at(3.1) > 0.9                              # the hold: no pumping right after a word
    assert at(3.5) > at(4.0) > at(4.5)                # then a gradual release
    assert np.all(np.diff(act[int(3.3 * 100):int(5.5 * 100)]) <= 1e-9)


def test_a_bed_sits_the_configured_depth_under_the_voice_and_rises_in_pauses():
    v = voice_with_pause()
    n = len(v)
    duck = dsp.lin(dsp.frames_to_samples(dsp.duck_gain_db(dsp.voice_activity(v), 6.0), n))
    speech = dsp.speech_level_db(v)
    bed = tone(10.0, 1.0, 330.0)
    bed *= dsp.lin(speech - 20.0 + 6.0 - dsp.to_db(dsp.rms(bed))) * duck
    under = dsp.to_db(dsp.rms(bed[int(1.5 * SR):int(2.5 * SR)]))
    pause = dsp.to_db(dsp.rms(bed[int(5.0 * SR):int(5.5 * SR)]))
    assert under == pytest.approx(speech - 20.0, abs=0.3)
    assert pause - under == pytest.approx(6.0, abs=0.4)


def test_cut_gain_reaches_silence_and_returns():
    g = dsp.cut_gain(10 * SR, [(4.0, 5.0, 0.25, 0.8)])
    assert g[int(4.5 * SR)] == 0.0 and g[int(4.0 * SR)] == pytest.approx(0.0, abs=1e-6)
    assert g[int(3.0 * SR)] == 1.0 and g[int(6.5 * SR)] == 1.0
    assert 0.0 < g[int(3.9 * SR)] < 1.0 and 0.0 < g[int(5.4 * SR)] < 1.0
    assert np.all(np.diff(g[int(3.5 * SR):int(4.0 * SR)]) <= 0) and np.all(np.diff(g[int(5.0 * SR):int(6.0 * SR)]) >= 0)
    assert np.all(dsp.cut_gain(SR, []) == 1.0)


def test_the_limiter_holds_the_ceiling_and_leaves_quiet_audio_alone():
    rng = np.random.default_rng(3)
    x = np.stack([tone(3.0, 0.4), tone(3.0, 0.4, 331.0)], axis=1)
    x[SR:SR + 2400] *= 3.0                       # a loud stretch
    x[2 * SR + 7] += 0.9                         # and one spike
    x += 0.01 * rng.standard_normal(x.shape)
    y = dsp.limit(x, -1.5)
    assert dsp.peak(y) <= dsp.lin(-1.5) + 1e-9
    assert np.allclose(y[: SR // 2], x[: SR // 2])         # far from the peaks nothing changes
    assert np.allclose(y[int(2.6 * SR):], x[int(2.6 * SR):], atol=1e-3)
    quiet = tone(1.0, 0.2)
    assert np.array_equal(dsp.limit(quiet, -1.5), quiet)


def test_loop_to_has_the_right_length_and_no_click():
    x = np.stack([tone(2.0, 0.5, 200.0), tone(2.0, 0.5, 300.0)], axis=1)
    y = dsp.loop_to(x, 7 * SR, 0.5)
    assert y.shape == (7 * SR, 2)
    assert np.abs(np.diff(y[:, 0])).max() < 0.05           # a 200 Hz sine never jumps more than this
    assert np.array_equal(dsp.loop_to(x, SR), x[:SR])


def test_transient_detection():
    x = np.zeros(SR)
    x[12000:12480] = tone(0.01, 0.8, 1000.0)
    assert abs(dsp.onset_index(x) - 12000) < 200
    swell = tone(1.0, 1.0) * np.sin(np.pi * np.arange(SR) / SR) ** 2
    assert abs(dsp.peak_index(swell) - SR // 2) < 0.03 * SR


def test_wav_round_trip_and_mono_fold(tmp_path):
    x = np.stack([tone(0.5, 0.5), tone(0.5, 0.25)], axis=1)
    dsp.write_wav(tmp_path / "a.wav", x)
    y, sr = dsp.read_wav(tmp_path / "a.wav")
    assert sr == SR and y.shape == x.shape and np.abs(y - x).max() < 1e-4
    same = np.stack([tone(1.0), tone(1.0)], axis=1)
    assert dsp.mono_fold_loss_db(same) == pytest.approx(0.0, abs=0.01)
    assert dsp.mono_fold_loss_db(np.stack([tone(1.0), -tone(1.0)], axis=1)) > 40


def test_fades():
    x = np.ones(SR)
    y = dsp.fade(x, 0.25, 0.25)
    assert y[0] == 0.0 and y[-1] == pytest.approx(0.0, abs=1e-6) and y[SR // 2] == 1.0
    a, b = dsp.fade(x, 0.0, 0.5, equal_power=True), dsp.fade(x, 0.5, 0.0, equal_power=True)
    k = SR // 2
    assert np.allclose(a[-k:] ** 2 + b[:k] ** 2, 1.0, atol=1e-6)   # the power of a crossfade stays level
