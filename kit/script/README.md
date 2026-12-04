# script

Checks a script before any money is spent, and keeps the advisor verdicts that gate the voice. Two tools: `tools/scriptcheck.py` (structure, runtime estimate, curiosity loops, banned words) and `tools/review.py` (review stamps tied to a hash of the narration). The five-part rules of a Short live in the shared library `tools/shortform.py`, read by this check and by the Shorts drafts of the `shorts` module.

## Commands

| Command | What it does |
|---|---|
| `inkframe check <video>` | The script self-check of a video or a Short: scenes, beats, words, estimated runtime, hook, loops, re-hook spacing, gag spacing, staging marks, mechanics sections, teaser rule, claim-strength words, banned words in narration and on-screen text. A Short gets the five-part checks and a one-line score: `words`, `length`, `parts`, `timing`, `escalation`, `lines`, `cold-open`, `loop-back`, `title`, `series`, each PASS, WARN or FAIL. |
| `inkframe check <short> --fix` | A Short only: applies the safe fixes to `script.json` and prints each one, then the full report. It marks the missing `part`s from the timing, sets `leadIn` and `endCard` to 0, cuts a greeting or filler phrase from the start of the first line, replaces a title that fails the title rules with the strongest valid option of `titles`, and adds the series label (`Part N`) to a series title. It never rewrites or shortens a line, moves a beat or adds motion: those stay with the author. |
| `inkframe review <video> status` | Each advisor's verdict and whether it was given on the current script. |
| `inkframe review <video> stamp <advisor> <pass\|fix> [--by who] [--note "one line"]` | Record a verdict for the current script. `stamp owner <approved\|changes\|pending>` records the owner's own read. |
| `inkframe review <video> gate` | Exit 0 if the voice may run. |

## Gates

| Gate | Stage | When | Severity | What it blocks |
|---|---|---|---|---|
| `script.check` | `check` | before | fail | A script that fails the self-check. |
| `script.voice-gate` | `voice` | before | fail | Voice spend until every required advisor passed on the current narration. Any edit to the title or a narration line changes the hash and voids the stamps. A dry run is never blocked. |
| `script.render` | `qa` | after | fail | Banned words, unpaid loops (on the real timings) and a real runtime outside the bounds. It also writes `build/qa/claims.txt`, every strong-certainty word in the narration and on screen, and warns when the list is not empty: each line is checked against the fact table. |

The topic gate and the hook-type check are not here: they belong to the `topic` and `hooks` modules, which register their own gates on `check`.

## Fields this module reads in `script.json`

Top level: `format`, `profile`, `logline`, `emotion`, `voice` (for the speed), `beatGap`, `leadIn`, `endCard`, `sceneGap`, `next_in_series`; for a Short also `facts`, `titles` (the title options), `series` (`{"of": "<video>/<short-slug>", "part": N}`) and `reference` (the winning Short a Part N follows; never voiced). Scene: `id`, `chapter`, `mechanics`, `set`, `enter`. Beat: `text`, `visual`, `loop_open`, `loop_payoff` (an id or a list), `stakes`, `promise`, `orient`, `rehook`, `tease`, `handoff`, `gag`, `insert` (`"diagram"`), `build` (number of steps); in a Short `part` (`cold-open`, `setting`, `escalate`, `snap`, `loop`) and `loop` (true: the last frame returns to frame 0).

## Settings

Under `modules.script` in `inkframe.config.json`, or per profile (`profiles.<name>.script`); a video picks a profile with `"profile"` in its `script.json`. A value of `0`, `false` or an empty list switches that check off.

| Setting | Default | Meaning |
|---|---|---|
| `wordsPerSecond` | `3.1` | Reading rate of the channel voice, for the runtime estimate. Measure it on a finished video. |
| `wpsBySpeed` | `[]` | Measured `[voice speed, words per second]` points; when set and the script names a voice speed, the rate is interpolated. |
| `lintRules` | `"lint-rules.json"` | A project file under the data path that extends or replaces the engine lists (`tools/lint-rules.json`): `hype`, `narrator`, `openers`, `exclamation`. A key replaces the list, `<name>_add` extends it. |
| `long` | `{minSeconds: 420, targetMaxSeconds: 540, warnSeconds: 570, words: [1150, 1600], sections: [5, 7], maxBeatWords: 25, chapterMaxChars: 34, endCardSeconds: 4.5}` | Long-video bounds. FAIL under `minSeconds`, WARN over `warnSeconds`; the rest are warnings. |
| `hook` | `{maxWords: 15, requireVisual: true, windowSeconds: 40, minLoops: 2, targetLoops: 3, stakesWindowSeconds: 30, promiseWindowSeconds: 20}` | The cold open: a short first line with a visual, loops opened inside the window, a `stakes` beat early (FAIL), a `promise` beat early (WARN). |
| `loops` | `{required: ["title", "mission"], maxSpanSeconds: 90, rehookWarnSeconds: 60, rehookFailSeconds: 90}` | Loop ids that must open in the first scene and pay off in the last; the longest stretch without a new loop or a `rehook` beat. |
| `story` | `{questionWindowSeconds: 2, orientWindowSeconds: 10, failLinks: ["and then"], warnLinks: ["then", "after that", "next,", "also,"], repeatShare: 0.8, repeatMinWords: 4, requireLogline: true, loglineMaxWords: 25, requireEmotion: true, emotions: [...], curiosityAtSeconds: 45, curiosityWindowSeconds: 15}` | The story rules (the `script-advisor` skill): a long video opens a question (`loop_open`) inside `questionWindowSeconds` (FAIL); an `"orient": true` beat inside `orientWindowSeconds` (WARN); a beat that starts with a `failLinks` phrase FAILS, with a `warnLinks` phrase WARNS; a beat whose content words were `repeatShare` or more said in the two beats before WARNS (no new information; payoffs and teases are exempt); the top-level `logline` is one sentence of `loglineMaxWords` words at most (FAIL), missing is a WARN; `emotion` must be one of `emotions` (FAIL), missing is a WARN; a long video longer than `curiosityAtSeconds` needs a curiosity loop around that moment, a beat starting within `curiosityWindowSeconds` of it (30 to 60 s by default) with a `loop_open`, `"rehook": true`, a `"hook"` or a narration line that ends with "?" (WARN; Shorts and shorter videos are skipped, 0 switches it off). |
| `ending` | `{requireTease: true}` | A `tease` or `handoff` beat in the last scene. |
| `gags` | `{maxGapSeconds: 30, warnGapSeconds: 25}` | The longest stretch without a drawn gag (`gag: true` on a beat with a visual). |
| `mechanics` | `{maxGapSeconds: 30, maxSceneSeconds: 75}` | Scenes marked `mechanics: true` stay short (warnings). |
| `staging` | `{requireSets: true, flatBackgrounds: [...], maxDiagramBeatShare: 0.35, minBuilds: 5, minBuildSteps: 3}` | Every scene has a `set` (not a flat background) and, after the first, an `enter`; the share of `insert: "diagram"` beats; the number of `build: N` beats. |
| `short` | see below | Shorts. |
| `claimWords` | strong-certainty words | Each hit is a WARN to check against the fact table. |
| `advisors` | `["hook-advisor", "script-advisor", "owner-feedback"]` | Verdicts a long video needs before the voice. |
| `shortAdvisors` | `["hook-advisor", "owner-feedback"]` | The same for a Short. |

An advisor is a skill. One whose skill belongs to a module that is off (`hook-advisor` of `hooks`, `owner-feedback` of `owner`) is not installed in the project, so it is dropped from the list: the gate does not wait for it and `inkframe modules` prints a note. An advisor no module lists (a project's own reviewer) always counts.
| `ownerReadRequired` | `false` | When true, the owner's own read (`stamp owner approved`) is required too. |
| `reviewFile` | `"script-review.md"` | The marker file in the video folder. Never edited by hand. |

### Shorts (`short`)

A Short is written in five parts, the five jobs of a story (`skills/make-shorts`, after an analysis of 500 viral animated Shorts, `NOTICE.md`). Mark each beat with `"part"`; the windows are written for a 24 s Short and scale with its length, except the cold open, which always lands in the first seconds:

| Part | Window at 24 s | Job | What the check reads |
|---|---|---|---|
| `cold-open` | 0 to 2 s | Stop | starts on frame 0 (no lead-in) and is said inside the window; a statement of at most `firstLineMaxWords` words, no greeting (`openers` of the lint rules) and no filler (`fillerPhrases`); a visual that shares a word with the title (`titlePromise`, WARN) |
| `setting` | 2 to 6 s | Stay | one place and one rule, with a visual (works on mute) |
| `escalate` | 6 to 18 s | Feel | the same action `escalateSteps` times (three `escalate` beats, or fewer with `build: N`); these beats are exempt from the "no new information" warning |
| `snap` | 18 to 22 s | Finish | one beat, inside its window |
| `loop` | 22 to 24 s | Send | the last visual returns to frame 0 (`loopBack.visualWords` or `"loop": true`) and the last line echoes the first (`loopBack.echo`); no `bannedPhrases` |

Missing `part` marks are inferred from the timing (WARN; `--fix` writes them). Timing is measured from `timeline.json` when it matches the script (a miss FAILS) and estimated from word counts before the voice (a miss WARNS).

| Setting | Default | Meaning |
|---|---|---|
| `short.words` | `[40, 70]` | Spoken words: over the top FAILS, under the bottom WARNS (many strong Shorts let the drawings talk). |
| `short.seconds` | `[20, 30]` | The target length: outside WARNS. |
| `short.medianSeconds` | `24` | The length the part windows are written for. |
| `short.maxSeconds` | `35` | Over it FAILS ("if it needs a minute, it is two Shorts"). Keep it under the platform's own Shorts cap; the `qa` module's `shortMaxS` checks the render. Measured, under `seconds[0]` FAILS too. |
| `short.firstLineMaxWords`, `short.firstLineTargetWords` | `10`, `7` | The cold open line: over the max FAILS, over the target WARNS. |
| `short.noQuestionOpen` | `true` | The first line is a statement. The title may be a question. |
| `short.bannedPhrases` | `["full video"]` | A spoken call to action breaks the loop (FAIL). |
| `short.fillerPhrases` | `"did you know"`, `"wait for it"`, greetings, `"watch till the end"` | FAIL anywhere in a Short; `--fix` cuts one from the start of the first line. |
| `short.parts` | `{windows: {...}, toleranceSeconds: 1.5, escalateSteps: 3, maxBeats: 7, maxSentencesPerBeat: 1, requireVisuals: true}` | The windows of the table above, how far a part may miss its window, the escalation steps, the beat cap, one sentence per beat (WARN) and a visual on every beat (FAIL). `false` switches the part checks off. |
| `short.titlePromise` | `true` | Frame 0 shows the title's promise (WARN). |
| `short.loopBack` | `{visualWords: [...], echo: true}` | Neither the frame nor the line returns to the start: FAIL; only one of them: WARN. |
| `short.title` | `{targetWords: 6, maxWords: 8, options: 3, patterns: true, requireWhenOption: true}` | The title is the cold open in about six words (hashtags and `Part N` not counted): over `maxWords` FAILS, over the target WARNS; no strong pattern ("When [character] [does the thing]", a number, a question) WARNS; fewer than `options` entries in `titles` FAILS; no option starting with "When" WARNS. |
| `short.requireFacts`, `short.requireGag` | `true`, `true` | A `facts` list and a `"gag": true` beat (WARN). |

A Short with `series` must point at a Short that exists and name its part in the title (`Part 2` or `PT2`), both FAIL.

The defaults describe a dense seven to nine minute explainer in full drawn scenes. A channel with another format overrides the bounds, or defines a profile for the videos that differ.

## Data files

`<video>/script.json` (read), `<video>/timeline.json` (read when present, for real timings), `<video>/shots/*.tsx` (on-screen text), `<video>/script-review.md` (written), `<data>/lint-rules.json` (optional).

## Turning it off

`"script": false` under `modules`. No script gate runs and the voice is not gated by advisor stamps.
