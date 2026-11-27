# Inkframe

A modular engine for hand-drawn explainer videos. Every frame is drawn in code (Remotion + React,
SVG) and timed to the real voice. Around it: a voice step with cached per-line clips, a licensed
sound library with a mixer and a credit block, a render with a per-scene cache, render checks, and an
optional production kit (topic, script, hooks, assets, thumbnails, titles and description, Shorts,
schedule, analytics, the owner's approvals, a preview, references, run orchestration).

No generated images, no stock footage, no brand: a channel brings its own theme and config.

## Start here

| Read | For |
|---|---|
| `docs/GETTING_STARTED.md` | Install, create a channel, make the first video, who does what. |
| `docs/CONTRACT.md` | The interfaces: project config, modules, the video folder, theme, sound. |
| `cli/README.md` | Every command, the stages and gates, the voice settings, the render cache. |
| `examples/minimal` | Core only: three tiny videos (two long ones and a Short), every kit module off. |
| `examples/motion-demo` | The directing primitives: the same beats authored twice, plus a worked example. |
| `examples/themes-demo` | One beat under each of the eleven themes, at 16:9 and 9:16. |
| `examples/showcase` | Everything on: a 75 s video and its Short, library sound with credits, the upload kit. |
| `kit/<module>/README.md` | One optional module each. |
| `src/README.md`, `src/motion/README.md` | The drawing system and the directing primitives. |
| `sound/README.md` | The sound library, the sound script, the mixer. |

```
npm ci && bin/inkframe setup         # once per machine (Node 20+, Python 3, ffmpeg)
bin/inkframe doctor                   # what is installed, what is missing
npm test && npm run test:py           # the fast suites; test:e2e and test:golden render
```

## Licenses

Inkframe itself: all rights reserved, no license granted yet (`NOTICE.md`, with the third-party notices).

**Remotion is not open source in the usual sense.** Inkframe renders with Remotion (version 4.0.542,
pinned in `package.json`), and Remotion has its own license, `node_modules/remotion/LICENSE.md`. In
short, as that file states it:

- **Free License:** individuals, for-profit organizations with up to 3 employees, non-profit or
  not-for-profit organizations, and anyone still evaluating Remotion without commercial use may use it
  for free, also commercially, to create videos and images, and may modify it for their own use.
- **Company License:** every other entity, typically a for-profit organization with more than 3
  employees, must buy a Company License before using Remotion (pricing at
  [remotion.pro/license](https://www.remotion.pro/license); edge cases in the
  [FAQ](https://www.remotion.pro/faq)).
- **Never allowed:** copying or modifying Remotion code to sell, rent, license or sublicense your own
  derivative of Remotion.
- The file notes that the license changes slightly in Remotion 5.0.

Whoever runs Inkframe for an organization must check which tier applies to them before rendering.
This summary is not legal advice; the license file is the authority.

**Sound.** The audio library is not in this repository. `inkframe sounds fetch` downloads it into a
local cache and verifies every file; `sound/library.lock.json` records each asset's license. Assets
that require attribution end up in the video's `credits.md`, and the `publish` module refuses an
upload kit whose description lacks that block.

**Voices.** ElevenLabs, edge-tts and Kokoro have their own terms; the voice a channel uses is the
owner's account and the owner's responsibility. The `placeholder` voice is a tone per word, for
layout and tests only.
