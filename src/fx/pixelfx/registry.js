// The PixelFX effects vendored into Inkframe, by id (see README.md in this folder for where they come
// from and how to add one). Each module exports `meta` and either `draw(p, t, o)` (pure) or `create(o)`
// (a simulation stepped at 120 Hz by core/fx.js createFx).
import * as campfire from "./fx/fire/campfire.js";
import * as fireflies from "./fx/weather/fireflies.js";
import * as rain from "./fx/weather/rain.js";
import * as snow from "./fx/weather/snow.js";
import * as cartoonPow from "./fx/explosions/cartoon-pow.js";
import * as hitSpark from "./fx/impacts/hit-spark.js";
import * as poof from "./fx/spawn/poof.js";
import * as confetti from "./fx/ui/confetti.js";
import * as diamondWipe from "./fx/transitions/diamond-wipe.js";
import * as iris from "./fx/transitions/iris.js";

export { createFx, createFrame, clearFrame, composite } from "./core/fx.js";

export const PIXELFX = {
  campfire,
  fireflies,
  rain,
  snow,
  "cartoon-pow": cartoonPow,
  "hit-spark": hitSpark,
  poof,
  confetti,
  "diamond-wipe": diamondWipe,
  iris,
};
