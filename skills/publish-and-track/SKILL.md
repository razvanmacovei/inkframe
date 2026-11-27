---
name: publish-and-track
description: Hand a finished video over to the assistant for upload and keep its records current, from the readiness check and the slot to status updates, reported results, own-outlier flags, the weekly report and the lessons log. Use when a video is ready to upload, when the assistant reports progress or numbers, or when asked for the status of a video or of the channel.
---

# Handoff, publish, track

The agent prepares and records. **The assistant uploads, schedules and publishes**, always as scheduled, and reports the platform's numbers. The agent never uploads, schedules, edits or deletes anything on the platform, and never asks the owner directly: what it needs from the owner goes into `status.md` for the assistant to carry. The assistant's playbook is `kit/owner/ASSISTANT.md` in the engine.

**Never delete or reupload** a published video or Short. A weak Short stays up. The fix is a new Short with a different hook.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `analytics` module.
- `analytics` off: sections 1 to 4 (the handoff and the status records) still apply to every video. Sections 5 to 7 (the results CSV, the outlier flags, the lessons commands) are skipped; keep results in `status.md` only.
- `publish` off: no upload kit and no publish gates. The handoff message carries the title, the description and the credit block itself.
- `schedule` off: no slot command. The publish date comes from the assistant.
- `shorts` off: skip everything about Shorts.
- `owner` off: no approval stamps to check.
- `topic` off: no scorecard to mark and no ranking to read.
- `ops` off: the routines of section 7 are started by hand.

Then read the project's `CLAUDE.md` for the fixed upload settings and the platform rules the project follows, and the data folder (`paths.data`, default `channel/`) for the lessons and the results. Every threshold below is a setting of the `analytics` module; the engine defaults are in `kit/analytics/module.json`.

## 1. Readiness check (before saying "ready to upload")
```
inkframe all <video> --from publish
```
It runs every publish gate of the modules that are on: the kit lint and the credits block (`publish`), the thumbnail check (`thumbnail`), the slot and the Shorts count (`schedule`), the Shorts uniqueness (`shorts`), the owner's `shorts` approval (`owner`). Also, by hand:
- `video.mp4`, the captions, the generated script, the sources and (per module) the thumbnails and `upload-kit.md` exist. `inkframe qa <video>` passed and the contact sheets were inspected, recorded in `status.md`.
- No em dash in any text file of the video.
- Open items and compromises are written down honestly in `status.md`, including "the audio was never heard by a human".
A failing gate is not ready. Never hand over something that failed QA to keep a schedule: skip the slot instead.

## 2. Pick the slot (with `schedule` on)
```
inkframe slots
```
The days, the time and the timezone are settings of the `schedule` module, defined once. Take the next free slot after the latest scheduled video, with the lead time the project wants. Write the absolute date into the kit's `- Publish: YYYY-MM-DD HH:MM` line and into `status.md`. The Shorts follow the long video on the days attached to its slot. Keeping one finished video in reserve protects the schedule.

## 3. The handoff message to the assistant
Short and complete, written into `status.md` (in a headless run nobody reads a chat):
- Folder path, title, runtime, publish slot.
- Risky words with their timestamps (for the listen check).
- What was hedged, cut or compromised, and every warning that stands.
- The voice used, with a loud note if it was not the channel voice. The credits left with the voice provider, and whether the next video will fit (a plan change is the owner's decision).
- The upload checklist: the video file, the title and the description pasted from the kit, the tags, the audience setting, the captions file, the thumbnail and the title and thumbnail test where offered, translations if the project uses them, the end screen and cards, the playlist, the schedule. The project's fixed settings and reminders are in its `CLAUDE.md` and in the `reminders` setting of `publish`.
- After publish: pin the comment. Replies to comments follow the project's rules (no advice the project rules out, no politics, no real people, the project's fixed answer on how the videos are made).
- "For the owner": anything the owner must decide or see (Shorts waiting for approval, a question, a risk).

Set the state to `ready-to-upload`. Nothing goes public early.

## 4. When the assistant reports progress
Update `status.md` right away:

| The assistant reports | State | Also record |
|---|---|---|
| Uploaded and scheduled | `scheduled` | the link, the video id, the publish date and time, anything that was changed (title, thumbnail) |
| It is live | `published` | pinned comment done, the test running, the playlist and end screen set; with `topic` on mark the scorecard published |
| Something is blocked | unchanged | the blocker under the pending items, with the date |

Also:
- If the title or the description was changed on the platform, change `upload-kit.md` to match. The folder must describe what is actually published.
- After the upload is confirmed: `inkframe clean <video>` frees the regenerable audio and scratch. Keep `video.mp4` and the voice cache.
- When each Short goes live, log it in the long video's `status.md`.
- Commit as the project's `CLAUDE.md` prescribes.

## 5. Results
The numbers come from the platform through the assistant. **Never invent or estimate a number. A number the platform did not report is never written down; an empty cell stays empty.**

Write each reported row into the results CSV (the `dir` and `results` settings of `analytics`, default: `analytics/results.csv` under the data folder; one row per video or Short per window, with the header the file already has, documented in `kit/analytics/README.md`) and into the results table of the video's `status.md`. What to collect:
- **Every Short, early** (the `swipeWindowDays` setting, default: 2 days after it went public): shown in feed, viewed and swiped away. If swiped away is over `swipeMaxPct` (default: 50), the next Short must change its first line and its first frame. The weak Short stays up.
- **Every long video and every Short at the main window** (`window`, default: 7 days): views, average view duration, average percentage viewed, impressions and click-through, subscribers gained, and one line of notes.
- Optional, later: the first big retention drop with its timestamp, the winning thumbnail and title, the top traffic sources and search terms.

Then write two or three lines of lessons and act on them:
- A retention drop at a timestamp: read that beat in the script. Note what kind of beat loses people (a long explanation, a static visual, a paid-off loop with nothing new opened).
- A low click-through: the title and thumbnail promise was weak. Note which variant won and why.
- Search terms that brought views: with `topic` on, they are candidate phrases for the next intake.
- Compare a video with the channel's own earlier videos, never with big channels.

**The lessons log** is read before every video and every Short:
```
inkframe lessons list
inkframe lessons add "<lesson, with its evidence and where it is applied>"
```
A lesson that should change how videos are made goes into the log as a standing lesson, and into the project's own `CLAUDE.md` or its copy of the skill that applies it, not only into one status file. Rules that came from the owner go to the feedback log instead (`owner-feedback`).

## 6. Double down on own outliers
```
inkframe analytics [--window N] [--kind long|short]
```
It reads the results CSV, computes the channel's medians per kind and window (it needs at least `minSample` videos, default: 3), and flags a video as an own outlier when its views reach `viewsX` times the median (default: 2.0), or its click-through reaches `ctrX` times the median (default: 1.5) with views at least `ctrMinViewsX` times the median (default: 1.3), or its average percentage viewed reaches `apvX` times the median (default: 1.3) with views at least `apvMinViewsX` times the median (default: 1.0). It writes the flags next to the CSV, for people and for the tools.

**The rule:** a flagged video means the next production slot is a follow-up on the same question family and format, within `followUpDays` (default: 7). With `topic` on the follow-up still passes the full topic gate; the flag only moves it up the ranking. The report also lists the Shorts whose early swipe-away is over the limit.

## 7. The routines
The assistant starts them (with `ops` on: `inkframe run <name> <prompt-file> [effort]`, each with its own prompt file), on the cadence the project sets. Research and reports run weekly, never daily.
- **The weekly report:** enter the week's reported numbers, run `inkframe analytics`, check the credits left with the voice provider, then write the report: per video and Short the numbers against the channel's medians, the flagged outliers and the follow-up they demand, the test winners, whether the next videos fit the credits, the next slots and their videos (the reserve), the open items, and anything the idea ritual must pick up (comment questions, promised topics).
- **The publish check**, after each slot: the assistant confirms the video is public, the pinned comment is up with the series link, the test is running, the playlist, the end screen and the cards are set; then `status.md` goes to `published` with the link and the date, the Shorts of the video are queued for their slots (publish gates passing, the owner's approval recorded), and the published folder is cleaned.
- **The series checkpoint**, after a few published videos of one series or cluster: read their numbers together (views, click-through, average view duration, retention, subscribers gained). Working: stay. Weak across all of them: propose another cluster inside the same niche, same look, same voice. Mixed: keep the strongest sub-topic and test one video from the next cluster. The decision is the owner's: write the numbers and the proposal under "For the owner".

## 8. Channel status on request
One table from every video's `status.md`: the video, its title, the state, the publish date, the pending items. Then the next free slot (`inkframe slots`), the top validated topics (`inkframe topic rank`, with `topic` on), the flagged outliers, the credits, and the open one-time setup items.

## Do not
- Do not write a number the platform did not report, and do not round an estimate into a result.
- Do not delete or reupload anything that is published.
- Do not touch the platform. Before a decision that depends on a platform policy, ask the assistant to check the platform's current policy pages; do not trust a summary.
- Do not record an approval, a pick or a gate exception the owner did not give.
