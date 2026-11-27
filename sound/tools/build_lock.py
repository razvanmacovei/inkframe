"""Build sound/library.lock.json from the upstream library's catalog.json.

    python -I sound/tools/build_lock.py <catalog.json> [--out sound/library.lock.json]
                                        [--repo owner/name] [--commit <sha>] [--folder <path>]

The catalog is third-party data: it is parsed as JSON and nothing in it is executed. The build
fails closed. It stops when a license id is unknown, when the catalog's attribution flag
disagrees with the license, when an attribution text is missing, when a path could escape the
cache, when a hash is malformed, or when the totals differ from the expected ones.

What the lock keeps per asset: id, title, kind, category, tags (ASCII only), roles, moods,
author, source_url, path, bytes, sha256, duration and the license block. Extra fields when the
catalog has them: loop (the source says the file loops), bpm and isrc (music).

What is changed on the way in, and why:
  tags         non-ASCII tags are dropped (the engine is English only)
  style_hints  dropped: they name the upstream project's picture styles. `moods` replaces them,
               derived mechanically from roles, tags and the composer's own "feel" words. Nobody
               listened to the files to assign a mood, so treat moods as a first filter.
  attribution  two edits, both in normalize_attribution(): the long dash the catalog uses as a
               separator becomes " - " (this repo allows no long dash), and the curator's own
               sentences about the library copy ("Original audio unchanged.", "Library copy:
               ...") are removed, because a finished video does change the audio and credits.py
               adds the true changes line. Titles, names, links and license names are untouched.
"""
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path, PurePosixPath

REPO = "kaomei/stickman-video-director"
COMMIT = "10287822ba47579321068da1b93801face9160dd"
FOLDER = "skills/directing-stickman-videos/assets/b-audio-library"

LICENSES = {
    "CC0-1.0": {"url": "https://creativecommons.org/publicdomain/zero/1.0/", "attribution_required": False},
    "CC-BY-3.0": {"url": "https://creativecommons.org/licenses/by/3.0/", "attribution_required": True},
    "CC-BY-4.0": {"url": "https://creativecommons.org/licenses/by/4.0/", "attribution_required": True},
}
KINDS = ("sfx", "transition", "stinger", "music")
EXPECTED = {"assets": 890, "by_kind": {"sfx": 730, "transition": 44, "stinger": 85, "music": 31},
            "by_license": {"CC0-1.0": 825, "CC-BY-3.0": 6, "CC-BY-4.0": 59}}

LONG_DASHES = "".join(chr(c) for c in (0x2014, 0x2013, 0x2012, 0x2015))  # written as code points: this repo holds no long dash
CURATOR = [
    re.compile(r"\n?Library copy:[^\n]*"),
    re.compile(r"\s*(?:Original audio|Original WAV|Original MP3|Downloaded original|Downloaded adapted sample) unchanged\."),
]

# moods, derived mechanically (see the module docstring)
ROLE_MOODS = {
    "warm-bed": ["warm"], "information-bed": ["curious"], "caper-bed": ["curious", "playful"],
    "tension-bed": ["tense"], "comic-bed": ["playful"], "meme-bed": ["playful"], "epic-bed": ["epic"],
    "sad-bed": ["sad"], "pixel-bed": ["retro"], "ancient-bed": ["storybook"],
    "comic-reaction": ["playful"], "comic-punctuation": ["playful"], "vocal-reaction": ["playful"],
    "pixel-action": ["retro"],
}
FEEL_MOODS = {
    "calming": "calm", "relaxed": "calm", "somber": "sad", "mysterious": "curious", "humorous": "playful",
    "bouncy": "playful", "unnerving": "tense", "suspenseful": "tense", "eerie": "tense", "intense": "tense",
    "epic": "epic", "uplifting": "warm",
}
TAG_MOODS = {
    "calm": "calm", "relaxed": "calm", "warm": "warm", "friendly": "warm", "hopeful": "warm",
    "mysterious": "curious", "investigation": "curious", "sneaking": "curious", "suspense": "tense",
    "eerie": "tense", "horror": "tense", "comedy": "playful", "cartoon": "playful", "8bit": "retro",
    "pixel": "retro", "retro-game": "retro", "sad": "sad", "epic": "epic",
}
CATEGORY_MOODS = {
    "weather-storm": ["tense"], "weather-thunder": ["tense"], "weather-rain": ["calm"],
    "nature-ambience": ["calm"], "nature-stream": ["calm"], "nature-birds": ["calm"],
    "water-ambience": ["calm"], "fire": ["calm"],
}
MOOD_ORDER = ["calm", "curious", "tense", "warm", "playful", "epic", "sad", "retro", "storybook"]


class LockError(Exception):
    pass


def normalize_attribution(text):
    """The catalog's attribution text with the two edits described in the module docstring."""
    out = text or ""
    for pat in CURATOR:
        out = pat.sub("", out)
    for ch in LONG_DASHES:
        out = out.replace(f" {ch} ", " - ").replace(ch, "-")
    out = "\n".join(line.strip() for line in out.splitlines() if line.strip())
    return out.strip()


def derive_moods(asset):
    found = []
    for role in asset.get("roles") or []:
        found += ROLE_MOODS.get(role, [])
    for tag in asset.get("tags") or []:
        if tag in TAG_MOODS:
            found.append(TAG_MOODS[tag])
    found += CATEGORY_MOODS.get(asset.get("category"), [])
    feel = ((asset.get("official_metadata") or {}).get("feel") or "").lower()
    for word in re.split(r"[,\s]+", feel):
        if word in FEEL_MOODS:
            found.append(FEEL_MOODS[word])
    return [m for m in MOOD_ORDER if m in found]


def safe_path(path):
    p = PurePosixPath(path)
    if not path or p.is_absolute() or ".." in p.parts or "\\" in path or "\x00" in path or p.parts[0] != "audio":
        raise LockError(f"unsafe asset path: {path!r}")
    return str(p)


def convert(asset):
    aid = asset["id"]
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", aid):
        raise LockError(f"bad asset id: {aid!r}")
    if asset["kind"] not in KINDS:
        raise LockError(f"{aid}: unknown kind {asset['kind']!r}")
    lic = asset.get("license") or {}
    lid = lic.get("id")
    if lid not in LICENSES:
        raise LockError(f"{aid}: license {lid!r} is not on the allowlist {sorted(LICENSES)}")
    required = LICENSES[lid]["attribution_required"]
    if bool(lic.get("attribution_required")) != required:
        raise LockError(f"{aid}: the catalog says attribution_required={lic.get('attribution_required')} for {lid}")
    for flag in ("commercial_use", "redistribution", "modifications_allowed"):
        if lic.get(flag) is not True:
            raise LockError(f"{aid}: the catalog does not grant {flag}")
    attribution = normalize_attribution(lic.get("attribution"))
    if required and not attribution:
        raise LockError(f"{aid}: {lid} requires attribution but the catalog has no attribution text")
    if not re.fullmatch(r"[0-9a-f]{64}", asset.get("sha256") or ""):
        raise LockError(f"{aid}: malformed sha256")
    if not isinstance(asset.get("bytes"), int) or asset["bytes"] <= 0:
        raise LockError(f"{aid}: malformed byte size")
    out = {
        "id": aid,
        "title": asset["title"],
        "kind": asset["kind"],
        "category": asset["category"],
        "tags": [t for t in asset.get("tags") or [] if t.isascii()],
        "roles": list(asset.get("roles") or []),
        "moods": derive_moods(asset),
        "author": asset["author"],
        "source_url": asset["source_url"],
        "path": safe_path(asset["path"]),
        "bytes": asset["bytes"],
        "sha256": asset["sha256"],
        "duration": round(float(asset["duration"]), 3),
        "license": {"id": lid, "url": LICENSES[lid]["url"], "attribution_required": required, "attribution": attribution},
    }
    if asset.get("loopable_from_source"):
        out["loop"] = True
    meta = asset.get("official_metadata") or {}
    if str(meta.get("bpm") or "").isdigit():
        out["bpm"] = int(meta["bpm"])
    isrc = re.search(r"[?&]isrc=([A-Z0-9]{12})\b", asset["source_url"])
    if isrc:
        out["isrc"] = isrc.group(1)
    return out


def build(catalog, repo=REPO, commit=COMMIT, folder=FOLDER, expected=EXPECTED):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise LockError("the commit must be a full 40 character sha, never a branch name")
    assets = [convert(a) for a in catalog["assets"]]
    for key in ("id", "path"):
        dupes = [k for k, n in Counter(a[key] for a in assets).items() if n > 1]
        if dupes:
            raise LockError(f"duplicate {key}: {dupes[:5]}")
    assets.sort(key=lambda a: (KINDS.index(a["kind"]), a["id"]))
    totals = {
        "assets": len(assets),
        "bytes": sum(a["bytes"] for a in assets),
        "by_kind": {k: sum(1 for a in assets if a["kind"] == k) for k in KINDS},
        "bytes_by_kind": {k: sum(a["bytes"] for a in assets if a["kind"] == k) for k in KINDS},
        "by_license": {k: sum(1 for a in assets if a["license"]["id"] == k) for k in LICENSES},
        "attribution_required": sum(1 for a in assets if a["license"]["attribution_required"]),
    }
    if expected:
        for key, want in expected.items():
            if totals[key] != want:
                raise LockError(f"totals differ from the expected ones: {key} is {totals[key]}, expected {want}")
    return {
        "version": 1,
        "source": {
            "repo": repo,
            "commit": commit,
            "folder": folder,
            "base_url": f"https://raw.githubusercontent.com/{repo}/{commit}/{folder}/",
            "catalog_verified_at": catalog.get("verified_at"),
            "note": "The upstream code license (MIT) does not cover the recordings. Each recording keeps the license in its own block.",
        },
        "licenses": LICENSES,
        "totals": totals,
        "assets": assets,
    }


def dumps(lock):
    """One asset per line, so a diff of the lock stays readable."""
    head = {k: v for k, v in lock.items() if k != "assets"}
    text = json.dumps(head, indent=1, ensure_ascii=False)
    rows = ",\n".join("  " + json.dumps(a, ensure_ascii=False, separators=(", ", ": ")) for a in lock["assets"])
    return text[:-2] + ',\n "assets": [\n' + rows + "\n ]\n}\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the sound library lockfile from an upstream catalog.json")
    ap.add_argument("catalog")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "library.lock.json"))
    ap.add_argument("--repo", default=REPO)
    ap.add_argument("--commit", default=COMMIT)
    ap.add_argument("--folder", default=FOLDER)
    ap.add_argument("--no-expect", action="store_true", help="skip the totals check (a different catalog)")
    args = ap.parse_args(argv)
    catalog = json.loads(Path(args.catalog).read_text(encoding="utf-8"))
    try:
        lock = build(catalog, args.repo, args.commit, args.folder, None if args.no_expect else EXPECTED)
    except LockError as e:
        print(f"build_lock: FAIL {e}", file=sys.stderr)
        return 1
    text = dumps(lock)
    if any(ch in text for ch in LONG_DASHES):
        print("build_lock: FAIL a long dash survived in the lock", file=sys.stderr)
        return 1
    Path(args.out).write_text(text, encoding="utf-8")
    t = lock["totals"]
    print(f"build_lock: {t['assets']} assets, {t['bytes'] / 1e6:.1f} MB, {t['by_kind']}, {t['by_license']} -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
