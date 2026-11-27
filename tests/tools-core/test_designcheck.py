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
