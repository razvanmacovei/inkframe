---
name: voiceover
description: Generate the narration of a video or a Short with the project's configured voice, one clip per beat with word timings, after a credit check and a dry run, then build the sound. Use when asked to generate or regenerate the voiceover, check voice credits, fix a pronunciation or check a runtime, or as the voice stage of create-video.
---

# Voiceover per beat, with timings

Input: `<video>/script.json`. Output in the same folder: `voice/` (the clip cache), `audio/narration.wav` and `timeline.json` (start and length of every scene, beat and word). Then `inkframe sound <video>` adds the music, the effects, the mix and `credits.md`.

## 0. What is on
Run `inkframe modules` (or read `modules` in `inkframe.config.json`) first. The voice and sound stages are core and always on. What changes with the modules:
- `script` on: `inkframe voice <video>` is refused until the advisors named in the `script` settings passed on the current narration (section 3). `script` off: no stamps, no voice gate, and no `inkframe check`; size the script with a dry run instead.
- `preview` on: the full voice is also refused until the owner approved the opening preview. `preview` off: no such stop.
- `shorts` on: a Short is voiced with the same command on its own folder, and reuses the long video's clips for free.

Read the project's `CLAUDE.md` for what it says about the voice, and the `voice` block of `inkframe.config.json` for the default provider, the voice and its settings.

## 1. The channel voice
- The voice, the provider and the settings are the project's, read from the `voice` block of the config (per profile if the project uses profiles) and from the voice fields the project's `videos/_template/script.json` carries. Do not change the voice or its settings for one video. A change of voice is the owner's decision and goes into the config first.
- Providers are swappable by configuration. A run on anything but the project's default voice (`--provider <name>`) is announced with a banner, is written into `timeline.json` as not the channel voice, and makes QA warn. It must be written in `status.md`. Never use it to save credits silently.
- **Fallback.** If the config names a fallback provider under `voice`, a provider that cannot run or a request that fails for good switches the whole video to the fallback, never a mix of two voices, and the fallback clips are kept apart so paid clips are not lost. Whether a fallback is acceptable is the project's rule (its `CLAUDE.md`). If the project wants one narrator only, run with `--no-fallback`: a failure then stops the run. In that case write `BLOCKED: voice <reason>` as the first line of `status.md` and stop. A fallback that did happen is flagged under the compromises in `status.md` and in the handoff. Never render a final video on a fallback voice without saying so.

## 2. The key and the credits
- The provider key lives outside the repository (an environment variable or a key file in the provider's config folder). The CLI loads it for the voice commands. Never print, echo, log or commit a key or a key file, and do not run commands that print the environment. `inkframe doctor` reports whether the key is present, never the key.
- **Check the credits first.** Check the remaining credits with the provider configured under `voice` in the config (`inkframe credits`). Every estimate uses the character count of the lines to synthesize as the upper bound.
- If the script will not fit, or the credits would fall under the provider's low-water mark, write it in `status.md` under "For the owner" before generating, for the assistant to carry. Never buy or switch plans: that is the owner's decision.
- When the project's rule is "no fallback", verify the key with one tiny live call before a long video (one short line in a test folder under the videos path, voiced with `--no-fallback`), because a ledger cannot tell whether the key still works.

## 3. The gates before any money is spent
```
inkframe review <video> status      # with script on: each advisor, and whether its verdict is on the CURRENT script
inkframe review <video> gate        # exit 0 when the voice may run
inkframe owner approvals <video>    # with preview on: the preview stamp must be there
```
- The stamps carry a hash of the title and every narration line. Any edit voids them: run the affected advisors again. Never edit the review file by hand and never stamp for an advisor that did not run.
- `--dry-run` is always allowed: it reports the gates without blocking and spends nothing.
- Which advisors a long video and a Short need is read from the `script` settings `advisors` and `shortAdvisors`.

## 4. Dry run, then run
```
inkframe voice <video> --dry-run    # beats in place, restored from the cache, to synthesize, and the character count
inkframe voice <video>
```
What the voice command does:
1. Finds the beats that need audio. **The cache is content-addressed:** each clip is stored under a hash of provider, voice, settings and line text, not under its position. A line voiced before with the same voice and settings is restored for free, so splitting, merging, reordering or moving beats never pays twice. Only new or reworded lines cost credits.
2. Checks the credits against the characters to synthesize before any request, and stops if they do not fit.
3. Synthesizes one clip per beat with word timings, the neighbouring beats sent as context so the intonation flows across clips.
4. Trims each clip to its words and concatenates them with the lead-in, the gap between beats and the pause before each chapter that makes room for the chapter card (core settings `leadIn`, `beatGap`, `sceneGap`, `endCard`; a Short has no lead-in and no end card).
5. Writes `audio/narration.wav` and `timeline.json`, including which provider and voice were used and whether it was a fallback.

Options: `--only <scene>` re-synthesizes one scene and `--force` everything. Both ignore the cache and cost credits, so use them only for a pronunciation fix.

## 5. Check the result
The command prints the voice used and the length of every scene. Then read `timeline.json`:
```
python3 - "<video>/timeline.json" <<'PY'
import json, sys
t = json.load(open(sys.argv[1]))
print("total", f"{int(t['total'] // 60)}:{t['total'] % 60:04.1f}")
beats = []
for s in t["scenes"]:
    print(f"  {s['id']:<12} {s['end'] - s['start']:6.1f}s")
    for i, b in enumerate(s["beats"]):
        beats.append((b["dur"], s["id"], i, b["text"]))
        said = [w["w"] for w in b["words"]]
        if abs(len(said) - len(b["text"].split())) > 2:
            print(f"WORDS {s['id']}[{i}] heard {len(said)} of {len(b['text'].split())}: {' '.join(said)}")
print("longest beats:")
for dur, sid, i, text in sorted(beats, reverse=True)[:5]:
    print(f"  {dur:5.1f}s  {sid}[{i}]  {text}")
PY
```
Gates on the real timings:
- **Total runtime** inside the bounds of the format. For a long video they are the `script` settings `long.minSeconds` (default: 420) and `long.warnSeconds` (default: 570), checked again on the render by QA (`kit/qa/module.json`: `longMinS`, `longWarnS`). For a Short: `short.seconds` (default: 20 to 35). Too long: cut beats in `script.json`, weakest section first, never the hook, the hedges or the payoff, and run again. Too short: the topic needs another real section or fact on the same thread, not padding and not a slower voice. A changed beat costs credits only for itself.
- **Rhythm.** `inkframe rhythm <video>` (gate `qa.rhythm`) reads the real timings: words per minute overall and per 30 s window, breaths and the longest stretch without one, the spread of the beat pauses, numbers per minute, shots that flash by. A rushed stretch is fixed in the script (cut a fact, split a beat, add a `hold` or a `breath` on the reveal), never with a faster voice. Rhythm fields and marks re-time the narration without new credits: only a beat whose words or `"pace": "slow"` changed is voiced again.
- **No overlong beat.** QA fails a beat over its `maxBeatS` (default: 9). Well before that, split any beat that runs long into two beats, so each gets its own visual.
- **Word count mismatches** show where the voice read something oddly (numbers, symbols, abbreviations). Read those beats.
- The timeline says the channel voice was used and no fallback happened, or the fallback is flagged as section 1 says.

## 6. Pronunciation with a synthetic voice
Nobody hears the audio before the owner does, so be defensive:
- **Spell out numbers and units** ("twelve thousand", "ten percent", "two in the morning"). Digits, symbols and abbreviations can be read in odd ways. Spell an acronym out the first time.
- **Punctuation does the pacing.** A comma is a short pause, a period a longer one, a question mark lifts. Use them to pace the hook and to land a gag (a period before the punchline). Avoid ellipses and dashes: they make the read unpredictable.
- No ALL CAPS words in the narration (read as letters or shouted). Capitals belong on screen only.
- Each beat is synthesized separately with its neighbours as context. A very short beat (two or three words) can sound clipped: merge it with the next sentence if it does.
- For a name the voice may mangle, respell it in `script.json` only if needed (the captions show the text as written), or re-synthesize that scene alone and check the word timings. Each retry costs credits.
- List every risky word with its timestamp under "Listen check" in `status.md` (the time comes from `timeline.json`). The agent cannot hear: say so in the report.

## 7. Sound: music, effects, the mix
```
inkframe sound <video>
```
It writes `audio/music.wav`, `audio/sfx.wav`, `audio/mix.wav` (narration, beds, effects and music, the music ducked under the voice, at the loudness the sound contract sets), `sound-manifest.json` and `credits.md`. Everything about it is documented in `sound/README.md`: the library and its licenses, the synth, the roles, the mixer.
- A scene may carry `sound: {bed, music}` in `script.json`; a beat may carry `sound: [{cue, at, db}]` or `"cut"` (a motivated silence). A cue names a library asset, a library role or a synth kind. Place effects in the voice pauses, timed to the word they belong to: a soft whoosh on a big entrance, a tick on a reveal, a thud only in a pause. A few per Short, sparse in a long video (the hook, a reveal, the gags).
- Whether music and effects come from the library or the synth is the `sound` block of the config (per project, per profile or per video).
- Audio assets come only through the engine's sound library, with their license recorded. Never download a sound or a track by hand.
- `credits.md` lists every used asset whose license requires attribution. With `publish` on, the upload kit's description must contain that block, or the publish gate fails.
- Run `inkframe sound <video>` again after every voice run, because the timings moved.

## 8. After changes to the script
Run the dry run and then the voice again. Unchanged lines come from the cache wherever they moved, so it takes seconds and costs only the new or reworded lines. With `script` on the advisors must pass again first. The timeline shifts for everything after the change: shots stay attached to their beats, but run the sound again, render again and regenerate the docs.

## 9. Files and disk
- Keep `voice/` (the clips and the cache are small). It makes the narration reproducible offline and protects the credits already spent. Never delete it to "start fresh".
- `audio/` and `build/` are regenerable and never committed. `inkframe clean <video>` removes them and keeps the voice cache; run it only after the assistant confirmed the upload.

Next: record in `status.md` the provider and voice used, the credits spent and left, and the runtime; set the state to `shots` and continue with `motion-graphics` (if `assets` is on) and `animate-shots`.
