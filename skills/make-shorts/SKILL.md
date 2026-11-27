---
name: make-shorts
description: Make the native vertical Shorts of a long video, each written for the format on its own fact with its own first frame and first line, a statement hook and a last frame that loops into the first, never a recut. Use as the Shorts stage of create-video, or when asked for Shorts, vertical cuts or clips of a video.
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
A Short is native: built for vertical, never a crop, a slice or a recut of the long video. Every number is a setting of the `script` module (`short.*`) or the `qa` module; the engine defaults are in their `module.json`.

| | Native Short |
|---|---|
| Length | `short.seconds` (default: 20 to 35), about `short.words` words (default: 50 to 80). QA fails outside the bounds. |
| Content | **One fact**, written for the format. Not a slice of the long video's argument. |
| Frame 0 | Already shows the premise, like a thumbnail: a Short has no thumbnail test, so frame 0 is the packaging. One huge drawing plus one to three huge words, readable without sound, drawn **without entrances that start empty**. QA fails an empty frame 0. Something already moves on frame 1. |
| First line | Names the premise in the first second or two: a concrete, strange **statement**. Never a question (`short.noQuestionOpen`, default: true), never a greeting, never "did you know". At most `short.firstLineMaxWords` words (default: 15), aiming for `short.firstLineTargetWords` (default: 10). |
| Beats | One visual beat per line, timed to the word. The payoff lands on the last word. |
| Ending | The last frame is the frame 0 composition, so the replay is seamless. The last frames still move. **No spoken call to action and no end card** (`short.bannedPhrases`): they fight the loop. The long video is linked in the description and set as the related video. |
| Title | A statement, short, different from the long video's title. |
| Each Short | Its own fact, its own drawings, its own gag. **Never a shared ending card or template across Shorts.** |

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
inkframe new-short <video> <slug>            # scaffolds <video>/shorts/<slug>/ with the parent's voice and profile
inkframe check <video>/shorts/<slug>         # words, statement opener, loops, banned words: must pass
inkframe voice <video>/shorts/<slug> --dry-run
```
- **Reuse the long video's voiced sentences** whenever one says the fact well: copy the `text` exactly from the parent `script.json`. The clip is restored from the parent's cache for free, and reordering is free. Never reword a reused line: that pays again.
- A **new line** only where no voiced sentence opens or connects cleanly, usually the hook. Keep new text short.
- Mark the curiosity loop: the hook gets `"loop_open": "<id>"`, the payoff beat `"loop_payoff": "<id>"`. Mark the gag beat `"gag": true` (`short.requireGag`, default: true).
- Fill `fingerprint` (the scaffold leaves it to be filled, and the `check` stage fails an incomplete one):
  - `hook`: an id of the project's hook bank that is allowed for Shorts (`inkframe hooks`), different from the other Shorts of this video.
  - `gag`: one of the gag types of the `gagTypes` setting (default: `failed-button`, `progress-stall`, `unimpressed-object`, `you-are-data`, `object-mirrors`, `wrong-tool`, `label-sticks`, `scale-swap`, `failed-escape`, `demo-gone-wrong`).
  - `drawings`: a few kebab-case names of the main drawings. The names in `genericDrawings` (the lead character) are ignored in the overlap check, because they are in almost every Short.
- A few sound cues at most (the beat's `sound` field), in the pauses, never under every beat.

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
`<video>/shorts/metadata.md`, as described in `upload-kit` (the Shorts section). First line: not published. One block per Short: the path, the duration, the file size, the title (a statement), the description with the long video's title and a placeholder for its link, the hashtags (at most `hashtagsMax`, default: 2; none is fine), the fingerprint, the related video, the fact-table rows used, the beats reused and the new lines, the lessons applied, each advisor verdict, and the suggested slot. No tag list in the description.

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
- Do not open a Short with a question, a greeting or a setup line.
- Do not end a Short on a call to action, an end card or a shared closing template.
- Do not reuse the hook type, the fact, the first line or the first frame of another Short of the same video.
- Do not upload, schedule or publish, and never delete or reupload a Short that is already up.
