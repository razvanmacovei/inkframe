import json
import os
import stat

import pytest

import library
from library import LibraryError
from conftest import ROOT, fake_bytes

REAL_DOWNLOAD = library.http_download  # taken before the autouse fixture replaces it


class FakeResponse:
    def __init__(self, chunks, headers, status=200):
        self.chunks, self.headers, self.status_code = chunks, headers, status
        self.sent = 0

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def iter_content(self, size):
        for c in self.chunks:
            self.sent += 1
            yield c


class FakeSession:
    """Stands in for requests.Session: serves canned chunks, never opens a socket."""
    def __init__(self, chunks, headers=None):
        self.response = FakeResponse(chunks, headers or {})
        self.requests = []

    def get(self, url, **kw):
        self.requests.append((url, kw))
        return self.response


def serve(monkeypatch, session):
    """Route fetch_one's default download through the real http_download and a fake session."""
    monkeypatch.setattr(library, "http_download", lambda url, dest, max_bytes=None: REAL_DOWNLOAD(url, dest, session=session, max_bytes=max_bytes))


def leftovers(root):
    return [p for p in root.rglob("*") if p.is_file()]


def test_fetch_verifies_and_is_resumable(lock, tmp_path, downloader):
    assets = library.select_assets(lock)
    assert {a["kind"] for a in assets} == {"sfx", "transition", "stinger"}  # music is not in the eager set
    counts, failures = library.fetch(assets, tmp_path, downloader, workers=2, min_free_gb=0, log=lambda *_: None, lock=lock)
    assert counts == {"cached": 0, "fetched": len(assets), "failed": 0} and not failures
    assert library.verify(assets, tmp_path)["ok"] == [a["id"] for a in assets]
    assert not list(tmp_path.rglob("*.part"))
    calls = len(downloader.calls)
    counts, _ = library.fetch(assets, tmp_path, downloader, min_free_gb=0, log=lambda *_: None, lock=lock)
    assert counts["cached"] == len(assets) and len(downloader.calls) == calls


@pytest.mark.parametrize("how", ["corrupt", "truncate"])
def test_a_mismatch_deletes_the_file_and_fails(lock, tmp_path, downloader, how):
    getattr(downloader, how).add("pack-click-002")
    assets = library.select_assets(lock)
    counts, failures = library.fetch(assets, tmp_path, downloader, workers=1, min_free_gb=0, log=lambda *_: None, lock=lock)
    assert counts["failed"] == 1 and len(failures) == 1 and "pack-click-002" in failures[0]
    bad = library.asset_file(lock["by_id"]["pack-click-002"], tmp_path)
    assert not bad.exists() and not bad.with_name(bad.name + ".part").exists()
    assert library.check_file(lock["by_id"]["pack-click-001"], tmp_path) == "ok"
    with pytest.raises(LibraryError, match="pack-click-002"):
        library.ensure(["pack-click-002"], tmp_path, downloader, log=lambda *_: None, lock=lock, min_free_gb=0)


def test_a_tampered_cached_file_is_reported_and_replaced(lock, tmp_path, downloader):
    a = lock["by_id"]["pack-swish-1"]
    library.fetch([a], tmp_path, downloader, min_free_gb=0, log=lambda *_: None, lock=lock)
    f = library.asset_file(a, tmp_path)
    f.write_bytes(fake_bytes("something else"))
    assert library.check_file(a, tmp_path) == "hash"
    f.write_bytes(b"short")
    assert library.verify([a], tmp_path)["size"] == [a["id"]]
    assert library.fetch_one(a, tmp_path, downloader, lock) == "fetched"
    assert library.check_file(a, tmp_path) == "ok"


def test_fetch_stops_when_the_disk_is_too_full(lock, tmp_path, downloader):
    with pytest.raises(LibraryError, match="not fetching"):
        library.fetch(library.select_assets(lock), tmp_path, downloader, min_free_gb=1e9, log=lambda *_: None, lock=lock)
    assert not downloader.calls


def test_the_cache_is_never_inside_the_repo(monkeypatch, tmp_path):
    monkeypatch.setenv("INKFRAME_SOUND_CACHE", str(ROOT / "sound" / "cache"))
    with pytest.raises(LibraryError, match="outside the engine repo"):
        library.cache_dir()
    monkeypatch.setenv("INKFRAME_SOUND_CACHE", str(tmp_path))
    assert library.cache_dir() == tmp_path.resolve()
    link = tmp_path / "into-repo"
    link.symlink_to(ROOT / "sound")
    monkeypatch.setenv("INKFRAME_SOUND_CACHE", str(link))
    with pytest.raises(LibraryError, match="outside the engine repo"):
        library.cache_dir()  # a symlink into the repo is caught here, not only on write


def test_unsafe_lock_paths_are_refused(tmp_path):
    with pytest.raises(LibraryError, match="unsafe"):
        library.asset_file({"path": "../outside.ogg"}, tmp_path)


def test_urls_come_from_the_pinned_commit_and_are_quoted(lock):
    a = dict(lock["by_id"]["pack-click-001"], path="audio/a pack/x 1.ogg")
    assert library.asset_url(a, lock) == lock["source"]["base_url"] + "audio/a%20pack/x%201.ogg"


def test_unknown_ids_and_kinds_are_errors(lock):
    with pytest.raises(LibraryError, match="unknown asset id"):
        library.select_assets(lock, ids=["nope"])
    with pytest.raises(LibraryError, match="unknown kind"):
        library.select_assets(lock, kinds=["voice"])
    assert len(library.select_assets(lock, everything=True)) == len(lock["assets"])


def test_search_needs_every_word_and_ranks_tags_first(lock):
    hits = library.search(["click"], lock=lock)
    assert [a["id"] for _, a in hits][0] == "pack-click-001"  # tag and title both match
    assert library.search(["click", "rain"], lock=lock) == []
    assert [a["id"] for _, a in library.search(["rain"], lock=lock)] == ["pack-rain-loop"]
    assert [a["id"] for _, a in library.search(["pack"], kind="stinger", lock=lock)] == ["pack-jingle-1"]


def test_recommend_scores_and_orders(lock):
    rec = library.recommend("diagram", lock=lock)
    assert rec["channel"] == "cues" and rec["gap"] is None
    ids = [a["id"] for _, a in rec["candidates"]]
    assert ids == ["pack-click-001", "pack-click-002"]  # equal score, then by id
    scores = [s for s, _ in rec["candidates"]]
    assert scores == sorted(scores, reverse=True)
    music = library.recommend("warm", lock=lock)
    assert music["channel"] == "music" and [a["id"] for _, a in music["candidates"]] == ["bgm-test-track"]


def test_recommend_prefers_files_that_need_no_credit(lock):
    select = {"kinds": ["sfx"], "roles": ["diagram-feedback", "comic-reaction"]}
    free, credit = lock["by_id"]["pack-click-001"], lock["by_id"]["pack-rimshot"]
    assert library.score(free, select) == library.score(credit, select) + 1


def test_recommend_reports_a_gap_and_never_substitutes(lock):
    room = library.recommend("room", lock=lock)
    assert room["candidates"] == [] and "room tone" in room["gap"]
    walk = library.recommend("walk", lock=lock)  # the intent exists, this small lock has no footstep
    assert walk["candidates"] == [] and "no asset matches" in walk["gap"]
    with pytest.raises(LibraryError, match="unknown intent"):
        library.recommend("teleport", lock=lock)
    with pytest.raises(LibraryError, match="unknown intent"):
        library.recommend("warm", channel="cues", lock=lock)  # warm is a music intent


def test_aliases_and_tag_hints(lock):
    assert library.find_intent("tension")[1] == "tense"
    assert library.recommend("gag", tags=["nothing-like-this"], lock=lock)["gap"]
    assert [a["id"] for _, a in library.recommend("gag", lock=lock)["candidates"]] == ["pack-rimshot"]


def test_profiles_are_well_formed():
    profiles = json.loads((ROOT / "sound" / "profiles.json").read_text())
    names = [n for ch in library.CHANNELS for n in profiles[ch]]
    assert len(names) == len(set(names)), "an intent name must belong to one channel"
    for alias, target in profiles["aliases"].items():
        assert target in names and alias not in names
    for need in ("opening", "reveal", "reaction", "handoff", "walk", "transition", "diagram", "action", "gag", "payoff", "ending", "paper", "door", "water", "phone", "money"):
        assert need in profiles["cues"]
    assert {"calm", "curious", "tense", "warm", "playful"} <= set(profiles["music"])
    for ch in ("cues", "beds"):
        for name, d in profiles[ch].items():
            assert d.get("help") and "synth" in d and "select" in d
    for name, d in profiles["cues"].items():
        assert d["placement"] in ("overlap", "pause") and d["align"] in ("onset", "peak") and -30 <= d["db"] <= -3


def test_every_library_intent_finds_something_in_the_real_lock():
    profiles = library.load_profiles()
    for ch in library.CHANNELS:
        for name, d in profiles[ch].items():
            rec = library.recommend(name, channel=ch)
            assert bool(rec["candidates"]) == bool(d.get("select")), name


def test_a_too_large_content_length_is_refused_before_reading(lock, tmp_path, monkeypatch):
    a = lock["by_id"]["pack-click-001"]
    session = FakeSession([fake_bytes(a["id"])], {"Content-Length": str(a["bytes"] + 1)})
    serve(monkeypatch, session)
    with pytest.raises(LibraryError, match="Content-Length"):
        library.fetch_one(a, tmp_path, lock=lock)
    assert session.response.sent == 0 and leftovers(tmp_path) == []
    assert session.requests[0][1]["headers"]["Accept-Encoding"] == "identity"


def test_a_stream_overrun_is_aborted_and_leaves_no_file(lock, tmp_path, monkeypatch):
    a = lock["by_id"]["pack-click-001"]
    data = fake_bytes(a["id"])
    chunks = [data, b"x", b"never read", b"never read"]  # no Content-Length: only the count stops it
    session = FakeSession(chunks)
    serve(monkeypatch, session)
    with pytest.raises(LibraryError, match="download aborted"):
        library.fetch_one(a, tmp_path, lock=lock)
    assert session.response.sent == 2  # cut off at the first byte past the lock size
    assert leftovers(tmp_path) == []


def test_the_real_downloader_writes_a_good_file_through_a_temp(lock, tmp_path, monkeypatch):
    a = lock["by_id"]["pack-click-001"]
    data = fake_bytes(a["id"])
    serve(monkeypatch, FakeSession([data[:1000], data[1000:]], {"Content-Length": str(len(data))}))
    assert library.fetch_one(a, tmp_path, lock=lock) == "fetched"
    assert leftovers(tmp_path) == [library.asset_file(a, tmp_path)]
    assert library.check_file(a, tmp_path) == "ok"


def test_the_temp_file_is_made_in_the_destination_folder_and_removed_on_failure(lock, tmp_path):
    a = lock["by_id"]["pack-click-001"]
    seen = []

    def bad_download(url, dest):
        seen.append(dest)
        assert dest.parent == library.asset_file(a, tmp_path).parent and dest.name.endswith(".part") and dest.exists()
        dest.write_bytes(b"partial")
        raise OSError("connection reset")

    with pytest.raises(LibraryError, match="connection reset"):
        library.fetch_one(a, tmp_path, bad_download, lock)
    assert len(seen) == 1 and not seen[0].exists() and leftovers(tmp_path) == []


def test_cache_folders_are_private(lock, tmp_path, downloader):
    cache = tmp_path / "cache"
    a = lock["by_id"]["pack-click-001"]
    library.fetch_one(a, cache, downloader, lock)
    d = library.asset_file(a, cache).parent
    while True:
        assert stat.S_IMODE(os.lstat(d).st_mode) == 0o700, d
        if d == cache:
            break
        d = d.parent


def test_a_symlinked_cache_root_is_refused(lock, tmp_path, downloader, monkeypatch):
    real = tmp_path / "real"
    real.mkdir()
    link = tmp_path / "link"
    link.symlink_to(real)
    a = lock["by_id"]["pack-click-001"]
    with pytest.raises(LibraryError, match="symlink"):
        library.fetch_one(a, link, downloader, lock)
    monkeypatch.setenv("INKFRAME_SOUND_CACHE", str(link))
    assert library.cache_dir() == link  # the folder itself is not resolved away
    with pytest.raises(LibraryError, match="symlink"):
        library.fetch_one(a, library.cache_dir(), downloader, lock)
    assert not downloader.calls and list(real.iterdir()) == []


def test_a_symlinked_cache_subfolder_is_refused(lock, tmp_path, downloader):
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    cache = tmp_path / "cache"
    (cache / "audio").mkdir(parents=True)
    (cache / "audio" / "pack").symlink_to(elsewhere)
    with pytest.raises(LibraryError, match="symlink"):
        library.fetch_one(lock["by_id"]["pack-click-001"], cache, downloader, lock)
    assert not downloader.calls and list(elsewhere.iterdir()) == []


def test_a_cache_folder_owned_by_someone_else_is_refused(lock, tmp_path, downloader, monkeypatch):
    monkeypatch.setattr(library.os, "getuid", lambda: os.lstat(tmp_path).st_uid + 1)
    with pytest.raises(LibraryError, match="another user"):
        library.fetch_one(lock["by_id"]["pack-click-001"], tmp_path, downloader, lock)
    assert not downloader.calls


def test_status_counts_size_checked_files(lock, tmp_path, downloader, monkeypatch, capsys):
    a = lock["by_id"]["pack-click-001"]
    library.fetch_one(a, tmp_path, downloader, lock)
    assert library.status(lock, tmp_path)["sfx"]["cached"] == 1
    monkeypatch.setenv("INKFRAME_SOUND_CACHE", str(tmp_path))
    assert library.main(["status"]) == 0
    out = capsys.readouterr().out
    assert "size-checked" in out and "verified" not in out


def test_an_interrupted_download_leaves_no_temp(lock, tmp_path):
    def interrupted(url, dest):
        dest.write_bytes(b"partial")
        raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        library.fetch_one(lock["by_id"]["pack-click-001"], tmp_path, interrupted, lock)
    assert leftovers(tmp_path) == []


def test_a_folder_error_fails_closed_as_a_library_error(lock, tmp_path, downloader):
    (tmp_path / "audio").write_text("not a folder")
    with pytest.raises(LibraryError, match="not a folder"):
        library.fetch_one(lock["by_id"]["pack-click-001"], tmp_path, downloader, lock)
    (tmp_path / "audio").unlink()
    (tmp_path / "audio").mkdir(mode=0o500)  # mkdir below it raises a plain PermissionError
    try:
        with pytest.raises(LibraryError, match="pack-click-001: PermissionError"):
            library.fetch_one(lock["by_id"]["pack-click-001"], tmp_path, downloader, lock)
    finally:
        (tmp_path / "audio").chmod(0o700)
    assert not downloader.calls
