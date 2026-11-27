"""publish module: chapter rules, title checks, the upload kit lint and the credits gate."""
import json

import kitlib
import meta
import publishkit

TM = {"min": 3, "max": 5, "maxChars": 60, "phraseWindow": 40, "patterns": [], "titleCase": True, "requirePhrase": True}
RULES = {"exclamation": True, "hype": ["amazing"], "narrator": []}
KIT = """# Upload kit

## Titles
1. **How Does a Zipper Work? The Tiny Wedge** (RECOMMENDED)
2. How Does a Zipper Work, and Why Does It Jam? (44)
3. **How Does a Zipper Work? One Tooth at a Time**

## Description
```
A zipper is two rows of teeth and one wedge.

0:00 The pull
0:42 The wedge
1:30 The answer

Music and sound credits:
"Soft Loop" by A. Composer, CC BY 4.0. Changes: trimmed.

#zipper #howthingswork
```

## Tags
```
zipper, how zippers work, ziper
```

## Pinned comment
Which everyday object should we open up next?

## Settings
- Audience: Not made for kids
- Publish: 2026-11-23 18:00
"""


# ------------------------------------------------------------------ chapters
def test_chapter_rules():
    ok = [(0.0, "A"), (42.0, "B"), (90.0, "C")]
    assert publishkit.validate(ok, 200.0) == []
    assert publishkit.lines_of([(0.4, "A"), (42.6, "B"), (3725.0, "C")]) == ["0:00 A", "0:42 B", "1:02:05 C"]
    assert "at least 3" in publishkit.validate(ok[:2], 200.0)[0]
    fails = publishkit.validate([(0.0, "A"), (5.0, ""), (4.0, "C")], 200.0)
    assert any("lasts 5.0 s" in f for f in fails) and any("has no title" in f for f in fails) and any("does not start after" in f for f in fails)
    assert publishkit.validate(ok, 95.0) == ["chapter 3 'C' lasts 5.0 s: the platform needs at least 10 s"]
    assert publishkit.validate(ok[:2], 200.0, min_chapters=2, min_seconds=5) == []  # the rules are settings


def test_chapters_from_srt():
    script = {"scenes": [{"id": "a", "chapter": "A", "beats": ["A zipper is two rows of teeth."]},
                         {"id": "b", "chapter": "B", "beats": [{"text": "Inside the slider, the teeth meet."}]}]}
    srt = "1\n00:00:00,400 --> 00:00:02,000\nA zipper is two rows\n\n2\n00:00:02,000 --> 00:00:03,000\nof teeth.\n\n3\n00:00:41,500 --> 00:00:43,000\nInside the slider the teeth\n"
    chs, total = publishkit.chapters_from_srt(script, publishkit.srt_cues(srt))
    assert chs == [(0.4, "A"), (41.5, "B")] and total == 43.0


def test_chapter_report_compares_with_the_kit(project):
    _, video = project(script={"title": "t", "scenes": []})
    tl = {"total": 200, "scenes": [{"start": 0.4, "chapter": "The pull"}, {"start": 42.2, "chapter": "The wedge"}, {"start": 90.9, "chapter": "The answer"}]}
    (video / "timeline.json").write_text(json.dumps(tl))
    (video / "upload-kit.md").write_text(KIT)
    m = {"chapters": {"min": 3, "minSeconds": 10}, "kitFile": "upload-kit.md"}
    lines, fails, warns = publishkit.chapter_report(video, "timeline", m)
    assert lines == ["0:00 The pull", "0:42 The wedge", "1:30 The answer"] and fails == []
    assert any("chapters.txt not generated" in w for w in warns)
    (video / "chapters.txt").write_text("0:00 The pull\n0:42 The wedge\n1:31 The answer\n")
    assert any("chapters.txt differs" in f for f in publishkit.chapter_report(video, "timeline", m)[1])
    (video / "upload-kit.md").write_text(KIT.replace("0:42 The wedge", "0:45 The wedge"))
    assert any("differ from the final chapters" in f for f in publishkit.chapter_report(video, "timeline", m)[1])


def test_the_kit_chapters_are_written_from_the_timeline(project, monkeypatch):
    _, video = project(config={"modules": {"publish": True}}, script={"title": "t", "scenes": []})
    tl = {"total": 200, "scenes": [{"start": 0.4, "chapter": "The pull"}, {"start": 42.2, "chapter": "The wedge"}, {"start": 90.9, "chapter": "The answer"}]}
    (video / "timeline.json").write_text(json.dumps(tl))
    stale = KIT.replace("0:42 The wedge", "0:51 The wedge").replace("1:30 The answer", "1:44 The answer")
    (video / "upload-kit.md").write_text(stale)
    assert publishkit.main(["chapters", "--sync", "--gate"]) == 0
    text = (video / "upload-kit.md").read_text()
    assert publishkit.kit_chapter_lines(text) == ["0:00 The pull", "0:42 The wedge", "1:30 The answer"]
    assert text.replace("0:42 The wedge", "0:51 The wedge").replace("1:30 The answer", "1:44 The answer") == stale  # nothing else moved
    # a different voice, different timings: the next sync follows them
    tl["scenes"][1]["start"] = 30.0
    (video / "timeline.json").write_text(json.dumps(tl))
    publishkit.main(["chapters", "--sync", "--gate"])
    assert "0:30 The wedge" in (video / "upload-kit.md").read_text()
    # no chapter lines in the block: the kit is left alone
    assert publishkit.write_kit_chapters("## Description\n```\nno chapters\n```\n", ["0:00 A"]) == ("## Description\n```\nno chapters\n```\n", False)


# ------------------------------------------------------------------ titles
def test_kit_titles_parser():
    assert kitlib.kit_titles(KIT) == [("How Does a Zipper Work? The Tiny Wedge", True), ("How Does a Zipper Work, and Why Does It Jam?", False),
                                      ("How Does a Zipper Work? One Tooth at a Time", False)]


def test_title_checks():
    phrase = "how does a zipper work"
    assert publishkit.lint_titles(kitlib.kit_titles(KIT), phrase, TM, RULES) == ([], [])
    bad = [("Zippers Are Amazing!", True), ("How Does a Zipper Work? " + "x" * 50, False)]
    fails, warns = publishkit.lint_titles(bad, phrase, TM, RULES)
    assert any("2 title options" in f for f in fails)
    assert any("does not carry the search phrase" in f and "'work'" in f for f in fails)
    assert any("hype word" in f for f in fails) and any("exclamation mark" in f for f in fails)
    assert any("characters, at most 60" in f for f in fails)
    late = [("The Tiny Wedge That Locks Every Tooth: How Does a Zipper Work?", True)] + kitlib.kit_titles(KIT)[1:]
    fails, warns = publishkit.lint_titles(late, phrase, {**TM, "maxChars": 70}, RULES)
    assert fails == [] and any("front-load" in w for w in warns)


def test_title_patterns_and_inflections():
    titles = [("How Zippers Worked Before Plastic", True), ("Do Zippers Work?", False), ("Zippers Working?", False)]
    assert publishkit.lint_titles(titles, "zipper work", {**TM, "titleCase": False}, RULES)[0] == []
    fails, _ = publishkit.lint_titles(titles, "zipper work", {**TM, "patterns": ["\\?$"]}, RULES)
    assert len(fails) == 1 and "title forms" in fails[0]
    _, warns = publishkit.lint_titles(titles, "", TM, RULES)
    assert any("no search phrase" in w for w in warns)


def test_phrase_from_script_or_scorecard(project):
    proj, video = project(script={"title": "t", "topic": "zipper", "scenes": []})
    from _ctx import ctx
    assert publishkit.phrase_of(video, ctx(video)) == ""
    (proj / "channel" / "topics").mkdir(parents=True)
    (proj / "channel" / "topics" / "zipper.md").write_text("---\nslug: zipper\nphrase: How does a zipper work\n---\n# x\n")
    assert publishkit.phrase_of(video, ctx(video)) == "how does a zipper work"
    (video / "script.json").write_text(json.dumps({"search_phrase": "Why zippers jam", "topic": "zipper", "scenes": []}))
    assert publishkit.phrase_of(video, ctx(video)) == "why zippers jam"


def test_titles_gate(project, capsys):
    _, video = project(script={"title": "t", "search_phrase": "how does a zipper work", "scenes": []})
    assert publishkit.main(["titles", "--check", "--gate"]) == 1  # no kit yet
    (video / "upload-kit.md").write_text(KIT)
    assert publishkit.main(["titles", "--check", "--gate"]) == 0
    assert publishkit.main(["titles", str(video)]) == 0
    assert "How Does a Zipper Work?" in capsys.readouterr().out


# ------------------------------------------------------------------ the kit lint
M = {"hashtagsMax": 2, "tagsMaxChars": 500, "tagsWarnCount": 8, "pinnedComment": True, "audience": ""}


def test_kit_lint_passes_and_fails():
    assert meta.lint_kit(KIT, M) == ([], [])
    many = KIT.replace("#zipper #howthingswork", "#zipper #howthingswork #science")
    assert any("3 hashtags (max 2)" in f for f in meta.lint_kit(many, M)[0])
    assert meta.lint_kit(many, {**M, "hashtagsMax": 3})[0] == []
    tagged = KIT.replace("#zipper #howthingswork", "Tags: zipper, teeth, slider")
    assert any("tag list in the description" in f for f in meta.lint_kit(tagged, M)[0])
    listy = KIT.replace("#zipper #howthingswork", "zipper, teeth, slider, wedge, metal")
    assert any("tag list" in f for f in meta.lint_kit(listy, M)[0])
    sources = KIT.replace("#zipper #howthingswork", "Smith 2019, Journal of Fasteners, On teeth, vol 3")
    assert meta.lint_kit(sources, M)[0] == []
    assert any("em dash" in f for f in meta.lint_kit(KIT.replace("two rows", "two" + kitlib.EM + "rows"), M)[0])
    assert any("no paste-as-is" in f for f in meta.lint_kit("## Description\nplain text\n", M)[0])
    assert any("Pinned comment" in w for w in meta.lint_kit(KIT.replace("## Pinned comment\nWhich", "## Notes\nWhich"), M)[1])


def test_tags_counted_as_the_platform_counts():
    assert meta.count_tags("zipper, how zippers work, ziper") == (3, 6 + 18 + 5 + 2)
    long = KIT.replace("zipper, how zippers work, ziper", ", ".join(["a tag with spaces"] * 30))
    fails, warns = meta.lint_kit(long, M)
    assert any("characters as the platform counts them" in f for f in fails) and any("30 tags" in w for w in warns)


def test_audience_wording_is_a_setting():
    assert meta.lint_kit(KIT, {**M, "audience": "Not made for kids"})[0] == []
    assert any("audience setting 'Made for everyone'" in f for f in meta.lint_kit(KIT, {**M, "audience": "Made for everyone"})[0])


# ------------------------------------------------------------------ the credits gate
CREDITS = 'Music and sound credits:\n"Soft Loop" by A. Composer, CC BY 4.0.   Changes: trimmed.\n'
PM = {"creditsFile": "credits.md", "kitFile": "upload-kit.md"}


def test_credits_gate(tmp_path):
    fails, warns, _ = meta.credits_check(tmp_path, KIT, PM)
    assert fails == [] and warns  # the sound step has not run
    (tmp_path / "sound-manifest.json").write_text("{}")
    assert "did not finish" in meta.credits_check(tmp_path, KIT, PM)[0][0]
    (tmp_path / "credits.md").write_text("")
    assert meta.credits_check(tmp_path, KIT, PM) == ([], [], "no asset of this video needs credit")
    (tmp_path / "credits.md").write_text(CREDITS)
    assert meta.credits_check(tmp_path, KIT, PM)[0] == []  # whitespace is collapsed on both sides
    missing = KIT.replace('"Soft Loop" by A. Composer, CC BY 4.0. Changes: trimmed.\n', "")
    assert "does not contain the credit block" in meta.credits_check(tmp_path, missing, PM)[0][0]
    split = KIT.replace("CC BY 4.0. Changes: trimmed.", "CC BY 4.0.\n\nMore text.\n\nChanges: trimmed.")
    assert meta.credits_check(tmp_path, split, PM)[0]  # the block may not be split up
    assert "no Description block" in meta.credits_check(tmp_path, None, PM)[0][0]


def test_gates_cli(project, capsys):
    _, video = project(config={"modules": {"publish": {"audience": "Not made for kids", "reminders": ["Never delete or reupload."]}}},
                       script={"title": "t", "scenes": []})
    assert meta.main(["kit", "--gate"]) == 1
    (video / "upload-kit.md").write_text(KIT)
    (video / "credits.md").write_text(CREDITS)
    assert meta.main(["kit", str(video)]) == 0
    assert "Reminder: Never delete or reupload." in capsys.readouterr().out
    assert meta.main(["credits", "--gate"]) == 0
    _, short = project(script={"title": "t", "format": "short", "scenes": []}, video="s")
    assert meta.main(["kit", "--gate"]) == 0 and publishkit.main(["chapters", "--gate"]) == 0
