# CLAUDE.md

Inkframe is a modular engine for hand-drawn explainer videos. Every frame is drawn in code (Remotion 4 + React, SVG), with Python tools around it and an optional production kit. Read `docs/CONTRACT.md` before changing anything: it defines the project config, the module manifest, the video folder, the theme and the sound contract.

## Hard rules

1. **No em dashes** in any text: code comments, docs, commit messages, generated output.
2. **Brand-free.** No channel name, owner name or project mascot name anywhere in this repo. `npm run brand-gate` must pass before every commit. Roles are "the owner", "the agent", "the assistant".
3. **No generated images.** Every visual is drawn in code. No stock footage, no third-party images.
4. **Audio assets only through `sound/`**, with their license recorded in `sound/library.lock.json`. Audio files are never committed.
5. **A core tool never imports a kit tool.** Kit behavior reaches a stage through a gate declared in `kit/<module>/module.json`.
6. **No hardcoded channel data** in tools: paths, names, voice ids and thresholds come from `tools/_ctx.py`.
7. **No "from video N" rules.** Version-dependent behavior is a profile.
8. Disk is tight on the owner's machine: one `node_modules`, at the repo root. Do not install a second copy anywhere.

## Commands

```
npm test              vitest (TypeScript)
npm run test:py       pytest (Python tools)
npm run typecheck     tsc
npm run brand-gate    the brand-free check
bin/inkframe modules  what is on in the current project
```

## Working here

- Commit small, with short one-line messages. Stage only the paths you own (`git add <paths>`, never `git add -A`). If `git commit` hits `index.lock`, wait and retry; never delete the lock, never reset, stash or checkout over other people's work.
- Verify before saying done: run the tests, render a frame, look at it.
- The engine is shared by every project. Keep it video-agnostic and channel-agnostic.
