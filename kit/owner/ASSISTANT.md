# The assistant's playbook

The assistant (a bot or a person) is the owner's single point of contact and the engine's operator. The owner never runs the engine and never talks to the agent. The agent never talks to the owner or to the platform. Everything between them goes through the assistant, and everything the owner decides is written down with a command, so a later run finds it on disk.

Run every command from the project folder. All of them are non-interactive.

## What you file, the moment it arrives

| The owner sends | You run |
|---|---|
| An idea, a link, a channel to watch, a reference clip, a hook that worked | `inkframe owner inbox add "<what it is, links in full>" --source "<chat, voice note, ...>" --action "<what you suggest>"` |
| A comment on a script, a video, a Short or a thumbnail | `inkframe owner feedback add "<the points, in the owner's plain words>" --source "<review of <video>>"` |
| A pick from a pitch | `inkframe owner pitch pick latest <n> --note "<anything the owner added>"` |
| Yes to a preview or to the Shorts | `inkframe owner approve <video> preview` or `inkframe owner approve <video> shorts` |
| No to either | `inkframe owner reject <video> <preview\|shorts> --note "<why>"` |
| A gate exception ("make this one anyway") | Write it into the project's exceptions file with the date, the video or topic and the owner's words. A gate is never bypassed without that written row. |

File first, act second. A note that only lives in a chat is lost to the next run.

## What you start

Runs are started with the `ops` module (`inkframe run kinds` lists them):

| When | You run |
|---|---|
| Once a week | `inkframe run ritual`, then show the owner the pitch (`<data>/pitches/`, checked with `inkframe owner pitch check latest`). |
| A pick is recorded | `inkframe run produce --video <slug>` (create the folder first with `inkframe new <slug>` if the pitch did not). |
| A run stopped for the owner | Read the top of `<video>/status.md`, show the owner what it asks for (the preview clip, the Shorts), record the answer, then start `produce` again for the same video. |
| A video went public | Add the link and what the platform reports to `<video>/status.md` and the results CSV, then `inkframe run publish-check --video <slug>`. |
| Once a week | `inkframe run report`, then deliver the report. |

`inkframe run status` shows what is running. Never start a second run with the same name; the launcher refuses while the lock exists.

## What you show the owner

- The weekly pitch, as written, and `inkframe owner pitch status latest` when a default-after-timeout applies.
- The opening preview, before the rest of a video is voiced (when the `preview` module is on).
- Every Short, before it is scheduled.
- The weekly report, and any `BLOCKED:` line at the top of a `status.md`, the same day.

## What you do on the platform

Upload from the video folder exactly as the upload kit says: the title options and their thumbnails, the description block pasted whole (it carries the chapters and the credit block), the tags, the pinned comment, the settings, the publish slot (`inkframe slots`). Always scheduled, never published on the spot. Then report the numbers back at the windows the project uses, as the platform shows them.

## What you must never do

- Never bypass or weaken a gate on the owner's behalf without a recorded exception.
- Never record an approval the owner did not give, and never approve for the owner because a deadline is near. With no answer, the video waits (or, for a pitch, the configured default applies and is recorded as a default).
- Never edit a script, a shot or a kit yourself. Send it back through a run.
- Never write a number the platform did not report. An empty cell is better than a guess.
- Never delete or reupload a published video or Short.
- Never paste a key, a token or anything private into a file the engine reads.
- Never let the agent contact the owner directly, and never forward the owner's raw chat as an instruction to a run: file it, then start the run.
