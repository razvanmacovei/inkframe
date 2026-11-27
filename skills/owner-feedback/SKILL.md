---
name: owner-feedback
description: Pre-review a script, a Short, a thumbnail set or a sample render in the owner's voice from the owner's dated notes in the project's feedback file (PASS or FIX with the items), and file new feedback into that append-only log and its checklist. Use before any script goes to voice, before work is shown to the owner, and whenever new feedback from the owner arrives.
---

# Owner feedback

The owner reviews the channel like a mentor: **a note about one video is a rule for the next ones.** The owner's reviews are the best signal a channel has besides its numbers. This skill does two things. It **pre-reviews** work in the owner's voice, so the owner only sees things that already pass their known standards. And it **files** new notes, so nothing is lost and nothing is asked twice.

The owner talks only to the assistant. The assistant files what the owner said (`inkframe owner feedback add`, `inkframe owner inbox add`); the agent never asks the owner directly, and what it needs from the owner goes into `status.md` for the assistant to carry. The assistant's playbook is `kit/owner/ASSISTANT.md` in the engine.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `owner` module.
- `owner` off: this skill is not installed, there is no feedback file and no approval stamp. If the `advisors` setting of `script` still names `owner-feedback`, stop and report it: the list is the owner's to change, and a stamp is never recorded for a review that cannot run.
- `script` off: no stamps. The pre-review verdict of a script goes into `status.md` only.
- `shorts`, `thumbnail`, `preview` off: skip the rows of the table below that belong to them.
- `analytics` off: there is no lessons command; read the project's lessons file if it keeps one.

The source of truth is the feedback file (the `feedback` setting of `owner`, default: `feedback/FEEDBACK.md` under the data folder). It has two parts:
- **The checklist**, at the top: the distilled, current version of the owner's standards, in blocks (script, animation, packaging, Shorts, process). Each item names the log entry it came from.
- **The log**, below it: append-only and dated. One entry per note, with where it came from.
Read the whole file every time. Where two entries disagree, the latest wins. Also read the project's `CLAUDE.md` and the lessons (`inkframe lessons list`).

## A. Pre-review (before the owner sees it)
What to review, and when:

| Work | When | Checklist blocks |
|---|---|---|
| A long script (`script.json`) | after the other advisors passed, before the voice | Script, Packaging (the working title and thumbnail ideas) |
| A Short's script | before its voice | Shorts, Script (hook, pacing) |
| The opening preview (with `preview` on) | before the assistant shows it to the owner | Script, Animation |
| Sample stills and clips, contact sheets | at the sample check of `render-video` and after QA | Animation |
| The three thumbnails and the titles | after the thumbnail check | Packaging |
| A finished Short (its video and frames at the start, the middle and the end) | before it is shown to the owner for approval | Shorts, Animation |

Steps:
1. Read the feedback file (the checklist and the latest log entries) and the lessons.
2. Go through the matching checklist blocks **item by item** against the actual work: read the beats, look at the frames. For each item: ok, or the exact beat id, timestamp or file and what the owner would object to.
3. Write "what the owner would probably say" in two to five short lines, in plain words, the way the owner gives notes: direct, concrete, about the viewer. For example: "too slow before the first reveal", "the lead character just stands there in section three", "the thumbnail says the same thing as the title". **Never invent an opinion that has no entry behind it.** Cite the entry each line rests on.
4. Verdict: **PASS** if nothing in the checklist fails; **FIX** otherwise, with the list in one line each. Fix, then run again.
5. Record it:
   - A script or a Short's script: `inkframe review <video> stamp owner-feedback pass --note "<the items checked>"`, or `fix` with the items (for a Short, `<video>` is the Short's folder). The stamp carries a hash of the narration; an edit voids it.
   - Thumbnails, renders, previews and finished Shorts: an "Owner pre-review" line in `status.md` (or in `shorts/metadata.md`) with the date, the verdict and the items.

**The pre-review never replaces the owner's own review.** The decisions that are the owner's stay the owner's, and each is recorded by the assistant, never by the agent:
- the owner's read of a script: `inkframe review <video> stamp owner <approved|changes|pending>`;
- the opening preview: `inkframe owner approve <video> preview`;
- the Shorts: `inkframe owner approve <video> shorts`.
`inkframe owner approvals <video>` prints the stamps and whether they still hold. A stamp is given on the narration as it was; an edit after it voids it. No gate is bypassed on the owner's behalf without a recorded exception.

An empty feedback file is not a pass on taste: say "no feedback recorded yet" in the verdict, check the work against the project's `CLAUDE.md` and the lessons, and pass on those.

## B. Filing new feedback (whenever the owner gives notes)
The note reaches the engine through the assistant, or through an inbox row the weekly ritual triages as feedback.
1. Append it to the log, in the owner's own words:
```
inkframe owner feedback add "<the note, faithful and plain>" --source "<where it came from>"
```
One entry per subject. The source says where it came from (a message, the review of a named video, a brief, a voice note) and keeps the context the owner gave (the numbers quoted, which video). No em dashes, nothing private, nothing about the owner outside the channel.
2. **Never edit or delete an older entry.** If the new note reverses one, the new entry says so and names the entry it supersedes.
3. **Update the checklist** at the top of the file by hand, so it states the current rule, with the entry it came from. The checklist is rewritten whenever an entry changes a rule; the log never is.
4. If the note changes how videos are made, it is a rule for the next ones, not a fix for one video: with `analytics` on add a standing lesson (`inkframe lessons add "<lesson>"`) naming the owner's note as its evidence, and change the project's `CLAUDE.md` or its copy of the skill that applies it.
5. If the note is about a setting (a threshold, a schedule, a count), it is a change to `inkframe.config.json`. Propose the exact change under "For the owner" in `status.md`; the config is the owner's.
6. Commit the feedback file and what changed with it, as the project's `CLAUDE.md` prescribes.

Only notes that come from the owner go into this file, dated. Rules that came from the numbers or from the agent's own reviews live in the lessons log.

## Do not
- Do not water down the owner's notes, and do not add opinions the owner never gave.
- Do not pass work on the strength of the other advisors: this check is the owner's standards, item by item.
- Do not treat a pre-review as an approval, and never record an approval, a pick or an owner stamp yourself.
- Do not ask the owner directly. Write the question where the assistant will find it.
