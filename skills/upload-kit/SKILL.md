---
name: upload-kit
description: Write upload-kit.md for a video (titles, thumbnail concepts, the description with chapters, sources and the credit block, tags, the pinned comment, the settings with the publish slot), complete enough to upload by copy and paste. Use when asked for the upload kit, a description, chapters, tags or a pinned comment, or as the upload kit stage of create-video.
---

# Upload kit

Output: `<video>/upload-kit.md` (the file name is the `kitFile` setting of `publish`). The assistant uploads from it by copy and paste, without having to think. Start from the template in the video folder.

Needs the final render: the chapters come from the final `timeline.json`, and the credit block from `credits.md` (written by `inkframe sound <video>`).

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `publish` module.
- `publish` off: there is no upload kit and there are no publish gates. Put the title, the description and the credit block of `credits.md` into the handoff summary in `status.md` instead.
- `thumbnail` off: the `## Thumbnail concepts` table is still written (three concepts, in words), but no thumbnail check runs on it.
- `topic` off: there is no scorecard phrase for the titles to carry. Whether the lint still wants a phrase is the `titles.requirePhrase` setting.
- `schedule` off: no slot command and no slot gate. The publish date comes from the assistant or the project's `CLAUDE.md`.
- `shorts` off: skip the last section.
- `owner` off: no approval stamps are involved.

Then read the project's `CLAUDE.md` for everything that is the same on every upload: the fixed description footer (the channel line, any disclosure line about the narration or the visuals, any disclaimer the niche needs), the audience setting, the languages, the playlist names. Those lines are the project's, never invented here. Every limit below is a setting of the `publish` module; the engine defaults are in `kit/publish/module.json`.

## The sections, with exactly these headings

### `## Titles`
A numbered list of `titles.min` to `titles.max` options (default: 3 to 5), from `thumbnails-and-titles`. One is marked RECOMMENDED with its reason. Every option carries the search phrase, the recommended one inside its first `titles.phraseWindow` characters (default: 40); none is longer than `titles.maxChars` (default: 60); no em dash, no banned word.
```
inkframe titles <video>            # scaffolds built around the search phrase
inkframe titles <video> --check    # lint the options in the kit
```
The first three pair with the three thumbnails, in order. Say so in one line.

### `## Thumbnail concepts`
A table of three rows, one per thumbnail: the concept, the big subject, the emotion, the words, what it says that the title does not. Written in `thumbnails-and-titles`.

### `## Description`
One fenced block, paste as is, in this order:
1. **Two hook sentences.** The first hundred or so characters show in search and above the fold: the main search phrase, the question and the promise. Written like the cold open, not like a summary.
2. **One paragraph** on what the video covers, in viewer words, with the natural search phrases, each sub-question once. No keyword stuffing.
3. **Chapters.** From the final timings, never typed by hand:
```
inkframe chapters <video>
```
It builds them from the final timeline, validates them against the platform's chapter rules (the first at 0:00, at least `chapters.min` chapters, default: 3, each at least `chapters.minSeconds` long, default: 10, ascending) and compares them with the description. The chapter titles are the `chapter` fields of `script.json`. The kit lint fails on any difference.
4. **Sources.** The most important ones from `sources.md`, one per line: who, when, where, what it supports, and the link. The full list stays in `sources.md`. They are also the evidence of original research if the channel is ever reviewed.
5. **The credit block.** When `<video>/credits.md` exists, paste its block unchanged. Every used sound asset whose license requires attribution is in it, and the publish gate fails a kit whose description lacks it.
6. **The fixed footer** from the project's `CLAUDE.md`: disclaimer, disclosure, channel line.
7. **Hashtags** on the last line: at most `hashtagsMax` (default: 2), topic first. None is fine. Never a comma-separated tag or keyword list in the description.

Limits: the platform's description length. No em dashes. No angle brackets. Links only to sources, never to shorteners.

### `## Tags`
One fenced block, comma separated. It may be empty. **Only a few, and only for misspellings or alternate spellings** of the main terms. Do not stuff search phrases, autocomplete questions or broad keywords into tags. Under `tagsMaxChars` characters as the platform counts them (default: 500), with a warning over `tagsWarnCount` tags (default: 8). Lowercase, no hashtags, no other channels' names.

### `## Pinned comment`
A question that takes one line to answer, tied to an experience from the video (a poll with two or three numbered options works well), then the link to the series playlist (the `series` of `script.json`), and a teaser only for a next video that is already scripted (`next_in_series`; the teaser rule). Friendly, no begging. What is promised here becomes a commitment.

### `## Settings`
Only what this video needs on top of the project's fixed settings:
- `- Publish: YYYY-MM-DD HH:MM` as an absolute date and time. With `schedule` on, take the next free slot from `inkframe slots` (the days, the time and the timezone are settings of `schedule`); the slot gate fails a kit on another day or time, and checks the number of Shorts that slot calls for. Always uploaded as scheduled, never published immediately.
- The title and thumbnail test: the three pairs, if the platform offers a test.
- Cards and the end screen: which already published videos to link, and where. `next_in_series` once it is public, else the best published video of the series. Never link a video that is not public.
- The playlist: the series.
- The sound line: where the music and the effects come from (the library with its credits, or the engine's synth), so the platform's music declaration is answered the same way every time.
- Translations of the title and the opening of the description, if the project's `CLAUDE.md` asks for them. Chapters stay in the video's language, because they must match it.
- Anything unusual about this video: a safety line, a sensitive topic.
- The reminders of the `reminders` setting, if the project lists any.

## Final check
```
inkframe kit <video>                     # lint: description, hashtags, tags, titles, chapters, pinned comment, credits
inkframe all <video> --from publish      # every publish gate of the modules that are on
```
- [ ] The kit lint passes.
- [ ] Chapters in the description are identical to the generated ones.
- [ ] The title lint passes; the concepts table is filled; with `thumbnail` on the thumbnail check passes.
- [ ] Sources, the credit block (when `credits.md` exists) and the project's fixed footer are in the description.
- [ ] Every source link opens and matches `sources.md`.
- [ ] The description's first sentence, the title and the main thumbnail make the same promise.
- [ ] No em dashes, nothing personal about the owner, nothing the project's `CLAUDE.md` rules out.
- [ ] Nothing in the text contradicts the audience setting the project uses (the `audience` setting).
- [ ] The publish date is an absolute date and a configured slot.

Before a decision that depends on a platform policy (disclosure, audience, monetization), check the platform's current policy pages instead of trusting a summary.

## Shorts (`shorts/metadata.md`)
With `shorts` on, the Shorts of the video get their texts in `<video>/shorts/metadata.md` (the `metadata` setting of `shorts`), not in `upload-kit.md`. First line: the Shorts are not published. Then one block per Short:
- **File:** the path of its `video.mp4`, the duration from QA and the file size.
- **Title:** the Short's `title`: the cold open in about six words (hashtags and `Part N` not counted), preferably "When [character] [does the thing]", a number or a question, different from the long video's title. Then the three options of `titles`, the chosen one first. A Part N keeps its series label (`Part 2`).
- **Description** (a fenced block, paste as is): two or three sentences in the narration's own hedged wording, then the long video's title and a placeholder for its link (the assistant fills it in once the long video is public), the one to three key sources, the project's fixed footer lines, and at most `hashtagsMax` hashtags. A Short has no spoken call to action, so this link and the related-video setting are how viewers reach the long video.
- **Related video:** the long video (the assistant sets it when publishing).
- **Fingerprint:** hook, gag and drawings, matching `fingerprint` in the Short's `script.json`.
- The fact-table rows it rests on and the beats it reuses, so every claim can be traced to `sources.md`.
- **Suggested slot:** an absolute date and time from `inkframe slots` (with `schedule` on).
- **Approval:** with `owner` on, a Short is handed off for scheduling only with the owner's `shorts` approval stamp (`inkframe owner approvals <video>`).

Then set `status.md` to `ready-to-upload` and continue with `make-shorts` or `publish-and-track`.
