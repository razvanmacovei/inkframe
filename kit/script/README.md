# script

Checks a script before any money is spent, and keeps the advisor verdicts that gate the voice. Two tools: `tools/scriptcheck.py` (structure, runtime estimate, curiosity loops, banned words) and `tools/review.py` (review stamps tied to a hash of the narration).

## Commands

| Command | What it does |
|---|---|
| `inkframe check <video>` | The script self-check of a video or a Short: scenes, beats, words, estimated runtime, hook, loops, re-hook spacing, gag spacing, staging marks, mechanics sections, teaser rule, claim-strength words, banned words in narration and on-screen text. |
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

Top level: `format`, `profile`, `logline`, `emotion`, `voice` (for the speed), `beatGap`, `leadIn`, `endCard`, `sceneGap`, `next_in_series`, `facts` (Shorts). Scene: `id`, `chapter`, `mechanics`, `set`, `enter`. Beat: `text`, `visual`, `loop_open`, `loop_payoff` (an id or a list), `stakes`, `promise`, `orient`, `rehook`, `tease`, `handoff`, `gag`, `insert` (`"diagram"`), `build` (number of steps).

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
| `story` | `{questionWindowSeconds: 2, orientWindowSeconds: 10, failLinks: ["and then"], warnLinks: ["then", "after that", "next,", "also,"], repeatShare: 0.8, repeatMinWords: 4, requireLogline: true, loglineMaxWords: 25, requireEmotion: true, emotions: [...]}` | The story rules (the `script-advisor` skill): a long video opens a question (`loop_open`) inside `questionWindowSeconds` (FAIL); an `"orient": true` beat inside `orientWindowSeconds` (WARN); a beat that starts with a `failLinks` phrase FAILS, with a `warnLinks` phrase WARNS; a beat whose content words were `repeatShare` or more said in the two beats before WARNS (no new information; payoffs and teases are exempt); the top-level `logline` is one sentence of `loglineMaxWords` words at most (FAIL), missing is a WARN; `emotion` must be one of `emotions` (FAIL), missing is a WARN. |
| `ending` | `{requireTease: true}` | A `tease` or `handoff` beat in the last scene. |
| `gags` | `{maxGapSeconds: 30, warnGapSeconds: 25}` | The longest stretch without a drawn gag (`gag: true` on a beat with a visual). |
| `mechanics` | `{maxGapSeconds: 30, maxSceneSeconds: 75}` | Scenes marked `mechanics: true` stay short (warnings). |
| `staging` | `{requireSets: true, flatBackgrounds: [...], maxDiagramBeatShare: 0.35, minBuilds: 5, minBuildSteps: 3}` | Every scene has a `set` (not a flat background) and, after the first, an `enter`; the share of `insert: "diagram"` beats; the number of `build: N` beats. |
| `short` | `{words: [50, 80], seconds: [20, 35], firstLineMaxWords: 15, firstLineTargetWords: 10, noQuestionOpen: true, bannedPhrases: ["full video"], requireFacts: true, requireGag: true}` | Shorts. `seconds` is a warning on the estimate and a FAIL on the real runtime. |
| `claimWords` | strong-certainty words | Each hit is a WARN to check against the fact table. |
| `advisors` | `["hook-advisor", "script-advisor", "owner-feedback"]` | Verdicts a long video needs before the voice. |
| `shortAdvisors` | `["hook-advisor", "owner-feedback"]` | The same for a Short. |

An advisor is a skill. One whose skill belongs to a module that is off (`hook-advisor` of `hooks`, `owner-feedback` of `owner`) is not installed in the project, so it is dropped from the list: the gate does not wait for it and `inkframe modules` prints a note. An advisor no module lists (a project's own reviewer) always counts.
| `ownerReadRequired` | `false` | When true, the owner's own read (`stamp owner approved`) is required too. |
| `reviewFile` | `"script-review.md"` | The marker file in the video folder. Never edited by hand. |

The defaults describe a dense seven to nine minute explainer in full drawn scenes. A channel with another format overrides the bounds, or defines a profile for the videos that differ.

## Data files

`<video>/script.json` (read), `<video>/timeline.json` (read when present, for real timings), `<video>/shots/*.tsx` (on-screen text), `<video>/script-review.md` (written), `<data>/lint-rules.json` (optional).

## Turning it off

`"script": false` under `modules`. No script gate runs and the voice is not gated by advisor stamps.
