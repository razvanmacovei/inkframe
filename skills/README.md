# Skill templates

Generic skill templates for the agent that makes the videos. They are brand-free: no channel, no owner, no mascot, no niche. A template states the craft (the retention structure, the fact table, the packaging rules, the gates) and tells the agent where to read everything that belongs to one channel: `inkframe.config.json` (which modules are on, their settings, the profile), the project's own `CLAUDE.md`, and the project's data folder (`paths.data`, default `channel/`).

## Installing them into a project

```
inkframe skills sync
```

It copies into the project's `.claude/skills/` the skills of the core and of the modules that are on in that project's `inkframe.config.json`. A module that is off brings no skill. A skill file the project has changed is kept, and the command lists the files it kept. Run it again after turning a module on or off, or after an engine update.

A project may edit its installed copies (to name its lead character, to add its own examples). The templates here stay generic: `npm run brand-gate` must pass.

## The skills

Each skill is `skills/<name>/SKILL.md` with YAML frontmatter (`name`, `description`). The Module column names the module that brings the skill; `core` is always on.

| Skill | Module | What it does |
|---|---|---|
| `create-video` | core | Orchestrates a video end to end, running only the stages whose modules are on |
| `voiceover` | core | Voices the script one clip per beat with word timings, after a credit check and a dry run, then builds the sound |
| `animate-shots` | core | Draws and animates one shot per beat in code, with the drawing library, the theme and the directing primitives |
| `render-video` | core | Renders a video or a Short and QAs it with the engine checks and frame inspection |
| `new-video-idea` | topic | Runs the search-first topic system from intake to scorecard, score, gate and ranking, and picks the next topic |
| `idea-advisor` | topic | Judges the angle of a topic harshly and records a pass or a reject with one line of reason |
| `idea-ritual` | topic | Weekly ritual of inbox triage, outlier scan and a two-voice debate, ending in exactly N pitches for the owner |
| `research-and-script` | script | Researches a topic, builds the sourced fact table and writes the retention script, with a storyboard (shot list) on every beat |
| `script-advisor` | script | Reviews a long script against the retention structure and its shot list (`inkframe storyboard`), and stamps a pass or a fix |
| `hook-advisor` | hooks | Scores the hook of a video or a Short against the hook bank and stamps a pass or a fix |
| `motion-graphics` | assets | Plans the sets and the asset manifest, library first, and turns a reference into a motion brief |
| `thumbnails-and-titles` | thumbnail | Makes three different thumbnail concepts and the title options, checked at phone size |
| `upload-kit` | publish | Writes the upload kit with titles, description, chapters, credits, tags, pinned comment and settings |
| `make-shorts` | shorts | Makes the native vertical Shorts of a long video, each distinct and looping |
| `publish-and-track` | analytics | Hands a finished video to the assistant and keeps status, results, own-outlier flags and lessons current |
| `owner-feedback` | owner | Pre-reviews work in the owner's voice from the feedback log, and files new feedback |

Modules without a skill of their own (`preview`, `schedule`, `reference`, `ops`, `launch`) are covered inside the skills that meet them: `create-video` and `voiceover` for the preview, `upload-kit` and `publish-and-track` for the slots, `motion-graphics` for references, `create-video` and `idea-ritual` for the headless runs, `create-video` for launch videos. The director rules (visual brief, two-second no-text test, type budget, build timing, camera, light, dual-aspect safe zones) are the Direction sections of `motion-graphics`, `animate-shots` and `create-video`.

## Conventions every template follows

- It opens by checking which modules are on (`inkframe modules`) and says what to skip when a module it leans on is off.
- Commands are `inkframe <command>`. A number is named by its setting (`inkframe.config.json`, module `<name>`, setting `<key>`), with the engine default quoted from `kit/<module>/module.json`.
- The three roles of the contract: the owner decides and talks only to the assistant; the assistant operates the engine, records the owner's decisions and talks to the platform (`kit/owner/ASSISTANT.md`); the agent makes the video inside a run and writes what it needs from the owner into `status.md`.
- No em dashes. No rule that starts at a video number: a rule always applies, or it is a setting a profile can change.
