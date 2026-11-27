import pytest

import credits
from credits import CreditsError


def test_only_assets_that_require_it_are_credited(lock):
    text, credited = credits.build(["pack-click-001", "bgm-test-track", "pack-swish-1"], lock)
    assert credited == ["bgm-test-track"]
    lines = text.splitlines()
    assert lines[0] == credits.HEADER
    assert lock["by_id"]["bgm-test-track"]["license"]["attribution"] in text          # word for word
    assert lines[-1] == credits.CHANGES and "excerpted, faded, level-adjusted and mixed under narration" in lines[-1]
    assert "pack-click" not in text and "<" not in text and ">" not in text


def test_nothing_to_credit_gives_an_empty_block(lock):
    assert credits.build(["pack-click-001", "pack-swish-1"], lock) == ("", [])
    assert credits.build([], lock) == ("", [])


def test_the_same_attribution_appears_once(lock):
    twin = dict(lock["by_id"]["pack-rimshot"], id="pack-rimshot-2")
    lock["by_id"]["pack-rimshot-2"] = twin
    text, credited = credits.build(["pack-rimshot-2", "pack-rimshot", "pack-rimshot", "bgm-test-track"], lock)
    assert credited == ["bgm-test-track", "pack-rimshot", "pack-rimshot-2"]
    assert text.count("Pack - Some Author (CC-BY-3.0).") == 1 and text.count(credits.CHANGES) == 1
    assert text == credits.build(["bgm-test-track", "pack-rimshot", "pack-rimshot-2"], lock)[0]   # order of use does not matter


def test_required_attribution_without_text_fails(lock):
    lock["by_id"]["pack-rimshot"]["license"]["attribution"] = "  "
    with pytest.raises(CreditsError, match="requires attribution but the lock has no attribution text"):
        credits.build(["pack-rimshot"], lock)


def test_an_asset_outside_the_lock_fails(lock):
    with pytest.raises(CreditsError, match="not in the lock"):
        credits.build(["mystery-file"], lock)


def test_check_compares_the_file_with_the_manifest(lock):
    text, credited = credits.build(["bgm-test-track", "pack-click-001"], lock)
    manifest = {"assets": [{"id": "bgm-test-track"}, {"id": "pack-click-001"}], "credits": {"text": text}}
    assert credits.check(manifest, text, lock) == []
    assert credits.check(manifest, "  ".join(text.split()), lock) == []                    # whitespace does not matter
    assert any("does not match" in p for p in credits.check(manifest, "", lock))
    assert any("attribution is missing" in p for p in credits.check(manifest, text.replace("Some Composer", "Nobody"), lock))
    assert any("recorded in sound-manifest.json" in p for p in credits.check(dict(manifest, credits={"text": ""}), text, lock))
    assert credits.check({"assets": [{"id": "pack-click-001"}], "credits": {"text": ""}}, "", lock) == []
