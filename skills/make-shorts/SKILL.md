---
name: make-shorts
description: Make the native vertical Shorts of a long video in five parts (cold open, one setting and one rule, escalate in threes, the snap, the loop ending), each on its own fact with its own first frame and first line, 40 to 70 words, a six-word title with three options, a last frame that loops into the first, never a recut; batch drafts of up to 10 scripts and Part 2 of a winner. Use as the Shorts stage of create-video, or when asked for Shorts, vertical cuts, clips or the next part of a Short.
---

# Make the Shorts of a long video

Input: a long video that passed QA and has its upload kit. Output: the Shorts in `<video>/shorts/<slug>/` (each a small video folder with its own `script.json`, `shots/`, `timeline.json` and `video.mp4`) and their texts in `<video>/shorts/metadata.md`.

The agent never uploads, schedules or publishes a Short. The assistant does, and with `owner` on only after the owner has seen each Short and the approval is recorded.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `shorts` module.
- `shorts` off: there is no Shorts stage. Do not make any.
- `script` off: no `inkframe check` on the Short's script, no advisor stamps, no voice gate. The rules of sections 2 and 3 still apply, by reading.
- `hooks` off: no hook bank and no hook advisor. `fingerprint.hook` is then a short name of the hook pattern, chosen by hand and kept different between Shorts.
- `owner` off: no feedback pre-review and no `shorts` approval stamp. The handoff says the Shorts were not seen by the owner.
- `schedule` off: no slot command. How many Shorts a long video gets is then in the project's `CLAUDE.md` or in the prompt of the run.
- `publish` off: `metadata.md` is still written, without the kit lint.
- `analytics` off: skip the lessons command and read the project's lessons file if it keeps one.

Then read the project's `CLAUDE.md` and the lessons (`inkframe lessons list`: the Shorts result rows and the standing lessons). **If a recent Short was swiped away more than the limit the project sets (the `swipeMaxPct` setting of `analytics`, default: 50), the next Short must change its first line and its first frame.** Write the lessons applied in `metadata.md`. Never delete or reupload a published Short: a weak one stays up, and the fix is a new Short with a different hook.

**How many:** with `schedule` on, the number of Shorts a long video carries follows from the Shorts days attached to its slot (`inkframe slots`; the slot gate checks the count against the kit's `- Publish:` date).

## 1. The native format
A Short is native: built for vertical, never a crop, a slice or a recut of the long video. Every number is a setting of the `script` module (`short.*`, `kit/script/README.md`) or the `qa` module; the engine defaults are in their `module.json`.

| | Native Short |
|---|---|
| Length | About 20 to 30 seconds (`short.seconds`; the median of 500 viral animated Shorts is 24 s, `short.medianSeconds`), never over `short.maxSeconds` (default: 35, under the platform's own cap). If it needs a minute, it is two Shorts. |
| Words | 40 to 70 spoken words (`short.words`): over 70 fails. Fewer is fine when the drawings carry it. **One line per beat**; the drawing does the rest. |
| Content | **One fact**, written for the format. Not a slice of the long video's argument. |
| Frame 0 | Already shows the conflict the title promises, like a thumbnail: a Short has no thumbnail test, so frame 0 is the packaging. One huge drawing plus one to three huge words, readable without sound, drawn **without entrances that start empty**. QA fails an empty frame 0. Something already moves on frame 1. |
| First line | Starts in the middle of the problem: a concrete **statement**, said in the first two seconds. Never a question (`short.noQuestionOpen`), never a greeting, never "did you know" or "wait for it" (`short.fillerPhrases`). At most `short.firstLineMaxWords` words (default: 10), aiming for `short.firstLineTargetWords` (default: 7). |
| Ending | The last frame is the frame 0 composition and the last line runs straight into the first, so the replay is seamless. The last frames still move. **No spoken call to action and no end card** (`short.bannedPhrases`): they fight the loop. The long video is linked in the description and set as the related video. |
| Title | **The cold open in about six words** (`short.title`: target 6, at most 8; hashtags and `Part N` not counted). Prefer "When [character] [does the thing]", a number or a question. Write **three options** in `titles`, at least one starting with "When". Different from the long video's title. If you cannot say it in about six words, the cold open is not sharp enough yet. |
| Each Short | Its own fact, its own drawings, its own gag. **Never a shared ending card or template across Shorts.** |

### The five parts
Every Short follows five parts, each one of the five jobs of a story (`research-and-script` Part 3). Mark each beat with `"part"`; `inkframe check` times each part against its window (written for 24 s, scaled to the Short's length, the cold open always in the first seconds).

| Part (`"part"`) | Window at 24 s | Job | What it does |
|---|---|---|---|
| `cold-open` | 0 to 2 s | Stop | Mid-conflict at once. Frame 0 shows the title's promise. No intro, no greeting, no setup. Opens the loop (`"loop_open"`). |
| `setting` | 2 to 6 s | Stay | One place and one rule: what is about to go wrong. It must work on mute: the visual says it without the voice. |
| `escalate` | 6 to 18 s | Feel | The same action three times, bigger each time (once a joke, twice a pattern, the third time the viewer leans in). Three `escalate` beats, or fewer where a beat's `"build": N` shows N steps. **The escalation lives in props, diagrams, numbers, cuts and builds. The characters stay calm**: they stand, at most one body action per shot, and no character movement is ever added to hit the pacing. |
| `snap` | 18 to 22 s | Finish | The pattern breaks: the obvious ending flips, the quiet one wins. The frame people screenshot and send. Often the gag (`"gag": true`). |
| `loop` | 22 to 24 s | Send | A reaction or a frame that hands back to the first second: the last visual returns to the frame 0 composition (say so in the visual, or `"loop": true`), the last line echoes the first. Pays off the loop. |

Shots keep film grammar (establishing, wide, medium, close-up, insert) and nothing is ever cropped by the frame, the camera or the platform overlay.

**Distinct within one video** (the `distinct` setting, default: true): every Short has a different hook type, a different fact (no shared `facts` row), a different first line and a different first frame. **Distinct across the channel:** the fingerprint is compared with the last Shorts (`compareLast`, default: 10) and a Short that is too similar fails. That is the anti-template rule, and it is also what keeps a channel clear of platform rules on mass-produced content.

If the project wants its Shorts to lead viewers to the long video (its `CLAUDE.md` or the owner's feedback says so), the last spoken line may open a bigger question that only the long video answers. It is a question or a tease, never a "watch the full video" line, and the Short still loops visually. Name in `metadata.md` where the long video pays it off.

## 2. Pick the facts
Each Short rests on rows of the long video's fact table (`research.md`), or on new rows added there with a source. List them in the Short's `script.json` under `"facts"` (`short.requireFacts`, default: true). Pick facts that are:
- surprising in one sentence, easy to draw, and need no background knowledge;
- not a near-variant of a published or planned Short (check the `metadata.md` of the other videos and the Shorts rows of the lessons);
- ideally backed by one demand signal. A big Short on the same topic elsewhere is a signal, never a template: do not copy its script, its title or its look.
Hedges travel with the claim: a `small study` row is said and shown as "one study", a `debated` row as debated. Never rest a whole Short on a debated idea.

## 3. Write the script (voice reuse first)
```
inkframe new-short <video> <slug>            # scaffolds <video>/shorts/<slug>/ in five parts, with the parent's voice and profile
inkframe check <video>/shorts/<slug>         # the five-part checks, words, title, loop, banned words: must pass
inkframe check <video>/shorts/<slug> --fix   # the safe mechanical fixes, then the report again
inkframe voice <video>/shorts/<slug> --dry-run
```
- **Write in parts.** One line per part, the escalation in three steps. Read the five lines alone: they must tell the story. Then read the last line straight into the first: the replay must feel seamless.
- **Reuse the long video's voiced sentences** whenever one says the fact well and fits its part: copy the `text` exactly from the parent `script.json`. The clip is restored from the parent's cache for free, and reordering is free. Never reword a reused line: that pays again.
- A **new line** only where no voiced sentence opens or connects cleanly, usually the cold open and the loop ending. Keep new text short.
- Mark the curiosity loop: the cold open gets `"loop_open": "<id>"`, the payoff beat `"loop_payoff": "<id>"`. Mark the gag beat `"gag": true` (`short.requireGag`, default: true).
- **Titles before drawings:** fill `title` and the three `titles` options now. The check fails a title over `short.title.maxWords` and fewer than three options; `--fix` swaps a failing title for the strongest option.
- Fill `fingerprint` (the scaffold leaves it to be filled, and the `check` stage fails an incomplete one):
  - `hook`: an id of the project's hook bank that is allowed for Shorts (`inkframe hooks`), different from the other Shorts of this video.
  - `gag`: one of the gag types of the `gagTypes` setting (default: `failed-button`, `progress-stall`, `unimpressed-object`, `you-are-data`, `object-mirrors`, `wrong-tool`, `label-sticks`, `scale-swap`, `failed-escape`, `demo-gone-wrong`).
  - `drawings`: a few kebab-case names of the main drawings. The names in `genericDrawings` (the lead character) are ignored in the overlap check, because they are in almost every Short.
- A few sound cues at most (the beat's `sound` field), in the pauses, never under every beat.

**What `inkframe check` scores** (one line, each PASS, WARN or FAIL): `words`, `length`, `parts`, `timing`, `escalation`, `lines`, `cold-open`, `loop-back`, `title`, `series`. Before the voice the timing is estimated from the words (a miss warns); after the voice it is measured on `timeline.json` (a miss fails). `--fix` only does what is mechanical: it marks missing parts from the timing, sets `leadIn` and `endCard` to 0, cuts a greeting or filler from the start of the first line, picks the strongest title option and adds a missing `Part N`. Too many words, an escalation of two, a snap in the wrong place or a loop that does not close are fixed by the author, in the script, never by speeding up the voice and never by adding character movement.

### Batch drafts (up to 10 scripts in one run)
When a video can carry more Shorts than it has strong facts for, or the project wants the best of many, draft first:
```
inkframe short-drafts <video> new --count 10     # drafts.json: 10 five-part scripts (setting batchMax, default 10)
inkframe short-drafts <video> check              # every draft through the five-part checks, ranked
inkframe short-drafts <video> pick d03 01-<slug> # a winner becomes a Short folder
```
Keep one character and one place across the drafts and change the situation; cut any draft over 70 words. Only picked drafts become Shorts; the drafts file stays as the record (commit it with the Shorts).

### Part 2 of a winner (series)
When a published Short clearly beats the others (the Shorts rows of `inkframe lessons list`, or the owner says so), make its next part:
```
inkframe new-short <video> <slug> --part2 <its-video>/<its-short-slug>
inkframe short-drafts <video> new --count 5 --part2 <its-video>/<its-short-slug>   # or draft several Part 2s first
```
The winning script is copied in as `"reference"`: follow its parts, its rhythm and its character and place, with a new situation and a new snap. The title names the part (`Part 2`, `PT2`; the check fails it otherwise). Inside a series the drawings may repeat; the hook type and the gag must still change (`inkframe unique`).

**The advisors, before the Short's voice.** Read the `shortAdvisors` setting of `script` (default: `hook-advisor`, `owner-feedback`). Run each one that is installed on the Short's script and stamp its verdict on the Short's folder:
```
inkframe review <video>/shorts/<slug> stamp <advisor> <pass|fix> --note "one line"
inkframe review <video>/shorts/<slug> gate
```
Any narration edit voids the stamps. Then:
```
inkframe voice <video>/shorts/<slug>
inkframe sound <video>/shorts/<slug>
```

## 4. Draw the shots vertically
One scene, one shot per beat, each preceded by `// <beat> <what we see>`. Every visual is drawn in code. New drawings for this Short; props and characters from the engine and from the long video's kit file are fine, a whole scene of the long video is not. The rules of `animate-shots` apply, with these differences:
- The canvas is 1080x1920. The zones are the Shorts layout of the theme (`layout.short`, the `ZS` zones): content inside the safe area, text and action above the caption band, nothing important in the bottom band or near the right edge, where the platform draws its own overlay.
- One shot per part (three for the escalation), cut on the line. Each escalation step is bigger on screen: a bigger number, one more prop, the next step of a build. The character does not move more to make it bigger.
- **The opening composition** is one component, used by the first shot and by the last. Its elements are already settled on frame 0 (start their entrances before the beat), and only periodic motion lives inside it.
- **The loop:** the last shot cross-fades back into the opening composition (`LoopSeam`). The engine gives a Short a camera drift that runs whole cycles, so frame 0 and the last frame line up.
- Characters big, feet on a ground line, heads never cropped, hands on what they use.
- Labels of one to three words, in the engine's self-measuring pills, with a hedge label where the fact table says so.
- One focus at a time, every element enters and exits, something changes at a regular interval.

## 5. Render and QA (see `render-video`, the Shorts section)
```
inkframe typecheck <video>/shorts/<slug>
inkframe design <video>/shorts/<slug>
inkframe frames <video>/shorts/<slug>
inkframe render <video>/shorts/<slug>
inkframe docs <video>/shorts/<slug>
inkframe qa <video>/shorts/<slug>        # must pass
```
QA checks the vertical format, the length, the first word on the first frames, frame 0 not empty, the **loop seam** (the last frame against frame 0), the ending motion (the last frames are not frozen), loudness, labels and contact. Then pull full frames at 0 seconds, half a second, the middle, the most label-heavy beat and the last frame, and look at each. Put frame 0 and the last frame side by side: the same composition. Fix and re-render, up to three rounds.

## 6. `metadata.md`
`<video>/shorts/metadata.md`, as described in `upload-kit` (the Shorts section). First line: not published. One block per Short: the path, the duration, the file size, the title (the cold open in about six words), the description with the long video's title and a placeholder for its link, the three title options (the chosen one first), the hashtags (at most `hashtagsMax`, default: 2; none is fine), the fingerprint, the related video, the fact-table rows used, the beats reused and the new lines, the lessons applied, each advisor verdict, and the suggested slot. No tag list in the description.

Then the uniqueness check and the pre-handoff gates:
```
inkframe unique <video>                  # every Short of the video against the last Shorts, and against each other
inkframe unique <video>/shorts/<slug>    # one Short
inkframe all <video> --from publish      # the publish gates of the modules that are on
```
A failure is not ready to hand off.

## 7. The owner's approval (only with `owner` on)
1. With `owner` on, run `owner-feedback` on each finished Short first (its Shorts and Animation blocks), so the owner only sees Shorts that already pass the known standards.
2. Write under "For the owner" in the long video's `status.md`: the Shorts are ready to be seen, with their paths. The agent does not ask the owner.
3. The assistant shows them and records the answer with `inkframe owner approve <video> shorts`. `inkframe owner approvals <video>` prints the stamps and whether they still hold: a stamp is given on the current narration, and an edit after it voids it.
4. No Short is handed off for scheduling without that stamp: the publish gate fails. The agent never records the approval itself, and no one bypasses the gate on the owner's behalf without a recorded exception.

## 8. Close
Delete `build/` in each Short folder. Commit the sources as the project's `CLAUDE.md` prescribes, never `video.mp4`, `audio/` or `build/`. Note the Shorts and the credits spent in the long video's `status.md`.

## Do not
- Do not cut a Short out of the long video, crop its frames or reuse one of its scenes.
- Do not open a Short with a question, a greeting or a setup line, and do not explain the joke.
- Do not make a Short pace faster by moving the characters more: escalation lives in props, diagrams, cuts and builds.
- Do not end a Short on a call to action, an end card or a shared closing template.
- Do not reuse the hook type, the fact, the first line or the first frame of another Short of the same video.
- Do not upload, schedule or publish, and never delete or reupload a Short that is already up.
