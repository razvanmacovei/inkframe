# Getting started

From a fresh machine to a first rendered video. Every command here runs as written once the
engine's `bin/` is on your `PATH` (step 2); `bin/inkframe` is the launcher it puts there.

## 1. The three roles

| Role | Does | Touches the engine? |
|---|---|---|
| **The owner** | Has the ideas and the taste. Picks a pitch, approves the preview and the Shorts, gives feedback, owns the voice account, the schedule and any exception to a gate. | Never. Talks only to the assistant. |
| **The assistant** (a bot or a person) | The owner's single point of contact. Files ideas and feedback, starts engine runs, shows the owner the pitches, previews and Shorts and records the answers (`inkframe owner approve ...`), uploads from the upload kit, reports the numbers. | Through commands and files. |
| **The agent** (Claude Code) | Makes the video end to end inside a run: script, voice, shots, sound, render, checks, the upload kit. Never uploads and never talks to the platform. | Fully. |

Every owner decision reaches the engine as a file or a recorded stamp, never as a chat message the
engine has to remember. With every kit module off you are the agent yourself, and the engine is just
a renderer with checks.

## 2. Install (once per machine)

You need Node 20 or newer, Python 3.10 or newer and ffmpeg (`brew install ffmpeg` on a Mac).

```
git clone <the engine repository> inkframe
cd inkframe
npm ci                    # the exact versions of package-lock.json
bin/inkframe setup        # the Python venv and its pinned packages
```

Then put the engine's `bin/` on your `PATH` (required: the rest of this guide, the skills and the
`ops` runs call a bare `inkframe`). In `~/.zshrc` (or `~/.bashrc`):

```
export PATH="$HOME/path/to/inkframe/bin:$PATH"
```

Open a new terminal and check it:

```
inkframe doctor           # every line should be OK; a WARN names what is missing and how to fix it
```

Read the Remotion license note in `README.md` before rendering for an organization.

Optional, for library sound: `inkframe --project examples/showcase sounds fetch` downloads the
sound effects into `~/.cache/inkframe/sounds/` (about 95 MB, verified by hash); add `--kind music` for
the music (about 165 MB). Without it, use `"sound": {"music": "synth", "sfx": "synth"}`.

## 3. Create a channel

```
inkframe init ~/channels/my-channel
cd ~/channels/my-channel
```

`inkframe.config.json` is the channel. What to set first:

- **`name`**: the channel's name (it never goes into the engine).
- **`voice`**: `init` picks `edge` (free, needs the network). For ElevenLabs:

  ```jsonc
  "voice": {"default": "elevenlabs", "fallback": "edge",
            "providers": {"elevenlabs": {"voice": "<your voice id>"}}}
  ```

  and put the key in `~/.config/inkframe/elevenlabs.env` as one line `ELEVENLABS_API_KEY=<the key>`
  (or set the variable in the environment). Inkframe never asks for, prints or stores a key.
  `inkframe voice check` shows what is ready and the credits left; `--live` makes one tiny real call.
  To work before any voice is set up, use `"default": "placeholder"`: a tone per word, no network.
- **`modules`**: every kit module is off after `init`. Turn on what the channel uses
  (`inkframe modules` lists them; each has a README under `kit/`). `examples/showcase` has them all on.
- **`profiles`**: per-channel thresholds (runtime bounds, script rules). A video can name its own
  profile in `script.json`.
- **`theme`**: omit it for the neutral default theme, or point at `./theme` with your own `tokens.json`
  and an `index.tsx` that exports your `Mascot` (`docs/CONTRACT.md`, section 6).

`inkframe doctor` checks the config. `inkframe skills sync` copies the agent's skills of
the engine and of the enabled modules into `.claude/skills/`.

## 4. The first video

```
inkframe new 001-my-first-video
```

1. **Script.** Edit `videos/001-my-first-video/script.json`: scenes, one sentence per beat, a planned
   visual per beat. `inkframe check 001-my-first-video` (with the `script` module on) checks it
   before anything is spent.
   **Review stamps (with `script` on).** The voice is gated (`script.voice-gate`) until every
   required advisor passed on the current narration. Each advisor (a skill: `script-advisor`, and
   `hook-advisor` or `owner-feedback` when their modules are on) reads the script and its verdict is
   recorded: `inkframe review 001-my-first-video stamp script-advisor pass --note "one line"` (or
   `fix`, then edit and review again). `inkframe review 001-my-first-video status` shows what is still
   missing. Any edit to the title or a narration line voids the stamps.
2. **Voice.** `inkframe voice 001-my-first-video --dry-run` lists the beats, characters and the
   estimated cost for free. Then `inkframe voice 001-my-first-video` writes
   `audio/narration.wav` and `timeline.json`, and prints the runtime against the profile's bounds.
   Change one line and only that line is voiced again.
3. **Shots.** Draw each scene in `shots/<scene>.tsx` (or all in `shots/index.tsx`), exported as
   `SCENES` from `shots/index.tsx`. `inkframe frames 001-my-first-video` renders one still per beat
   into a contact sheet; `inkframe studio 001-my-first-video` opens Remotion Studio.
4. **Everything else.** `inkframe all 001-my-first-video --from sound` runs sound, assets,
   typecheck, design, render, motionqa, docs, qa, reviewer and publish, each with the gates of the
   modules that are on, and prints a table. Read `build/review/report.md` (the reviewer's verdict,
   motion per beat, the checks and key frames) before publishing. `inkframe draft 001-my-first-video` is a half-size render for a quick look.

The result is `video.mp4` (picture plus the mix), `captions.srt`, `chapters.txt`, `credits.md` and,
with `publish` on, the checks on `upload-kit.md`. A changed scene re-renders alone; a new mix is
swapped in with `inkframe mux` without rendering a frame.

## 5. Where next

- `examples/showcase/README.md`: a complete video with every module on, and what each one did.
- `cli/README.md`: every command and flag.
- `docs/CONTRACT.md`: the files and fields everything agrees on.
- `src/README.md` and `src/motion/README.md`: how to draw and direct a shot.
