"""hooks module: the hook bank index and the hook-type gate."""
import json

import hookbank

BANK = """# Hook bank

## Index
| id | Type | Long | Short | Pairs with |
|---|---|---|---|---|
| contrarian | Contrarian | yes | yes | any |
| question | Question | yes | no | any |
| loop-only | Loop | no | yes | any |

## The types
### contrarian
"""


def test_parse_index():
    bank = hookbank.parse(BANK)
    assert list(bank) == ["contrarian", "question", "loop-only"]
    assert bank["question"] == {"type": "Question", "long": True, "short": False}


def test_check_long_and_short():
    bank = hookbank.parse(BANK)
    assert hookbank.check({"hook_type": "contrarian"}, bank) == ([], [])
    assert "no \"hook_type\"" in hookbank.check({}, bank)[0][0]
    assert hookbank.check({}, bank, require=False) == ([], [])
    assert "not in" in hookbank.check({"hook_type": "nope"}, bank)[0][0]
    assert "Short-only" in hookbank.check({"hook_type": "loop-only"}, bank)[0][0]
    assert "rotate" in hookbank.check({"hook_type": "question"}, bank, previous_type="question", previous_name="v1")[1][0]
    assert hookbank.check({"hook_type": "question"}, bank, previous_type="question", rotate=False) == ([], [])
    short = {"format": "short", "fingerprint": {"hook": "question"}}
    assert "long-only" in hookbank.check(short, bank)[0][0]
    assert hookbank.check({"format": "short", "fingerprint": {"hook": "loop-only"}}, bank) == ([], [])


def test_gate_reads_bank_path_setting_and_previous_video(project, capsys):
    proj, video = project(config={"modules": {"hooks": {"bank": "my/bank.md"}}}, script={"hook_type": "question", "scenes": []}, video="b-second")
    (proj / "channel" / "my").mkdir(parents=True)
    (proj / "channel" / "my" / "bank.md").write_text(BANK)
    first = proj / "videos" / "a-first"
    first.mkdir()
    (first / "script.json").write_text(json.dumps({"hook_type": "question", "scenes": []}))
    assert hookbank.main(["--gate"]) == 0
    out = capsys.readouterr().out
    assert "WARN:" in out and "a-first" in out and "PASS" in out


def test_gate_fails_without_bank(project, capsys):
    project(script={"hook_type": "question", "scenes": []})
    assert hookbank.main(["--gate"]) == 1
    assert "FAIL: no hook bank" in capsys.readouterr().out
