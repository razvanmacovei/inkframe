"""The sound library: a lockfile in git, the audio in a cache outside the repo.

    inkframe sounds fetch [--kind sfx,transition,stinger] [--ids a b ...] [--all]
    inkframe sounds verify [--kind ...] [--ids ...]
    inkframe sounds search <words> [--kind k] [--limit n]
    inkframe sounds show <id>
    inkframe sounds recommend --intent <name> [--mood m ...] [--tags t ...] [-n 5]
    inkframe sounds intents
    inkframe sounds status

sound/library.lock.json pins one upstream commit and lists every asset with its byte size,
sha256 and license. `fetch` downloads with plain GET requests from the pinned commit into
~/.cache/inkframe/sounds/<path> (override: INKFRAME_SOUND_CACHE), checks size and sha256 of
every file, and fails closed: a file that does not match is deleted and the command exits 1.
A download that announces or sends more bytes than the lock says is cut off. The cache folders
are private (0700), and a cache folder that is a symlink or belongs to another user is refused.
Nothing is ever written inside the engine repo. The default fetch set is sfx, transitions and
stingers; music is fetched one track at a time when the mixer first uses it.

`recommend` scores assets against an intent from sound/profiles.json. When the library has
nothing for an intent it says so (a gap) and returns nothing. It never substitutes another file.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path, PurePosixPath
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
HOME = HERE.parent
LOCK_PATH = HERE / "library.lock.json"
PROFILES_PATH = HERE / "profiles.json"
EAGER_KINDS = ("sfx", "transition", "stinger")
KINDS = EAGER_KINDS + ("music",)
CHANNELS = ("cues", "beds", "music")
USER_AGENT = "inkframe-sound-fetch"


class LibraryError(Exception):
    pass


# lock and profiles ------------------------------------------------------------------------
_CACHE = {}


def load_lock(path=None):
    path = Path(path or LOCK_PATH)
    key = ("lock", str(path))
    if key not in _CACHE:
        if not path.exists():
            raise LibraryError(f"no lockfile at {path} (run sound/tools/build_lock.py)")
        lock = json.loads(path.read_text(encoding="utf-8"))
        check_source(lock)
        lock["by_id"] = {a["id"]: a for a in lock["assets"]}
        _CACHE[key] = lock
    return _CACHE[key]


_REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9._-]+")
_COMMIT = re.compile(r"[0-9a-f]{40}")


def check_source(lock):
    """The lock's source block must pin one commit of one repo: base_url is exactly the raw
    GitHub URL of repo, commit and folder, so no asset URL can point anywhere else."""
    src = lock.get("source")
    if not isinstance(src, dict):
        raise LibraryError("lock entry 'source': missing")
    repo, commit, folder, base = (src.get(k) for k in ("repo", "commit", "folder", "base_url"))
    if not isinstance(repo, str) or not _REPO.fullmatch(repo) or ".." in repo:
        raise LibraryError(f"lock entry 'source': bad repo {repo!r}")
    if not isinstance(commit, str) or not _COMMIT.fullmatch(commit):
        raise LibraryError(f"lock entry 'source': commit must be 40 lowercase hex characters (got {commit!r})")
    if not isinstance(folder, str) or not folder or folder.startswith("/") or any(bad in folder for bad in ("..", "?", "#", "\\")):
        raise LibraryError(f"lock entry 'source': unsafe folder {folder!r}")
    want = f"https://raw.githubusercontent.com/{repo}/{commit}/{folder}/"
    if base != want:
        raise LibraryError(f"lock entry 'source': base_url {base!r} is not {want!r}")


def load_profiles(path=None):
    path = Path(path or PROFILES_PATH)
    key = ("profiles", str(path))
    if key not in _CACHE:
        _CACHE[key] = json.loads(path.read_text(encoding="utf-8"))
    return _CACHE[key]


def get_asset(asset_id, lock=None):
    return (lock or load_lock())["by_id"].get(asset_id)


def find_intent(name, channel=None, profiles=None):
    """(channel, canonical name, definition) of an intent, or None. Aliases are resolved."""
    profiles = profiles or load_profiles()
    name = profiles.get("aliases", {}).get(name, name)
    for ch in ([channel] if channel else CHANNELS):
        if name in profiles.get(ch, {}):
            return ch, name, profiles[ch][name]
    return None


def intent_names(channel, profiles=None):
    return sorted((profiles or load_profiles()).get(channel, {}))


# cache ------------------------------------------------------------------------------------
def cache_dir():
    """The cache folder. Never inside the engine repo."""
    raw = os.environ.get("INKFRAME_SOUND_CACHE")
    p = Path(os.path.abspath(Path(raw).expanduser() if raw else Path.home() / ".cache" / "inkframe" / "sounds"))
    p = p.parent.resolve() / p.name  # the folder itself is not resolved: a symlink there is refused on write
    real = p.resolve()
    if p == HOME or HOME in p.parents or real == HOME or HOME in real.parents:
        raise LibraryError(f"the sound cache must be outside the engine repo (got {p})")
    return p


def asset_file(asset, cache=None):
    rel = PurePosixPath(asset["path"])
    if rel.is_absolute() or ".." in rel.parts:
        raise LibraryError(f"unsafe asset path in the lock: {asset['path']!r}")
    return (cache or cache_dir()).joinpath(*rel.parts)


def _private_dir(path, parents=False):
    """Create path as a 0700 folder if missing, then refuse it when it is a symlink, not a
    folder, or not owned by the current user. Checks the folder itself, never its parents."""
    try:
        path.mkdir(mode=0o700, parents=parents)
    except FileExistsError:
        pass
    st = os.lstat(path)
    if stat.S_ISLNK(st.st_mode):
        raise LibraryError(f"refusing the sound cache folder {path}: it is a symlink")
    if not stat.S_ISDIR(st.st_mode):
        raise LibraryError(f"refusing the sound cache folder {path}: not a folder")
    if hasattr(os, "getuid") and st.st_uid != os.getuid():
        raise LibraryError(f"refusing the sound cache folder {path}: owned by another user")


def prepare_dirs(asset, cache):
    """Create (or check) every folder from the cache root down to the asset's folder."""
    rel = asset_file(asset, cache).relative_to(cache)
    _private_dir(cache, parents=True)
    d = cache
    for part in rel.parts[:-1]:
        d = d / part
        _private_dir(d)


def asset_url(asset, lock=None):
    return (lock or load_lock())["source"]["base_url"] + quote(asset["path"])


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_file(asset, cache=None):
    """'ok', 'missing', 'size' or 'hash' for the cached copy of an asset."""
    f = asset_file(asset, cache)
    if not f.is_file():
        return "missing"
    if f.stat().st_size != asset["bytes"]:
        return "size"
    return "ok" if sha256_file(f) == asset["sha256"] else "hash"


def select_assets(lock=None, kinds=None, ids=None, everything=False):
    lock = lock or load_lock()
    if ids:
        missing = [i for i in ids if i not in lock["by_id"]]
        if missing:
            raise LibraryError(f"unknown asset id: {', '.join(missing)}")
        return [lock["by_id"][i] for i in ids]
    kinds = KINDS if everything else tuple(kinds or EAGER_KINDS)
    bad = [k for k in kinds if k not in KINDS]
    if bad:
        raise LibraryError(f"unknown kind: {', '.join(bad)} (have: {', '.join(KINDS)})")
    return [a for a in lock["assets"] if a["kind"] in kinds]


# fetch ------------------------------------------------------------------------------------
def http_download(url, dest, session=None, max_bytes=None):
    """One plain GET, streamed to dest. No credentials, no cookies, no environment proxies.
    With max_bytes, a larger Content-Length is refused before reading and the stream is cut
    off as soon as more than max_bytes arrive."""
    import requests

    own = session is None
    if own:
        session = requests.Session()
        session.trust_env = False  # no ~/.netrc, no proxy or token picked up from the environment
    try:
        for attempt in range(5):
            headers = {"User-Agent": USER_AGENT, "Accept": "*/*", "Accept-Encoding": "identity"}
            with session.get(url, headers=headers, stream=True, timeout=(10, 60), allow_redirects=False) as r:
                if r.status_code in (429, 500, 502, 503, 504) and attempt < 4:
                    wait = float(r.headers.get("Retry-After") or 0) if (r.headers.get("Retry-After") or "").isdigit() else 0
                    time.sleep(max(wait, 1.5 * 2 ** attempt))
                    continue
                if r.status_code != 200:
                    raise LibraryError(f"HTTP {r.status_code} for {url}")
                if max_bytes is not None:
                    announced = (r.headers.get("Content-Length") or "").strip()
                    if announced and (not announced.isdigit() or int(announced) > max_bytes):
                        raise LibraryError(f"{url}: Content-Length {announced} is more than the {max_bytes} bytes the lock allows")
                got = 0
                with open(dest, "wb") as f:
                    for chunk in r.iter_content(1 << 16):
                        got += len(chunk)
                        if max_bytes is not None and got > max_bytes:
                            raise LibraryError(f"{url}: more than the {max_bytes} bytes the lock allows, download aborted")
                        f.write(chunk)
                return
    finally:
        if own:
            session.close()


def fetch_one(asset, cache, download=None, lock=None):
    """Make one asset present and verified in the cache. Returns 'cached' or 'fetched'.
    Raises LibraryError and leaves no file behind when the bytes do not match the lock."""
    dest = asset_file(asset, cache)
    state = check_file(asset, cache)
    if state == "ok":
        return "cached"
    part, done = None, False
    try:
        prepare_dirs(asset, cache)
        if state != "missing":
            dest.unlink()
        fd, name = tempfile.mkstemp(prefix=f".{dest.name}.", suffix=".part", dir=dest.parent)
        os.close(fd)
        part = Path(name)
        url = asset_url(asset, lock)
        if download:
            download(url, part)
        else:
            http_download(url, part, max_bytes=asset["bytes"])
        size = part.stat().st_size if part.exists() else -1
        if size != asset["bytes"]:
            raise LibraryError(f"{asset['id']}: got {size} bytes, the lock says {asset['bytes']}")
        digest = sha256_file(part)
        if digest != asset["sha256"]:
            raise LibraryError(f"{asset['id']}: sha256 {digest[:16]}... does not match the lock")
        os.replace(part, dest)
        done = True
    except LibraryError:
        raise
    except Exception as e:
        raise LibraryError(f"{asset['id']}: {type(e).__name__}: {e}") from e
    finally:
        if part is not None and not done:
            part.unlink(missing_ok=True)
    return "fetched"


def free_gb(path):
    p = Path(path)
    while not p.exists():
        p = p.parent
    return shutil.disk_usage(p).free / 1e9


def fetch(assets, cache=None, download=None, workers=6, min_free_gb=3.0, log=print, lock=None):
    """Fetch and verify a list of assets. Returns (counts, failures). Resumable: files that are
    already present and correct are skipped. Stops before writing when the disk is too full."""
    cache = cache or cache_dir()
    todo = [a for a in assets if check_file(a, cache) != "ok"]
    counts = {"cached": len(assets) - len(todo), "fetched": 0, "failed": 0}
    failures = []
    if not todo:
        return counts, failures
    need_gb = sum(a["bytes"] for a in todo) / 1e9
    have_gb = free_gb(cache)
    if have_gb - need_gb < min_free_gb:
        raise LibraryError(f"not fetching: {have_gb:.1f} GB free, {need_gb:.2f} GB to download, and {min_free_gb:g} GB must stay free")
    log(f"fetching {len(todo)} file(s), {need_gb * 1000:.1f} MB, into {cache}")

    def work(asset):
        try:
            return asset, fetch_one(asset, cache, download, lock), None
        except LibraryError as e:
            return asset, "failed", str(e)

    done = 0
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        for asset, state, err in pool.map(work, todo):
            counts[state] += 1
            done += 1
            if err:
                failures.append(err)
                log(f"FAIL {err}")
            elif done % 100 == 0:
                log(f"  {done}/{len(todo)}")
    return counts, failures


def ensure(asset_ids, cache=None, download=None, log=print, lock=None, min_free_gb=3.0):
    """Used by the mixer: make these assets present, fetching the missing ones. Returns
    {id: path}. Raises LibraryError when one cannot be fetched and verified."""
    lock = lock or load_lock()
    cache = cache or cache_dir()
    assets = select_assets(lock, ids=list(dict.fromkeys(asset_ids))) if asset_ids else []
    counts, failures = fetch(assets, cache, download, workers=4, min_free_gb=min_free_gb, log=log, lock=lock)
    if failures:
        raise LibraryError("could not fetch: " + "; ".join(failures))
    return {a["id"]: asset_file(a, cache) for a in assets}


def verify(assets, cache=None):
    """{state: [ids]} for the given assets. A wrong file is reported, never repaired here."""
    cache = cache or cache_dir()
    out = {"ok": [], "missing": [], "size": [], "hash": []}
    for a in assets:
        out[check_file(a, cache)].append(a["id"])
    return out


def status(lock=None, cache=None):
    """Per kind: how many files are in the cache with the right byte size. Size-checked only,
    not hashed (that is what verify does)."""
    lock = lock or load_lock()
    cache = cache or cache_dir()
    rows = {}
    for kind in KINDS:
        assets = [a for a in lock["assets"] if a["kind"] == kind]
        have = [a for a in assets if asset_file(a, cache).is_file() and asset_file(a, cache).stat().st_size == a["bytes"]]
        rows[kind] = {"assets": len(assets), "cached": len(have), "bytes": sum(a["bytes"] for a in assets), "cached_bytes": sum(a["bytes"] for a in have)}
    return rows


# search and recommend -----------------------------------------------------------------------
def _words(text):
    return [w for w in "".join(c.lower() if c.isalnum() else " " for c in text).split() if w]


def search(words, kind=None, limit=20, lock=None):
    """Assets matching every word, best first. Returns [(score, asset)]."""
    lock = lock or load_lock()
    query = [w for q in words for w in _words(q)]
    out = []
    for a in lock["assets"]:
        if kind and a["kind"] != kind:
            continue
        tags = {w for t in a["tags"] for w in _words(t)}
        cat = set(_words(a["category"]))
        roles = {w for r in a["roles"] for w in _words(r)}
        title = set(_words(a["title"]))
        rest = set(_words(a["id"])) | set(_words(a["author"])) | set(a["moods"]) | {a["kind"]}
        score = 0
        for w in query:
            s = 3 * (w in tags) + 3 * (w in cat) + 2 * (w in title) + 2 * (w in roles) + (w in rest)
            if not s:
                score = 0
                break
            score += s
        if score:
            out.append((score, a))
    out.sort(key=lambda x: (-x[0], x[1]["id"]))
    return out[:limit] if limit else out


def matches(asset, select):
    """Hard filters of a selector (see sound/profiles.json)."""
    if select.get("kinds") and asset["kind"] not in select["kinds"]:
        return False
    roles, cats = select.get("roles"), select.get("categories")
    if (roles or cats) and not (set(roles or []) & set(asset["roles"]) or asset["category"] in (cats or [])):
        return False
    if select.get("tags_any") and not set(select["tags_any"]) & set(asset["tags"]):
        return False
    if asset["duration"] > select.get("max_duration", 1e9) or asset["duration"] < select.get("min_duration", 0):
        return False
    return True


def score(asset, select, moods=(), tags=()):
    s = 10 * bool(set(select.get("roles") or []) & set(asset["roles"]))
    s += 6 * (asset["category"] in (select.get("categories") or []))
    s += 2 * len(set(select.get("tags_any") or []) & set(asset["tags"]))
    s += 3 * len(set(select.get("prefer_tags") or []) & set(asset["tags"]))
    s -= 8 * len(set(select.get("avoid_tags") or []) & set(asset["tags"]))
    s += 5 * len(set(select.get("moods") or []) & set(asset["moods"]))
    s += 4 * len(set(moods) & set(asset["moods"]))
    hay = set(asset["tags"]) | set(_words(asset["title"])) | set(_words(asset["category"]))
    s += 4 * len({t.lower() for t in tags} & hay)
    s += 1 * (not asset["license"]["attribution_required"])  # among equals, prefer a file that needs no credit
    return s


def recommend(intent, moods=(), tags=(), n=5, channel=None, lock=None, profiles=None):
    """Scored candidates for an intent.

    Returns {"intent", "channel", "candidates": [(score, asset)], "gap": None or a reason}.
    A gap means the library has nothing suitable; the caller must not substitute another file.
    """
    lock = lock or load_lock()
    found = find_intent(intent, channel, profiles)
    if not found:
        raise LibraryError(f"unknown intent '{intent}'" + (f" for {channel}" if channel else "") + " (see: inkframe sounds intents)")
    ch, name, definition = found
    out = {"intent": name, "channel": ch, "candidates": [], "gap": None, "definition": definition}
    select = definition.get("select")
    if not select:
        out["gap"] = definition.get("gap") or f"the library has nothing for '{name}'"
        return out
    cands = [(score(a, select, moods, tags), a) for a in lock["assets"] if matches(a, select)]
    if tags:
        cands = [c for c in cands if {t.lower() for t in tags} & (set(c[1]["tags"]) | set(_words(c[1]["title"])) | set(_words(c[1]["category"])))]
    cands.sort(key=lambda x: (-x[0], x[1]["id"]))
    out["candidates"] = cands[:n] if n else cands
    if not cands:
        out["gap"] = f"no asset matches '{name}'" + (f" with tags {', '.join(tags)}" if tags else "")
    return out


# command line -------------------------------------------------------------------------------
def _row(a, s=None):
    credit = "credit" if a["license"]["attribution_required"] else "      "
    lead = f"{s:>4} " if s is not None else ""
    return f"{lead}{a['id']:<58} {a['kind']:<10} {a['duration']:>7.2f}s {a['license']['id']:<9} {credit} {a['category']}"


def _kinds(text):
    return [k.strip() for k in text.split(",") if k.strip()] if text else None


def main(argv=None):
    ap = argparse.ArgumentParser(prog="inkframe sounds", description="The Inkframe sound library")
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch", help="download and verify assets into the cache")
    f.add_argument("--kind", help="comma list of sfx,transition,stinger,music (default: sfx,transition,stinger)")
    f.add_argument("--ids", nargs="+")
    f.add_argument("--all", action="store_true", help="everything, music included")
    f.add_argument("--workers", type=int, default=6)
    f.add_argument("--min-free-gb", type=float, default=3.0)
    v = sub.add_parser("verify", help="check the cached files against the lock")
    v.add_argument("--kind")
    v.add_argument("--ids", nargs="+")
    v.add_argument("--all", action="store_true", help="require every asset of the lock, music included")
    s = sub.add_parser("search", help="find assets by words")
    s.add_argument("words", nargs="+")
    s.add_argument("--kind")
    s.add_argument("--limit", type=int, default=20)
    sh = sub.add_parser("show", help="print one asset")
    sh.add_argument("id")
    r = sub.add_parser("recommend", help="scored candidates for an intent")
    r.add_argument("--intent", required=True)
    r.add_argument("--mood", nargs="+", default=[])
    r.add_argument("--tags", nargs="+", default=[])
    r.add_argument("-n", type=int, default=5)
    sub.add_parser("intents", help="list every intent")
    sub.add_parser("status", help="what is cached (size-checked, run verify for sha256)")
    args = ap.parse_args(argv)

    try:
        lock = load_lock()
        if args.cmd == "fetch":
            assets = select_assets(lock, _kinds(args.kind), args.ids, args.all)
            counts, failures = fetch(assets, workers=args.workers, min_free_gb=args.min_free_gb)
            print(f"fetch: {counts['fetched']} fetched, {counts['cached']} already cached, {counts['failed']} failed ({len(assets)} asset(s), {sum(a['bytes'] for a in assets) / 1e6:.1f} MB)")
            return 1 if failures else 0
        if args.cmd == "verify":
            explicit = bool(args.kind or args.ids or args.all)
            assets = select_assets(lock, _kinds(args.kind), args.ids, args.all or not explicit)
            rep = verify(assets)
            bad = rep["size"] + rep["hash"]
            for i in bad:
                print(f"FAIL {i}: the cached file does not match the lock (run: inkframe sounds fetch --ids {i})")
            # with no selection, a file that was never fetched is fine; a selected one must be there
            missing_fails = explicit and rep["missing"]
            for i in (rep["missing"] if missing_fails else []):
                print(f"FAIL {i}: not in the cache")
            print(f"verify: {len(rep['ok'])} ok, {len(rep['missing'])} not cached, {len(bad)} wrong, of {len(assets)} asset(s) in {cache_dir()}")
            return 1 if bad or missing_fails else 0
        if args.cmd == "search":
            hits = search(args.words, args.kind, args.limit, lock)
            for sc, a in hits:
                print(_row(a, sc))
            print(f"search: {len(hits)} result(s)" + ("" if hits else " (nothing matches every word)"))
            return 0
        if args.cmd == "show":
            a = get_asset(args.id, lock)
            if not a:
                raise LibraryError(f"unknown asset id: {args.id}")
            print(json.dumps({**a, "cached": check_file(a), "file": str(asset_file(a)), "url": asset_url(a, lock)}, indent=1, ensure_ascii=False))
            return 0
        if args.cmd == "recommend":
            rec = recommend(args.intent, args.mood, args.tags, args.n, lock=lock)
            d = rec["definition"]
            print(f"{rec['intent']} ({rec['channel']}): {d.get('help', '')}")
            if rec["gap"]:
                print(f"GAP {rec['gap']}" + (f" Synth stand-in: {d['synth']}." if d.get("synth") else ""))
                return 2
            for sc, a in rec["candidates"]:
                print(_row(a, sc))
            return 0
        if args.cmd == "intents":
            profiles = load_profiles()
            for ch in CHANNELS:
                print(f"{ch}:")
                for name in intent_names(ch, profiles):
                    d = profiles[ch][name]
                    lib = "library" if d.get("select") else "GAP    "
                    print(f"  {name:<12} {lib} synth: {str(d.get('synth') or 'none'):<9} {d.get('help', '')}")
            return 0
        if args.cmd == "status":
            rows = status(lock)
            for kind, r in rows.items():
                print(f"{kind:<11} {r['cached']:>4}/{r['assets']:<4} cached (size-checked)  {r['cached_bytes'] / 1e6:>7.1f} of {r['bytes'] / 1e6:>6.1f} MB")
            print(f"cache: {cache_dir()}  (pinned commit {lock['source']['commit'][:12]}, {free_gb(cache_dir()):.1f} GB free)")
            return 0
    except LibraryError as e:
        print(f"sounds: FAIL {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
