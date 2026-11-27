# Themes demo

One 5 second beat rendered under each of the eleven themes in `themes/`, at 16:9 and 9:16. The mascot
enters, a light bulb arrives and lights up, a label appears, the caption reads the line "Every big
idea starts with one small spark." Nothing in the beat names a color, a line width or a timing: the
theme decides all of it.

```
node examples/themes-demo/render.mjs                         every theme, both formats
node examples/themes-demo/render.mjs --themes chalkboard --formats 16x9 --stills-only
```

Output goes to `~/.cache/inkframe/themes-demo/` (outside git): `<id>-16x9.mp4`, `<id>-9x16.mp4`, a
GIF of each (12 fps; 480 px wide for 16:9, 360 px for 9:16, each near 3 MB or less) and a still of each (`<id>-16x9.png`, `<id>-9x16.png`). The demo
has no voice: the timeline is written by hand and the render is muted.

## Layout

- `videos/beat` (16:9) and `videos/beat-short` (9:16): `script.json`, `timeline.json`, and shots that
  re-export `shared/beat.tsx`.
- `shared/beat.tsx`: the beat. It draws the theme's set when the theme exports it in `props`:
  `Backdrop`, `Frame` (wraps the drawn content: filters, frame stepping), `Bulb` and `Label`, and
  reads the motion personality and framing from the theme tokens (`look.mascotEnter`, `look.mascotAt`,
  `look.propEnter`, `look.propInS`, `look.label`, `look.scale`). Grain, scanlines, vignettes and
  curtains are the theme's `Overlay`, which the engine draws over every scene, outside the camera.
- `render.mjs`: one bundle per theme and format, built without the persistent webpack cache into a
  temp folder that is deleted.

## The eleven themes

| id | look |
|---|---|
| `notebook` (`themes/default`) | marker lines on cream paper, a teal hoodie, springy pops |
| `ink-minimal` | a fine black line on white paper, one vermilion accent, a horizon drawn in one stroke, long calm fades |
| `warm-watercolor` | pastel washes that bleed in with pooled rims, paper grain, a soft sepia contour, warm light, gentle easing |
| `chalkboard` | chalk lines with a dusty grain on a green board, an eraser wipe on the board and on every chapter card |
| `blueprint` | white lines on technical blue, a grid, a title block, dimension marks, strokes that draw themselves, mechanical motion |
| `retro-broadcast` | an 80s studio set in faded colors, scanlines, a color fringe, a rolling tracking band, a CRT bezel, channel-change chapter cards |
| `pixel-quest` | a tiled pixel world, everything snapped to a 12 px grid by a mosaic filter, motion on every third frame, a bitmap font |
| `midnight-noir` | black and greys, light through blinds, a long cast shadow behind every figure, rain, grain, one amber accent, slow motion |
| `paper-cut` | layered cut paper with soft shadows and parallax on a puppet stage, a rod puppet that rises in, a bulb lowered on a thread |
| `pop-burst` | saturated colors, thick outlines, a fast boil, a turning ray burst with halftone dots that cuts every 20 frames, big squash and stretch |
| `survival-diorama` | a painted room set in depth (plank wall, a night window, shelves, foreground silhouettes), warm practical lights with soft pools, haze, film grain, a letterboxed wide frame with small figures, a slow push-in |
