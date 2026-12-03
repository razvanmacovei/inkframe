# Notice

**Inkframe is released under the MIT License** (`LICENSE`). That license covers the code and the
files of this repository written for it. The third-party parts below keep their own licenses, which
the MIT License does not change.

## Third-party notices

### Remotion

Inkframe renders with Remotion (pinned in `package.json`), installed into `node_modules/` by
`npm ci` and never committed here. Remotion has its own license, `node_modules/remotion/LICENSE.md`:
free for individuals, small companies and non-profits, a paid Company License for other
organizations. `README.md` (Licenses) summarizes the tiers; the license file is the authority.
The other npm packages come with their own licenses in `node_modules/<package>/`.

### Fonts

| Files | Font | Copyright | License | Full text |
|---|---|---|---|---|
| `themes/default/fonts/hand.ttf` | Patrick Hand | Copyright (c) 2012 Patrick Wagesreiter | SIL Open Font License 1.1 | `themes/default/fonts/OFL-hand.txt` |
| `themes/default/fonts/marker.ttf` | Permanent Marker | Copyright (c) 2010 Font Diner, Inc. | Apache License 2.0 | `themes/default/fonts/Apache-2.0-marker.txt` |

Both are unmodified (renamed only); `themes/default/fonts/LICENSE.md` has the details. The
pixel-quest theme's fonts are generated from that theme's own glyphs and hold no third-party font
data. Every other theme uses the default theme's fonts.

### PixelFX

`src/fx/pixelfx/` vendors part of PixelFX (https://github.com/patch-gg/pixelfx, commit
`5294518ce7c72e48b6100a744596e0acf57f2826`, version 0.3.1): its `src/core/` and ten effects with
their category helpers (`fx/<category>/_lib.js`). Copyright (c) 2026 Patch, Copyright (c) 2026 Hugo
Duprez, MIT License; the full text is `src/fx/pixelfx/LICENSE`. The files are unmodified apart from
their location; `src/fx/pixelfx/registry.js` and `registry.d.ts` are Inkframe's.

PixelFX credits, and so does Inkframe for these files: `core/sim.js` and the effects that say so at
the top of their file adapt Sprite Fusion's open-source pixel art VFX
(https://www.spritefusion.com/pixel-art-vfx), Copyright (c) 2026 Hugo Duprez, MIT License;
`core/act.js` adapts Hollow Crown (https://github.com/rehan-remade/hollow-crown), Copyright (c) 2026
rehan-remade, MIT License. The PixelFX gallery font is not covered by the PixelFX MIT license and is
**not** included here; `core/font.js` is PixelFX's own 3x5 and 5x7 bitmap glyph table under its MIT
license, not that font.

### Ideas adapted in our own words

No text or code of these sources is copied; the rules they inspired are rewritten for this engine
and name their source where they appear.

- **Remotion agent skills** (https://github.com/remotion-dev/skills, `remotion-best-practices`; the
  repository carries no license file): the frame-driven coding and render rules in
  `skills/animate-shots` (section 8) and `skills/render-video` (render hygiene).
- **Stickman Video Director** (https://github.com/kaomei/stickman-video-director, MIT License,
  Copyright (c) 2026 Stickman Video Director contributors): the directing devices in
  `skills/animate-shots` (section 4) and the three separate decisions in `skills/render-video`.
- **"A Masterclass On The Psychology Behind Addictive Storytelling"** by Tuan Le
  (https://x.com/tuanle/status/2127094045239566601): the five jobs of a story in
  `skills/research-and-script` and `skills/script-advisor`, and the `story` checks of
  `tools/scriptcheck.py`.
- **"I analyzed 500 viral faceless Shorts ($30K+ est.) They all use the same script, and Claude can
  write"** by Avery (@AveryRunsAI, https://x.com/AveryRunsAI/status/2120192621070930308): the five
  parts of a Short, its length and word bounds, the title rules, batch drafting and series parts in
  `skills/make-shorts`, `tools/shortform.py` (the Short checks of `inkframe check`) and
  `tools/shorts.py` (drafts and `--part2`).

### Research copies

`docs/research/` keeps reference copies of the public articles some rules were adapted from, so the
reasoning can be checked later. They are the authors' work, not covered by the MIT License of this
repository; all rights stay with their authors, and the link at the top of each file is the
original.

### Sound

No audio file is in this repository. `inkframe sounds fetch` downloads the library into a local
cache; `sound/library.lock.json` records each asset's source, author and license (CC0-1.0,
CC-BY-3.0 or CC-BY-4.0 only). The sound step writes every used asset that requires attribution into
the video's `credits.md`, and the `publish` module refuses an upload kit whose description lacks
that block (`sound/README.md`, Licenses and credits). Synthesized sound is generated in code and
needs no credit.

### Voices

Voice providers (ElevenLabs, edge-tts, Kokoro) are used under their own terms through the owner's
own account or local model files; no voice, voice id or model ships with the engine.

### Python packages

`requirements.txt` lists the pinned Python packages installed into `.venv/` by `inkframe setup`;
each comes with its own license in the venv and none is committed here.

The optional Kokoro voice (`inkframe setup --with kokoro`, pinned in `requirements-kokoro.txt`)
installs `phonemizer`, which is licensed under the GNU GPL 3.0, and the espeak-ng data loader. They
are not shipped with Inkframe and are installed only when the owner asks for that extra; anyone
who redistributes an environment that bundles them must follow their licenses.
