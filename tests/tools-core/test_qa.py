"""The render checks that are pure math: runtime bounds, streams, cards, motion, pops, the fallback mix, docs."""
import json

import pytest

import build_docs
import cards
import finalize
import popcheck
import qa

QA = {"longMinS": 420, "longTargetMaxS": 540, "longWarnS": 570, "shortMinS": 20, "shortMaxS": 35, "shortMaxMb": 40,
      "durationToleranceS": 0.5, "maxBeatS": 9, "firstWordMaxS": 0.6, "shortFirstWordMaxS": 0.15, "minChapters": 2}


def probe(dur=480.0, w=1920, h=1080, rate="30/1", vcodec="h264", acodec="aac", pix="yuv420p", size=50_000_000):
    streams = [{"codec_type": "video", "codec_name": vcodec, "width": w, "height": h, "r_frame_rate": rate, "pix_fmt": pix}]
    if acodec:
        streams.append({"codec_type": "audio", "codec_name": acodec, "sample_rate": "48000", "channels": 2})
    return {"streams": streams, "format": {"duration": str(dur), "size": str(size)}}


def test_runtime_bounds_of_a_long_video():
    def run(dur, settings=QA):
        rep = qa.Report()
        notes = qa.runtime_checks(dur, False, 50, settings, rep)
        return rep.fails, rep.warns, notes
    fails, warns, _ = run(419.0)
    assert len(fails) == 1 and "6:59 is under 7:00" in fails[0] and not warns
    assert run(420.0) == ([], [], [])
    assert run(550.0)[2] == ["note: runtime 9:10 is above the 9:00 target (warn from 9:30)"]
    fails, warns, _ = run(571.0)
    assert not fails and "9:31 is over 9:30" in warns[0]
    # a profile moves the bounds, nothing else
    deep = {**QA, "longMinS": 600, "longTargetMaxS": 1100, "longWarnS": 1200}
    assert run(480.0, deep)[0] and run(900.0, deep) == ([], [], [])
    assert run(30.0, {k: v for k, v in QA.items() if not k.startswith("long")}) == ([], [], [])


def test_runtime_bounds_of_a_short():
    rep = qa.Report()
    qa.runtime_checks(41.0, True, 55, QA, rep)
    assert "outside 20 to 35 seconds" in rep.fails[0] and "over 40 MB" in rep.warns[0]
    rep = qa.Report()
    qa.runtime_checks(28.0, True, 12, QA, rep)
    assert not rep.fails and not rep.warns


def test_stream_checks_from_an_ffprobe_result():
    rep = qa.Report()
    info = qa.stream_checks(probe(), 1920, 1080, 30, 480.2, QA, rep)
    assert not rep.fails and info["dur"] == 480.0 and info["size_mb"] == 50.0
    rep = qa.Report()
    qa.stream_checks(probe(dur=470.0, w=1280, h=720, rate="25/1", vcodec="hevc", acodec=None, pix="yuv444p"), 1920, 1080, 30, 480.0, QA, rep)
    text = " | ".join(rep.fails)
    for part in ("not H.264", "1280x720, not 1920x1080", "25/1, not 30 fps", "yuv444p", "missing or not AAC", "differs from timeline total"):
        assert part in text
    rep = qa.Report()
    qa.stream_checks(probe(w=1080, h=1920, dur=28.0), 1080, 1920, 30, 28.0, QA, rep)
    assert not rep.fails


def test_chapter_cards_must_be_readable():
    tl = {"scenes": [{"id": "a", "chapter": "A", "start": 0.4, "beats": []}, {"id": "b", "chapter": "The long answer is right here", "start": 9.0, "beats": []}],
          "chapterCards": [{"sceneId": "b", "start": 7.0, "duration": 2.5}]}
    rep = qa.Report()
    qa.card_checks(tl, cards.DEFAULTS, QA, rep)
    assert "lasts 2.50s, need at least 3.00s" in rep.fails[0]
    tl["chapterCards"][0]["duration"] = 3.0
    rep = qa.Report()
    assert qa.card_checks(tl, cards.DEFAULTS, QA, rep) == ["chapter card b: 3.00s (min 3.00s)  The long answer is right here"] and not rep.fails
    rep = qa.Report()
    qa.card_checks({"scenes": tl["scenes"][:1]}, cards.DEFAULTS, QA, rep)
    assert "want at least 2" in rep.fails[0]


def test_pacing_and_voice_warnings():
    tl = {"scenes": [{"beats": [{"start": 0.9, "dur": 11.0}, {"start": 12.0, "dur": 3.0}]}], "tts": {"provider": "edge", "fallback": True, "channel_voice": False}}
    rep = qa.Report()
    qa.pacing_checks(tl, False, QA, rep)
    qa.voice_checks(tl, rep)
    assert not rep.fails and len(rep.warns) == 3 and "FALLBACK" in rep.warns[2]
    rep = qa.Report()
    qa.pacing_checks(tl, True, QA, rep)
    assert "first word at 0.90s" in rep.fails[0]
    rep = qa.Report()
    qa.voice_checks({"tts": {"provider": "edge", "voice": "x", "fallback": False, "channel_voice": False}}, rep)
    assert "not the project's default voice" in rep.warns[0]
    rep = qa.Report()
    qa.voice_checks({}, rep)
    assert not rep.warns


def test_static_holds_and_event_rates():
    steps = [3.0] * 4 + [0.2] * 14 + [8.0] + [0.2] * 30          # sampled at 2 fps
    worst, at = qa.static_holds(steps, 2.0, 1.0, [])
    assert (worst, at) == (15.0, 9.5)
    assert qa.static_holds(steps, 2.0, 1.0, [(9.5, 24.5)]) == (7.0, 2.0)   # a chapter card is not a static hold
    rates = qa.event_rates(steps, 2.0, 6.0, [{"id": "a", "start": 0.0, "end": 12.0}, {"id": "b", "start": 12.0, "end": 24.0}])
    assert rates[0] == ("a", 5.0, 1, 12.0) and rates[1][1] == 0.0
    # a card starting at the scene's edge: its first frames are not an event of the scene
    edge = [0.2] * 23 + [9.0] + [0.2] * 10
    scenes = [{"id": "a", "start": 0.0, "end": 12.0}]
    assert qa.event_rates(edge, 2.0, 6.0, scenes)[0][2] == 1
    assert qa.event_rates(edge, 2.0, 6.0, scenes, [(12.0, 14.5)])[0][2] == 0
    n, mean, longest, at = qa.composition_cadence([0.0] * 10 + [25.0] + [0.0] * 9, 2.0, 20.0, [])
    assert (n, mean, longest) == (1, 5.0, 5.0)


def test_pop_spikes():
    p = popcheck.DEFAULTS
    steps = [0.0] + [0.3] * 60
    steps[20] = 9.0                                   # one frame: a pop
    steps[40] = 9.0                                   # near a beat start: a hard cut
    for k in (50, 51, 52, 53):                        # four frames: animated, not a pop
        steps[k] = 6.0
    spikes = popcheck.find_spikes(steps, [0, 41], [], 30.0, p)
    assert [(round(s["t"] * 30), s["kind"]) for s in spikes] == [(20, "pop-in or abrupt exit"), (40, "hard cut between beats")]
    assert popcheck.find_spikes(steps, [0, 41], [(0.5, 0.8)], 30.0, p)[0]["kind"] == "hard cut between beats"   # excepted interval
    assert popcheck.find_spikes(steps, [0], [], 30.0, p, offset=300)[0]["t"] == pytest.approx(320 / 30)
    assert popcheck.find_spikes([0.0] + [4.0] * 30, [], [], 30.0, p) == []
    assert popcheck.frame_geometry({"space": {"frame": [1920, 1080], "short": [1080, 1920], "captionTop": 880, "shortContentBottom": 1250}}, True) == (1080, 1920, 1250)
    assert popcheck.frame_geometry({}, False) == (1920, 1080, 880)
    tl = {"total": 30.0, "scenes": [{"id": "a", "chapter": "A", "start": 0.0, "end": 9.0, "beats": []}, {"id": "b", "chapter": "B", "start": 9.0, "end": 25.5, "beats": []}]}
    assert popcheck.excepted_intervals(tl, True) == [(29.3, 31.0)]
    assert popcheck.excepted_intervals(tl, False, cards.DEFAULTS)[-1] == (25.4, 31.0)


def test_fallback_mix_filter_and_gain():
    mix = {"musicGain": 0.06, "sfxGain": 1.0, "limit": 0.82}
    graph, n = finalize.fallback_filter(False, False, mix)
    assert n == 1 and graph.endswith("[v]amix=inputs=1:duration=longest:normalize=0,apad[a]")
    graph, n = finalize.fallback_filter(True, True, mix, gain_db=3.25)
    assert n == 3 and "[2:a]aformat=channel_layouts=stereo,volume=0.06[m]" in graph and "[3:a]" in graph
    assert "[v][m][s]amix=inputs=3" in graph and "volume=3.25dB,alimiter=limit=0.82" in graph
    assert "[2:a]aformat=channel_layouts=stereo,volume=1.0[s]" in finalize.fallback_filter(False, True, mix)[0]
    assert finalize.gain_to(-14.0, -21.5) == 7.5
    assert finalize.gain_to(-14.0, float("-inf")) == 0.0 and finalize.gain_to(-14.0, -91.0) == 0.0   # silence is left alone


def test_docs_helpers():
    assert build_docs.ts(75.4) == "1:15" and build_docs.ts(3725) == "1:02:05" and build_docs.ts(75.4, srt=True) == "00:01:15,400"
    assert build_docs.words_of("AlarmClock") == "alarm clock" and build_docs.words_of("bedroomDay") == "bedroom day"
    assert build_docs.wrap("one two three four".split(), 9) == ["one two", "three", "four"]
    tl = {"scenes": [{"chapter": "A", "start": 0.4, "beats": []}, {"chapter": "B", "start": 61.0, "beats": []}]}
    assert build_docs.chapters(tl) == ["0:00 A", "1:01 B"]
    text = "This is a rather long narration line that will not fit into one caption cue of two short lines at all, so it must be split."
    words = [{"w": w, "s": i * 0.3, "e": i * 0.3 + 0.25} for i, w in enumerate(text.split())]
    cues = build_docs.beat_cues({"text": text, "words": words})
    assert len(cues) == 2 and all(len(line) <= 44 for c in cues for line in c[2].split("\n")) and all(c[2].count("\n") <= 1 for c in cues)
    assert " ".join(c[2].replace("\n", " ") for c in cues) == text and cues[0][0] == 0.0 and cues[0][1] <= cues[1][0] + 0.2
    assert build_docs.narrator({"engine": "elevenlabs", "provider": "main", "voice": "ID", "model": "m2", "fallback": True}) == "main (`ID`, m2), FALLBACK voice"


def test_mux_refuses_a_mix_made_from_another_narration(tmp_path, monkeypatch):
    aud = tmp_path / "audio"
    aud.mkdir()
    (aud / "narration.wav").write_bytes(b"take one")
    (aud / "mix.wav").write_bytes(b"mixed")
    assert "sound-manifest.json is missing" in finalize.stale_mix(tmp_path)
    (tmp_path / "sound-manifest.json").write_text(json.dumps({"inputs": {"narration_sha256": finalize.file_sha256(aud / "narration.wav")}}))
    assert finalize.stale_mix(tmp_path) is None
    (aud / "narration.wav").write_bytes(b"take two")                      # voiced again, not mixed again
    assert "another narration" in finalize.stale_mix(tmp_path)
    (tmp_path / "picture.mp4").write_bytes(b"")
    monkeypatch.setattr(finalize, "duration", lambda p: 1.0)            # no ffprobe needed: it stops before muxing
    with pytest.raises(SystemExit, match=r"another narration .*: run inkframe sound"):
        finalize.main([str(tmp_path), "--picture", str(tmp_path / "picture.mp4")])
