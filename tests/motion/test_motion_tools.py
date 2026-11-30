"""The motion module's Python checks on synthetic inputs (no render, no audio file from a project)."""
import json
import math
import wave

import numpy as np
import pytest

from motion import common, fields, levels, lint, opening, principal

S = common.ctx().module("motion")


# ------------------------------------------------------------------ fields
def beat(text="one two three", **kw):
    return {"text": text, **kw}


def script(*beats):
    return {"scenes": [{"id": "a", "chapter": "A", "beats": list(beats)}]}


def tl_for(*durs):
    t, beats = 0.4, []
    for d in durs:
        beats.append({"text": "x", "start": t, "dur": d, "words": []})
        t += d
    return {"fps": 30, "total": t + 2, "audioDur": t, "scenes": [{"id": "a", "chapter": "A", "start": 0.4, "end": t, "beats": beats}]}


def kinds(rep):
    return [k for k, _ in rep.lines]


def test_fields_valid_script_passes():
    sc = script(beat(lead={"id": "clock", "takeover": "replace"}),
                beat(lead={"id": "chain", "takeover": "wipe", "demotes": "clock"},
                     action={"kind": "physical", "meaning": "it snaps", "before": "a chain", "change": "a link breaks", "hold_exit": "halves, out",
                             "phases": {"anticipation": 0.2, "contact": 0.5, "consequence": 0.7, "delayed_response": 1.0, "recovery": 1.4}},
                     holds=[{"reason": "let it read", "from": 1.5, "until": 2.5}], hook=True))
    rep = fields.check(sc, tl_for(3, 3), S)
    assert kinds(rep) == ["PASS"], rep.lines


def test_fields_same_lead_twice_fails():
    rep = fields.check(script(beat(lead={"id": "a", "takeover": "wipe"}), beat(lead={"id": "a", "takeover": "wipe"})), tl_for(3, 3), S)
    assert rep.failed and "same as the previous" in rep.lines[0][1]


def test_fields_long_lead_needs_hold():
    rep = fields.check(script(beat(lead={"id": "a", "takeover": "wipe"})), tl_for(6.0), S)
    assert rep.failed and "without a declared hold" in rep.lines[0][1]
    ok = fields.check(script(beat(lead={"id": "a", "takeover": "wipe", "hold": "the reveal"})), tl_for(6.0), S)
    assert not ok.failed


def test_fields_bad_takeover_and_action_phases():
    bad = {"kind": "physical", "meaning": "m", "before": "b", "change": "c", "hold_exit": "h",
           "phases": {"anticipation": 0.2, "contact": 0.5, "consequence": 0.51, "delayed_response": 1.0, "recovery": 1.4}}
    rep = fields.check(script(beat(lead={"id": "a", "takeover": "zoom"}, action=bad)), tl_for(3), S)
    msgs = " ".join(m for _, m in rep.lines)
    assert "takeover" in msgs and "consequence" in msgs
    assert fields.action_errors({"kind": "visual", "meaning": "m", "before": "b", "change": "c", "hold_exit": "h", "phases": {}}) == ["only a physical action has phases"]
    assert fields.holds_errors([{"reason": "x", "from": 2, "until": 1}])


def test_fields_estimates_without_timeline():
    long_text = " ".join(["word"] * 20)  # about 7.7 s at 2.6 words per second
    rep = fields.check(script(beat(long_text, lead={"id": "a", "takeover": "wipe"})), None, S)
    assert rep.failed


def test_fields_no_lead_warns():
    rep = fields.check(script(beat()), None, S)
    assert kinds(rep) == ["WARN"]


# ------------------------------------------------------------------ lint
SRC = """
const Old: Sh = ({d}) => (
  <Camera from={{z: 1}} to={{x: 900, y: 500, z: 1.3}} d={0} dur={d}>
    <Show at={8}><A /></Show>
    <Show at={8}><B /></Show>
    <Show at={8}><C /></Show>
    <Show at={8} inS={0.6}><D /></Show>
    <Title text="X" motion={{id: 't', role: 'information', reason: 'r'}} />
    <Squash x={1} y={2} amp={0.3}><E /></Squash>
    <Float><F /></Float>
  </Camera>
);
const New: Sh = () => (
  <ZoomIn x={900} y={500} z={1.05} d={20} dur={9} purpose="land on the clock" landsOn="clock">
    <Stagger at={8}><Show><A /></Show><Show><B /></Show><Show><C /></Show></Stagger>
    <Show at={10} inS={0.2} motion={{id: 'ball', role: 'prop', reason: 'it falls'}}><A /></Show>
  </ZoomIn>
);
export const SCENES = {old: {shots: [Old]}, new: {shots: [New]}};
"""


def test_lint_flags_the_old_way():
    found = {k for k, _ in lint.lint_block("Old", common.components(SRC)["Old"], S)}
    assert {"camera-intent", "camera-push", "stretched", "entrance", "same-start", "squash", "text-motion", "jitter"} <= found


def test_lint_passes_the_new_way():
    assert lint.lint_block("New", common.components(SRC)["New"], S) == []


def test_lint_entrance_share_of_the_beat():
    src = """
const A: Sh = () => <Show at={4} inS={0.25}><X /></Show>;
export const SCENES = {s: {shots: [A]}};
"""
    assert "[entrance]" in " ".join(m for _, m in lint.check(src, S, 30, {("s", 0): (0.0, 0.6)}).lines)
    assert "[entrance]" not in " ".join(m for _, m in lint.check(src, S, 30, {("s", 0): (0.0, 3.0)}).lines)


def test_lint_quick_cut_needs_a_purpose():
    src = """
const A: Sh = () => <Show at={4}><X /></Show>;
const B: Sh = () => <Show at={4}><X /></Show>; // cut: the punchline lands on the beat
export const SCENES = {s: {shots: [A, B]}};
"""
    msgs = [m for _, m in lint.check(src, S, 30, {("s", 0): (0.0, 0.6), ("s", 1): (0.6, 1.2)}).lines if "[cut]" in m]
    assert len(msgs) == 1 and "A:" in msgs[0]


def test_lint_same_build_and_undeclared():
    src = """
const A: Sh = () => <><Title text="a" /><Tag text="b" /></>;
const B: Sh = () => <><Title text="a" /><Tag text="b" /></>;
const C: Sh = () => <><Title text="a" /><Tag text="b" /></>;
export const SCENES = {s: {shots: [A, B, C]}};
"""
    msgs = " ".join(m for _, m in lint.check(src, S).lines)
    assert "same-build" in msgs and "undeclared" in msgs


def test_declared_layers_map_to_scenes():
    src = SRC + "\nconst St: React.FC = () => <LiveMascot motion={{id: 'hero', role: 'actor', reason: 'reacts'}} keys={[]} />;\n" \
        "export const MORE = {x: {stage: St, shots: [New]}};"
    ls = {L.id: L for L in common.declared_layers(src)}
    assert ls["ball"].scene == "new" and ls["ball"].beat == 0
    assert ls["t"].role == "information"
    assert ls["hero"].component == "St"


# ------------------------------------------------------------------ principal motion analysis
def frame(w=64, h=36, box=None, color=(0, 0, 0)):
    a = np.zeros((h, w, 4), dtype=np.uint8)
    if box:
        x0, y0, x1, y1 = box
        a[y0:y1, x0:x1, :3] = color
        a[y0:y1, x0:x1, 3] = 255
    return a


def test_paint_test_threshold():
    a, _ = principal.flatten(frame(box=(10, 10, 14, 12)))   # 8 px
    b, _ = principal.flatten(frame(box=(30, 10, 34, 12)))
    assert principal.changed_pixels(a, b, 12) == 16
    assert principal.motion_steps([a, a, b], 12, 8) == [False, False, True]
    c, _ = principal.flatten(frame(box=(10, 10, 14, 12), color=(5, 5, 5)))  # a 5-level change is not motion
    assert principal.changed_pixels(a, c, 12) == 0


def test_wide_layers_are_measured():
    _, al = principal.flatten(frame(box=(1, 0, 63, 5)))
    assert principal.painted_width_share(al) > 0.9


def test_segments_and_simultaneity():
    times = [i / 15 for i in range(10)]
    mv = [False, False, True, True, False, False, False, True, False, False]
    assert principal.segments(mv, times) == [(times[1], times[3] - times[1]), (times[6], times[7] - times[6])]
    seg = {"a": [(1.0, 0.4)], "b": [(1.0, 0.4)], "c": [(1.03, 0.4)], "d": [(1.6, 0.2)]}
    hits = principal.simultaneous(seg, [("s[0]", 0.0, 3.0)], 2 / 30 + 1e-6, 2)
    assert hits and hits[0][3] == ["a", "b", "c"]
    seg["c"] = [(1.3, 0.4)]
    assert principal.simultaneous(seg, [("s[0]", 0.0, 3.0)], 2 / 30 + 1e-6, 2) == []


def test_decisive_moves():
    times = [i / 15 for i in range(60)]
    # a pop: 5 big steps, then quiet
    pop = [0] + [4000, 3000, 2000, 900, 300] + [0] * 54
    assert principal.decisive_moves(pop, times, 8, 1.0, 0.25) == [(0.0, times[3], True)]
    # a sentence-long ease: 45 steady steps, one long move, not decisive
    ease = [0] + [int(1500 + 1500 * math.sin(math.pi * k / 45)) for k in range(45)] + [0] * 14
    moves = principal.decisive_moves(ease, times, 8, 1.0, 0.25)
    assert len(moves) == 1 and not moves[0][2] and moves[0][1] > 2.5
    # one dip under the floor does not split a move; two quiet steps do
    two = [0, 3000, 3000, 100, 3000, 3000] + [0] * 2 + [3000, 3000] + [0] * 50
    assert [round(d, 3) for _, d, _ in principal.decisive_moves(two, times, 8, 1.0, 0.25)] == [round(times[5] - times[0], 3), round(times[9] - times[7], 3)]
    # a settle wobble far under the layer's largest step earns nothing
    wob = [0, 20000, 15000] + [0] * 5 + [200, 180] + [0] * 50
    assert len(principal.decisive_moves(wob, times, 8, 1.0, 0.25)) == 1


def test_gaps_and_holds():
    motion = [0.5, 1.0, 1.5, 5.0, 5.5]
    gaps = principal.credited_gaps(motion, (0.0, 6.0), [], 2.25, 0.25)
    assert max(g[1] for g in gaps) == pytest.approx(3.5)
    held = principal.credited_gaps(motion, (0.0, 6.0), [(2.0, 4.5)], 2.25, 0.25)
    assert max(g[1] for g in held) < 2.5
    wins = principal.rolling_windows(motion, (0.0, 6.0), 2.25, 0.25)
    assert any(not ok for _, ok in wins) and wins[0] == (0.0, True)


def test_relay_issues():
    s = dict(S)
    ink = {"a": [(t / 10, 100.0 if t < 32 else 0.0) for t in range(60)], "b": [(t / 10, 0.0 if t < 30 else 100.0) for t in range(60)]}
    leads = [{"beat": "s[0]", "id": "a", "start": 0.0, "next_start": 3.0}, {"beat": "s[1]", "id": "b", "start": 3.0, "next_start": None}]
    assert principal.relay_issues(leads, ink, s) == []
    ink["a"] = [(t / 10, 100.0) for t in range(60)]
    msgs = principal.relay_issues(leads, ink, s)
    assert any("keeps" in m for m in msgs) and any("leads 5.9s" in m for m in msgs)
    # a demoted lead dims under the next one: that is a clean takeover
    ink["a"] = [(t / 10, 100.0 if t < 32 else 30.0) for t in range(60)]
    assert principal.relay_issues(leads, ink, s) == []
    assert "not a declared layer" in principal.relay_issues([{"beat": "x", "id": "zz", "start": 0, "next_start": None}], ink, s)[0]


# ------------------------------------------------------------------ opening
def test_opening_region_diff():
    f0 = np.zeros((90, 160))
    f1 = f0.copy()
    f1[30:50, 60:100] = 0.5  # change inside the focal box
    st = opening.region_stats(f0, f1, (0.2, 0.12, 0.8, 0.82), 0.08)
    ok, best = opening.judge([st], S)
    assert ok and best["outside_ratio"] == 0
    f2 = f1.copy()
    f2[:, :20] = 0.6  # a big change outside
    ok2, b2 = opening.judge([opening.region_stats(f0, f2, (0.2, 0.12, 0.8, 0.82), 0.08)], S)
    assert not ok2 and b2["outside_ratio"] > 0.35
    ok3, _ = opening.judge([opening.region_stats(f0, f0, (0.2, 0.12, 0.8, 0.82), 0.08)], S)
    assert not ok3


# ------------------------------------------------------------------ speech levels
def test_speech_levels(tmp_path):
    rate, fps = 16000, 30
    t = np.arange(rate * 2) / rate
    x = np.where(t < 1, 0.0, 0.5 * np.sin(2 * math.pi * 220 * t))
    p = tmp_path / "n.wav"
    with wave.open(str(p), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(rate)
        st = (np.stack([x, x], axis=1) * 32767).astype("<i2")
        w.writeframes(st.tobytes())
    y, r = levels.read_wav(p)
    assert r == rate and len(y) == rate * 2
    lv = levels.levels(y, r, fps)
    assert len(lv) == 60
    assert max(lv[:29]) < 0.09 and min(lv[31:]) > 0.9
    assert levels.levels(np.zeros(1600), rate, fps) == [0.0] * 3


def test_module_settings_have_sources():
    readme = (common.ctx().home / "kit" / "motion" / "README.md").read_text()
    for k in S:
        assert f"`{k}`" in readme, k
    mf = json.loads((common.ctx().home / "kit" / "motion" / "module.json").read_text())
    assert all(g["severity"] == "warn" for g in mf["gates"])


def test_fields_shot_grammar():
    ok = fields.check(script(beat(lead={"id": "a", "takeover": "wipe"}, shot={"size": "establishing", "move": "pan", "mascot": False}),
                             beat(lead={"id": "b", "takeover": "replace"}, shot={"size": "medium", "move": "push"})), tl_for(3, 3), S)
    assert "FAIL" not in kinds(ok)
    bad = fields.check(script(beat(lead={"id": "a", "takeover": "wipe"}, shot={"size": "extreme", "move": "zoom", "mascot": "no"})), tl_for(3), S)
    msgs = " ".join(m for k, m in bad.lines if k == "FAIL")
    assert "shot.size" in msgs and "shot.move" in msgs and "shot.mascot" in msgs

# ------------------------------------------------------------------ calm character: principal gap and acting lints
class _L:
    def __init__(self, id, role, scene):
        self.id, self.role, self.scene = id, role, scene


def test_gap_skips_standing_actor():
    actor = _L("hero", "actor", "s")
    prop = _L("card", "prop", "s")
    other = _L("guide", "actor", "other")
    applies, times = principal.gap_applies_and_times([actor], {"hero": []}, "s")
    assert applies is False and times == []
    applies, times = principal.gap_applies_and_times([actor], {"hero": [1.0, 2.0]}, "s")
    assert applies is True and times == [1.0, 2.0]
    applies, times = principal.gap_applies_and_times([actor, prop], {"hero": [], "card": [0.5]}, "s")
    assert applies is True and times == [0.5]
    applies, times = principal.gap_applies_and_times([actor, other], {"hero": [], "guide": [4.0]}, "s")
    assert applies is False and times == []


def test_lint_repeated_walk_in():
    src = """
const S0: Sh = () => <LiveMascot keys={[]} enter="walkL" at={0} motion={{id: "h0", role: "actor", reason: "r"}} />;
const S1: Sh = () => <LiveMascot keys={[]} enter="walkL" at={0} motion={{id: "h1", role: "actor", reason: "r"}} />;
const S2: Sh = () => <LiveMascot keys={[]} enter="walkL" at={0} motion={{id: "h2", role: "actor", reason: "r"}} />;
const S3: Sh = () => <LiveMascot keys={[]} enter="walkR" at={0} motion={{id: "h3", role: "actor", reason: "r"}} />;
export const SCENES = {s: {shots: [S0, S1, S2, S3]}};
"""
    msgs = " ".join(m for _, m in lint.check(src, S).lines)
    assert "character-walk" in msgs
    calm = """
const S0: Sh = () => <LiveMascot keys={[]} enter="none" at={0} motion={{id: "h0", role: "actor", reason: "r"}} />;
const S1: Sh = () => <LiveMascot keys={[]} enter="none" at={0} motion={{id: "h1", role: "actor", reason: "r"}} />;
const S2: Sh = () => <LiveMascot keys={[]} enter="none" at={0} motion={{id: "h2", role: "actor", reason: "r"}} />;
const S3: Sh = () => <LiveMascot keys={[]} enter="fade" at={0} motion={{id: "h3", role: "actor", reason: "r"}} />;
export const SCENES = {s: {shots: [S0, S1, S2, S3]}};
"""
    assert "character-walk" not in " ".join(m for _, m in lint.check(calm, S).lines)


def test_lint_body_key_not_on_word():
    src = """
const A: Sh = () => {
  const keys: [number, MascotKey][] = [
    [0, {expr: "curious", look: 0.5}],
    [30, {arms: "point"}],
  ];
  return <LiveMascot keys={keys} enter="none" motion={{id: "hero", role: "actor", reason: "r"}} />;
};
export const SCENES = {s: {shots: [A]}};
"""
    spans = {("s", 0): (0.0, 4.0)}
    msgs = " ".join(m for _, m in lint.check(src, S, 30, spans, words=[0.0]).lines)
    assert "character-acting" in msgs and "arms" in msgs
    msgs = " ".join(m for _, m in lint.check(src, S, 30, spans, words=[1.0]).lines)
    assert "character-acting" not in msgs


def test_word_starts_of():
    tl = {"scenes": [{"beats": [{"words": [{"w": "A", "s": 0.6, "e": 0.8}, {"w": "B", "s": 1.2, "e": 1.4}]}]}]}
    assert lint.word_starts_of(tl) == [0.6, 1.2]
    assert lint.word_starts_of(None) == []

def test_lint_resolves_motion_const():
    """motion={LEAD} (a same-file const, or one in a joined file) is a declared layer, not undeclared."""
    src = '''
const LEAD = {id: 'lead', role: 'actor' as const, reason: 'the mascot at the desk'};
const A: Sh = () => <LiveMascot keys={[]} enter="none" motion={LEAD} />;
export const SCENES = {s: {shots: [A]}};
'''
    msgs = " ".join(m for _, m in lint.check(src, S).lines)
    assert "undeclared" not in msgs
    ls = {L.id: L for L in common.declared_layers(src)}
    assert ls["lead"].role == "actor" and ls["lead"].component == "A"

    # a constant defined in another joined file (the way `import {LEAD} from './kit'` lands in shot_sources)
    kit = "export const LEAD = {id: 'lead', role: 'actor', reason: 'from kit'};\n"
    shot = '''
import {LEAD} from './kit';
const A: Sh = () => <LiveMascot keys={[]} enter="none" motion={LEAD} />;
export const SCENES = {s: {shots: [A]}};
'''
    joined = kit + common.FILE_MARK + shot
    assert "undeclared" not in " ".join(m for _, m in lint.check(joined, S).lines)
    ls = {L.id: L for L in common.declared_layers(joined)}
    assert ls["lead"].reason == "from kit" and ls["lead"].component == "A"


def test_lint_undeclared_when_really_missing():
    src = '''
const A: Sh = () => <LiveMascot keys={[]} enter="none" />;
export const SCENES = {s: {shots: [A]}};
'''
    assert "undeclared" in " ".join(m for _, m in lint.check(src, S).lines)
