# launch

Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.

Product and open-source launch videos: a template that walks the launch beats, a profile that sizes the script checks for a film of one to two minutes, a beat-plan check, and the shot helpers of `inkframe/launch` (bento grid, terminal typing, before/after wipe, versus split, pricing tier spotlight, stat counter). Off by default.

## Turning it on

```jsonc
// inkframe.config.json
"modules": {"launch": true},
"profiles": {"launch": { /* the object in kit/launch/profile.json */ }}
```

## Commands

| Command | What it does |
|---|---|
| `inkframe launch new <slug> [--theme <id>] [--versus]` | Creates `<videos>/<slug>/` from `kit/launch/template`: a `script.json` whose beats carry their `"launch"` role and a `shots/index.tsx` drawn with the launch helpers. The base theme is `--theme`, else the setting `theme`. `--versus` pictures the offer beat as a versus split instead of the pricing tiers. The video gets `"profile": "launch"` when the project defines that profile; otherwise the command says how to add it. Never overwrites. |
| `inkframe launch check <video>` | The beat-plan check on its own (below). |

## The launch beats

A launch script carries `"launch": true` and a role on each beat, in this order:

| Role | Beat | Template picture |
|---|---|---|
| `hook` | the change in one line, under five seconds | `Terminal` types the one command and the result lands |
| `problem` | the old way, concrete | the cluttered before picture |
| `reveal` | the product appears | `BeforeAfter` wipes from before to after |
| `feature` (three) | one idea each | `BentoGrid` with a tile in the spotlight, `Terminal` |
| `proof` | one measured number | `StatCounter` counts to it and punches |
| `offer` | pricing, or a head-to-head | `PricingTiers` with the spotlight tier, or `Versus` |
| `cta` | the one thing to do next | `Terminal` holds the install line |

## Gates

| Gate | Stage | When | Severity | What it checks |
|---|---|---|---|---|
| `launch.beats` | `check` | after | warn | A script with `"launch": true` has every role of `beats` in that order, `features` feature beats, and no beat without a role. Other videos pass untouched. |

## The shot helpers

`import {BentoGrid, Terminal, BeforeAfter, Versus, PricingTiers, StatCounter} from 'inkframe/launch'` (`src/launch.tsx`). Each takes `short` (the 9:16 layout), an optional `box` (`[x0, y0, x1, y1]`, default the content area of the aspect) and `at` (the shot frame it starts on). Colors come from the theme palette (`C`), type from the theme fonts, panels from the rough primitives, so a theme with no boil (bento-keynote) draws them crisp and a hand-drawn theme draws them by hand. Every helper is a pure function of the frame. Text carries `data-frame="label"`, so `inkframe framing` and the read check measure it.

| Helper | Props | Motion |
|---|---|---|
| `BentoGrid` | `tiles: {title, value?, note?, color?, wide?}[]`, `cols`, `gap`, `stagger`, `focus`, `focusAt` | tiles snap in on the theme pop spring, staggered; `focus` dims the others |
| `Terminal` | `lines: {cmd?, out?}[]`, `title`, `cps`, `size` | commands type at `cps` characters a second, outputs land whole, the caret blinks |
| `BeforeAfter` | `before`, `after` (drawings), `dur`, `labels`, `id` | a seam with a handle wipes from before to after |
| `Versus` | `left`, `right: {name, score?, color?}`, `rows: {label, a, b}[]` (0 to 1), `stagger` | the plates slide in, the VS badge pops, the bars grow row by row, the loser of a row dims |
| `PricingTiers` | `tiers: {name, price, period?, features?}[]`, `spotlight`, `badge`, `spotAt` | the cards snap in, the spotlight tier lifts and gets its badge, the others recede |
| `StatCounter` | `value`, `from`, `prefix`, `suffix`, `decimals`, `label`, `x`, `y`, `size`, `dur`, `maxW` | counts with an ease out, then a punch when it lands (put a sound cue there) |

Pure helpers for tests and custom shots: `bentoCells`, `typedLines`, `countAt`, `formatCount`, `progress`, `snap`, `fitSize`, `launchBox`.

Themes that suit a launch: `bento-keynote` (daylight spec wall), `terminal` and `quant-terminal` (developer tools), `liquid-glass` (consumer apps), `neon-timeline` (a roadmap), `pop-burst` (a playful product).

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `theme` | `"bento-keynote"` | The base theme `launch new` writes into the script (`--theme` wins; an empty value writes none). |
| `profile` | `"launch"` | The profile `launch new` sets on the video when the project defines it. |
| `template` | `"kit/launch/template"` | The template folder, relative to the engine root. |
| `beats` | `["hook", "problem", "reveal", "feature", "proof", "offer", "cta"]` | The launch roles, in order. |
| `features` | `3` | Feature beats a launch shows (0: any number). |

## Turning it off

`"launch": false` under `modules` (the default).
