# The storyboard: a shot list per beat

A beat of `script.json` (object form) may carry `storyboard`: what the picture of that beat is,
written while scripting, before any shot is drawn. Every key is optional, and so is the field: a
video without any storyboard renders exactly as before, and the check says nothing but its coverage.

The engine reads it in three places:

- **the composition** (`src/Video.tsx`) films the storyboard camera, plays the transition and hands
  the storyboard to the beat's shot (`useStoryboard()`);
- **`LiveMascot`** starts from the planned expression, pose and position of its character when the
  shot does not say otherwise;
- **the check** (`inkframe storyboard`, gate `core.storyboard` on `check`) validates it, and the
  contact sheet (`inkframe frames`) lists it next to each tile.

Everything else in it (the shot size without a subject box, the action, props, background, intent,
emotion) is planning data: the agent draws from it, the advisor judges it, the check validates it.

## The fields

| Key | Type | Values | What the engine does with it |
|---|---|---|---|
| `shot` | string | `establishing`, `wide`, `medium`, `closeup`, `insert` (`close-up` is read as `closeup`) | `StoryboardCam` with a `subject` box starts on `frameOn(subject, shot)`; otherwise planning data. Falls back to the beat's `shot.size`. |
| `camera` | string, or `{move, on?, purpose?}` | `static`, `push-in`, `pull-out`, `pan-left`, `pan-right`, `zoom-detail` | A ShotCam move list (below), filmed by the composition or by `StoryboardCam`. |
| `characters` | list of `{id?, pose?, expression?, position?}` | `id` default `"mascot"`; `expression`, `pose`, `position` below | The character `LiveMascot` plays starts in that state. |
| `action` | string | free text: what happens on screen | Planning data. Not the beat's top-level `action` card (motion module), which keeps its meaning. |
| `props` | list of strings | prop names; the engine library's (`src/draw/props.tsx`) are known | Planning data. A name the library does not have and the video's shots and theme never name is a warning. |
| `background` | string | a background name (`src/draw/backgrounds.tsx` `BgName`) or the video's own | Planning data, warned like a prop. The background is still set by `SceneDef.bg` or a shot's `bg`. |
| `intent` | string | free text: what the viewer should feel or understand | Planning data (the advisor checks the expression against it). |
| `emotion` | string | `calm`, `pleased`, `delighted`, `curious`, `surprised`, `worried`, `tired`, `smug` (the moods of `src/motion/face.ts` `MOOD_EXPR`) | Planning data: the viewer's feeling, not the mascot's face. |
| `transition` | string | `cut` (default), `dissolve` | How the beat arrives from the previous one (below). |
| `fx` | an effect name, `{effect, at?, place?, x?, y?, scale?}`, or a list of them | `effect`: `campfire`, `fireflies`, `rain`, `snow`, `cartoon-pow`, `hit-spark`, `poof`, `confetti`, `diamond-wipe`, `iris`; `at`: seconds from the beat start (default 0) or `"end"`; `place`: `left`, `center` (default), `right`, `floor`, `sky`; `x`, `y`: the effect origin in frame pixels (both, instead of `place`, to land it on a contact point); `scale`: screen pixels per effect pixel | One `PixelFX` (`src/motion/pixelfx.tsx`) per entry over the beat's shot (below). |

A key that starts with `_` is a note (`"_why": "..."`) and is ignored. Any other key is an error.

### `camera`

`"camera": "push-in"` and `"camera": {"move": "push-in"}` are the same. `on` names what a
`zoom-detail` lands on; `purpose` says why the camera moves (the advisor asks for one).

| Value | ShotCam move | What it films |
|---|---|---|
| `static` | `hold` | The camera stays where it is. |
| `push-in` | `push` | Over the beat, the zoom goes up by `pushMax` (6.5 %), never past `1 + pushRareMax` (10 %). |
| `pull-out` | `pull` | Over the beat, back to the start framing. From the start framing it first cuts in by `pushMax` at the beat start (a pull-out always starts close). |
| `pan-left`, `pan-right` | `pan` | Over the beat, the camera travels left (right), 90 % of the way to the edge of the world, at a zoom of at least `1 + pushMax` so no edge shows. |
| `zoom-detail` | `push` | A push to `1 + pushRareMax` toward `on`, landing within `cameraLandS` (1.0 s), then holding. `on` is a key of `SceneDef.subjects` (a world box) or a layout zone (long: `safe`, `title`, `mascot`, `diagram`, `mascotR`, `diagramL`, `center`; Short: `safe`, `content`, `title`, `subject`, `diagram`, `mascot`, `captions`); otherwise the frame center. |

The moves chain through a scene: each starts where the last one left the camera, and a beat without
a camera holds it. Every framing stays inside the world bounds (the frame, or `StoryboardCam
bounds`). `pushMax`, `pushRareMax` and the landing time are `DIRECTING.pushMax`, `pushRareMax` and
`cameraLandS` in `src/motion/defaults.ts`, the same numbers as the motion settings `pushMax`,
`pushRareMax` and `decisiveMaxS` (a test keeps them equal). Isolate and still-camera renders
(`isolate`, `stillCamera`) hold the storyboard camera still, like every camera.

**Who films it, and the rule against two camera moves.**

- In a scene that drifts (the default), the composition films the storyboard camera at the scene
  camera, under the drift: background, stage layer and shots move together.
- In a scene with `drift: false` the composition leaves the camera to the shots. A shot films its
  beat's storyboard camera with `StoryboardCam` (`inkframe/motion`), which uses the same mapping
  inside its own `bounds`, and with `subject` also starts on the planned shot size.
- `StoryboardCam` in a drifting scene draws its children unmoved (the scene already films it).
- A shot that runs its own `ShotCam`, `Camera`, `ZoomIn` or `Pan` plans no storyboard camera, or
  plans `static`.

### `characters`

| Key | Values | Maps to |
|---|---|---|
| `id` | any string, default `"mascot"` | The character: `"mascot"` is the theme's mascot; a plain `LiveMascot mascot={false}` plays a character only with `cast="<id>"`. Two characters with one id is an error. |
| `expression` | `happy`, `curious`, `surprised`, `sleepy`, `asleep`, `worried`, `scared`, `grin`, `neutral`, `dazed`, `smug`, `yawn` | The rig's `Expr` (`src/draw/Character.tsx`). |
| `pose` | an arm pose `down`, `wave`, `point`, `up`, `shrug`, `hips`, `think`, `reach`, `hold`; a leg pose `stand`, `walk`, `run`, `sit`; or a list of one of each (`["think", "sit"]`) | The rig's `Arms` and `Legs`. `walk` and `run` stride in place. |
| `position` | `left`, `center`, `right`, `offscreen` | Long: the `mascot` zone (where `LiveMascot` stands by default), the `center` zone, the `mascotR` zone. Short: the quarter lines and the middle of `short.zones.mascot`. `offscreen`: not drawn. Only the x changes; the feet stay on the ground line. |

**LiveMascot's fallback.** Inside a beat with a storyboard, a `LiveMascot` playing `"mascot"` (or
its `cast`) starts from the planned `expression`, `pose` and `position` (in place of `neutral`,
`down`, `stand` and the mascot zone). The shot always wins: a key that sets `expr`, `arms`, `legs` or
`x` takes over from its frame, and an `x` prop replaces the planned position (even `offscreen`).
Without a storyboard, or without a planned character, it draws exactly as before. A mascot in the
scene layer (`SceneDef.stage`) lives outside the beats and gets no plan by itself: build its keys
with `storyboardKeys(b, useSceneStoryboards())` and put the stage's own keys after them.

**Calm character.** The mascot is mostly still: a small idle bob and breath, and blinks. Default
`enter="none"` (or one fade at the start of a chapter). Walk, change pose or add keys only when the
line needs it, timed to that spoken word. Expression and look changes do not squash or kick the
hair. Let diagrams, props and the camera carry the motion of the shot; a hold may be a still person
and a changing board.

### `transition`

| Value | What it draws |
|---|---|
| `cut` | The current behavior: the new beat starts on its frame, and the old beat keeps playing its exits for `enterExit.beatTail` frames under it. |
| `dissolve` | The new beat's shot fades in over those `beatTail` frames, on top of the old one, which keeps playing under it (no dip to the paper). On a scene's first beat it fades in over the set. A Short's first beat is its loop seam and always cuts (the check warns). |

Chapter cards between scenes and the lead takeovers of the motion module (`lead.takeover`) are not
storyboard transitions: they keep working as they do.

### `fx`

The composition draws each effect on top of the beat's shot, inside the beat (it moves with the
camera), and not in the background-only probe. `place` puts the effect's origin at 25, 50 or 75 % of
the frame width and 78 % of its height (`left`, `center`, `right`), at 50 % / 88 % (`floor`) or at
50 % / 22 % (`sky`) (`fxPlacement` in `src/storyboard.ts`). The weather (`rain`, `snow`, `fireflies`)
and the transitions (`diamond-wipe`, `iris`) cover the whole frame and ignore `place`. `at: "end"`
starts the effect so it ends on the beat end. The effects are ambient (no motion declaration): an
isolate render freezes them. One effect per beat at most, and only where it serves the beat's intent.

```json
"storyboard": {"shot": "medium", "intent": "the idea lands", "fx": {"effect": "poof", "at": 1.2, "place": "floor"}}
```

## Fallbacks

- No `storyboard` on a beat: nothing changes, nothing is checked.
- `storyboard.shot` absent: the beat's `shot.size`. Both set and different: a warning.
- `camera` absent: no move from the storyboard. No camera in a whole scene: the scene camera is the
  drift alone, as before.
- `transition` absent: `cut`.
- `fx` absent: no effect.
- A character without `id` is `"mascot"`.
- At render time a bad value is dropped, never an error: the check is where it fails.

## In shot code

```tsx
import {useStoryboard} from 'inkframe/draw/stage';
import {StoryboardCam} from 'inkframe/motion';

const Shot: Sh = () => {
  const sb = useStoryboard();             // the normalized storyboard of this beat, or null
  return (
    <StoryboardCam subject={[1200, 300, 1600, 760]} bounds={[-200, -100, 2120, 1180]}>
      {sb?.props.includes('Clock') && <Clock x={1400} y={520} />}
      <LiveMascot keys={[]} />           {/* expression, pose and position from the plan */}
    </StoryboardCam>
  );
};
```

`SceneDef.subjects` names world boxes for `zoom-detail`: `{bg: 'lab', subjects: {gear: [1500, 500,
1700, 700]}, shots: [...]}`. `useSceneStoryboards()` gives a scene layer every beat's storyboard.

## A complete beat

```json
{
  "text": "Then a reward locks the loop in place.",
  "visual": "A check drops on 'reward' and two arrows close the loop.",
  "shot": {"size": "wide", "move": "pull"},
  "storyboard": {
    "shot": "wide",
    "camera": {"move": "pull-out", "purpose": "step back to show the whole loop"},
    "characters": [{"pose": "point", "expression": "happy", "position": "left"}],
    "action": "the mascot points on 'reward', the check drops, two arrows close the loop",
    "props": ["Check", "Arrow"],
    "background": "paper",
    "intent": "the viewer sees the loop close",
    "emotion": "pleased",
    "transition": "dissolve"
  }
}
```

`examples/motion-demo` carries a storyboard on every beat.

## The check

```
inkframe storyboard <video>          one video
inkframe storyboard --all-in <dir>   every script.json under a folder (relative to where you run it)
```

Gate `core.storyboard` on the `check` stage, severity `fail`: it blocks only on a FAIL line, so a
video without any storyboard, or with warnings only, passes. Every line names the file, the scene id
and the beat index.

**FAIL** (malformed data, only where a storyboard is present):

```
FAIL videos/x/script.json: scene "intro" beat 2: storyboard has the unknown key "camra"; allowed: shot, camera, characters, action, props, background, intent, emotion, transition, fx (a key starting with "_" is a note); did you mean "camera"?
FAIL videos/x/script.json: scene "intro" beat 2: storyboard.camera "push" is not allowed; allowed: static, push-in, pull-out, pan-left, pan-right, zoom-detail; did you mean "push-in"?
FAIL videos/x/script.json: scene "intro" beat 2: storyboard.characters[0].expression "hapy" is not allowed; allowed: happy, curious, ...; did you mean "happy"?
FAIL videos/x/script.json: scene "intro" beat 2: storyboard.props must be a list of prop names, got a string "Clock"
```

Also: a storyboard that is not an object, a camera without `move`, an unknown key in `camera` or in a
character, an empty string where text is expected, two characters with one id, a pose naming two arm
or two leg poses.

**WARN** (never blocks):

- a prop or a background the engine library does not draw and the video's shots and theme never
  name (one line per name, with the beats and a "did you mean");
- `storyboard.shot` against `shot.size`, the camera against `shot.move` (`static` is `hold`,
  `push-in` and `zoom-detail` are `push`, `pull-out` is `pull`, the pans are `pan`), the mascot
  planned in a shot marked `shot.mascot: false`;
- `on` with a move other than `zoom-detail`; a `zoom-detail` without `on`, or on a name that is no
  layout zone and that the shots never name;
- a `push-in` or `zoom-detail` right after another one in the scene with no `pull-out` between (no
  chained punch-ins);
- a `dissolve` on a Short's first beat; an empty storyboard.

**PASS**: the coverage, `9 of 9 beats carry a storyboard (100%)`, or `no beat carries a storyboard`.

The check does not judge taste (variety of sizes, one idea per shot, a camera with a purpose, an
expression that matches the intent): the `script-advisor` skill does, before it stamps a pass.
