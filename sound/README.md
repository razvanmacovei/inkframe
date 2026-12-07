# Sound

Everything a video sounds like besides the voice: a licensed sound library that is fetched and never committed, synthesized music and effects, a per-scene sound script, a mixer, and the credit block.

```
inkframe sound <video>            build audio/music.wav, sfx.wav, mix.wav, sound-manifest.json, credits.md
inkframe sound <video> --dry-run  validate and print the plan, write nothing
inkframe sounds fetch             download the library into the cache (sfx, transitions, stingers)
inkframe sounds search door creak
inkframe sounds recommend --intent reveal
```

| File | What it is |
|---|---|
| `library.lock.json` | every library asset: pinned commit, path, bytes, sha256, license. Built by `tools/build_lock.py` |
| `profiles.json` | Inkframe beat intents mapped to library selectors and synth stand-ins |
| `library.py` | fetch, verify, search, show, recommend, intents, status |
| `soundscript.py` | the sound script schema, its validation, cue placement |
| `mix.py` | the mixer (`inkframe sound`) |
| `credits.py` | the credit block |
| `gate.py` | the two gates: `sound.script` (before the mixer) and `sound.mix` (qa) |
| `dsp.py` | envelopes, ducking, limiter, loudness measurement, decoding through ffmpeg |
| `synth/music.py`, `synth/sfx.py`, `synth/beds.py` | the synthesizers (pure numpy) |

Needs: numpy, requests (fetch only) and the `ffmpeg` binary.

## Library or synth

Music and sfx each come from one of two places, chosen separately:

- `library`: recorded files from the sound library. Better sounding, some need credit.
- `synth`: generated in code here. No license, no credit, no claim, no network.

The first of these that says something wins: `--music` / `--sfx` on the command line, `"sound": {"music": ..., "sfx": ...}` in `script.json`, the video's profile (`profiles.<name>.sound`), the project config (`sound`), then `library`. A value is `"library"`, `"synth"` or `false` (off). `--no-music` and `--no-sfx` switch one off for a run. `sfx` covers cues and beds.

Swapping the music never touches anything else: `inkframe sound <video> --music synth` gives the same cues at the same times with the same files, and `audio/sfx.wav` stays byte for byte the same. Then `inkframe mux <video>` puts the new mix on the picture without rendering a frame.

## Writing a sound script

The sound script is the `sound` fields of `script.json`. All of them are optional.

```jsonc
{
  "sound": {"music": "library", "sfx": "library", "mood": "calm",          // per video
            "cues": [{"cue": "ding", "t": 12.4}]},                       // a cue at an absolute time
  "scenes": [{
    "id": "kitchen",
    "sound": {"music": "curious", "bed": "appliance"},                    // per scene
    "beats": [{"text": "...", "sound": [{"cue": "reveal", "at": "word:3"}]}]   // per beat
  }]
}
```

**Scene.** `music` is a mood (see Music), a library music id, `"synth:<mood>"` or `false`. `bed` is a bed intent, a library id, `"synth:<kind>"` or `false`. Both also take an object to change the level: `{"music": "warm", "db": -3}`, `{"bed": "rain", "db": -4, "tags": ["loop"]}`. A scene that sets no music keeps the music of the scene before it; where the music changes, the two crossfade. A bed belongs to its scene and does not carry over.

**Beat.** `sound` is one of:

- a list of cues: `["reveal", {"cue": "door", "at": "after"}]`
- `"cut"`: a motivated silence. Music and beds fade to nothing as the beat's first word starts and return after its last word. The voice and the cues stay.
- both: `{"cut": {"name": "the bad news", "out": 0.25, "in": 0.8}, "cues": ["thump"]}`

**A cue** is a name, or an object:

| Key | Values | Meaning |
|---|---|---|
| `cue` | a name | `asset:<library id>`, `intent:<intent>` or `synth:<kind>`. A bare name is tried as a library id, then an intent, then a synth kind |
| `at` | `"before"` (default), `"after"`, `"word:N"`, seconds | where the cue's transient lands. `before`: on the beat's first word, or just before it for a pause-only cue. `after`: just after the last word. `word:N`: on the start of word N (0-based). A number: that many seconds after the first word |
| `db` | a number | the level: the cue's loudest 50 ms relative to the level of the voice while it speaks. 0 would be as loud as the voice. Default: the intent's or the synth kind's own level |
| `priority` | `"low"`, `"normal"`, `"high"` | who stays when two cues land within 0.15 s of each other. A `high` pause-only cue with no free pause is kept on the voice instead of being dropped |
| `synth` | a synth kind | the stand-in when the project runs sfx as synth (overrides the intent's own) |
| `tags` | words | narrows an intent: `{"cue": "animal", "tags": ["cat"]}` |

What the mixer does with a cue:

1. **Resolves it.** An intent is scored against the library (`inkframe sounds recommend --intent <name>` shows the candidates). The pick is written to `sound-manifest.json` under `choices` and reused on every later run, so the mix does not change under you. `--repick` forgets the choices. If the library has nothing for an intent the cue is skipped with a warning and listed under `gaps`. Nothing else is played in its place.
2. **Varies takes.** When the same intent repeats, each use takes the next best file (or the next synth take), wrapping after 4. One library file playing more than 3 times is a warning.
3. **Places it.** The first transient of the sound (or its loudest point, for a whoosh) lands on the trigger time. A pause-only sound that would sit on the voice moves to the nearest voice-free gap within 1.2 s, or is dropped with a warning. Pauses come from the word timings in `timeline.json`.

### A worked example: one scene, four beats

The scene: a detective walks into a quiet kitchen, opens the fridge, finds the cake gone, and looks at the dog.

```json
{
  "id": "kitchen",
  "chapter": "The missing cake",
  "sound": {"music": "curious", "bed": "appliance"},
  "beats": [
    {"text": "At midnight, someone walked into the kitchen.",
     "sound": [{"cue": "walk", "at": "word:3"}, {"cue": "walk", "at": "word:5"}]},
    {"text": "The fridge door opened with a long creak.",
     "sound": [{"cue": "door", "at": "after", "tags": ["creak"]}]},
    {"text": "And the cake was gone.",
     "sound": {"cut": {"name": "the empty plate"}, "cues": [{"cue": "thump", "at": "after", "priority": "high"}]}},
    {"text": "Only one suspect was still awake.",
     "sound": [{"cue": "gag", "at": "after"}, {"cue": "animal", "at": "after", "tags": ["dog"], "priority": "low"}]}
  ]
}
```

What happens:

- **Scene.** `curious` picks a library track with that mood (or the synth mood with `--music synth`); `appliance` loops a fridge hum under the scene. Both sit about 20 dB under the voice and rise 6 dB in pauses.
- **Beat 1.** Two footsteps, on the fourth and sixth words. `walk` is an overlap cue, so they sit on the voice at a low level. The second one takes a different footstep file than the first.
- **Beat 2.** `door` with the tag `creak` narrows the door sounds to a creak. It is pause-only, so it lands in the gap after "creak".
- **Beat 3.** The cut: music and hum drop to silence under "And the cake was gone", then come back over 0.8 s. `thump` is a synth kind (bare name, no library id or intent called that), marked `high` so it is kept even if the pause is short.
- **Beat 4.** Two cues ask for the same moment. `gag` is `normal`, the dog is `low`: the dog is dropped with a warning. Give them different `at` values to keep both.

Check it before spending anything: `inkframe sound <video> --dry-run` prints every cue with its time, file and level, and every warning.

## Intents

An intent says what the moment is; the library and the synth each have their own answer. `inkframe sounds intents` lists them, `inkframe sounds recommend --intent <name> [--mood m] [--tags t]` shows the scored candidates. Selectors live in `profiles.json`. Recommendations are candidates chosen from metadata: nobody listened for you, so audition what the mix picked.

### Cue intents (on a beat)

Level is the default `db`. Placement: `overlap` may sit on the voice; `pause` must start in a voice-free gap (the mixer checks its first `pauseNeed` seconds, and warns when a long sound runs more than `tailWarn` seconds over the next words).

| Intent | Use it for | Level | Placement | Synth stand-in |
|---|---|---|---|---|
| `opening` | A short musical phrase that opens the video or a chapter. | -11 | pause | `sting` |
| `reveal` | A fact or drawing appears: one soft confirming sound. | -12 | overlap | `pop` |
| `reaction` | A character reacts and the picture already reads: one comic accent. | -10 | pause | `boing` |
| `handoff` | A prop changes hands or is put down: the contact sound of the real material. | -14 | overlap | `tap` |
| `walk` | One footstep on the footfall. Never a continuous carpet of steps. | -16 | overlap | `step` |
| `transition` | A motivated move between two pictures: a short swish. | -20 | overlap | `whoosh` |
| `interface` | A panel or window opens, closes or switches. | -18 | overlap | `slide` |
| `diagram` | A real change of state in a diagram: select, tick, switch. | -18 | overlap | `tick` |
| `erase` | Something is wiped off the page. | -18 | overlap | `scribble` |
| `error` | A wrong answer or a refusal. | -12 | pause | `buzz` |
| `action` | A physical hit or landing. Contact first, decoration never. | -12 | pause | `thump` |
| `gag` | The joke lands: one comic punctuation. | -10 | pause | `boing` |
| `comic-cut` | A hard comic stop: record scratch or rimshot. These files require credit. | -10 | pause | none |
| `payoff` | The answer arrives: a short musical phrase. | -9 | pause | `ding` |
| `ending` | A closing phrase. Silence is also allowed. | -11 | pause | `sting` |
| `pixel` | A retro game accent: power up, zap, tone. | -14 | overlap | `blip` |
| `paper` | Paper, a letter, a book: handed over, put down, a page turned. | -16 | overlap | `paper` |
| `door` | A door, a lock, a key. | -12 | pause | `thud` |
| `water` | A splash or a drop. | -14 | overlap | `drop` |
| `phone` | A phone handled or buzzing. | -14 | pause | `buzz` |
| `money` | Coins or notes. | -14 | overlap | `coin` |
| `drinking` | A glass, a sip. | -14 | overlap | none |
| `kitchen` | Kitchen objects in use. | -14 | overlap | none |
| `cloth` | Cloth or leather moving. | -18 | overlap | none |
| `animal` | A dog or a cat. Add tags (dog, cat) to choose. | -10 | pause | none |
| `horse` | Hoof Foley for one footfall or a short trot. Several of these files require credit. | -14 | overlap | none |
| `applause` | A crowd applauds. One long recording; the mixer plays its first seconds. | -14 | pause | none |
| `laugh` | Recorded laughter. Only when someone in the picture laughs. | -14 | pause | none |

### Bed intents (a scene's `bed`)

| Intent | What it is | In the library | Synth stand-in |
|---|---|---|---|
| `ambience` | A neutral outdoor or general bed. Prefer a specific bed below when the place is known. | yes | `synth:room` |
| `rain` | Rain. | yes | `synth:rain` |
| `storm` | Rain with thunder. | yes | `synth:rain` |
| `forest` | Birds and open nature. | yes | none |
| `stream` | Running water. | yes | none |
| `street` | Traffic. | yes | none |
| `fire` | A crackling fire. | yes | none |
| `machine` | A machine or a building site. | yes | `synth:hum` |
| `appliance` | An indoor appliance hum (a fridge drone, not a neutral room). | yes | `synth:hum` |
| `crowd` | A shouting crowd. | yes | none |
| `wind` | Wind. | no (gap) | `synth:wind` |
| `room` | A quiet neutral room. | no (gap) | `synth:room` |

A gap means the library has no such recording. With sfx from the library, asking for it gives a warning and no bed. Name the synth bed directly (`"bed": "synth:room"`) to have one in either mode.

### Music (a scene's `music`)

| Mood | What it is | Synth mood |
|---|---|---|
| `calm` | Calm, unhurried explanation. | `calm` |
| `curious` | A question is open; light forward motion. | `curious` |
| `tense` | Suspense, only when the story needs it. | `tense` |
| `warm` | Warm, relaxed, friendly. | `warm` |
| `playful` | Comic and bouncy. | `playful` |
| `epic` | Big and driving. | `tense` |
| `sad` | Somber. | `calm` |
| `retro` | Chiptune. | `playful` |

With music from the library, a mood picks one track among the best scored candidates. The video's title decides which, so two videos of a channel do not always share a track; the same video always gets the same one. Name a library id (`"music": "bgm-easy-lemon"`) to choose yourself.

Aliases: `tension` = `tense`, `prop-handoff` = `handoff`, `paper-handoff` = `paper`, `footsteps` = `walk`, `indoor-appliance` = `appliance`, `birds` = `forest`, `traffic` = `street`, `thunder` = `storm`, `coin` = `money`, `splash` = `water`, `ui` = `diagram`.

## Synth kinds

### Effects (`synth/sfx.py`)

31 kinds. `python sound/synth/sfx.py list` prints this table; `python sound/synth/sfx.py <kind> out.wav` writes one to listen to.

| Kind | What it is | Level | Placement | Aligned on |
|---|---|---|---|---|
| `sting` | two soft music-box notes: a signature mark | -11 | pause | onset |
| `whoosh` | a soft pass of air, about half a second | -20 | overlap | peak |
| `whoosh-up` | a whoosh that opens upward and stops | -20 | overlap | peak |
| `swish` | a short quick whoosh | -20 | overlap | peak |
| `pop` | a cork pop for something appearing | -11 | overlap | onset |
| `tick` | one small tick | -20 | overlap | onset |
| `blip` | a short pure tone | -12 | overlap | onset |
| `thud` | a heavy hit with a knock | -13 | pause | onset |
| `ding` | a bell for the answer | -6 | pause | onset |
| `click` | a switch or mouse click | -20 | overlap | onset |
| `tap` | a prop put down, a fingertip on wood | -14 | overlap | onset |
| `slide` | something slides across the page | -18 | overlap | peak |
| `rise` | a short rising tone | -14 | overlap | peak |
| `fall` | a short falling tone | -14 | overlap | onset |
| `boing` | a spring wobble for a comic beat | -10 | pause | onset |
| `sparkle` | small high bells for a bright idea | -12 | pause | onset |
| `paper` | a sheet handled or a page turned | -17 | overlap | peak |
| `scribble` | a pencil drawing or erasing | -20 | overlap | onset |
| `thump` | a soft round landing | -10 | pause | onset |
| `snap` | a finger snap | -18 | overlap | onset |
| `buzz` | a phone buzz or a wrong answer | -12 | pause | onset |
| `step` | one footstep | -16 | overlap | onset |
| `drop` | a water drop | -12 | overlap | onset |
| `coin` | a coin ping | -13 | overlap | onset |
| `marker` | one felt-tip or highlighter stroke | -20 | overlap | peak |
| `keystroke` | one key of a keyboard, for typing | -20 | overlap | onset |
| `riser` | a climbing build into a reveal | -16 | overlap | peak |
| `sub-drop` | a deep boom for a big number or a launch | -10 | pause | onset |
| `radar-ping` | a sonar ping for a scan or a found item | -14 | overlap | onset |
| `glitch` | a short digital stutter | -18 | overlap | onset |
| `shutter` | a camera shutter for a snapshot | -16 | overlap | onset |

The last seven are adapted from the cue set of explainer-video (MIT, see NOTICE.md); its other cues already had a kind here (`paper_flip` is `paper`, `chime` is `ding`, `data_tick` is `tick`, `stamp` is `thud`, and `whoosh`, `pop`, `click` share the name).

Two more cue kinds come from the music synth: `stinger` (three rising music-box notes) and `stinger-payoff` (four, the last one held). They play in the chord of the scene's mood, at -11, pause-only.

### Music (`synth/music.py`)

| Mood | Texture |
|---|---|
| `calm` | slow pad, sparse music-box notes |
| `curious` | light pad and a plucked figure that keeps asking, 100 bpm |
| `tense` | low drone, slow double pulse, a few glassy notes |
| `warm` | fuller pad, gentle bass, soft plucked quarters, 75 bpm |
| `playful` | bass on one and three, off-beat stabs, a marimba line, 120 bpm |

Each mood has its own chords, tempo and texture. `python sound/synth/music.py 60 out.wav --mood warm` writes a minute of one.

### Beds (`synth/beds.py`)

| Kind | What it is |
|---|---|
| `synth:wind` | outdoor wind with slow gusts |
| `synth:rain` | steady rain with close drops |
| `synth:room` | a quiet neutral room tone |
| `synth:hum` | an appliance or machine hum |

Everything synthesized is deterministic: the same script and title give the same samples on every run.

## The mix

`inkframe sound <video>` reads `audio/narration.wav`, `timeline.json` and `script.json` and writes:

| File | Content |
|---|---|
| `audio/music.wav` | music and beds, already ducked under the voice and silenced in cuts |
| `audio/sfx.wav` | the cues |
| `audio/mix.wav` | narration + music + beds + cues at -14 LUFS integrated, true peak under -1.5 dBTP. **This is the final audio** |
| `sound-manifest.json` | modes, every music segment, bed and cue (source, file or kind, time, level, gain, license), cuts, dropped cues, gaps, the used library assets, recorded choices, measured loudness, the credit text, warnings |
| `credits.md` | the credit block (see Licenses) |
| `timeline.json` `sfx` | the placed cues `[{kind, t, db}]`, for the picture to sync to |
| `timeline.json` `mix` | `true`: the composition plays `audio/mix.wav` alone (Studio, stills); the final render is a silent picture muxed with `mix.wav` either way |

All wavs are 48 kHz stereo 16 bit, as long as the timeline's `total`.

- **Ducking** follows the voice's own envelope, not the word list: music and beds sit `musicUnderDb` / `bedUnderDb` under the level of the voice while it speaks and rise by `duckDb` in real pauses, with a hold so short gaps between words do not pump.
- **Loudness** is measured with ffmpeg's EBU R128 meter (`ebur128`) on the written file; a static gain and a look-ahead limiter bring it to the target, and the result is measured again.
- **Mono**: the mixer measures what the mix loses when both channels are summed and warns above `monoLossMaxDb`.

The picture side: the render stays silent and the mux lays `audio/mix.wav` on it as it is, with no second normalization. A preview plays `mix.wav` as one plain audio track. Nothing else should play `narration.wav`, `music.wav` or `sfx.wav` once `mix.wav` exists.

Gates: `sound.script` runs before the mixer and fails on any schema error, with its place in `script.json`. `sound.mix` runs in qa and fails when `mix.wav` is off the loudness target by more than `lufsGateTolerance`, when its true peak is above `truePeakMax`, when the mono fold-down loses too much, when the narration changed after the mix, or when `credits.md` does not match the manifest.

## Settings

Module `sound` (`kit/sound/module.json`). Override in `inkframe.config.json` under `modules.sound`, or per profile under `profiles.<name>.sound`.

| Setting | Default | Meaning |
|---|---|---|
| `lufs` | -14.0 | integrated loudness target of mix.wav, LUFS |
| `lufsTolerance` | 0.3 | how close the mixer must land before it stops correcting |
| `lufsGateTolerance` | 1.0 | how far from the target the qa gate still passes |
| `truePeakDb` | -1.5 | true peak ceiling the mixer aims under (headroom for the AAC encode) |
| `truePeakMax` | -1.0 | true peak the qa gate fails above |
| `monoLossMaxDb` | 3.0 | largest level loss allowed when the mix is summed to mono |
| `musicUnderDb` | 20.0 | music level under the voice while it speaks, dB |
| `bedUnderDb` | 20.0 | bed level under the voice while it speaks, dB |
| `duckDb` | 6.0 | how far music and beds rise in a pause (the ducking depth) |
| `duckAttack` | 0.06 | seconds for the duck to close when the voice starts |
| `duckRelease` | 0.45 | seconds (time constant) for the duck to open in a pause |
| `duckHold` | 0.15 | seconds the duck stays closed after a word, so short gaps do not pump |
| `moodXfade` | 2.5 | seconds of crossfade where the music changes |
| `musicFadeIn` | 2.0 | music fade in at the start, seconds |
| `musicFadeOut` | 3.0 | music fade out at the end, seconds |
| `bedFade` | 1.0 | fade at both ends of a scene's bed, seconds |
| `cutFadeOut` | 0.25 | default fade into a cut, seconds |
| `cutFadeIn` | 0.8 | default return after a cut, seconds |
| `cueDbMin` | -36.0 | lowest cue level allowed (lower is clamped with a warning) |
| `cueDbMax` | 0.0 | highest cue level allowed |
| `beforeLead` | 0.12 | how long before the first word a pause-only "before" cue lands, seconds |
| `pauseNeed` | 0.25 | voice-free time a pause-only cue needs, seconds |
| `pauseMoveMax` | 1.2 | how far a pause-only cue may move to find a gap, seconds |
| `minCueGap` | 0.15 | two cues closer than this collide, seconds |
| `tailWarn` | 0.75 | warn when a pause-only cue runs longer than this over the next words, seconds |
| `varyTakes` | 4 | how many different files (or synth takes) a repeated intent rotates through |
| `maxRepeats` | 3 | warn when one library file plays more often than this |
| `defaultMood` | "calm" | music of the first scene when the script names none |
| `timelineCues` | true | write the placed cues to timeline.json as "sfx" |
| `minFreeGb` | 3.0 | the mixer does not fetch when less than this stays free on the disk |

## The library

890 files, 260 MB, from `github.com/kaomei/stickman-video-director` at commit `10287822ba47579321068da1b93801face9160dd` (folder `skills/directing-stickman-videos/assets/b-audio-library`): 730 effects (38 of them ambience beds), 44 transitions, 85 stingers, 31 music tracks.

```
inkframe sounds fetch                       sfx, transitions and stingers (about 95 MB)
inkframe sounds fetch --kind music          all music (about 165 MB)
inkframe sounds fetch --ids bgm-morning     named assets
inkframe sounds fetch --all                 everything
inkframe sounds verify                      check every cached file against the lock
inkframe sounds verify --all                also fail on files that are not cached
inkframe sounds status                      what is cached (size-checked only), where, free disk
inkframe sounds search <words> [--kind k]   every word must match (tags, category, title, role, id)
inkframe sounds show <id>                   one asset: license, attribution, cache path, source URL
inkframe sounds recommend --intent <name> [--mood m ...] [--tags t ...] [-n 5]
inkframe sounds intents                     every intent with its synth stand-in
```

- **Nothing is committed.** The repo holds the lock only. Audio lives in `~/.cache/inkframe/sounds/` (set `INKFRAME_SOUND_CACHE` to move it; a path inside the engine repo is refused).
- **Fetching fails closed.** Each file is downloaded from the pinned commit with a plain GET (no credentials, no cookies, a fixed User-Agent), written to a private temp file (`.<name>.<random>.part`) next to its final place, checked against the lock's byte size and sha256, and only then moved into place. A download whose Content-Length is larger than the lock's byte size is refused before reading, and one that sends more bytes than that is cut off. A mismatch or any error deletes the temp file and the command exits 1. Run it again to resume: verified files are skipped.
- **The cache is private.** Cache folders are created with mode 0700. A cache folder (the root or one below it) that is a symlink or is owned by another user is refused.
- **The lock pins one source.** Loading the lock checks that `source.base_url` is exactly `https://raw.githubusercontent.com/<repo>/<commit>/<folder>/`, with a 40 character lowercase hex commit and a folder that has no `..`, no `?` and no leading `/`.
- **Music is fetched on first use.** The mixer downloads a track the first time a video uses it. It refuses when less than `minFreeGb` would stay free on the disk.
- **Offline or no downloads wanted:** run with `"sound": {"music": "synth", "sfx": "synth"}`.

### Mirroring the cache

The cache is a plain folder that mirrors the `path` of every asset. To give another machine the library without downloading again:

```
rsync -a ~/.cache/inkframe/sounds/ other-machine:.cache/inkframe/sounds/
inkframe sounds verify --all        # on the other machine: every file must match the lock
```

To keep it on a shared or external disk, copy the folder there and set `INKFRAME_SOUND_CACHE` to it. `verify` is the only trust needed: a mirror that passes it is byte for byte the pinned library.

### Rebuilding the lock

```
python -I sound/tools/build_lock.py <path to the upstream catalog.json> --commit <full sha>
```

The builder treats the catalog as data, pins a full commit sha, allows only CC0-1.0, CC-BY-3.0 and CC-BY-4.0, and stops on any asset whose license, attribution, path or hash is not in order. It drops non-English tags and the upstream picture-style hints, and derives `moods` from roles, tags and the composer's own descriptions.

## Licenses and credits

The upstream repository's code license does not cover the recordings. Each recording keeps its own license, recorded per asset in the lock:

| License | Files | What it asks |
|---|---|---|
| CC0 1.0 | 825 | nothing. No credit needed |
| CC BY 4.0 | 59 | credit the author, link the license, say what you changed. All 31 music tracks are here |
| CC BY 3.0 | 6 | the same |

All three allow commercial use and changes. 65 files need credit: every music track, the nature pack (ambiences, foliage, grass footsteps, streams), five hoof samples, the cartoon bounce, the slide whistle, the record scratch and three rimshots. `inkframe sounds show <id>` prints an asset's license. Among equally good candidates `recommend` prefers a file that needs no credit.

**`credits.md`** is written on every mix. It is plain text, ready to paste: the header `Music and sound credits:`, the attribution of every used asset that requires one (word for word from the lock, each once), and one line stating the changes (excerpted, faded, level-adjusted, mixed under narration), which a BY license asks for. When nothing used requires credit the file is empty. The block must be in the video description: the `publish` module fails an upload kit without it. The mixer itself fails if a used asset requires credit and the lock has no text for it.

The attribution text in the lock is the catalog's, with two edits made by `build_lock.py`: the long dash used as a separator became a hyphen (this repo allows no long dash), and the curator's remarks that the library copy is unchanged were removed, since a finished video does change the audio and says so in the changes line. Names, titles and links are untouched.

### What this means for a monetized channel

- **Credit is a license condition, not a courtesy.** A CC BY track without its credit in the description is unlicensed use. Keep the block exactly as written.
- **Correct credit does not prevent a Content ID claim.** Every music track in this library carries an ISRC (it is in the lock and in the manifest), which means the recording is registered with distributors and may be in a fingerprint database. A claim on a correctly credited CC BY track can still happen. It can be disputed with the license link and the credit, but while it stands the video's revenue can be held or redirected, and the outcome is the platform's call.
- **The answer to a claim is one command.** `inkframe sound <video> --music synth` then `inkframe mux <video>`: same cues, same timing, synthesized music, empty or shorter credit block. Update the description to the new `credits.md`.
- **The synth path has no such risk.** Synth music and effects are generated here from code: no recording, no ISRC, no fingerprint, nothing to credit. A channel that wants zero third-party audio sets `"sound": {"music": "synth", "sfx": "synth"}` in its config.
- **CC0 effects need nothing**, and a short effect is a far less likely match than a music track, so `sfx: library` with `music: synth` is the low-risk middle.
- **Provenance has limits.** The licenses were checked by the upstream curator against each source page on 2026-11-14; Inkframe pins their bytes but did not re-verify the sources. Weaker spots: the three rimshots are CC BY 3.0 by a byte match with older public copies, not by the author's current catalog; the hoof samples are an adapter's pack built from other people's recordings; most effects come from community uploads where the uploader's own statement is the only evidence; and for three packs (the swishes behind every `transition`, the one `erase` sound, one outdoor ambience) the upstream evidence is only a hash of the source page and a license id, with no captured license text. For a video where this matters, name CC0 files from the larger first-party packs or use synth.

## Tests

`.venv/bin/python -m pytest tests/sound -q`. No test touches the network (the downloader is replaced by one that fails). Tests that need library files skip when the cache does not hold them; tests that measure loudness skip without ffmpeg.
