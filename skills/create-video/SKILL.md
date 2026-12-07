---
name: create-video
description: Produce a complete video from a subject or the next validated topic to a finished folder that is ready for the assistant to upload, running only the stages whose modules are on. Use when asked to make, create, produce or start the next video, or to continue one that is partly done.
---

# Create a video, end to end

Input (in the prompt of the run the assistant started): a subject, a topic slug, the owner's recorded pick from a pitch, or nothing (then the next topic comes from the `topic` module, if it is on). Output: one video folder under the project's videos path with `video.mp4`, the generated docs, and whatever the enabled modules add (thumbnails, `upload-kit.md`, Shorts in `shorts/`, approval stamps), plus a `status.md` in state `ready-to-upload`.

The three roles (engine contract, section 1):
- **The owner** decides: ideas, the pitch pick, approvals, feedback, schedule, voice, paid plans, gate exceptions. The owner talks only to the assistant and never runs the engine.
- **The assistant** (a bot or a person) is the owner's single point of contact and the engine's operator. It files the owner's ideas, links and feedback (`inkframe owner inbox add`, `inkframe owner feedback add`), starts the engine runs (`inkframe run`, the `ops` module), shows the owner the pitches, previews and Shorts and records the decisions (`inkframe owner pitch pick`, `inkframe owner approve`), uploads and schedules, reports the numbers and replies to comments. Its playbook is `kit/owner/ASSISTANT.md` in the engine.
- **The agent** (you) makes the video end to end inside a run the assistant started. The agent never uploads, never schedules, never talks to the platform and never asks the owner directly. What it needs from the owner it writes into the video's `status.md` (and, in the ritual, into the pitch file) for the assistant to carry.

## 0. What is on
1. Run `inkframe modules` (or read `modules` in `inkframe.config.json`). It prints which modules are on, the commands each one provides and the gates each one registers. The always-on core gives the stage commands `voice`, `sound`, `typecheck`, `design`, `render`, `motionqa`, `docs`, `qa`, `reviewer` and `all`, plus the helpers the other skills use (`credits`, `frame`, `frames`, `stills`, `mux`, `clean`, `setup`, `pops`, `labels`, `contact`, `contactcheck`, `framereview`). Everything else in this skill is conditional on its module. A command of a module that is off prints which module to enable and exits 2: that is a signal to skip the step, never to enable the module yourself (the config is the owner's).
2. Read the project's own `CLAUDE.md`. It holds the channel's niche, voice, audience, hard rules and anything that overrides a default here.
3. Read the data folder (`paths.data` in the config, default `channel/`): topics, hooks, lessons, inbox, feedback, pitches. The channel's style, schedule and thresholds are read from there and from the config, never assumed.
4. `inkframe doctor` when the machine or the project is new: node, the Python environment, ffmpeg, the theme, the config and the voice keys (it reports whether a key is present, never the key).

Numbers in the skills are quoted as "default: X" from the engine's `kit/<module>/module.json`. The project's config (`modules.<name>` and `profiles`) can change any of them, and a video can pick a profile with `"profile"` in `script.json`. When a number matters, trust the tool's output over this text.

## 1. Before starting
1. **Find the state.** If a folder for this video exists, read its `status.md` and resume at the first unfinished stage. Never redo finished stages.
2. **Disk.** A full render needs a few GB free (frames, WAVs, the browser the renderer downloads). Check before the voice stage, not after.
3. **Voice credits.** Check the remaining credits with the provider configured under `voice` in the config (`inkframe credits`). If they will not cover this script, write it at the top of `status.md` for the assistant to carry: a plan change is the owner's decision. Never burn the remaining credits on a script that cannot be finished.
4. **Lessons.** With `analytics` on: `inkframe lessons list`, then apply the standing lessons and the latest result rows to this video's angle, hook, structure, title, thumbnail and Shorts. Write "Lessons applied: ..." in `status.md`. With `analytics` off: read the project's lessons file in the data folder if it keeps one.
5. **Owner feedback.** With `owner` on: read the feedback file (setting `feedback` of the `owner` module, default: `feedback/FEEDBACK.md` under the data folder). Its checklist applies to every stage.
6. **Own outliers.** With `analytics` on: `inkframe analytics`. If it flags one of the channel's own videos, the next production slot is its follow-up (see `publish-and-track`), unless one was already made.
7. **One or two craft upgrades.** Pick one or two small, concrete improvements for this video (a new reusable prop, a better transition, richer motion in long beats) and write them in `status.md`. Never an engine rewrite inside a video run.

## 2. The stages, in order
Work through them in order. After each one, update `status.md`. A stage whose module is off is skipped as described in the last column, and the run continues.

| # | Stage | Module | Skill | When the module is off |
|---|---|---|---|---|
| 1 | Weekly ideas (not part of a single video run) | `topic`, with `owner` for the inbox and the pitch | `idea-ritual` | No ritual. The subject arrives in the prompt of the run. |
| 2 | Topic: a validated scorecard, the owner's pick first | `topic` | `new-video-idea`, `idea-advisor` | The subject is named directly: by the owner (through the assistant, in the prompt of the run) or, failing that, by the agent. No scorecard, no topic gate. Create the folder with `inkframe new <slug>`. |
| 3 | Research, fact table, script | `script` (with `hooks` for the hook type) | `research-and-script` | The agent still researches and writes `script.json` by the same craft rules, but there is no `inkframe check`, no advisor stamps and no voice gate. |
| 4 | Advisors on the script | `script` holds the stamps; `hooks` brings `hook-advisor`, `owner` brings `owner-feedback` | `hook-advisor`, `script-advisor`, `owner-feedback` | An advisor whose module is off is not installed. Run only the advisors named in the `advisors` setting of `script`; if that list names one that is not installed, stop and report it (the list is the owner's to change). |
| 5 | Opening preview for the owner | `preview` (needs `owner`) | this skill, section 4 | No preview. The voice stage runs as soon as the script gate allows. |
| 6 | Voice | core | `voiceover` | Always on. |
| 7 | Sound: music, effects, the mix, `credits.md` | core (`sound`) | `voiceover`, `render-video` | Always on. `sound/README.md`. |
| 8 | Asset manifest and motion brief | `assets` (and `reference` for measured references) | `motion-graphics` | No manifest and no assets gate. Still search the engine library before drawing anything new. |
| 9 | Shots | core (`typecheck`, `design`, the `motion` checks) | `animate-shots` | Always on. |
| 10 | Render, docs, QA | core | `render-video` | Always on. |
| 11 | Thumbnails and titles | `thumbnail` | `thumbnails-and-titles` | No thumbnails stage and no thumbnail check. The titles still go into the kit if `publish` is on. |
| 12 | Upload kit | `publish` (and `schedule` for the slot) | `upload-kit` | No `upload-kit.md` and no publish gates. Put title, description and credits (from `credits.md`) in the handoff summary instead. |
| 13 | Shorts | `shorts` (and `owner` for the approval stamp) | `make-shorts` | No Shorts stage. |
| 14 | Handoff, records, results | `analytics` for the numbers and the lessons log | `publish-and-track` | The handoff still happens (`status.md` and the summary). No results CSV, no outlier flags, no lessons log commands. |

Stages 11 and 12 need the final timeline, so they come after the render. The thumbnail concept and the working title are still chosen during stage 3, because the hook and the package must make the same promise. Stage 13 comes after the upload kit, so each Short can point at the long video by its final title.

### The engine's own stage order
`inkframe all <video> [--from <stage>] [--to <stage>]` runs `check`, `voice`, `sound`, `assets`, `typecheck`, `design`, `render`, `motionqa`, `docs`, `qa`, `reviewer`, `publish`. Each stage runs its before gates, its core step, then its after gates. A failing step or gate stops the run, unless the gate's severity is `warn`. A stage with no core step (`check`, `assets`, `publish`) runs its gates only. After gates run only inside `inkframe all`, so the pre-handoff check of a video is `inkframe all <video> --from publish`.

The gates a run can meet, by module:

| Module | Gate | What it needs |
|---|---|---|
| `topic` | `check` stage | `script.json` names a `topic` whose scorecard passes `inkframe topic gate <slug>` (or an exception is logged by the owner). |
| `script` | `check` stage | `inkframe check <video>` passes: structure, loops, gags, length estimate, banned words. |
| `hooks` | `check` stage | `hook_type` (long) or `fingerprint.hook` (Short) is an id of the project's hook bank. |
| `shorts` | `check` and `publish` stages | A Short carries a complete fingerprint, and it is not too similar to the recent Shorts. |
| `script` | `voice` stage | The advisors named in the `script` settings passed on the current narration. Any edit to the title or a narration line voids the stamps. A dry run is always free. |
| `preview` | `voice` stage | The owner approved the opening preview. |
| `assets` | `assets` stage | The asset manifest is complete and matches the shots. |
| `script`, `thumbnail`, `reference` | `qa` stage | The render keeps the script's rules; thumbnails at phone size and the reference comparison are reported as warnings. |
| `publish` | `publish` stage | The upload kit lints clean, and when `<video>/credits.md` exists its credit block is inside the kit's description. |
| `thumbnail` | `publish` stage | `inkframe thumbcheck <video>` passes. |
| `schedule` | `publish` stage | The kit's `- Publish:` line is a configured slot. |
| `owner` | `publish` stage | The Shorts carry the owner's `shorts` approval stamp. |

Never pass a gate that failed, and never edit a stamp or a generated file by hand to get past one. A gate exception is the owner's decision, recorded where the module says (for a topic: the exceptions log named by the `topic` settings).

## 3. Who decides what
- The gates decide. Do not invent approval stops the modules do not define, and never skip one that exists.
- The owner's decisions reach the engine as files and stamps, never as something the run has to remember: the pitch pick (`inkframe owner pitch pick`), the `preview` and `shorts` approvals (`inkframe owner approve`, run by the assistant after the owner said yes, written to `<video>/status.json`), the owner's read of a script (`inkframe review <video> stamp owner <approved|changes|pending>`, which blocks the voice only when the project's `script` setting `ownerReadRequired` is on, default: false), and the feedback log.
- The agent never runs `inkframe owner pitch pick` or `inkframe owner approve`, and never stamps `owner`, on its own judgement. Those commands record what the owner said, and the assistant runs them.
- The agent never asks the owner anything directly. A question, a decision that is needed or a risk the owner should know goes into `status.md` under "For the owner" (one line each, with what is blocked until the answer), and the assistant carries it.
- No gate is ever bypassed on the owner's behalf without a recorded exception. "The owner said it is fine" is not a record: the stamp, the pick or the exception row is.
- With `ops` on, the assistant starts each run headless with `inkframe run <name> <prompt-file> [effort]` (the weekly ritual, the production of a picked topic, the publish check). Nobody is watching such a run: when something only the owner can resolve blocks the video (credits, a key, a missing approval), write `BLOCKED: <reason>` as the first line of `status.md` and stop. With `ops` off the assistant starts the run by hand; nothing else changes.

## 4. The opening preview (only with `preview` on)
1. After the advisors passed, draw the shots of the opening scenes, then run `inkframe preview <video>`. It plans the opening preview (the beats inside the window, setting `seconds` of `preview`, default 20; the words and the estimated credits), voices only those beats, runs the sound step on them and renders them to `build/preview.mp4`. The spend is a small fraction of the video, and the full voice later pays nothing for those beats. `--plan-only` stops after the plan.
2. Look at `build/preview.mp4` before it goes to the owner.
3. The assistant shows the preview to the owner and records the answer with `inkframe owner approve <video> preview`. Check with `inkframe owner approvals <video>`.
4. Until the stamp exists, the full voice is blocked. On "changes", fix the opening (the stamps of the script advisors are void after any narration edit), and plan the preview again.

## 5. Order of work inside the run
- The script stage is where quality is decided. Spend the most effort there. A weak script cannot be fixed by animation.
- Rhythm is decided in the script too (`research-and-script`, Rhythm; engine `docs/pacing.md`): say less than the runtime allows, one idea per beat, a planned slow moment in every scene. Run `inkframe rhythm <video> --script` before the advisors and `inkframe rhythm <video>` after the voice. A rushed stretch goes back to the script, never to a faster voice.
- The picture is planned in the script too: every beat carries a `storyboard` (shot size, camera, characters, action, intent, transition; engine `docs/storyboard.md`). Run `inkframe storyboard <video>` before the advisors (its gate `core.storyboard` runs on the `check` stage and fails malformed data); the script advisor judges the shot list before it stamps a pass.
- After the voice stage the timeline is frozen. If the script changes later, run the voice again (only lines whose text changed are synthesized, check with a dry run first) and re-check the shots of the changed scenes.
- Draw shots scene by scene and look at frames of each scene before moving on, so a mistake does not multiply across a hundred beats.
- Do the sample check before the full render (`render-video`): stills and short clips of the hook, one mid section and one section transition, looked at by eye.
- After every render: motion QA per beat (`inkframe motionqa <video>`: fix every static beat, `"hold": true` only for an intended still), the full-resolution review (`inkframe framereview export <video>`, gate `qa.review`) and the contact gate (`qa.contact`); before the handoff, `inkframe reviewer <video>` and a full read of `build/review/report.md`. Every error found runs the **self-fixing loop** (`docs/contact.md`): detect, fix the shot, patch the root cause in the engine, add a regression test, re-run the check. Nothing is shown to the owner before both gates pass.

## 6. Direction
Decided with the script, drawn in the shots (`motion-graphics` and `animate-shots` carry the details):
- **Each beat has a one-sentence visual brief:** "the viewer sees [object] do [action] in [place], revealing [idea]" (its `storyboard.intent`), and passes the **two-second no-text test**: with captions and labels hidden, its first two seconds still show what changed.
- **Type budget:** one main phrase or number plus one short line per beat.
- **Progressive build:** container 0 to 0.3 s, main motion 0.3 to 1.6 s, punch 1.6 to 2.4 s with a sound cue, hold 0.8 to 1.2 s. A **motivated camera** moves only to reveal, follow or land the punch.
- **Both aspects:** text inside the safe zone of 16:9 and of 9:16; `inkframe check` reports the readcheck warnings once `inkframe framing` has measured a render.
- **Vary the light.** Choose the theme for the subject (`"theme": "<id>"` in `script.json`, or the profile's), and do not default every video to dark neon. Engine themes added in v2.2:

| Theme | Light | Best for |
|---|---|---|
| `bento-keynote` | light | product launches, feature tours, release notes |
| `terminal` | dark | developer tools, CLI and open-source launches, code walkthroughs |
| `quant-terminal` | dark | markets, money, data-dense numbers stories |
| `liquid-glass` | light | design, calm premium explainers, manifestos |
| `exploded-view` | light | how a thing is built: teardowns, layers, architecture |
| `isometric` | light | systems and flows: logistics, cities, networks |
| `fluid-field` | dark | waves, signals, physics, abstract science |
| `flat-cosmos` | dark | space, scale, astronomy, playful science |
| `declassified` | light | history, secrets, investigations |
| `neon-timeline` | dark | chronologies, tech history, night city stories |
| `zine` | light | culture, opinion, punchy lists |
| `microfiche` | light | archives, old news, sources, the history of an idea |

A product or open-source launch video, with the `launch` module on: `inkframe launch new <slug> [--theme <id>] [--versus]` writes it from the template (hook, problem, reveal, three features, proof, pricing or versus, call to action), and its shots draw with `inkframe/launch` (`BentoGrid`, `Terminal`, `BeforeAfter`, `Versus`, `PricingTiers`, `StatCounter`); `bento-keynote`, `terminal`, `quant-terminal` and `liquid-glass` suit it. Details: `kit/launch/README.md` in the engine. With `launch` off, skip it.

Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md. The director rules, in our words.

## 7. `status.md`
The human-readable state of the video, updated by the agent at every stage. Keep in it: the state (`research`, `voice`, `shots`, `render`, `qa`, `ready-to-upload`, later `scheduled` and `published`), the profile in use, the lessons applied, the craft upgrades, each advisor verdict with its date, the voice provider and the credits spent and left, warnings and how each was resolved or why it stands, the listen-check list (risky words with timestamps), a "For the owner" list (what the assistant must ask or show, and what waits on it), pending items, and later the results. Approval stamps are not written here: they live in `<video>/status.json`, written only by `inkframe owner approve`.

## 8. Finish
1. Keep `audio/` until the assistant confirmed the upload, so small fixes re-render fast (`inkframe clean <video>` afterwards). Delete scratch renders in `build/`.
2. Commit the folder's sources as the project's `CLAUDE.md` prescribes. Never audio, video or `build/`.
3. Report to the assistant: title, runtime, the slot (from `inkframe slots` when `schedule` is on), the voice used, credits spent and left, the craft upgrades, the lessons applied, what a human should listen to, anything hedged or compromised, every warning that stands, the Shorts (paths, durations, titles, approval state), and the upload checklist. State plainly what was not verified. The agent cannot hear: say that the audio was never heard.

## Do not
- Do not skip the topic gate, the fact table, the design check or the QA sheets to save time.
- Do not reuse the hook type of the previous video, or whole scenes of an earlier one. Each video is its own research, its own script and its own drawings. That is also what keeps a channel clear of platform rules on mass-produced and reused content. Before any decision that depends on a platform policy, check the platform's current policy pages instead of trusting a summary.
- Do not upload, schedule or change anything on the platform. That includes the Shorts.
- Do not enable or disable a module, change a threshold or log a gate exception to get a video through. Report what blocks it.
