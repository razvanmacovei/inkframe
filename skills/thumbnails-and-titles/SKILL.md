---
name: thumbnails-and-titles
description: Create the three thumbnail concepts, drawn in code and checked at phone size, and the title options of a video, as one package that makes one promise. Use when asked for thumbnails, titles, A/B variants, click-through improvements or a thumbnail redesign, or as the packaging stage of create-video.
---

# Three thumbnails and the titles

Output in the video folder: the three thumbnail images (names from the `files` setting of `thumbnail`, default: `thumbnail`, `thumbnail-alt1`, `thumbnail-alt2`), and the `## Titles` and `## Thumbnail concepts` sections of `upload-kit.md`.

**Packaging first.** The title and the thumbnail decide whether anyone watches. They are one unit: together they make one promise, and the opening of the video must keep it. If none of the pairs would make a stranger click, rework them before the upload kit, not after publishing.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `thumbnail` module.
- `thumbnail` off: no thumbnail check and no thumbnails stage. If the project still wants thumbnails, draw them by the rules below and judge them by eye.
- `publish` off: there is no `upload-kit.md` and no title lint. Write the titles and the concepts table into `status.md` instead.
- `topic` off: there is no scorecard phrase. The search phrase, if any, comes from the prompt of the run or the project's `CLAUDE.md`.
- `analytics` off: skip the lessons command. `owner` off: skip the feedback pre-review.

Then read the project's `CLAUDE.md` (the look, the audience, the title patterns the channel uses, what the lead character may wear or hold) and the lessons (`inkframe lessons list`: what won, what the click-through numbers taught). Every number below is a setting of the `thumbnail` or `publish` module; the engine defaults are in their `module.json`.

**Order of work:** titles first, then the three thumbnails, then the check until it passes. The check compares the thumbnail words with the titles, so the Titles section must exist first.

## 1. Titles
Write at least ten candidates, then keep the ones that differ in angle, not just in wording: between `titles.min` and `titles.max` options (default: 3 to 5). The first three pair with the three thumbnails, in order.

Rules (linted by `inkframe titles <video> --check` with `publish` on):
- **The search phrase first.** Every option carries the topic's exact search phrase (its content words). The recommended one carries it inside its first `titles.phraseWindow` characters (default: 40). The curiosity comes from the second half. `inkframe titles <video>` prints scaffolds built around the phrase; the open half is written by hand from the script's strongest true fact.
- At most `titles.maxChars` characters (default: 60), so nothing is cut off on a phone.
- In the patterns the project uses (`titles.patterns`, or the project's `CLAUDE.md`). Title Case when `titles.titleCase` is on (default: true).
- **Curiosity-driven, still true.** Lead with the strangest true result, a tension or a paradox, never a plain topic label. Every word is true and never stronger than the sources: a debated idea is never stated as fact. Do not give the answer away in the title, and no jargon.
- No clickbait punctuation, no all caps words, no emoji, no em dashes, no hype words, no number the video does not deliver.
- The video answers exactly this question.
- Simple words: a twelve year old understands it, an adult is curious about it.

Angles that usually give three different options:
1. **Search and curiosity** (usually the recommended one): the question as people type it, plus the twist.
2. **Second person:** what happens to "you".
3. **The surprising angle:** the most counterintuitive true fact of the script.

In `upload-kit.md`, number the options under `## Titles`, mark one RECOMMENDED with a sentence of reasoning, and say which thumbnail each of the first three pairs with.

## 2. Three thumbnail concepts
**Three genuinely different concepts, not variations**, so a test teaches something: a different scene, a different big subject, a different emotion, a different color mood. The check measures the three at phone size and fails two that are too alike (`diffMin`).

| Variant | Component | Idea |
|---|---|---|
| Main | `Thumb1` | The central mystery of the video |
| Alt 1 | `Thumb2` | A different, more emotional moment |
| Alt 2 | `Thumb3` | A different question, or the single strangest fact |

Rules for each:
- **One big clear subject.** The lead character and at most one object. A busy thumbnail turns to noise on a phone.
- **The subject is big.** The lead character fills a large share of the frame (`mascotAreaMin`, default: 0.45; target `mascotAreaTarget`, default: 0.6), tightly cropped: cut at the waist or chest is fine, the head stays whole. Little empty background. Place the mascot where the check can measure it (directly in the thumbnail frame, not inside a transformed group).
- **A strong emotion.** Expressions that read at phone size (the `strongExpressions` setting). Mild ones read weak. With `requireMascot` on (default: true), a thumbnail without the lead character fails.
- **Few words.** At most `maxWords` words in total, the pill included (default: 3), in big letters (`bigMin`). A pill carries at most `pillMaxWords` (default: 2). If a pill adds nothing, drop it.
- **Complementary to the title.** The thumbnail says what the title does not: the title carries the search phrase, the thumbnail the emotion or the strange image. It never repeats a content word of any of the paired titles (`noTitleWords`, default: true). The surprise is shown as a drawing, not written as a sentence.
- **Plain characters only** in the text: letters, digits and simple punctuation. No subscripts or superscripts, no small symbols beside big words, no strike lines across text: they render as broken glyphs.
- **High contrast that reads small.** A saturated or dark field behind light text. Check it against both light and dark page themes.
- Text on one half, the subject on the other. Nothing important in the corner where the platform puts the duration, or near an edge.
- No arrows and circles for their own sake, no faces of real people, no gore, nothing frightening enough to raise an age restriction, and no authority cues the project rules out (the lead character never dresses as an expert it is not).
- **Learn types, never drawings.** With `topic` on, read the thumbnail concepts recorded in the external outlier report before drawing, and name in the concepts table which concept type each thumbnail learns from. Never copy a drawing, a layout or a character.
- A project can switch on more rules in its `thumbnail` settings: a series signature every thumbnail must show (`signatureTags`), a number or a timer (`requireNumber`), a warm or cool field (`warmMin`, `coolMax`). Read them, and follow the ones that are on.

**The concepts table.** `upload-kit.md` section `## Thumbnail concepts`, a table of three rows: the concept, the big subject, the emotion, the words, what it says that the title does not, and the concept type it learns from. With `conceptsTable` on (default: true) the check fails without it.

## 3. Draw them
Every thumbnail is drawn in code, in the file the `source` setting names (default: `shots/thumbnails.tsx`), which exports `Thumb1`, `Thumb2`, `Thumb3`. No generated or downloaded image. The engine's thumbnail components are in `src/draw/thumb.tsx`: `ThumbFrame` (the canvas, with the line boil frozen), `Big` (a huge word) and `PillS` (a static pill). Read their signatures there.
- One word group per line, a slight rotation, the key word in the accent color.
- Switch the idle motion of characters off for a still.
- Darken a busy background behind the text so the words stand out.
- Reuse the engine's props and the video's kit. Keep the project's look constant: the lead character, the outlines, the fonts.

## 4. Render and inspect
```
inkframe stills <video>        # renders the three thumbnails
inkframe thumbcheck <video>    # words, the lead character, contrast, clutter, three concepts, at phone size
```
The check renders each thumbnail at phone size (the `phone` setting, default: 168 by 94) and at preview size, and writes its sheets under `build/`. **Look at them.** It is the gate of this stage and of the `publish` stage; the `qa` stage only reports it as warnings.

**Visual text check (mandatory).** Open each image at full size and read every word and symbol back letter by letter. Anything that is not exactly the intended text (a broken glyph, a squiggle, a letter hidden by a line) fails the thumbnail.

Checklist at phone size:
- [ ] The words are readable in under a second.
- [ ] The emotion is readable, and the subject fills the frame.
- [ ] Every word and symbol rendered exactly as intended at full size.
- [ ] Neither the big words nor the pill repeat a word of the paired titles.
- [ ] No text touches an edge or another element. Nothing sits under the duration corner.
- [ ] The three look clearly different next to each other.
- [ ] Each one, with its title, asks a question the video answers.

Iterate until every box is ticked. With `owner` on, `owner-feedback` then pre-reviews the three (its Packaging block) before the owner sees them. Write the words and the pairing into `upload-kit.md` and `status.md`.

## 5. The testing plan (into the upload kit's Settings)
- If the platform offers a title and thumbnail test, the kit lists the pairs (each thumbnail with one title), and the assistant starts the test at upload. The agent never touches the platform.
- The assistant reports the winner; record it in `status.md` and, with `analytics` on, as a lesson (`inkframe lessons add "<what won and why>"`), so the next video starts from what worked.
- Older videos may get new thumbnails by editing only. Never delete or reupload a published video to change its package.
