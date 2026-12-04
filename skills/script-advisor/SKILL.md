---
name: script-advisor
description: Review a long-video script against the retention structure (hook with no intro, stakes, the lead character's mission, re-hooks, payoff, tease, length) and its shot list (the beat storyboards), and record PASS or FIX with beat-level fixes. Use after the script is written and before any voice credits are spent, or when asked to review, tighten or restructure a script.
---

# Script advisor

A weak script cannot be fixed by animation. This skill is the second reader after the author: harsh, specific, and it ends in a verdict of pass or fix with one line. It checks the structure every long video follows, the pacing that holds viewers, and what the channel's own numbers taught.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `script` module.
- `script` off: there is no `inkframe check`, no stamp and no voice gate. The reading checks of section 3 still apply to any script; write the verdict in `status.md` only.
- `hooks` off: there is no hook advisor before this one and no hook bank. Judge the hook here, by the rules in section 2.
- `owner` off: skip the feedback file. `analytics` off: skip the lessons command and read the project's lessons file if it keeps one.
- `topic` off: there is no scorecard phrase to find in the title.

**The gate is real.** With `script` on, `inkframe voice <video>` is refused until every advisor named in the `advisors` setting passed on the current script. The stamps are tied to a hash of the title and every narration line.

Inputs: `script.json`, `research.md` (the fact table and the angle), `status.md` (title and thumbnail ideas, the hook type), the project's `CLAUDE.md` (voice, audience, writing rules, the retention target if the project states one), the lessons (`inkframe lessons list`), the owner's feedback file.

## 1. Run the machine checks first
```
inkframe check <video>            # must pass: it checks the structure below
inkframe storyboard <video>       # must have no FAIL: every beat's shot list well formed, and its coverage
inkframe review <video> status    # the advisors before this one must already be pass on the current script
```
A failure in the check, or a FAIL line of the storyboard check, is a FIX here, no discussion. Read each storyboard WARN line too: an unknown prop or background is fine only when the video draws it.

## 2. The structure (every long video)
Every number is a setting of the `script` module; the engine defaults are in `kit/script/module.json`.

| Part | Where | Marked in `script.json` | What the advisor reads for |
|---|---|---|---|
| Hook | the first seconds | `hook_type` (with `hooks` on); the first beat, at most `hook.maxWords` words (default: 15), with a `visual` | the strongest fact shown, one concrete image, no intro |
| Promise | early (`hook.promiseWindowSeconds`, default: 20) | `"promise": true` | the journey in one line |
| Stakes | early (`hook.stakesWindowSeconds`, default: 30) | `"stakes": true` | why the viewer should care, in their own life, without fear and without advice the project rules out |
| Mission | first scene to last | loop `mission`, opened in the first scene, paid off in the last | a goal the lead character chases or a problem it keeps failing to solve; visual; advanced by every section |
| Re-hooks | at a regular interval (warn over `loops.rehookWarnSeconds`, default: 60; fail over `loops.rehookFailSeconds`, default: 90) | a new `loop_open`, or `"rehook": true` | is each one a real new question, a reveal or a turn, or only a label? |
| Mini payoffs | between the re-hooks | `loop_payoff`, `gag` | a question answered, a reveal, a gag that lands a fact |
| Payoff | last scene | loop `title` paid off | the title question answered plainly, as strongly as the source allows, matching the title's promise |
| Tease | last lines | `"tease": true` or `"handoff": true` | a fresh question that makes the next video wanted; it names a next video only if that video's folder with a written script exists |
| Length | the whole script | the check's estimate | inside `long.minSeconds` to `long.warnSeconds` and `long.words`; nothing padded, nothing repeated |

## 2b. The story rules: what makes a weak script a FIX
The five jobs of `research-and-script` (Part 3, after Tuan Le's public article on addictive storytelling, https://x.com/tuanle/status/2127094045239566601). Each line below is a FIX when it fails; **(auto)** marks what `inkframe check` already catches (setting `story`), the rest is read.

| Job | FIX when | How to judge |
|---|---|---|
| Stop | the opening is a shape the audience does not know, or a known shape with nothing unexpected in it | name the format in one word and the break in one line; if either is missing, FIX |
| Stay | no question opened on the first beat (**auto**, FAIL); the title question is answered before the last scene (**auto** through the `title` loop); no `orient` beat early (**auto**, WARN); no curiosity loop around 45 s (**auto**, WARN: a `loop_open`, `"rehook": true`, a `"hook"` or a question starting 30 to 60 s in, settings `story.curiosityAtSeconds` and `story.curiosityWindowSeconds`); the opening leads with the topic's name or a definition | could a viewer say, after two seconds, what they want to know, where they are and why to trust it? Is there a fresh question right where the first drop comes, about 45 s in? |
| Feel | a line with nothing to picture; the stakes are about the topic, not the viewer's own life; the lead character wants nothing | close your eyes on each line; ask "why would the viewer care?" until the answer is about their day |
| Finish | a beat starts with "and then" (**auto**, FAIL) or links by list where a "but" or "so" fits (**auto** for "then", "after that", WARN); a beat repeats the two before it (**auto**, WARN); a detail set up early never matters again; the feeling stays at one level | read each pair of beats with "but" or "so" between them; list every set-up detail and find its payoff |
| Send | no `logline` (**auto**, WARN), more than one sentence or too long (**auto**, FAIL); no strong `emotion` or one outside the list (**auto**); the logline is not something a viewer would want to retell | say the logline aloud as a message to a friend; would they forward the video? |

A Short is not reviewed here (`shortAdvisors`), but its five parts are these same jobs on a clock: cold open (Stop), setting (Stay), escalation in threes (Feel), snap (Finish), loop ending and title (Send). `make-shorts` and `inkframe check` hold them.

**Tension and tone** (read): at least one question is open at every moment; each answer raises the next question; the hook is a concrete fact or a picturable number, not a teaser adjective; the voice speaks to one person, calmly, and no line is stronger than its source.

## 3. What the advisor judges by reading (not machine-checkable)
- **The opening is the strongest part of the video.** If a later section has a stronger fact, move it up.
- **One thread.** Every section moves the one narrative forward. A fact that hangs off the thread is cut.
- **Mechanics sections** stay short, with a question or a gag inside them at a regular interval, and never delay the strongest reveal.
- **Each section ends on a hook into the next:** the last beat of a scene opens or sharpens a question.
- **Every loop is paid off**, and the payoff is a real answer, not a change of subject.
- **Humor in every section**, dry and visual: the drawing does the joke.
- **No recap, no repetition**, no sentence that says again what a previous one said.
- **One beat is one or two short sentences and one new visual.** A beat with two ideas is split.
- **Rhythm.** The script says less than the runtime allows, so it has room to breathe. Every scene has a planned slow moment (a `reveal` held with `"pace": "hold"`, a `"pace": "slow"` line, a breath before a loop payoff), and the pulse varies. Read the script aloud at the project's target words per minute: if a stretch would have to be said fast to fit, it says too much. Cut facts, not pauses. Run `inkframe rhythm <video> --script` and treat each warning as a fix unless the status note explains it.
- **Claims:** every beat maps to a fact-table row and the hedge travels with the claim. No beat and no planned label is stronger than its source. A correlation is not proof. Debated stays debated.
- **Voice:** short sentences, second person, plain words, numbers the viewer can picture, no hype, no narrator phrases.
- **Retention risk map:** mark the two beats where viewers are most likely to leave (a long explanation, a stretch with nothing new opened) and say what fixes them.
- **The shot list** (the beat storyboards, the engine's `docs/storyboard.md`). The voice comes after this stamp and the drawings after the voice, so the picture is judged here, while it is still words:
  - **Coverage:** every beat carries a storyboard. A beat without one is a FIX unless the status note says why.
  - **Variety of sizes:** the sizes move with the story (wide or establishing to open a place, closer as the idea sharpens, an insert for the one object that matters). Three beats in a row at one size, or a whole scene at one size, is a FIX.
  - **One idea per shot:** the `action` says one thing, and the `props` serve it. A shot that lists props or actions for two ideas is split with its beat.
  - **The camera has a purpose:** most beats are `static`; every move names its `purpose`, a `zoom-detail` names what it lands `on`, and no push follows a push without a pull-out between. A move with no reason is a FIX.
  - **Transitions:** `cut` by default; a `dissolve` marks a real change of place or time, not decoration.
  - **The expression serves the intent:** the lead character's `expression` matches the beat's `intent` and `emotion` (a worried face on a reassuring line is a FIX), and it changes when the story turns.
- **Lessons and feedback:** every standing lesson and every item of the owner's checklist that applies to a script is met.

## 4. Verdict
In `status.md`, under the notes:
```
Script advisor (YYYY-MM-DD): PASS | FIX
Structure: hook <type> / stakes at <time> / mission "<one line>" / longest gap between re-hooks <n> s / payoff at <time> / tease "<line>"
Length: <n> words, estimated <time>. Rhythm: <slow moments per scene>, <beats with more than one idea>. Retention risks: <beat ids and why>.
Story: stop <format> + <break> / question "<first loop>" answered at <time> / logline "<one sentence>" / emotion <word> / weak links <n>.
Shot list: <n> of <n> beats storyboarded / sizes <establishing n, wide n, medium n, closeup n, insert n> / camera moves <n>, each with a purpose / transitions <cut n, dissolve n>.
Fixes (on FIX): <beat id>: <what to change>, ...
```
Then record it on the current script:
```
inkframe review <video> stamp script-advisor pass --note "longest re-hook gap <n> s, <n> words"
inkframe review <video> stamp script-advisor fix --note "<the main reason in one line>"
```
On FIX: the author fixes the script and runs `inkframe check <video>` again; then the hook advisor (if the cold open changed), this advisor and the remaining advisors run again, because any narration edit voids every stamp. After the advisors passed, the script is ready for the owner's read: note it under "For the owner" in `status.md`. The assistant records the owner's answer with `inkframe review <video> stamp owner <approved|changes|pending>`; whether it blocks the voice is the `ownerReadRequired` setting.

## Do not
- Do not pass a script that the check fails, or that only passes because markers were sprinkled on beats that do not do the job. A `"rehook": true` on a sentence that opens nothing is a FIX.
- Do not pass a shot list that only exists to fill the field: a storyboard copied from beat to beat, or a camera move on every beat, is a FIX.
- Do not lengthen a script to reach the minimum with padding. Add a real section on the same thread.
- Do not pass a script because its author is sure of it, and never stamp a verdict for a read that did not happen.
- Do not copy another channel's script structure or lines. Their outliers are evidence of demand only.
