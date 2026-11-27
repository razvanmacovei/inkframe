"""Signal helpers shared by the synthesizers and the mixer: pure numpy, the `wave` module and
the ffmpeg binary. Arrays are float64 in -1..1; mono is shape (n,), stereo is shape (n, 2)."""
import re
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

SR = 48000


class AudioError(Exception):
    pass


def lin(db):
    return 10.0 ** (np.asarray(db, dtype=float) / 20.0)


def to_db(x, floor=-120.0):
    return np.maximum(20.0 * np.log10(np.maximum(np.abs(x), 1e-12)), floor)


def peak(x):
    return float(np.max(np.abs(x))) if len(x) else 0.0


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)))) if len(x) else 0.0


def mono(x):
    return x if x.ndim == 1 else x.mean(axis=1)


def stereo(x):
    return x if x.ndim == 2 else np.stack([x, x], axis=1)


# files --------------------------------------------------------------------------------------
def write_wav(path, x, sr=SR):
    """16 bit PCM. Deterministic: plain rounding, no dither."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = np.round(np.clip(x, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1 if data.ndim == 1 else data.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(data.tobytes())


def read_wav(path):
    """(array, sample rate) of a 16 bit PCM wav, without ffmpeg."""
    with wave.open(str(path), "rb") as w:
        if w.getsampwidth() != 2:
            raise AudioError(f"{path}: only 16 bit PCM is read directly (use decode)")
        ch, sr = w.getnchannels(), w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float64) / 32768.0
    return (x.reshape(-1, ch) if ch > 1 else x), sr


def have_ffmpeg():
    return shutil.which("ffmpeg") is not None


def decode(path, sr=SR, channels=2):
    """Any audio file (ogg, wav, mp3, flac) as a float array, through ffmpeg. Only the first
    audio stream is read, so embedded cover art is ignored."""
    if not have_ffmpeg():
        raise AudioError("ffmpeg is not installed")
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-i", str(path), "-map", "0:a:0", "-vn", "-ac", str(channels), "-ar", str(sr), "-f", "f32le", "-"]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0 or not r.stdout:
        raise AudioError(f"could not decode {path}: {r.stderr.decode(errors='replace')[-300:]}")
    x = np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)
    return x.reshape(-1, channels) if channels > 1 else x


def measure(path):
    """Integrated loudness and true peak of a file, as ffmpeg's EBU R128 meter reports them."""
    if not have_ffmpeg():
        raise AudioError("ffmpeg is not installed")
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-nostdin", "-i", str(path), "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    s = err[err.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", s)
    tp = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", s)
    lra = re.search(r"LRA:\s+(-?[\d.]+) LU", s)
    if not i or not tp:
        raise AudioError(f"could not measure {path}: {err[-300:]}")
    return {"lufs": float(i.group(1)), "true_peak": float(tp.group(1)), "lra": float(lra.group(1)) if lra else 0.0}


# envelopes ----------------------------------------------------------------------------------
def frame_rms_db(x, sr=SR, hop=0.01):
    """RMS level in dB of consecutive frames of `hop` seconds."""
    h = max(1, int(sr * hop))
    m = mono(x)
    n = len(m) // h
    if n == 0:
        return np.full(1, -120.0)
    frames = m[: n * h].reshape(n, h)
    return to_db(np.sqrt(np.mean(frames * frames, axis=1)))


def speech_level_db(x, sr=SR):
    """The level of the voice while it speaks: the RMS of the frames within 20 dB of the
    loudest frames. Silence between sentences does not pull it down."""
    f = frame_rms_db(x, sr)
    top = np.percentile(f, 95)
    voiced = f[f > top - 20.0]
    return float(10.0 * np.log10(np.mean(10.0 ** (voiced / 10.0)))) if len(voiced) else -120.0


def cue_level_db(x, sr=SR, window=0.05):
    """The level of a short sound: the RMS of its loudest 50 ms, in dB. Cue levels are set
    with this, not with the peak, so a click and a sustained tone end up equally present."""
    m = mono(x)
    k = max(1, int(sr * window))
    c = np.concatenate([[0.0], np.cumsum(m * m)])
    top = c[-1] if len(m) <= k else (c[k:] - c[:-k]).max()
    return float(10.0 * np.log10(max(top / k, 1e-24)))


def active_level_db(x, sr=SR):
    """RMS in dB over the frames that are not silence (a track's working level)."""
    f = frame_rms_db(x, sr, 0.05)
    act = f[f > max(-60.0, np.max(f) - 40.0)]
    return float(10.0 * np.log10(np.mean(10.0 ** (act / 10.0)))) if len(act) else -120.0


def smooth_attack_release(target, hop, attack, release, hold=0.0):
    """Follow `target` (0..1 per frame): rise with time constant `attack`, fall with `release`
    after staying up for `hold` seconds. A small loop at frame rate."""
    a = 1.0 - np.exp(-hop / max(attack, 1e-6))
    r = 1.0 - np.exp(-hop / max(release, 1e-6))
    hold_n = int(round(hold / hop))
    out = np.empty(len(target))
    y, held = 0.0, 0
    for i, t in enumerate(target):
        if t >= y:
            y += a * (t - y)
            held = hold_n
        elif held > 0:
            held -= 1
        else:
            y += r * (t - y)
        out[i] = y
    return out


def voice_activity(voice, sr=SR, hop=0.01, range_db=(30.0, 18.0), attack=0.06, release=0.45, hold=0.15, lookahead=0.05):
    """0..1 per frame: 1 while the voice speaks, 0 in a real pause. A frame is fully active when
    it is within range_db[1] dB of the speech level and inactive below range_db[0] dB under it.
    The curve leads the voice by `lookahead` so the duck is down when the word starts."""
    f = frame_rms_db(voice, sr, hop)
    ref = speech_level_db(voice, sr)
    lo, hi = ref - range_db[0], ref - range_db[1]
    raw = np.clip((f - lo) / (hi - lo), 0.0, 1.0)
    act = smooth_attack_release(raw, hop, attack, release, hold)
    shift = int(round(lookahead / hop))
    if shift:
        act = np.maximum(act, np.concatenate([act[shift:], np.zeros(shift)]))
    return act


def duck_gain_db(activity, depth_db):
    """The ducking gain in dB per frame: 0 in a pause, -depth_db while the voice speaks."""
    return -float(depth_db) * np.asarray(activity)


def frames_to_samples(values, n, sr=SR, hop=0.01):
    """Stretch a per-frame curve to n samples (linear between frame centres)."""
    h = max(1, int(sr * hop))
    centres = (np.arange(len(values)) + 0.5) * h
    return np.interp(np.arange(n), centres, values)


def cut_gain(n, cuts, sr=SR):
    """Gain 0..1 over n samples for motivated silences. Each cut is (start, end, fade_out,
    fade_in) in seconds: the level reaches zero at `start`, stays there until `end`, then returns."""
    g = np.ones(n)
    t = np.arange(n) / sr
    for start, end, fade_out, fade_in in cuts:
        down = np.clip((start - t) / max(fade_out, 1e-3), 0.0, 1.0)
        up = np.clip((t - end) / max(fade_in, 1e-3), 0.0, 1.0)
        g = np.minimum(g, np.maximum(down, up) ** 2)  # squared: a quick, smooth dip
    return g


def fade(x, fade_in=0.0, fade_out=0.0, sr=SR, equal_power=False):
    """Fade the ends of x. equal_power is for crossfading two different signals (their summed
    power stays level); the default squared-sine ramp is for fading to and from silence."""
    y = np.array(x, dtype=float, copy=True)
    for seconds, tail in ((fade_in, False), (fade_out, True)):
        k = min(len(y), int(seconds * sr))
        if k > 0:
            ramp = np.sin(np.linspace(0.0, np.pi / 2, k)) ** (1 if equal_power else 2)
            ramp = ramp[::-1] if tail else ramp
            sl = slice(len(y) - k, None) if tail else slice(0, k)
            y[sl] = y[sl] * (ramp[:, None] if y.ndim == 2 else ramp)
    return y


def loop_to(x, n, xfade=1.0, sr=SR):
    """Repeat x to exactly n samples, crossfading each join."""
    if len(x) >= n:
        return np.array(x[:n], copy=True)
    k = min(int(xfade * sr), len(x) // 3)
    if k <= 0:
        reps = int(np.ceil(n / max(1, len(x))))
        return np.concatenate([x] * reps)[:n]
    ramp = np.sin(np.linspace(0.0, np.pi / 2, k))
    ramp = ramp[:, None] if x.ndim == 2 else ramp
    body = np.array(x, dtype=float, copy=True)
    body[:k] = body[:k] * ramp + body[-k:] * ramp[::-1]  # the head carries the old tail under it
    body = body[: len(x) - k]
    reps = int(np.ceil((n - k) / len(body))) + 1
    out = np.concatenate([x[:k]] + [body[k:]] + [body] * reps)
    return out[:n]


def place(buf, clip, start):
    """Add clip into buf at sample index start (clipped at both ends)."""
    if start < 0:
        clip, start = clip[-start:], 0
    end = min(len(buf), start + len(clip))
    if end > start:
        buf[start:end] += clip[: end - start]


# transients ---------------------------------------------------------------------------------
def _smooth_abs(x, sr, window=0.004):
    k = max(1, int(sr * window))
    return np.convolve(np.abs(mono(x)), np.ones(k) / k, mode="same")


def onset_index(x, sr=SR, below_peak_db=20.0):
    """The sample where the sound first comes within `below_peak_db` of its loudest point."""
    env = _smooth_abs(x, sr)
    top = env.max() if len(env) else 0.0
    if top <= 0:
        return 0
    return int(np.argmax(env >= top * lin(-below_peak_db)))


def peak_index(x, sr=SR):
    """The sample of the loudest point of the smoothed envelope (for swells and whooshes)."""
    env = _smooth_abs(x, sr, 0.02)
    return int(np.argmax(env)) if len(env) else 0


# limiter --------------------------------------------------------------------------------------
def limit(x, ceiling_db=-1.5, sr=SR, block=0.001, lookahead=0.005, release=0.08):
    """A look-ahead peak limiter. The gain is computed per block of 1 ms, held over the
    look-ahead on both sides, smoothed, and applied to all channels alike."""
    c = float(lin(ceiling_db))
    h = max(1, int(sr * block))
    n = len(x)
    nb = int(np.ceil(n / h))
    pad = nb * h - n
    a = np.abs(x).max(axis=1) if x.ndim == 2 else np.abs(x)
    a = np.pad(a, (0, pad)).reshape(nb, h).max(axis=1)
    if a.max() <= c:
        return np.array(x, copy=True)
    g = np.minimum(1.0, c / np.maximum(a, 1e-12))
    la = max(1, int(round(lookahead / block)))
    rel = max(la, int(round(release / block)))
    held = g.copy()
    for k in range(1, la + 1):  # reach the reduction before the peak
        held[:-k] = np.minimum(held[:-k], g[k:])
    for k in range(1, rel + 1):  # and let go slowly after it
        w = 1.0 - (1.0 - g[:-k]) * (1.0 - k / (rel + 1))
        held[k:] = np.minimum(held[k:], w)
    # smooth, then never let the smoothing exceed the gain a block needs (with its neighbours)
    need = g.copy()
    need[:-1] = np.minimum(need[:-1], g[1:])
    need[1:] = np.minimum(need[1:], g[:-1])
    win = np.hanning(2 * la + 1)
    held = np.minimum(np.convolve(np.pad(held, la, mode="edge"), win / win.sum(), mode="valid"), need)
    gain = np.interp(np.arange(n), (np.arange(nb) + 0.5) * h, held)
    return x * (gain[:, None] if x.ndim == 2 else gain)


def mono_fold_loss_db(x, sr=SR):
    """How many dB the programme loses when both channels are summed to mono (positive is a
    loss). Near 0 for centred sound, large when the channels cancel."""
    if x.ndim == 1:
        return 0.0
    return active_level_db(np.sqrt(np.mean(x * x, axis=1)), sr) - active_level_db(x.mean(axis=1), sr)
