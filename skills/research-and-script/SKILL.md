---
name: research-and-script
description: Research a topic, fact-check every claim into a sourced fact table, and write the retention script as script.json with its structure marks, plus research.md and sources.md. Use when asked to research, fact-check, write, rewrite, shorten or lengthen a script, or as the script stage of create-video.
---

# Research, fact-check and script

Works inside one video folder. Outputs: `research.md` (demand check, outline and the fact table), `sources.md` (every claim with its source), `script.json` (the narration, source of truth). A weak script cannot be fixed by animation: this stage decides the quality of the video.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. This skill comes with the `script` module.
- `script` on: `inkframe check <video>` enforces the structure below before any money is spent, and the advisor stamps gate the voice (`inkframe review`).
- `hooks` off: no hook bank and no `hook_type` gate. Still declare what kind of hook the opening is, in `status.md`.
- `topic` off: no scorecard. Skip Part 0 and take the subject, the search phrase (if any) and the angle from the prompt of the run.
- `owner` off: no feedback file and no `owner-feedback` advisor.
- `analytics` off: no lessons log command. Read the project's lessons file in the data folder if it keeps one.

Then read the project's `CLAUDE.md` (niche, audience, voice, hard rules, what the lead character may and may not do) and the data folder (`paths.data`, default `channel/`): the hook bank, the lessons, the feedback checklist. With `analytics` on run `inkframe lessons list` and note the lessons applied in `status.md`.

Every number below is a setting of the `script` module in `inkframe.config.json` (per profile if the project uses profiles). The engine defaults are in `kit/script/module.json` and `kit/script/README.md`. The exact shape of every script field is in that README and in the project's `videos/_template/script.json`.

## Part 0: The topic gate (only with `topic` on)
`script.json` must carry `"topic": "<scorecard slug>"` and `inkframe topic gate <slug>` must pass. If it does not, stop and go back to `new-video-idea`: the `check` stage fails without it. Read the scorecard first: its exact search phrase (the title is built around it), the qualifying outliers (what the demand actually is), the angle the top results miss, the visual beats (they become gags and shots), the series and any follow-up link. Copy the phrase, the outliers and the angle into the demand check of `research.md`.

## Part 1: Research
1. Start from the sub-questions. For each, find the best source you can actually open: review papers, landmark studies, standards bodies, university and institutional pages. Popular articles are pointers, not sources.
2. Look for the three things that make a video worth watching: the common belief that is wrong or incomplete, a human story (who found this out and how), and concrete numbers a viewer can picture.
3. Look for where experts disagree. A live debate is an asset: say that it is debated.
4. Fill the fact table in `research.md` before writing a single line of narration:

| # | Claim as it will be said | Source | Confidence | How it is hedged |
|---|---|---|---|---|

Confidence is `solid`, `debated` or `small study`. Anything not `solid` needs hedging words in the narration ("by some estimates", "one small study found", "researchers still argue about this"). Write the source's own strength words in the last column ("lacks evidence", "inconclusive", "most frequent in"), because the narration and the on-screen labels must not go beyond them.

## Part 2: Fact-check gate
- Every number, name, date and causal statement in the script maps to a row of the fact table.
- Open the source and confirm it says what you think it says. If a source could not be opened and the claim was confirmed through a secondary source, mark it `(*)` in `sources.md`.
- No source, no claim. Cut it or rephrase it as an open question.
- **Claim strength: never stronger than the source.** For every beat, compare the certainty of the words and of the planned on-screen label with the fact table row. Strong-certainty words (setting `claimWords`, for example "proven", "confirmed", "the real reason") are forbidden for anything not `solid`. Hedge with the source's own wording: debated, one idea, promising, one small study. A correlation is never proof ("found exactly that pattern" becomes "found a pattern that fits"). Debated stays debated. A quantity is said the way the source says it.
- No advice the project's `CLAUDE.md` rules out (medical, legal, financial). For anything a viewer might try, add a safety line.
- Write `sources.md` grouped by chapter: the claim in bold, then the citations with links.

## Part 3: Structure
Every long script follows one retention structure. With `script` on, `inkframe check <video>` fails a script without it.

| Part | Where | Marked in `script.json` | Setting (default) |
|---|---|---|---|
| Hook | the first seconds, no intro | top-level `hook_type` (with `hooks` on); the first beat, with a `visual` | `hook.maxWords` (default: 15), `hook.requireVisual` (default: true) |
| Promise | early in the cold open | `"promise": true` on a beat | `hook.promiseWindowSeconds` (default: 20) |
| Stakes | in the cold open | `"stakes": true` on a beat | `hook.stakesWindowSeconds` (default: 30) |
| Opening loops | the cold open | `loop_open` on beats | at least `hook.minLoops` (default: 2), target `hook.targetLoops` (default: 3), inside `hook.windowSeconds` (default: 40) |
| The through-line mission | first scene to last scene | loop id `mission`, opened in the first scene, paid off in the last | `loops.required` (default: `title` and `mission`) |
| Re-hooks | at a regular interval until the last scene | a new `loop_open`, or `"rehook": true` on a beat that truly resets attention | warn over `loops.rehookWarnSeconds` (default: 60), fail over `loops.rehookFailSeconds` (default: 90) |
| Payoff | last scene | loop id `title` paid off | `loops.required` |
| Tease | last lines | `"tease": true` (or `"handoff": true`) on a beat | `ending.requireTease` (default: true) |

**The hook.** Open on the single most surprising fact or result of the whole video, and say which drawing shows it (the first beat's `visual`: one concrete drawable thing, not a title card). No context, no definition, no greeting, no channel name before it. The banned openers and narrator phrases are in the lint rules (setting `lintRules`; the engine list is `tools/lint-rules.json`). With `hooks` on, pick the hook type from the project's bank (`inkframe hooks` lists the ids; read its pattern and its "do not use when") and never the type of the previous video. Copy hook types, never another creator's words.

**Stakes and promise.** One beat says why this matters to the viewer's own life. One beat promises the journey in one line.

**The five jobs of the story.** A viewer who stays to the end went through five steps. Write each one on purpose; `inkframe check` enforces the parts a machine can see (setting `story` of the `script` module), the `script-advisor` reads the rest.
1. **Stop: a familiar shape with one break in it.** Use a format the audience already knows (a question asked of an expert, a myth checked, a count, a strange scene, a before and after) so the brain accepts it at once, then break the prediction it makes: the result nobody expects, the object doing the wrong job, the number that cannot be right. A shape with no break is boring; a break with no shape is confusing.
2. **Stay: one open question in the first two seconds, answered at the end.** The first beat opens a loop (`loop_open`, the `title` loop is the usual one) and the answer is held for the last scene: answered early, the viewer leaves. In the same seconds orient them: where we are, who this is, what to watch, and why to trust it (a credential, a document, a measurement on screen). Mark that beat `"orient": true`. Lead with the viewer's question, never with the subject's name or a definition. **Plan a second curiosity loop around 45 s**, where viewers first drift away: a beat starting 30 to 60 s in that opens a new question (`loop_open`), renews the old one (`"rehook": true`) or asks one aloud. `inkframe check` warns on a long video without one (settings `story.curiosityAtSeconds`, `story.curiosityWindowSeconds`). Mark the beat; never change a line only to satisfy the check.
3. **Feel: things the viewer can see, about their own life, with someone who wants something.** Every line names something drawable (read the script with your eyes closed: where nothing appears, rewrite). Keep asking why the viewer cares until the answer is about their own day (sleep, money, time, a mistake they make), not about the topic's features. Give the lead character a goal and something at stake (the `mission` loop), so the explanation is a struggle with a result.
4. **Finish: everything shown pays off, every beat earns its place.** A detail placed early is a promise: it comes back and matters later, or it is cut. Beats connect by cause or turn: "but" (something gets in the way) or "so" (therefore), never "and then" (the check fails a beat that starts with it, and warns on "then" or "after that"). A beat that repeats what the last two said is cut (the check warns). The feeling moves in a shape you can name (calm to alarm to relief, puzzle to click), not one level from start to end.
5. **Send: one sentence and one strong feeling.** The whole story fits one sentence a viewer could say to a friend: write it as the top-level `"logline"` (one sentence, at most `story.loglineMaxWords` words) before the beats. Name the one strong `"emotion"` it leaves (surprise or humor travel best; the allowed list is `story.emotions`). People share what makes them look sharp: the logline should be the fact they would want to be the one to tell.

**Tension and tone.** Open loops are questions with a closed obvious door: shut the explanation the viewer already has ("it is not the ink") and leave the real one closed until it is earned. Keep at least one question open at all times, answer small ones on the way (mini payoffs), and let each answer raise the next question. A hook is a concrete fact, a number you can picture or one document, never an adjective about how amazing it is; disbelief holds attention until the mechanism is shown. Speak to one person, as "you", calmly and precisely: no hype, no "the real reason" unless the source says so, no claim stronger than its source.

The five steps follow the public article "A Masterclass On The Psychology Behind Addictive Storytelling" by Tuan Le (https://x.com/tuanle/status/2127094045239566601), rewritten for this engine.

**In a Short the five jobs are five timed parts** (`make-shorts`, section 1): Stop is the cold open (0 to 2 s, mid-conflict), Stay is one setting and one rule (2 to 6 s, clear on mute), Feel is the escalation in threes (6 to 18 s), Finish is the snap (18 to 22 s), Send is the loop ending (22 to 24 s, back to the first second) together with the six-word title. Mark them with `"part"`; `inkframe check` times and scores them.


**The mission.** Give the lead character a goal it chases or a problem it keeps failing to solve, set up in the cold open, advanced by every section and paid off at the end. It must be visual and leave room for gags.

**One thread.** Choose one narrative thread that moves forward by itself: one day, one journey, a countdown, a mystery solved step by step. Every fact hangs on that thread. A fact that does not fit it is cut, however good. No encyclopedia of loosely related facts.

**Sections.** Outline the sections (setting `long.sections`, default: 5 to 7). Each is one scene in `script.json` and one chapter of the description. Each answers one sub-question and ends on a hook into the next. The first section is the strongest of the video: if a later one has a stronger fact, move it up.

**Curiosity loops, always paid off.** Mark the beat that opens a question with `"loop_open": "<id>"` and the beat that answers it with `"loop_payoff": "<id>"` (a string, or a list for several). Short ids. Every question opened in the cold open gets one, and so does every chapter-ending hook. A loop that is never paid off, a payoff with no open, or an id opened twice fails the check. A loop other than `title` and `mission` should not stay open longer than `loops.maxSpanSeconds` (default: 90).

Illustrative, on a neutral subject:
```json
{"text": "So what actually holds the two sides together?", "loop_open": "lock"},
{"text": "Each tooth is hooked under the one above it.", "loop_payoff": "lock"}
```

**Mechanics sections are short.** The "how it works" part is where viewers leave. Mark such scenes `"mechanics": true`. Keep each under `mechanics.maxSceneSeconds` (default: 75), put a new question or a visual gag inside it at least every `mechanics.maxGapSeconds` (default: 30), and never hold the strongest reveal back behind it: bust the myth first and explain the mechanism after, or interleave.

**Gags at a regular interval.** Mark the beat `"gag": true`. The longest stretch without one is `gags.maxGapSeconds` (default: 30, warning from `gags.warnGapSeconds`, default: 25). Dry, visual, self-aware: the narrator stays calm and the drawing does the joke (a deadpan reaction, a figure of speech drawn literally, a label that undercuts the narration, an absurd scale comparison). Never mean, never about real people, never undercutting a fact.

**Staging marks** (when the project's `staging` settings are on, default: `staging.requireSets` true): every scene names its drawn place with `"set"` (a place with depth, never a flat background, and a row of the asset manifest), and every scene after the first says how the story moves there with `"enter"` (`walk`, `door`, `pan`, `zoom`, `travel` or `same`), so the story is continuous from scene to scene. A beat that leaves the set for a diagram on a flat background carries `"insert": "diagram"` (at most `staging.maxDiagramBeatShare` of the beats, default: 0.35). A diagram that builds in steps carries `"build": <steps>` (at least `staging.minBuilds` such beats, default: 5, each with at least `staging.minBuildSteps` steps, default: 3). The `assets` module checks the same sets in the asset manifest.

**Rhythm: say less, and plan where it slows down.** A video that says too much in too little time feels rushed however good the drawings are. Rhythm is written into the script, case by case, not added afterwards (the fields and numbers: the engine's `docs/pacing.md`).
- **One idea per beat.** A beat says one thing and shows one thing. Two facts are two beats. At most `maxNumbersPerBeat` numbers in a beat (qa setting `rhythm`, default: 2); prefer one number the viewer can picture over three they cannot.
- **Fewer facts, more room.** Cut the facts that do not move the thread before cutting the pauses. A section has one turn, not a list. Budget words for the words-per-minute target of the project (qa setting `rhythm.targetWpm`, default: 130 to 165), not for the longest script the runtime allows: the rhythm needs part of the runtime for silence.
- **Plan the slow moments.** Every scene has at least one (qa setting `rhythm.minSlowPerScene`, default: 1). The big reveal of a scene gets `"reveal": true` and usually `"pace": "hold"`: the line lands, the picture holds, the viewer catches up. An emotional or strange moment gets `"pace": "slow"`. The beat before a curiosity loop is paid off gets a breath (`"pace": "breath"`): the payoff needs a beat of silence in front of it. A section change already pauses for the chapter card.
- **Vary the pulse.** Not every beat is equal. A run of quick, light lines (`"pace": "fast"`) makes the next hold land harder. Fast, fast, hold reads as rhythm; every beat at the same speed reads as rushed.
- **Inline marks for a pause inside a beat:** `[breath]`, `[hold]`, `[pause 0.8]` at a sentence end ("Twelve doors open. [breath] Eleven are not."). They are never spoken or captioned and cost no voice credits. Use them sparingly. Prefer splitting the beat, and never put one in the middle of a phrase.
- **Never fix a long script with a faster voice.** Say less before you speak faster: the voice speed stays at the project's setting, and the rhythm check warns over `rhythm.maxVoiceSpeed` (default: 1.0).

**Length.** Estimated runtime at least `long.minSeconds` (default: 420), target up to `long.targetMaxSeconds` (default: 540), warning over `long.warnSeconds` (default: 570); words inside `long.words` (default: 1150 to 1600). Never pad, never repeat, never recap. Under the minimum: add a real section or fact on the same thread, not filler and not a slower voice. Over the warning: cut the weakest beats, never the hook, the hedges or the payoff.

**The ending.** Answer the title question plainly and as strongly as the source allows (the payoff must match the title's promise), one thought to keep, one line teasing another question. No begging for likes.

**Teaser rule (check it before writing the ending).** The ending may name a specific next video only if that video already exists as a folder under the project's videos path with a written `script.json`. List the videos path and look.
- If such a video exists, the tease may name its question. Set `"next_in_series": "<its folder>"` and mark the beat that hands over with `"handoff": true`. The check fails a `next_in_series` without a scripted folder or without a hand-off beat.
- If none exists, write the generic outro: a fresh curiosity question that stands on its own, with no promise that it is coming, plus one line that points to a video that is already published.
- Never promise a specific upcoming topic, title or day that is not yet scripted. Topics change, and a promise boxes the next video in.
Record which case applied in `status.md`.

**Series.** `"series"` names the series this video belongs to (the id the project uses for its playlist). The pinned comment and the end screen use it.

## Part 4: Write `script.json`
Start from the project's `videos/_template/script.json` (created by `inkframe new <slug>`). An illustrative fragment on a neutral subject (not sourced here; `hook_type` must be an id of the project's own bank, `bare-statement` is one of the starter types in `hook-advisor`):
```json
{
  "title": "How Does a Zipper Work, and Why Does It Jam?",
  "topic": "how-does-a-zipper-work",
  "series": "everyday-machines",
  "next_in_series": "",
  "hook_type": "bare-statement",
  "profile": "default",
  "scenes": [
    {"id": "cold", "chapter": "Two rows of teeth", "set": "tailor-shop", "beats": [
      {"text": "A zipper cannot close itself.", "visual": "the lead character pushes two loose rows of teeth together and they spring apart", "loop_open": "title"},
      {"text": "Lose the slider, and you will spend the afternoon finding out why.", "visual": "the slider rolls under a cabinet, the character stares at the open jacket", "gag": true, "stakes": true, "loop_open": "mission"},
      {"text": "By the end you will know what that small piece of metal really does.", "visual": "the slider, huge, on the workbench under a lamp", "promise": true}
    ]},
    {"id": "teeth", "chapter": "What each tooth does", "set": "workbench", "enter": "zoom", "mechanics": true, "beats": [
      {"text": "Each tooth has a bump on top and a hollow underneath.", "visual": "one tooth drawn large, then a second and a third stacking onto it", "insert": "diagram", "build": 3}
    ]}
  ]
}
```
- `id`: a short lowercase word, unique. `chapter`: the title on the chapter card and in the description chapters, at most `long.chapterMaxChars` characters (default: 34), no period.
- The voice fields come from the project's template and config. Do not change the voice or its settings for one video.
- **One beat is one idea: one or two short sentences and one new visual.** At most `long.maxBeatWords` words (default: 25). A long beat, or a beat with two facts, is split in two, so each half gets its own visual.
- The rhythm fields: `"pace"` (`fast`, `breath`, `slow`, `hold`), `"pause"` (seconds after the beat), `"reveal": true`, and the inline marks (Part 3, Rhythm). With the core setting `rhythm.auto` on, the engine also holds after `reveal`, `rehook` and `loop_close` beats and after questions, so mark those honestly.
- `visual`: what is drawn for this beat, in one line. Think in the lead character, props and a few big words. Read the engine's prop list and the project theme so the plan uses what exists.
- `storyboard`: the shot list of the beat, written now, for **every beat**, while the picture is still cheap to change (every field and what the engine does with it: the engine's `docs/storyboard.md`). The `visual` line says what is drawn; the storyboard says how it is filmed:
  - `shot`: `establishing`, `wide`, `medium`, `closeup` (or `close-up`), `insert`. Open a scene wide or establishing, go closer as the idea sharpens, use an insert for the one object that matters. Vary the sizes: three beats in a row at one size read as one long shot.
  - `camera`: `static`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `zoom-detail` (with `on`: a layout zone such as `diagram`, or a subject the shots name). Most beats are `static`. A move needs a reason: write it as `{"move": "push-in", "purpose": "lean in on the reveal"}`. No two pushes in a row without a pull-out between them.
  - `characters`: who is in the shot and how: `expression` (the rig's twelve: `happy`, `curious`, `surprised`, `sleepy`, `asleep`, `worried`, `scared`, `grin`, `neutral`, `dazed`, `smug`, `yawn`), `pose` (an arm pose `down`, `wave`, `point`, `up`, `shrug`, `hips`, `think`, `reach`, `hold`, a leg pose `stand`, `walk`, `run`, `sit`, or one of each as a list), `position` (`left`, `center`, `right`, `offscreen`). A character without `id` is the lead character.
  - `action`: what happens on screen, in one line (the top-level `action` card of the motion module is a different field). `props` and `background`: names from the engine library or the project theme where they exist.
  - `intent`: what the viewer should feel or understand, and `emotion`: `calm`, `pleased`, `delighted`, `curious`, `surprised`, `worried`, `tired`, `smug`. The character's expression should serve it.
  - `transition`: `cut` (the default) or `dissolve` (a slow change of place or time).
  - `fx`: a pixel effect (`campfire`, `fireflies`, `rain`, `snow`, `cartoon-pow`, `hit-spark`, `poof`, `confetti`, `diamond-wipe`, `iris`), as a name or `{"effect", "at", "place", "x", "y", "scale"}` (`x`, `y`: the frame point it lands on, such as a contact). Use it sparingly: one effect per beat at most, and only when it serves the beat's intent; most beats have none.

Illustrative, on the same neutral subject:
```json
{"text": "Each tooth has a bump on top and a hollow underneath.",
 "visual": "one tooth drawn large, then a second and a third stacking onto it",
 "storyboard": {
   "shot": "insert",
   "camera": {"move": "zoom-detail", "on": "diagram", "purpose": "the bump meets the hollow"},
   "characters": [{"expression": "curious", "pose": "point", "position": "left"}],
   "action": "three teeth stack, each bump sliding into the hollow above it",
   "props": ["Magnifier"],
   "background": "paper",
   "intent": "the viewer sees that the teeth hook, they do not stick",
   "emotion": "curious",
   "transition": "cut"
 }}
```

Writing rules:
- Second person, conversational, short words, short sentences. Read it aloud in your head.
- Explain each term the moment it appears, then use it.
- Concrete over abstract: a picture beats a category.
- Write for the ear and for a synthetic voice: spell out numbers and units, avoid abbreviations, symbols and parentheses, avoid tongue twisters. Punctuation sets the pacing, so punctuate for the voice. List hard names for the listen check.
- Every character costs voice credits. Cut flab and split long beats before the voice stage. The clip cache is keyed by line text, so splits and reorders later are free, but every reworded line is paid again.
- Hedge exactly where the fact table says so, not everywhere.
- No em dashes, no filler, no exclamation marks, no hype words, nothing that could be said about any other topic.

## Part 5: Self-check before handing over
With `script` on, run it and fix what it shows (no voice needed, nothing spent):
```
inkframe check <video>
```
Then `inkframe storyboard <video>`: every beat's shot list is well formed (unknown keys and values fail, with the allowed values and a suggestion; unknown props and backgrounds warn) and it prints how many beats carry one: the target is all of them. Then `inkframe rhythm <video> --script`: the rhythm fields, a planned slow moment in every scene, the numbers per beat and the voice speed. It prints words, the runtime estimate, the gag spacing, the mechanics scenes, the loops, long beats and every claim-strength word (check each against the fact table). Its failures are the rules of Part 3. With `topic`, `hooks` or `shorts` on, `inkframe all <video> --to check` also runs their gates on the script.

Retention checklist (by reading, with or without the tool):
- [ ] The first sentence works with no context, lands in the first seconds and names one concrete image. No greeting, no frame.
- [ ] The strongest fact of the video is in the opening, shown, not only said.
- [ ] Several questions opened in the cold open, all paid off later.
- [ ] One thread. Each section ends on a hook into the next.
- [ ] The mission is set up in the cold open, moves in every section and is paid off.
- [ ] A re-hook at a regular interval that is a real new question, a reveal or a turn, not a label.
- [ ] A gag at a regular interval, and humor in every section.
- [ ] Mechanics scenes are short and never delay the strongest reveal.
- [ ] The title question is answered, and not before the last third.
- [ ] Every beat has a storyboard: sizes vary, one idea per shot, each camera move has a purpose, the expression serves the intent.
- [ ] One idea per beat. No beat lists facts. Every scene has a planned slow moment: a held reveal, a slow line or a breath before a payoff.
- [ ] The pulse varies: quick runs and held moments, not every beat at one speed.
- [ ] Every claim maps to the fact table, hedges in place, no beat and no planned label stronger than its source.
- [ ] Teaser rule applied and recorded.
- [ ] The hook, the working title and the thumbnail idea make the same promise.
- [ ] Stop: a familiar shape with one clear break. Stay: a question in the first two seconds, held to the end, an `orient` beat, and a curiosity loop around 45 s. Feel: every line drawable, about the viewer's life, a lead with stakes. Finish: every detail pays off, beats linked by "but" or "so", none without new information. Send: a one-sentence `logline` and one `emotion`.

## Part 6: The advisors (before any voice credits)
Read the `advisors` setting of `script` (default: `hook-advisor`, `script-advisor`, `owner-feedback`). For each one that is installed, in that order, run the skill on the current script. Each ends with a verdict and its stamp:
```
inkframe review <video> stamp <advisor> <pass|fix> --note "one line"
inkframe review <video> status
inkframe review <video> gate
```
- A `fix` verdict means rewrite and run that advisor again. Any edit to the title or a narration line voids every stamp: run the affected advisors again.
- Never stamp for an advisor that did not run, and never edit the review file by hand.
- The owner's own read of the script is recorded by the assistant with `inkframe review <video> stamp owner <approved|changes|pending>`, only when the owner actually answered. It blocks the voice only if the project turned `ownerReadRequired` on (default: false). The agent never asks the owner directly: write "script ready for the owner's read" and any question under "For the owner" in `status.md`, and the assistant carries it.
- With `preview` on, the full voice also waits for the owner's approval of the opening preview (`create-video`, section 4).

When the self-check, the checklist and the advisors pass, set `status.md` to state `voice` and continue with `voiceover`. Real timings may force cuts: cut whole beats or the weakest chapter, never the hedges or the hook.

The readable script, the captions and the chapter list are generated later by `inkframe docs <video>` from the final timings. Do not write them by hand.
