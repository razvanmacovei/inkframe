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
