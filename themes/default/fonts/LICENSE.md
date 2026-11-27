# Fonts of the default theme

| File | Font | Copyright | License |
|---|---|---|---|
| `hand.ttf` | Patrick Hand | Copyright (c) 2012 Patrick Wagesreiter | SIL Open Font License 1.1, http://scripts.sil.org/OFL |
| `marker.ttf` | Permanent Marker | Copyright (c) 2010 Font Diner, Inc. | Apache License 2.0, http://www.apache.org/licenses/LICENSE-2.0 |

The full license texts are next to the fonts: `OFL-hand.txt` (SIL Open Font License 1.1, with the font's copyright notice, as published with Patrick Hand) and `Apache-2.0-marker.txt` (Apache License 2.0).

Both files are unmodified; only the file names changed (they name the role the theme gives the font). `metrics.json` holds glyph advances and extents read from these two files, keyed by the family names in `tokens.json` (`type.hand`, `type.marker`). Regenerate it when a font changes.
