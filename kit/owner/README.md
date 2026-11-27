# owner

The owner's touchpoints as data and commands. The owner talks only to the assistant; the assistant files what the owner said with these commands. Every owner decision reaches the engine as a file or a recorded stamp, never as a chat message somebody has to remember. The assistant's playbook is `ASSISTANT.md` in this folder.

Every command is non-interactive: flags, no prompts.

## Commands

| Command | What it does |
|---|---|
| `inkframe owner inbox [list] [--status new]` | Lists the inbox. |
| `inkframe owner inbox add "<what>" [--source s] [--action a] [--date YYYY-MM-DD]` | Files a row with status `new`. |
| `inkframe owner inbox triage <n> <status> [--note "outcome"]` | Sets a row's status. A row is never deleted; `rejected` needs the reason. |
| `inkframe owner pitch check <file>` | The pitch has exactly N ideas (`## 1. Title`, `## 2. ...`), each with a body. The first passing check stamps `pitched:`. |
| `inkframe owner pitch pick <file> <n> [--by who] [--note text]` | Records the owner's pick. |
| `inkframe owner pitch pick <file> --default` | Takes idea 1, only when `defaultToFirst` is on and the timeout has passed. |
| `inkframe owner pitch status <file>` | Exit 0 when a pick is recorded, 1 while waiting. |
| `inkframe owner approve <video> <what> [--by who] [--note text]` | An approval stamp (`shorts`, `preview`). `<video>` may be one Short. |
| `inkframe owner reject <video> <what> --note "why"` | The same stamp with the verdict rejected. |
| `inkframe owner approvals <video>` | The stamps of a video and whether they still hold. |
| `inkframe owner feedback add "<note>" [--source s] [--date YYYY-MM-DD]` | Appends a dated entry (F1, F2, ...) to the feedback log. |
| `inkframe owner feedback` | Prints the feedback file. |

`<file>` is a path, a name under the pitches folder, or `latest`.

## Gate

| Gate | Stage | Severity | What it blocks |
|---|---|---|---|
| `owner.shorts-approved` | `publish` | fail | Handing off a Short for scheduling without an approval. |

A stamp records the hash of the narration it was given on (for `shorts` on a long video: the hash of every Short). An edit after the approval voids it for that Short. The `preview` module's gate reads the `preview` stamp the same way.

## Data files

| File | Written by | Notes |
|---|---|---|
| `<video>/status.json` | `owner approve`, `owner reject` | `{"approvals": {"shorts": {...}, "preview": {...}}}`. Machine state; the human-readable state of a video is its `status.md`. |
| the inbox | `owner inbox` | A markdown table: `#`, Date, Source, What it is, Proposed action, Status, Triaged. |
| the feedback log | `owner feedback add` | Append-only entries under `## Log`, and a `## Checklist (current)` the `owner-feedback` skill keeps distilled. |
| `<data>/<pitches>/*.md` | the agent (idea ritual) | `pitched:` and `pick:` lines are added under the title by the commands. |

The inbox and feedback paths come from `owner.inbox` and `owner.feedback` at the top level of `inkframe.config.json` (project-relative) when set there, else from the settings below (under the data path). The label used in messages is `owner.label`.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `inbox` | `"inbox/INBOX.md"` | The inbox, under the data path. |
| `feedback` | `"feedback/FEEDBACK.md"` | The feedback log. |
| `pitches` | `"pitches"` | Folder of pitch files. |
| `ideas` | `3` | Exactly this many ideas per pitch. |
| `pickTimeoutHours` | `0` | Hours after `pitched:` before the default may be taken. `0`: never. |
| `defaultToFirst` | `false` | Allow `pitch pick --default` after the timeout. |
| `approvals` | `["shorts", "preview"]` | The approval kinds this project uses. |
| `statusFile` | `"status.json"` | Where stamps are kept, in the video folder. |
| `shortsDir` | `"shorts"` | Where a video's Shorts live. |
| `inboxStatuses` | `["new", "done", "rejected", "parked"]` | Allowed row statuses. |

## Turning it off

`"owner": false` under `modules`. No approval is then required for Shorts, and the `preview` module (which requires this one) cannot be on.
