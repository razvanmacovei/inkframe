# src: the render engine

Remotion 4 + React. Every frame is SVG drawn in code. This folder is video-agnostic and brand-free: the video comes in through `@video`, the look of a project through `@theme`.

## Aliases and environment

| Alias | Points at |
|---|---|
| `@engine/*`, `inkframe/*` | `src/*` (the same files; new code writes `inkframe/...`) |
| `@video/*` | the video folder, env `VIDEO_DIR` |
| `@video/shots/thumbnails` | `src/noThumbnails.tsx` when the video has no `shots/thumbnails.ts(x)` (a Short) |
| `@theme/*` | the theme layers: the project theme, env `INKFRAME_THEME` (absolute), then the video's base theme (`script.json` `theme`, else the profile's), then `themes/default`. It is a list, tried file by file, so a project theme overrides only the files it contains. |
| `@theme` | `src/theme-entry.tsx`: every export of the first layer with an index, with the slots (`Mascot`, `ChapterCard`, `EndCard`, `Wordmark`, `Overlay`) on top, so a shot's `Mascot` gets the video's mascot props and falls back layer by layer. The typecheck keeps the project index's types. |
| `@project-theme` | the raw index of that first layer (what `slots.tsx` reads). |
| `@base-theme`, `@base-theme/*` | the video's base theme (`themes/<id>`), each file falling back to `themes/default`; the default when the video has none. |

`INKFRAME_HOME` is the engine root (default: the folder above `src/`, or the current directory).

One function builds this map for every caller: `src/webpack-aliases.mjs` (`engineHome()`, `aliases(opts)`, `webpackOverride(opts)`, `hasThumbnails(dir)`, and the base theme: `engineThemeIds()`, `baseThemeId({videoDir | script, config})`, `baseThemeDir(id)`, `themeLayers()`; types in `webpack-aliases.d.mts`). Without a `baseTheme` option the base is read from the video's `script.json` and the profile in `INKFRAME_CONFIG`, so every bundle of a video gets it; `webpackOverride` also defines `__INKFRAME_BASE_THEME__` (the id) for `src/tokens.ts` when there is one. `remotion.config.ts`, `tests/parity/capture.mjs` and the golden render test use it. Anything else that bundles the engine should import it instead of repeating the map.

## Map

| File | What it is |
|---|---|
| `index.ts` | Remotion entry of a video: registers `Root`. |
| `Root.tsx` | Compositions `Main` (the video) and `Thumb1`, `Thumb2`, `Thumb3` (1280x720 stills from `@video/shots/thumbnails`). |
| `Video.tsx` | The composition: scenes and beats from `timeline.json`, the scene `stage` layer, beat overlap, camera drift, the beat storyboards (context, scene camera, dissolve), captions, chapter cards and end card (theme slots), audio with music ducking. Exports `TL`, `SHORT`, `W`, `H`, `FPS`, `SHORT_CAPTION_BAND`, `buildChunks`, `chapterCardSeconds`, `chapterCardTiming`, `duckLevel`, `MainVideo`. |
| `types.ts` | `Sh`, `ShotDef`, `SceneDef`, `StageLayerProps`, the timeline types, `ScriptMeta`, and the theme API types (below). |
| `tokens.ts` | `T`: the theme tokens (`themes/default/tokens.json`, then the base theme's, then `@theme/tokens.json`, then its `bases.<id>` section; `layerTokens` in `merge.ts`). Also `PALETTE`, `PALETTE_HEX`, `EASE`, `FPS`, `sec`, `stagger`, `DESIGN_VERSION`, `BASE_THEME`. |
| `theme.ts` | `C` (the palette, `T.palette`), `STROKE`, `FONT_HAND`, `FONT_MARKER`, `loadFonts()` (loads `@theme/fonts/hand.ttf` and `marker.ttf`). |
| `merge.ts` | `deepMerge`: objects merge, arrays and scalars replace. |
| `slots.tsx` | The theme slots as the engine uses them: `Mascot`, `ChapterCard`, `EndCard`, `Wordmark`, `Overlay`, `themeProps()`, `themeExport(name)`. Each resolves at render time to the project theme's export, else the base theme's, else the default theme's. `Mascot` gets the video's mascot props as defaults. Engine code never imports a mascot from anywhere else. |
| `mascot.tsx` | `inkframe/mascot`: the video's mascot props (`script.json` `mascot`): `useMascotStyle()`, `MascotStyleProvider`, `withMascotStyle`. |
| `theme-entry.tsx` | What `@theme` is in a bundle (above). |
| `cards.tsx` | Building blocks for theme cards: `ChapterPanel`, `EndScene`, `titleLines`, `chapterCardSeconds`, `chapterCardRules`. |
| `noThumbnails.tsx` | Empty `Thumb1..3` for a video without thumbnails. |
| `brand-index.tsx` | Third Remotion entry, no video needed (`inkframe brand`, `cli/brand.ts`): `Avatar` 800x800, `Banner` 2560x1440, `Watermark` 150x150, each the first theme layer's export, drawn with `BrandProps`. |
| `proof-index.tsx` | Second Remotion entry, no video needed (QA tooling): `Labels` (label fit, input props `{labels: LabelSpec[]}`), `Bike` (contact rig), `Face`, `Expressions` (the theme mascot's sheet). |
| `webpack-aliases.mjs` | The alias map (above). |
| `assets.d.ts` | Module type for `*.ttf`. |
| `draw/rough.tsx` | Hand-drawn primitives with line boil: `RCircle`, `RCurve`, `RPoly`, `RRect`, `RLine`, `BoilFreeze`. |
| `draw/Character.tsx` | The character rig: `Character`, `Head`, `CharProps`, `Expr`, `Arms`, `Legs`, `Hair`, `HairFC`, and `rigPose(props, frame)`: the body motion as drawn (bob, breathing, lift, tilt, the arms and hands after the pose blend, `ik`, `hands` targets and the lift), one source of truth for the Character and for anything that follows it. |
| `draw/rig.tsx` | The rig seen from outside: `rigToScreen` and `rigHead` (character or head units to screen units), `Static` (a theme's intentional static drawing beside its Character), and the contexts LiveMascot `over` and the rig check (`inkframe rigcheck`, `tools/rig/check.tsx`) read. |
| `draw/Face.tsx` | A face for objects: `Face`, `FaceEye`. |
| `draw/contact.ts` | Contact rig math (two-bone IK, the exercise bike geometry, `checkBike`). No imports, runs in plain Node. |
| `draw/props.tsx` | The props library (drawn objects). |
| `draw/backgrounds.tsx` | `Background` by name (`BgName`), with `portrait` its 1080x1920 composition for a Short; an unknown name draws plain paper. |
| `portrait.tsx` | The native portrait layout of a Short: zones `ZP` (tokens `short.zones`), `PortraitFit`, `fitScale`, `fitBox`, `safeFromFrac`, `shareOfSafe`, and `frameZones(short)` (the zones of either format). |
| `format.ts` | `IS_SHORT` and `FZ` (frameZones of the video being rendered), for shot code that composes for both ratios. Needs a video bundle (`@video`). |
| `draw/anim.tsx` | `Pop`, `Slide`, `Fade`, `Move`, `Float`, `Shake`, `Word`, `Pill`, `Label`, `Card`, `Draw`, `useT`, `useYawn`, `LoopSeam`. |
| `draw/motion.tsx` | `Jolt`, `Reaction`, `Squash`, `Anticipate`, `Drop`, `Walk`, `Camera`, `ZoomIn`, `Pan`, `Parallax`, `Layer`, `Steps`, `useStep`, `useCount`, `Morph`, `exprAt`. |
| `draw/stage.tsx` | The stage system: `Show`, `Title`, `Tag`, `Note`, `Focus`, `Dim`, the layout grid `Z`, `ZS`, `zone`, `Fit`, `LiveMascot` (and its `OverState`), `BeatCtx`, `beatKeys`, `useBeatIndex`, `useEase`, `lerpAt`, and the storyboard context: `StoryboardCtx`, `useStoryboard()` (the beat's storyboard, or null), `useSceneStoryboards()` (every beat's, for a scene layer), `storyboardKeys` (stage mascot keys from them). |
| `storyboard.ts` | The beat field `storyboard` (`docs/storyboard.md`), pure: the value lists, `normalizeStoryboard`, `storyboardAt`, `sceneStoryboards`, `castOf`, `positionX`, `zoneBox`, `storyboardMoves` (the camera values as ShotCam moves), `storyboardSummary`. |
| `draw/set.tsx` | Wide drawn sets and their camera: `SetCam`, `camAt`, `camKeys`, `Wash`, `fr`, `pl`. |
| `draw/text.ts` | Text measurement from `@theme/fonts/metrics.json`: `measure`, `fitPill`, `splitTwo`. |
| `draw/label-rules.json` | Pill sizing rules, shared with the label fit check. |
| `draw/thumb.tsx` | Thumbnail pieces: `ThumbFrame`, `Big`, `PillS`. |
| `launch.tsx` | `inkframe/launch`: the launch shot helpers of the `launch` module (`BentoGrid`, `Terminal`, `BeforeAfter`, `Versus`, `PricingTiers`, `StatCounter`, and the pure `bentoCells`, `typedLines`, `countAt`, `formatCount`, `launchBox`), each a pure function of the frame, in the theme palette, for 16:9 and 9:16. `kit/launch/README.md`. |
| `motion/` | `inkframe/motion`: directing primitives (track, curves, Relay and Lead, Stagger, Gesture, Connector, atWord, IK and rig assertions, SquashHit and Flatten, the action card, face helpers, the isolate render mode, `StoryboardCam`). See `src/motion/README.md`. |

## Theme API

A theme is a folder: `tokens.json`, `index.tsx`, and optionally `chapter-card.json` and `fonts/` (`hand.ttf`, `marker.ttf`, `metrics.json` keyed by the family names in tokens `type.hand` and `type.marker`). `themes/default` is the neutral one and the template to copy. Anything a project theme leaves out falls back to it.

`index.tsx` exports (types in `src/types.ts`):

```ts
export type MascotProps = Omit<CharProps, 'hair' | 'shirt'>;
export type ChapterCardProps = {title: string; index: number; duration: number; first: boolean};
export type EndCardProps = {line?: string};
export type WordmarkProps = {size?: number};
export type Theme = {
  Mascot: React.FC<MascotProps>;                // required
  ChapterCard?: React.FC<ChapterCardProps>;
  EndCard?: React.FC<EndCardProps>;
  Wordmark?: React.FC<WordmarkProps>;
  props?: Record<string, React.FC<any>>;        // extra drawn objects, read with themeProps()
  Avatar?: React.FC<BrandProps>;                // inkframe brand stills (types: BrandProps, BrandParts)
  Banner?: React.FC<BrandProps>;
  Watermark?: React.FC<BrandProps>;
};
```

- `Mascot` is the character rig with the theme's look: `<Character hair={...} shirt={...} seed="..." {...props} />`. A look of its own comes from a custom hair shape (`HairFC = React.FC<{color: string; seed: string; sway: number}>`, drawn in head units over the head) and the `pocket` color. Clothing worn on the body (a tie, lapels, buttons) goes in `bodyOverlay={<Tie />}`: drawn in character units (feet at y=0, head center at y=-300) in front of the torso and the head, it moves with the idle bob and the breathing torso. Things worn on the head (a hat, a headband) go in `headOverlay={<Hat />}`: drawn in head units (head center 0,0, radius 96, like a `HairFC`) inside the head, they tilt with it and move with the breathing lift and the bob (also with `headOnly`). Do not draw either in a group beside the `Character`: that group only gets the outer position and drifts against the body. A drawing beside it that stays put on purpose (a measurement label, a puppet rod) is wrapped in `Static` from `inkframe/draw/rig`. `inkframe rigcheck [video]` (gate `qa.rig`, warn only) renders the theme's Mascot at two idle frames and reports anything else drawn beside the Character; `inkframe design` warns on the `translate(${x},${y}) scale(...)` group pattern in the source.
- `ChapterCard`: full frame, 1920x1080. `index` is the 1-based chapter number, `duration` the card's length in frames, `first` is true on the first card (the one that carries the wordmark). Build it on `ChapterPanel` from `inkframe/cards`: its `children` is a function `({textOp}) => ReactNode` drawn between the panel and the title.
- `EndCard`: long videos only. `line` is `script.json` `endCardLine`. Build it on `EndScene`.
- `Wordmark`: the project name around (0, 0).

Shots draw the mascot with `import {Mascot} from '@theme'` and `LiveMascot` from `inkframe/draw/stage`. A prop the mascot holds or wears through `LiveMascot` `over` is placed with its state: `hands` (the two hand centers in screen units) for a held card, `head` (`{x, y, tilt}`: draw head units at `translate(x,y) rotate(tilt) scale(flip ? -s : s, s)`) for a hat; `bob`, `lift`, `breath` and `tilt` are there too. A callback that reads only `x`, `y`, `s` draws as before, static against the body (`inkframe contact <video>` lists those). Something simply worn can also go in `char={{headOverlay, bodyOverlay}}`. With `hands` or `feet` contact points the Character does not bob unless `bob` is set, so the limbs stay on their targets. A theme imports the engine through `inkframe/...` and keeps to `draw/*`, `cards`, `theme`, `tokens`, `types` and `mascot` (never `Video` or `slots`). A project theme over a base theme may import the base's exports and tokens from `@base-theme` (`import {Mascot as BaseMascot} from '@base-theme'`) and read the video's mascot props with `useMascotStyle()` from `inkframe/mascot`.

## Tokens

`themes/default/tokens.json`. Keys added or renamed in the extraction (every other key kept its name and value):

| Key | Note |
|---|---|
| `mascot.tags` | New. `["Mascot", "LiveMascot"]`: the component names tools look for in shot source. |
| `brand.name`, `brand.tagline`, `brand.endLine` | New. The wordmark text (`"Inkframe"`), an optional line under it on the first chapter card, and the end card line when the script has none. |
| `palette.navy` | Renamed (was the mascot's trouser color key). |
| `palette.sun` | New, same hex as `yellow` (the palette used to exist twice and only one copy had it). |
| `space.mascotScale`, `space.thumbMascotScale` | Renamed. |
| `layout.long.mascot`, `layout.long.mascotR`, `layout.short.mascot` | Renamed zones. |
| `character.hairAbove` | Renamed (how far the hair reaches above the head center). |

`Video.tsx` now reads the frame sizes, caption sizes, caption stroke and the Shorts caption band from the tokens instead of repeating the numbers.

## Rename table

`<M>` stands for the source project's mascot name and `<m>` for the same name in lower case. The table with the literal old names is in the source project, `theme/compat/RENAMES.md` on its `feature/inkframe` branch.

| Old | New |
|---|---|
| `<M>` (exported by `draw/Character`) | `Mascot` (exported by the theme, `@theme`; inside the engine `slots`) |
| `Live<M>` | `LiveMascot` |
| `<M>Key` | `MascotKey` |
| prop `<m>` on `Live<M>`, `Walk`, `Reaction` (`<m>={false}` = a plain character) | prop `mascot` |
| `hair="<m>"` on `Character`, `Head`, a rider or a sleeper | a `HairFC` passed as `hair` (the theme exports its own), plus `pocket={color}` for the hoodie pocket |
| prop `curl` on `Character`, `Head` | `hairSway` |
| `T.space.<m>Scale` | `T.space.mascotScale` |
| `T.space.thumb<M>Scale` | `T.space.thumbMascotScale` |
| `T.character.curlAbove` | `T.character.hairAbove` |
| `Z.<m>`, `ZS.<m>`, `zone('<m>')` | `Z.mascot`, `ZS.mascot`, `zone('mascot')` |
| `Z.<m>R`, `zone('<m>R')` | `Z.mascotR`, `zone('mascotR')` |
| `PALETTE.<m>Pants` | `PALETTE.navy`, `C.navy` |
| `BgName` as the type of `SceneDef.bg` and `ShotDef.bg` | `string` |
| `Bed` with no `sleeper.hair`, `Bathtub`: drew the mascot's head themselves | draw the theme `Mascot` head |
| `ExerciseBike rider={{hair: '<m>', ...}}` | `rider={{mascot: true, ...}}` |
| `ChapterSwipe`, `EndCard` inside `Video.tsx` | theme slots `ChapterCard`, `EndCard` (pieces in `cards.tsx`) |
| `chapterCardTiming(scene, prev, written)` returning `legacy` | `chapterCardTiming(scene, written)` |
| `LabelSpec.legacy` (proof `Labels`) | `LabelSpec.naive` |
| `src/design-tokens.json` | `themes/default/tokens.json` |
| `src/chapter-card.json` | `themes/default/chapter-card.json` (`@theme/chapter-card.json`) |
| `src/assets/fonts/<Family>-Regular.ttf`, `metrics.json` | `themes/default/fonts/hand.ttf`, `marker.ttf`, `metrics.json` |
| `import ... from '@engine/...'` | still works; new code writes `inkframe/...` |
| `./qc` commands named in comments | the `inkframe` CLI |

Removed, with no replacement:

| Removed | Why |
|---|---|
| `script.json` `design` | One rendering path. The engine always draws the newest behavior: beats overlap by `enterExit.beatTail`, the scene `stage` layer, the follow-through chapter card, music ducking, the wordmark on the first card. |
| `script.json` `short_kind`, exports `NATIVE`, `DESIGN3` | Every `"format": "short"` is a looping Short. Cut-downs are gone. |
| `SWIPE_LEN`, `SWIPE_LEAD`, the short swipe | The pre-card transition for short scene gaps. A card is always the readable one. |
| `Brand.tsx`, `brand-index.tsx` (banner, avatar) | Channel artwork belongs to a project, not to the engine. The generic `src/brand-index.tsx` of `inkframe brand` draws the theme's `Avatar`, `Banner`, `Watermark` exports instead. |
| Kit fields in `ScriptMeta` | The composition types only what it reads; kit modules own their fields. |

Compat shims exist only to prove parity (old shots rendered on this engine, pixel for pixel). They live in the source project next to its theme, with an alias file passed to `tests/parity/capture.mjs --aliases`. The CLI does not read them: new videos are written against the new names.

## The storyboard of a beat

`script.json` beats may carry `storyboard` (the shot list, `docs/storyboard.md`). `Video.tsx` reads it
by scene id and beat index and provides it next to `BeatCtx`:

```tsx
import {useStoryboard, useSceneStoryboards, storyboardKeys} from 'inkframe/draw/stage';
import {StoryboardCam} from 'inkframe/motion';

const sb = useStoryboard();   // {shot?, camera?, characters, action?, props, background?, intent?, emotion?, transition} or null
```

- `LiveMascot` (the mascot, or `cast="<id>"`) starts from the planned expression, pose and position;
  its keys and an `x` prop always win. Without a storyboard it draws as before.
- The camera: a drifting scene films `storyboard.camera` at the scene camera (every layer); a scene
  with `drift: false` leaves it to its shots, which use `StoryboardCam` (it passes through where the
  scene already films it, so a move is never applied twice).
- `transition: "dissolve"` fades the beat's shot in over the `beatTail` overlap; `cut` is as before.
- A scene layer is outside every beat: `useSceneStoryboards()` and `storyboardKeys(b, boards)` give
  its mascot keys from the plan.

## Typechecking a video

The bundler does not typecheck, so the CLI has to. Inputs: the engine root `HOME`, the video folder `VIDEO`, the theme folder `THEME` (or none). Write a tsconfig (for example `<project>/.inkframe/tsconfig.video.json`, all paths absolute) and run `tsc -p` on it from `HOME`:

```jsonc
{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler", "jsx": "react-jsx",
    "strict": true, "esModuleInterop": true, "skipLibCheck": true, "resolveJsonModule": true, "noEmit": true,
    "types": [],
    "paths": {
      // first match wins, so the specific entries come first
      "@video/shots/thumbnails": ["VIDEO/shots/thumbnails", "HOME/src/noThumbnails"],
      "@video/*": ["VIDEO/*"],
      "@theme": ["THEME/index.tsx", "HOME/themes/default/index.tsx"],
      "@theme/*": ["THEME/*", "HOME/themes/default/*"],
      "@engine/*": ["HOME/src/*"],
      "inkframe/*": ["HOME/src/*"],
      // shots and project themes live outside the engine and have no node_modules
      "react": ["HOME/node_modules/@types/react"],
      "react/*": ["HOME/node_modules/@types/react/*"],
      "*": ["HOME/node_modules/*"]
    }
  },
  "include": ["HOME/src", "HOME/themes/default", "THEME", "VIDEO/shots"],
  "exclude": ["HOME/src/**/*.test.ts"]
}
```

Without a project theme, drop the `THEME` entries. Without a video (engine and theme only), drop the `@video` paths and `VIDEO/shots` and exclude `src/index.ts`, `src/Root.tsx` and `src/Video.tsx`, which import `@video`.

## Parity and golden stills

- `tests/parity/capture.mjs` renders a frame list from any engine checkout (`--engine`, `--video`, `--frames`, `--theme`, `--aliases`, `--out`); `tests/parity/compare.mjs <reference> <new>` compares two folders. Put the reference folder first: the compare walks the first folder.
- `tests/golden/minimal/<video>/` holds the committed stills of `examples/minimal` and their `frames.json`. `npx vitest run --config tests/render/vitest.config.ts` renders them again and compares (about 10 seconds); `UPDATE_GOLDEN=1` rewrites them after an intended change. This slow suite is not part of `npm test`.
