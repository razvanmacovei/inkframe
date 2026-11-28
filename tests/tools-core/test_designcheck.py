"""tools/designcheck.py: the SCENES-map reader, the re-export follow and the safe area per format."""
import json
from pathlib import Path

import designcheck as dc

HOME = Path(__file__).resolve().parents[2]
TOK = json.loads((HOME / "themes" / "default" / "tokens.json").read_text())

SRC = """import React from 'react';
const Opening: React.FC = () => (
  <>
    <Title text="HI" x={500} y={300} />
  </>
);
const First: Sh = () => <Opening />;
const Second: Sh = () => <Tag text="TWO" x={500} y={600} />;
export const SCENES: Record<string, SceneDef> = {
  a: {bg: 'night', shots: [First, Second]},
  b: {
    shots: [
      {bg: 'night', C: Second},
      First,
    ],
  },
};
"""


def test_map_scenes_reads_one_line_and_multiline_entries():
    scenes = dc.map_scenes(SRC)
    assert [s["id"] for s in scenes] == ["a", "b"]
    assert [sh["name"] for sh in scenes[0]["shots"]] == ["First", "Second"]
    assert [sh["name"] for sh in scenes[1]["shots"]] == ["Second", "First"]
    assert "<Tag" in scenes[1]["shots"][0]["code"]


def test_map_scenes_on_a_single_line_and_without_a_map():
    one = "const A: Sh = () => <Tag text='X' />;\nexport const SCENES: Record<string, SceneDef> = {s: {shots: [{bg: 'lab', C: A}, A]}};\n"
    assert [sh["name"] for sh in dc.map_scenes(one)[0]["shots"]] == ["A", "A"]
    assert dc.map_scenes("const A = 1;\n") == []


def test_components_and_reexport(tmp_path):
    assert set(dc.components(SRC)) == {"Opening", "First", "Second"}
    (tmp_path / "a" / "shots").mkdir(parents=True)
    (tmp_path / "b" / "shots").mkdir(parents=True)
    (tmp_path / "a" / "shots" / "index.tsx").write_text(SRC)
    idx = tmp_path / "b" / "shots" / "index.tsx"
    idx.write_text("export {SCENES} from '../../a/shots';\n")
    path, src = dc.shot_source(idx)
    assert path == (tmp_path / "a" / "shots" / "index.tsx").resolve() and src == SRC


def test_safe_area_per_format():
    assert dc.safe_area(TOK, False) == TOK["layout"]["long"]["safe"]
    assert dc.safe_area(TOK, True) == TOK["short"]["zones"]["content"]          # native portrait
    compat = {**TOK, "short": {**TOK["short"], "backgrounds": "cover"}}
    assert dc.safe_area(compat, True) == TOK["layout"]["short"]["safe"]          # the cropped compat layout


STAGED = """import React from 'react';
const cStage: SceneDef['stage'] = ({b}) => {
  const shots = [
    {
      // 1 wide, the world holds still
      beat: 0,
      at: 0,
      C: ({f}) => <ShotCam start={{x: 960, y: 540, z: 1}} moves={[{kind: 'hold', at: 0}]}><Room /></ShotCam>,
    },
    {
      // 2 the mascot walks in, the camera pushes, a timed change
      beat: 2,
      at: b(2, -4),
      C: ({f}) => <ShotCam start={{x: 960, y: 540, z: 1}} moves={[{kind: 'push', at: 3, dur: 40, to: {x: 1000, y: 500, z: 1.2}}]}>
        <Room light={lin(f, 4, 20, 0, 1)} /><LiveMascot keys={[]} /></ShotCam>,
    },
  ];
  return <ShotSeq shots={shots} />;
};
export const c: SceneDef = {
  bg: 'night',
  stage: cStage,
  shots: [
    // 0 nothing on the label layer
    () => null,
    // 1 nothing either, and no stage shot cuts in here
    () => null,
    // 2 labels
    () => null,
  ],
};
"""


def test_stage_shots_credit_motion_to_the_beat_they_cut_in_on():
    hooks = dc.kit_hooks("export const lin = (f, a, b) =>\n  interpolate(f, [a, b], [0, 1]);\nexport const GROUND = 900;\n")
    assert hooks is not None and hooks.search("x = lin(f, 1, 2)") and not hooks.search("GROUND(")
    event = dc.event_regex(['LiveMascot'])
    ev = dc.stage_shot_events(STAGED, {}, event, hooks)
    assert ev[("c", 0)] == 1                       # the cut to a new composition, nothing moves inside
    assert ev[("c", 2)] == 1 + 1 + 1 + 1           # the cut, the mascot, the push, the timed change
    assert ("c", 1) not in ev                      # a beat with no stage shot gets no credit
    assert dc.stage_shot_events(SRC, {}, event, None) == {}   # a scene without a stage: nothing changes


OUTFIT = """export const Mascot: React.FC<OutfitProps> = ({outfit, ...p}) => {
  if (outfit === 'winter') {
    const {x = 0, y = 0, s = 1} = p;
    return (
      <g>
        <BaseMascot seed="m" {...p} />
        <g transform={`translate(${x},${y}) scale(${s})`}>
          <NameTag />
        </g>
      </g>
    );
  }
  return <Character bodyOverlay={<Tie />} {...p} />;
};

const Card = ({x, y, s}) => <g transform={`translate(${x},${y}) scale(${s})`}><Character /></g>;
"""


def test_mascot_sibling_groups_flags_a_group_beside_the_character():
    assert dc.mascot_sibling_groups(OUTFIT) == [7]
    # outside the Mascot (another component) or a Mascot without a Character: not flagged
    assert dc.mascot_sibling_groups(OUTFIT.replace("export const Mascot", "export const Other")) == []
    assert dc.mascot_sibling_groups("export const Mascot = (p) => (\n  <g transform={`translate(${p.x},${p.y}) scale(2)`}><path /></g>\n);\n") == []


def test_engine_themes_have_no_sibling_groups():
    for idx in sorted((HOME / "themes").glob("*/index.tsx")):
        assert dc.mascot_sibling_groups(idx.read_text()) == [], idx
