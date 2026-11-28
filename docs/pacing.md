# Pacing and rhythm

How Inkframe gives a video rhythm: where it slows down, where it holds a picture, and how the
checks catch a video that is rushed. The fields and settings are defined in `docs/CONTRACT.md`
(section 5, "Rhythm fields"). Everything here is opt-in: a project that sets nothing times exactly
as before.

## Why this exists

A long video was measured after its owner said it felt rushed, with no rhythm, and never knew when
to slow down. The numbers backed that up:

| Measure | That video | A calm explainer |
|---|---|---|
| Words per minute over the whole narration | 180 | 130 to 165 |
| Articulation rate (pauses under 0.25 s left in) | 211 | under 185 |
| Pause between beats | 0.31 s on every one of 99 beats (spread 0.004 s) | varied: 0.2 s up to 1.5 s |
| Silences of 0.6 s or more | 17 in 8:52, all at chapter cards | 2 or more per minute |
| Longest stretch with no breath | 76 s | under 25 s |
| Numbers said per minute | 10 | under 8 |
| Shots (one per beat) | 106, mean 5.1 s, spread 1.5 s | fewer, more varied |

The engine had one fixed beat gap and nothing else, so every sentence arrived on the same pulse. The
script, a beat gap lowered to 0.15 s and a voice speed of 1.05 made it worse. The changes below give
the script a way to ask for rhythm, give the engine a way to add some on its own, and add a check
that measures it.

## Ideas we took from stickman-video-director

[stickman-video-director](https://github.com/kaomei/stickman-video-director) (MIT, by its
contributors) is an agent skill for directing stickman explainer videos. Nothing from it is copied
here. These are its ideas, restated for this engine:

- **Say less before you speak faster.** "If the voiceover is too long, simplify wording before
  increasing speaking speed." It sets voice speed at 1.00 and does not accept a speed field. Here:
  the rhythm check warns when the voice speed is over `maxVoiceSpeed` (1.0).
- **A words-per-minute budget.** 120 to 150 words per minute, and the plan states the word count and
  the estimated duration up front. Here: `targetWpm` (130 to 165, a little faster to suit a calm
  explainer voice) and a sliding-window ceiling `maxWindowWpm`.
- **Let a result read.** "Fast feel is not constant motion." A reveal is followed by a readable hold,
  and a deadpan beat of about 0.5 to 2 s can be the payoff itself. Keep a quiet beat when the result
  needs to read. Here: `pace: "hold"`, `reveal: true` and the automatic reveal hold.
- **Holds are planned, with a reason.** It records holds as their own data (`holds[]` with a reason
  and the next change, `motivated_hold` shots), not as accidents. Here: `pace`, `pause` and the
  inline marks put the hold in the script, next to the line that earns it.
- **One dominant idea per shot.** "Keep one dominant idea/action and enough negative space." "Show
  facts; do not label every fact." Short on-screen text: 2 to 5 words. Here: `maxLabelsPerShot` (from
  the framing probe) and `maxNumbersPerBeat`.
- **Shot length follows the story, not a grid.** About 2 to 4 s is a starting point, and shots run
  longer for reading, reactions and evidence. It rejects a fixed cut every N seconds. Here: the hold
  after a beat lengthens its shot, so shot length follows the beat's weight. `minShotS` flags flashes.
- **Reserve time for silence.** "Reserve time for physical actions, reaction pauses and music-only
  beats." Duck the music or drop it out just before a reveal, sized to the performance. Here: the
  rhythm budget is in the runtime estimate, and the sound module's `placement: "pause"` cues land in
  the new pauses.
- **Group captions by real speech pauses.** It starts a new caption at a gap over 0.4 s, at 8 words,
  at 3.5 s or at 58 characters. The engine's captions already break on pauses, and the new pauses
  give them cleaner breaks.

**Where we differ.** stickman-video-director never adds pauses inside a narration take; it fits the
picture to the speech as recorded. Inkframe voices one clip per beat, so the pause between beats is
already the engine's choice. Inkframe also lets a script put a mark inside a beat, but only at a word
boundary, where the voice already has a small natural gap, and only when someone asks for it. The
automatic sentence floor (`sentenceGap`) is 0 by default. Prefer splitting a beat over adding marks
in the middle of a sentence.

## The tools

### In the script (per beat, case by case)

```jsonc
{"text": "Twelve doors open. [breath] Eleven are not.", "reveal": true}
{"text": "The milk freezes on the shelf.", "pace": "slow"}
{"text": "Then the plow arrives.", "pause": 1.8}
{"text": "Problem two: the roof.", "pace": "hold"}
```

| Field | Effect |
|---|---|
| `pace: "fast"` | the plain beat gap, even after a reveal (for a deliberate run of quick lines) |
| `pace: "breath"` | adds `breath` (0.6 s) after the beat |
| `pace: "hold"` | adds `hold` (1.4 s) after the beat: the picture holds, the payoff reads |
| `pace: "slow"` | voices the beat at `slowSpeed` (0.92) times the voice's speed, and adds a breath |
| `pause: 1.8` | exactly this much silence after the beat (wins over `pace`, at most `maxPause`) |
| `reveal: true` | marks the beat as a reveal (with `rhythm.auto` it gets the reveal hold) |
| `[breath]`, `[hold]`, `[pause]`, `[pause 0.8]` | silence inside the beat at that word boundary; never spoken, never captioned, never counted |

### In the engine (automatic, with `rhythm.auto`)

Set in the project config under `modules.core.rhythm`, in a profile, or in a script's `rhythm`:

| Setting | Default | What it does with `auto: true` |
|---|---|---|
| `reveal` | 0.9 | the least pause after a beat marked `reveal`, `rehook` or `loop_close` |
| `question` | 0.6 | the least pause after a beat that ends on a question |
| `prePayoff` | 0.5 | the least pause before a `loop_close` beat (the payoff of a curiosity loop) |
| `sentenceGap` | 0.0 | the least gap after each sentence inside a beat (0.3 to 0.4 suits a calm voice) |
| `breath`, `hold`, `pause` | 0.6, 1.4, 0.4 | what `pace` and the marks add |
| `slowSpeed` | 0.92 | the speed factor of `pace: "slow"` |
| `maxPause` | 4.0 | no single pause is longer than this |

The scene gap and the chapter card pause are never shortened. A beat's own `pause` or `pace` on the
last beat of a scene can only lengthen them.

### In QA

`inkframe rhythm <video>` writes `build/qa/rhythm.txt` and `rhythm.json`:

- **Before the voice** (`--script`, gate `qa.rhythm-plan` on `check`): the rhythm fields are valid,
  every scene plans a slow moment, no beat says more than `maxNumbersPerBeat` numbers, and the voice
  speed is at most `maxVoiceSpeed`.
- **After the voice** (gate `qa.rhythm` on `qa`): words per minute overall against `targetWpm` and per
  `windowS` window against `maxWindowWpm`, with the time ranges of every rushed stretch. It also
  checks breaths (silences of `breathS`) and the longest stretch with none (`maxNoBreathS`). A beat
  pause spread under `minGapSpread` means "no rhythm". It counts numbers per minute
  (`maxNumbersPerMin`), shots under `minShotS`, and text labels per shot (`maxLabelsPerShot`, read
  from `build/qa/onscreen.json`, which `inkframe framing` writes).

Every finding is a warning unless the qa setting `rhythm.strict` is true.

## Recommended starting point for a calm explainer channel

```jsonc
"modules": {
  "core": {"rhythm": {"auto": true, "sentenceGap": 0.3}},
  "qa": {"rhythm": {"targetWpm": [135, 160], "maxWindowWpm": 175, "maxNoBreathS": 25, "maxNumbersPerMin": 8}}
}
```

Keep the beat gap at the default 0.22 s and the voice speed at 1.0. A scene whose holds must read as still can turn off the engine's camera drift with `drift: false` on its `SceneDef` (the shots' own `ShotCam` moves still play): a hold then really holds, and the camera moves only when a shot asks for it. Then write for it: fewer words,
one idea per beat, and at least one `hold` or `reveal` in every scene.
