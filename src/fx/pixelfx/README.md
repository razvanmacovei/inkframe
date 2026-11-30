# Vendored PixelFX effects

Pixel-art effects from [PixelFX](https://github.com/patch-gg/pixelfx) (MIT, see `LICENSE` here and
the PixelFX section of `NOTICE.md`), drawn in code: no images. Use them through
`<PixelFX effect="..."/>` (`src/motion/pixelfx.tsx`) or a beat storyboard `fx` entry
(`docs/storyboard.md`), never by importing these files from a shot.

| id | kind | what it is |
|---|---|---|
| `campfire` | loop | crossed logs, flames, sparks, embers, a warm pool of light |
| `fireflies` | screen loop | drifting glowing points over the whole frame |
| `rain` | screen loop | falling rain with splashes |
| `snow` | screen loop | falling snow |
| `cartoon-pow` | one-shot | a comic impact burst |
| `hit-spark` | one-shot | a small bright contact spark |
| `poof` | one-shot | a puff of smoke for an appear or vanish |
| `confetti` | one-shot | a confetti burst for a payoff |
| `diamond-wipe` | screen one-shot | a wipe that covers the frame and uncovers it |
| `iris` | screen one-shot | an iris close and open |

To add one: copy `src/fx/<category>/<name>.js` (and that category's `_lib.js` if it is not here yet)
from the PixelFX commit named in `NOTICE.md`, unchanged, add it to `registry.js` and to the `FxId`
union in `registry.d.ts`, run `npx vitest run tests/motion/pixelfx.test.ts`. Never copy the files
in PixelFX's `gallery/fonts`: that font is not under its MIT license.
