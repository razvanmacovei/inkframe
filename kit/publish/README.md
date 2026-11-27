# publish

The upload kit: titles, description, chapters, hashtag and tag rules, pinned comment, and the credits gate. The agent writes the kit; the assistant uploads from it. Nothing here talks to a platform.

## Commands

| Command | What it does |
|---|---|
| `inkframe chapters <video> [--from timeline\|srt] [--out FILE]` | Builds the chapter list from the final timings and validates it; compares it with `chapters.txt` and with the kit's description. |
| `inkframe titles <video>` | Draft title scaffolds around the search phrase. |
| `inkframe titles <video> --check` | Lints the kit's title options. |
| `inkframe kit <video>` | Lints the description, hashtags, tags, pinned comment and audience line. |
| `inkframe credits-check <video>` | The credits gate on its own. |

## Gates (all on `publish`, severity fail; the first runs before the others)

| Gate | What it checks |
|---|---|
| `publish.chapters-sync` | Before the stage: writes the chapters of `timeline.json` into the description block of the kit, replacing its timestamp lines. Any voice, any timing: the kit never carries stale chapters, and no one pastes them by hand. |
| `publish.kit` | The kit lint. |
| `publish.titles` | The title options. |
| `publish.chapters` | The chapter rules, and that `chapters.txt` and the kit's description carry the same list. |
| `publish.credits` | **The credits gate.** When `<video>/credits.md` (written by `inkframe sound`) has content, the description block must contain it whole, compared with whitespace collapsed. An empty file means nothing needs credit. A missing file next to a `sound-manifest.json` means the sound step did not finish: FAIL. |

## The upload kit

`<video>/upload-kit.md`:

```
## Titles
1. **First Title Option?** (RECOMMENDED)
2. **Second Option?**
3. **Third Option?**

## Thumbnail concepts
(the table of the thumbnail module)

## Description
(one fenced block, pasted as is: hook lines, summary, the chapters, sources, the credit block, hashtags)

## Tags
(one fenced block, comma-separated)

## Pinned comment
A question for the viewers.

## Settings
- Audience: ...
- Publish: YYYY-MM-DD HH:MM
```

The search phrase comes from `script.json` `"search_phrase"`, else from the `phrase` of the topic scorecard that `"topic"` names.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `kitFile` | `"upload-kit.md"` | The kit, in the video folder. |
| `creditsFile` | `"credits.md"` | The credit block the sound step writes. |
| `titles` | `{min: 3, max: 5, maxChars: 60, phraseWindow: 40, patterns: [], titleCase: true, requirePhrase: true}` | Number of options, length, the search phrase in every option and inside the first `phraseWindow` characters of the recommended one, optional regular expressions a title must match (for example `"\\?$"` for questions only). |
| `hashtagsMax` | `2` | Hashtags in the description, the Hashtags section and the pinned comment. |
| `tagsMaxChars` | `500` | Tag list length as the platform counts it. |
| `tagsWarnCount` | `8` | Warn above this many tags. |
| `chapters` | `{min: 3, minSeconds: 10}` | The platform's chapter rules. |
| `audience` | `""` | The audience wording every upload of the channel uses (for example its made-for-kids answer). When set, the kit must state it. |
| `pinnedComment` | `true` | Warn when the kit has no pinned comment. |
| `reminders` | `[]` | Lines printed at the top of `inkframe kit` (standing rules of the channel). |

## Turning it off

`"publish": false` under `modules`. The credits gate goes with it, so a project that uses library audio keeps this module on.
