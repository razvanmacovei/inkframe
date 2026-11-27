import json

import pytest

import build_lock
import library
from build_lock import LockError
from conftest import ROOT, catalog_asset


def test_build_keeps_the_contract_fields(catalog):
    lock = build_lock.build(catalog, expected=None)
    assert lock["source"]["commit"] == build_lock.COMMIT
    assert lock["source"]["base_url"].startswith("https://raw.githubusercontent.com/") and build_lock.COMMIT in lock["source"]["base_url"]
    a = next(x for x in lock["assets"] if x["id"] == "pack-click-001")
    for key in ("id", "title", "kind", "category", "tags", "roles", "moods", "author", "source_url", "path", "bytes", "sha256", "duration", "license"):
        assert key in a
    assert set(a["license"]) == {"id", "url", "attribution_required", "attribution"}
    assert "style_hints" not in a
    assert lock["totals"]["by_kind"] == {"sfx": 4, "transition": 1, "stinger": 1, "music": 1}
    assert lock["totals"]["attribution_required"] == 2


def test_non_ascii_tags_are_dropped(catalog):
    lock = build_lock.build(catalog, expected=None)
    assert all(t.isascii() for a in lock["assets"] for t in a["tags"])
    assert "click" in next(x for x in lock["assets"] if x["id"] == "pack-click-001")["tags"]


def test_attribution_is_normalized_and_keeps_names_and_links(catalog):
    lock = build_lock.build(catalog, expected=None)
    music = next(x for x in lock["assets"] if x["kind"] == "music")
    text = music["license"]["attribution"]
    assert text.splitlines()[0] == '"Test Track" Some Composer (example.org)'
    assert "Library copy" not in text and "unchanged" not in text
    assert "Source: https://example.org/music?isrc=USABC1234567" in text
    rim = next(x for x in lock["assets"] if x["id"] == "pack-rimshot")
    assert rim["license"]["attribution"] == "Pack - Some Author (CC-BY-3.0)."
    assert not any(ch in build_lock.dumps(lock) for ch in build_lock.LONG_DASHES)


def test_music_gets_moods_bpm_and_isrc(catalog):
    lock = build_lock.build(catalog, expected=None)
    music = next(x for x in lock["assets"] if x["kind"] == "music")
    assert music["moods"] == ["calm", "warm"]
    assert music["bpm"] == 82 and music["isrc"] == "USABC1234567"
    assert next(x for x in lock["assets"] if x["id"] == "pack-rain-loop")["loop"] is True


@pytest.mark.parametrize("mutate, message", [
    (lambda a: a["license"].update(id="CC-BY-NC-4.0"), "allowlist"),
    (lambda a: a["license"].update(attribution_required=True), "attribution_required"),
    (lambda a: a["license"].update(commercial_use=False), "commercial_use"),
    (lambda a: a.update(path="audio/../../etc/passwd"), "unsafe asset path"),
    (lambda a: a.update(path="/tmp/x.ogg"), "unsafe asset path"),
    (lambda a: a.update(path="other/x.ogg"), "unsafe asset path"),
    (lambda a: a.update(sha256="abc"), "sha256"),
    (lambda a: a.update(bytes=0), "byte size"),
    (lambda a: a.update(kind="voice"), "unknown kind"),
    (lambda a: a.update(id="Bad Id"), "bad asset id"),
])
def test_build_fails_closed(catalog, mutate, message):
    mutate(catalog["assets"][0])
    with pytest.raises(LockError, match=message):
        build_lock.build(catalog, expected=None)


def test_attribution_required_without_text_fails(catalog):
    rim = next(a for a in catalog["assets"] if a["id"] == "pack-rimshot")
    rim["license"]["attribution"] = "Original audio unchanged."
    with pytest.raises(LockError, match="no attribution text"):
        build_lock.build(catalog, expected=None)


def test_duplicate_ids_and_wrong_totals_fail(catalog):
    with pytest.raises(LockError, match="totals differ"):
        build_lock.build(catalog)  # the real expected totals
    catalog["assets"].append(catalog_asset("pack-click-001"))
    with pytest.raises(LockError, match="duplicate"):
        build_lock.build(catalog, expected=None)


def test_a_branch_name_is_not_a_pin(catalog):
    with pytest.raises(LockError, match="40 character"):
        build_lock.build(catalog, commit="main", expected=None)


def test_dumps_round_trips_one_asset_per_line(catalog):
    lock = build_lock.build(catalog, expected=None)
    text = build_lock.dumps(lock)
    assert json.loads(text) == lock
    assert sum(1 for line in text.splitlines() if line.startswith('  {"id"')) == len(lock["assets"])


def test_the_committed_lock_is_sane():
    lock = json.loads((ROOT / "sound" / "library.lock.json").read_text())
    assert lock["totals"]["assets"] == len(lock["assets"]) == 890
    assert lock["totals"]["by_license"] == {"CC0-1.0": 825, "CC-BY-3.0": 6, "CC-BY-4.0": 59}
    assert len(lock["source"]["commit"]) == 40
    for a in lock["assets"]:
        assert a["path"].startswith("audio/") and ".." not in a["path"]
        assert a["license"]["id"] in lock["licenses"]
        assert not a["license"]["attribution_required"] or a["license"]["attribution"]
    music = [a for a in lock["assets"] if a["kind"] == "music"]
    assert len(music) == 31 and all(a["license"]["attribution_required"] and a.get("isrc") for a in music)


def write_lock(tmp_path, lock):
    path = tmp_path / "library.lock.json"
    path.write_text(json.dumps(lock))
    return path


def test_load_lock_accepts_the_committed_lock_and_a_built_one(catalog, tmp_path):
    real = library.load_lock(ROOT / "sound" / "library.lock.json")
    assert len(real["by_id"]) == 890
    library.check_source(json.loads((ROOT / "sound" / "library.lock.json").read_text()))  # not just a cached copy
    built = library.load_lock(write_lock(tmp_path, build_lock.build(catalog, expected=None)))
    assert "pack-click-001" in built["by_id"]


GOOD = "https://raw.githubusercontent.com/{repo}/{commit}/{folder}/"


@pytest.mark.parametrize("change, message", [
    (dict(base_url="https://example.org/evil/"), "base_url"),
    (dict(base_url=GOOD.format(repo=build_lock.REPO, commit=build_lock.COMMIT, folder=build_lock.FOLDER) + "x/"), "base_url"),
    (dict(commit=build_lock.COMMIT[:12]), "40 lowercase hex"),
    (dict(commit=build_lock.COMMIT.upper()), "40 lowercase hex"),
    (dict(commit="main"), "40 lowercase hex"),
    (dict(folder="assets/../../other"), "unsafe folder"),
    (dict(folder="assets?ref=main"), "unsafe folder"),
    (dict(folder="/assets"), "unsafe folder"),
    (dict(folder=""), "unsafe folder"),
    (dict(repo="someone/../else"), "bad repo"),
    (dict(repo="no-slash"), "bad repo"),
])
def test_load_lock_refuses_a_bad_source(catalog, tmp_path, change, message):
    lock = build_lock.build(catalog, expected=None)
    src = lock["source"]
    src.update(change)
    if "base_url" not in change:  # keep base_url consistent so the field check itself must fire
        src["base_url"] = GOOD.format(**{k: src[k] for k in ("repo", "commit", "folder")})
    with pytest.raises(library.LibraryError, match=f"lock entry 'source'.*{message}"):
        library.load_lock(write_lock(tmp_path, lock))


def test_load_lock_refuses_a_lock_without_source(catalog, tmp_path):
    lock = build_lock.build(catalog, expected=None)
    del lock["source"]
    with pytest.raises(library.LibraryError, match="lock entry 'source'"):
        library.load_lock(write_lock(tmp_path, lock))
