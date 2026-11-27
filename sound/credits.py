"""The credit block of a video: credits.md.

credits.md holds exactly the text to paste into the video description, as plain text. It lists
the attribution of every used asset whose license requires one, word for word as the lock has
it, each once, followed by one line that states the changes (a Creative Commons BY license asks
for that). When nothing requires credit the file is empty.

Building fails when a used asset requires attribution and the lock has no text for it: a video
must not ship with a credit that cannot be written.
"""
import hashlib

HEADER = "Music and sound credits:"
CHANGES = "Changes: the works above were excerpted, faded, level-adjusted and mixed under narration."


class CreditsError(Exception):
    pass


def build(asset_ids, lock):
    """(text, credited ids) for the assets used in a video. The text is empty when no used
    asset requires attribution."""
    blocks, credited = [], []
    for aid in sorted(dict.fromkeys(asset_ids)):
        asset = lock["by_id"].get(aid)
        if asset is None:
            raise CreditsError(f"{aid}: used in the mix but not in the lock, so its license is unknown")
        lic = asset["license"]
        if not lic["attribution_required"]:
            continue
        text = (lic.get("attribution") or "").strip()
        if not text:
            raise CreditsError(f"{aid}: {lic['id']} requires attribution but the lock has no attribution text")
        if "<" in text or ">" in text:
            raise CreditsError(f"{aid}: the attribution holds an angle bracket, which a video description does not accept")
        credited.append(aid)
        if text not in blocks:
            blocks.append(text)
    if not blocks:
        return "", []
    return "\n\n".join([HEADER + "\n" + blocks[0]] + blocks[1:] + [CHANGES]) + "\n", credited


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize(text):
    """Whitespace-collapsed text, for comparing a description with the credit block."""
    return " ".join(text.split())


def check(manifest, credits_text, lock):
    """Problems between a manifest and a credits.md text, as a list of strings (empty is good)."""
    problems = []
    used = [a["id"] for a in manifest.get("assets") or []]
    try:
        expected, credited = build(used, lock)
    except CreditsError as e:
        return [str(e)]
    if normalize(credits_text) != normalize(expected):
        problems.append("credits.md does not match the assets in sound-manifest.json (run: inkframe sound <video>)")
    recorded = (manifest.get("credits") or {}).get("text", "")
    if normalize(recorded) != normalize(expected):
        problems.append("the credit text recorded in sound-manifest.json does not match its asset list")
    for aid in credited:
        if normalize(lock["by_id"][aid]["license"]["attribution"]) not in normalize(credits_text):
            problems.append(f"{aid}: its attribution is missing from credits.md")
    return problems
