# topic

Search-first topic selection. Every topic gets a scorecard with fetched evidence, a score, knock-outs and a status; production starts only for a card that passes the gate. A second tool scans a list of other channels for outliers, which feed the scorecards.

Tools: `tools/topics.py` (`inkframe topic ...`) and `tools/scan.py` (`inkframe scan`). Neither imports the other: the scan writes a JSON file, the scorecard tool reads it. Nothing is ever estimated: a fetch that fails is recorded as null plus the reason.

## Commands

| Command | What it does |
|---|---|
| `inkframe topic new <slug> "<phrase>" [--cluster c] [--series s] [--origin o] [--proposed-by who] [--wikipedia Article] [--title T]` | Creates the scorecard, status `intake`. `--origin` is free text (default `ritual`); with `--origin owner` and no `--proposed-by`, the owner label of the project is written. |
| `inkframe topic fetch <slug\|--all> [--alphabet] [--no-search]` | YouTube and Google autocomplete for the phrase and its variants, Wikipedia pageviews for the article in the front matter, the top results of the YouTube search. With `YOUTUBE_API_KEY` set, the Data API is used for the search (the key is never printed). |
| `inkframe topic hunt <slug\|--all> [--max N]` | Checks the fetched search results for small-channel outliers (N = 8 by default) and records the ones that qualify. |
| `inkframe topic outlier <slug> <url> ...` | Records a specific video the same way. A Short is kept as a demand signal only. |
| `inkframe topic score <slug\|--all>` | Computes the score, the knock-outs and the status; writes the Score section. |
| `inkframe topic gate <slug>` | The production gate. Exit 1 unless the card passes or an exception is logged. |
| `inkframe topic rank` | Scores every card and regenerates the ranking, Validated table first. |
| `inkframe topic seeds [--alphabet] ["seed" ...]` | Autocomplete sweep of the seed phrases; prints question phrases that have no scorecard yet. With no seeds given and none configured it explains how to set them and exits 1. |
| `inkframe topic list` | Status, slug and phrase of every card. |
| `inkframe topic mark <slug> <video-folder>` | Writes `status: in-production` and `video`. Writes `gate_passed: <today>` only when the card passes the gate on its own evidence at that moment (an exception row is not a pass). Alias: `mark-in-production`. |
| `inkframe scan [--only a,b] [--max N] [--ratio R]` | Reads the RSS feed of every channel in the channels file, flags outliers, merges them into the external data file and regenerates the report. |
| `inkframe scan --verify` | Fetches every feed once and checks the feed title against the Channel column. Writes nothing. |
| `inkframe scan --render` | Regenerates the report from the JSON only. |

## The stage gate

`topic.gate` runs before the `check` stage (`python tools/topics.py check-video`, video from `VIDEO_DIR`). It exits 0 or 1 only.

- A Short (`"format": "short"`) passes with a note.
- A long video without `"topic"` in `script.json` fails when `requireTopic` is true, and passes with a note when it is false.
- With a topic, the card must pass the gate. A pass through `keepPassedGate` or an exception row is printed as a `WARN`.

The gate passes when the card has no knock-out, every manual row and the checklist filled, at least `minOutliers` qualifying outliers, a total of at least `minScore`, a status other than `rejected`, the three search-first conditions (when `searchFirst.required`) and an idea review pass with every line filled (when `ideaReview.required`). It applies to every status, including `in-production` and `published`.

Two ways around it, both explicit:

- **An exception row.** A table row naming the slug under the heading `exceptionsHeading` of the file `exceptionsFile`.
- **`keepPassedGate: true`.** A card with `gate_passed: <date>` in its front matter (written by `mark`) and status `in-production` or `published` keeps its pass, unless it has a knock-out now.

## Data files

All under the project's data path (`paths.data`, default `channel/`). The names are settings.

| File | Setting | Written by |
|---|---|---|
| `topics/<slug>.md` | `dir` | `topic new`, then by hand and by the tool |
| `topics/raw/<slug>.json` | `dir` | `fetch`, `hunt`, `outlier`. Never edited by hand |
| `topics/raw/seeds-<date>.json` | `dir` | `seeds` |
| `TOPIC_RANKING.md` | `ranking` | `rank` |
| `research/outlier-channels.md` | `channelsFile` | by hand: the channels to scan |
| `research/outliers-external.json` | `externalData` | `scan`. The manual fields `topic`, `title_pattern`, `thumbnail_concept`, `hook_type`, `notes` are filled by hand and never overwritten |
| `research/OUTLIERS-EXTERNAL.md` | `externalReport` | `scan` |
| `analytics/outliers.json` | `ownOutliers` | the analytics module. Read only: `{"outliers": [{"video": "<video folder>", "reason": "..."}]}` |
| `video-ideas.md` | `exceptionsFile` | by hand: the exception rows under `## Exceptions log` |

The channels file holds one markdown table. The scan reads four of its columns by position: the name (2nd), the handle (3rd), the channel id (4th, the `UC...` id) and the status (8th). A row with status `dropped` is skipped, and so is a row without a `UC...` id.

```
| # | Channel | Handle | Channel ID | Size | Why it is on the list | Verified | Status |
|---|---|---|---|---|---|---|---|
| 1 | Some Channel | @somechannel | UCxxxxxxxxxxxxxxxxxxxxxx | 95K | same format | 2026-01-05 | confirmed |
```

## The scorecard

Front matter: `slug`, `phrase` (the exact search phrase), `title`, `cluster`, `series`, `status`, `created`, `origin`, `proposed_by`, `follow_up_of` (the video folder it follows up), `wikipedia` (article title), `trends` (`rising`, `stable`, `declining` or `unknown`, read by hand), `idea_review` (`pass` or `reject`), `idea_review_reason`, `video`, `wave_clone_count`, `wave_clone_note`, `wave_structure`, `wave_velocity_note`, and `gate_passed` once `mark` stamped it.

Sections filled by hand:

- **Manual scores**: one row per manual criterion (every key of `weights` except `search_demand`, `outlier_evidence` and `safety`), points from 0 to the weight.
- **Safety checklist**: one line per item of `safetyItems`. `[x]` passes, `[-]` fails, `[ ]` is not assessed yet.
- **Visual beats**: at least `minVisualBeats` bullets (only when `animation` is a weight).
- **Outliers**: `| URL | Channel | Subs | Views | Published | Channel median | Ratio | Source |`. Filled by `hunt` and `outlier`, or by hand with source `manual` and only numbers that were seen.
- **Idea review**: one line per entry of `ideaReview.lines`. The first line also needs its second half: `- Most people think: X.  Actually: Y.`
- **Notes**.

Generated, replaced on every run: `Autocomplete (generated)`, `Search results (generated)`, `Score (generated)` and the `status` field.

### The score

| Criterion | How |
|---|---|
| `search_demand` | Fixed sub-scores, capped by the weight: YouTube autocomplete (exact 10, close 7, only through a variant 4), Google autocomplete (5, 3, 2), distinct YouTube suggestions about the core words (10 or more 5, 6 or more 3, 3 or more 1), Wikipedia monthly average by `wikiPoints`, `trends: declining` -5. |
| `outlier_evidence` | `outlier.points` by the number of qualifying outliers; more than the list covers gives the full weight. Qualifying: at most `outlier.smallSubs` subscribers, at most `outlier.maxAgeDays` old, ratio at least `outlier.minRatio` (views over the channel median, or over the subscribers when the median is unknown), at least `outlier.minViews` views. Two recent strong videos from big channels and no small one give `outlier.bigHitPoints`: demand only, never validation. |
| manual rows | The points written on the card, capped by the weight. |
| `safety` | One point per passed item, capped by the weight. |
| bonuses | `bonus.followUp` when `follow_up_of` names a video flagged in `ownOutliers`; `bonus.external` when a flagged external outlier's title carries every core word of the phrase; the `wave.*` signals (super-outliers, young channels, clone count, a repeated structure, velocity, rising search). |

The total is capped at the sum of the weights (100 by default). A weight of `0` or `null` switches a criterion off together with its knock-outs.

### Knock-outs (status `blocked`)

- A `[-]` on a checklist item listed in `safetyKnockouts`, or on the `sourcesItem` item (no citable sources).
- `animation` under `minAnimation`, or fewer than `minVisualBeats` visual beats (only when `animation` is a weight).
- `watch_time` 0 (only when `watch_time` is a weight).
- No demand at all: nothing in any autocomplete and no outliers.
- `idea_review: reject`.

### Search-first

- **Typed**: the exact phrase, or a close one with all its content words, in YouTube autocomplete for the phrase.
- **Rising** (any one, and never when `trends` is declining): `trends: rising`; Wikipedia's last 3 months at least `searchFirst.risingWikiRatio` times the months before; a qualifying outlier, or a flagged external long video on the phrase, in the last `searchFirst.risingRecentDays` days, counted only while Wikipedia is not under `searchFirst.risingOutlierFloor`.
- **Low competition**: `competition_gap` at least `searchFirst.lowCompMinGap`, and at most `searchFirst.lowCompMaxBig` fetched results of `searchFirst.lowCompLongSeconds` or longer with `searchFirst.lowCompBigViews` views or more.

### Statuses

| Status | Meaning |
|---|---|
| `intake` | A manual row or a checklist item is still empty |
| `blocked` | A knock-out |
| `unvalidated` | Scored, but too few qualifying outliers, or the phrase is not typed, rising and low-competition |
| `scored` | Has the outliers, total under `minScore` |
| `review` | The evidence passes; waiting for the idea review |
| `validated` | Eligible for production |
| `in-production`, `published` | Set by `mark` and by hand |
| `rejected` | Set by hand |

`score` never rewrites `in-production`, `published` or `rejected`.

## Settings

Set them in `inkframe.config.json` under `modules.topic`, or per profile under `profiles.<name>.topic`. Objects are merged key by key; lists are replaced whole.

| Setting | Default | Meaning |
|---|---|---|
| `dir` | `topics` | Scorecards folder (raw data in `raw/` inside it) |
| `ranking` | `TOPIC_RANKING.md` | The ranking file |
| `channelsFile` | `research/outlier-channels.md` | Channels to scan |
| `externalData` | `research/outliers-external.json` | Flagged external outliers |
| `externalReport` | `research/OUTLIERS-EXTERNAL.md` | The scan report |
| `ownOutliers` | `analytics/outliers.json` | The project's own outliers (follow-up bonus) |
| `exceptionsFile` | `video-ideas.md` | File holding the exception rows |
| `exceptionsHeading` | `Exceptions log` | The `## ` heading the rows sit under |
| `requireTopic` | `true` | A long video without a topic fails the stage gate |
| `keepPassedGate` | `false` | A card stamped by `mark` keeps its pass |
| `language` | `en` | `hl` of autocomplete, `relevanceLanguage` of the Data API |
| `region` | `us` | `gl` of autocomplete |
| `wikipediaProject` | `en.wikipedia` | Project of the pageviews API |
| `weights` | `search_demand` 25, `outlier_evidence` 25, `competition_gap` 10, `series_fit` 10, `watch_time` 10, `animation` 15, `safety` 5 | Max points per criterion |
| `minScore` | `60` | Total needed for `validated` |
| `minOutliers` | `2` | Qualifying outliers needed |
| `minAnimation` | `8` | Under this the topic is knocked out |
| `minVisualBeats` | `3` | Visual beats needed as evidence |
| `outlier.smallSubs` | `50000` | A small channel |
| `outlier.maxAgeDays` | `365` | A recent video |
| `outlier.minRatio` | `3.0` | Views over the channel median |
| `outlier.minViews` | `2000` | View floor |
| `outlier.minSeconds` | `60` | Shorter is a Short: not evidence for a long video |
| `outlier.points` | `[0, 10, 18]` | Points for 0, 1, 2 qualifying outliers; 3 or more give the full weight |
| `outlier.bigHitPoints` | `5` | Big-channel demand signal |
| `outlier.huntMinViews` | `500` | Search results under this are not checked by `hunt` |
| `wikiPoints` | `[[30000, 5], [10000, 4], [5000, 3], [2000, 2], [1, 1]]` | Monthly pageviews to points, first match wins |
| `searchFirst.required` | `true` | `false` switches the three conditions off |
| `searchFirst.risingWikiRatio` | `1.1` | |
| `searchFirst.risingRecentDays` | `180` | |
| `searchFirst.risingOutlierFloor` | `1.0` | |
| `searchFirst.lowCompMinGap` | `4` | |
| `searchFirst.lowCompLongSeconds` | `480` | |
| `searchFirst.lowCompBigViews` | `500000` | |
| `searchFirst.lowCompMaxBig` | `2` | |
| `ideaReview.required` | `true` | `false` switches the idea review condition off |
| `ideaReview.lines` | `Most people think`, `Stakes`, `Mission`, `Packaging test` | Lines of the Idea review section |
| `bonus.followUp` | `10` | |
| `bonus.external` | `5` | |
| `wave.superMin`, `wave.superMax` | `10.0`, `100.0` | Views over subscribers of a super-outlier; above the band it still counts, with a verify note |
| `wave.superPoints`, `wave.superCount` | `3`, `2` | Points per super-outlier, and how many count |
| `wave.youngDays`, `wave.youngPoints`, `wave.youngCount` | `60`, `2`, `2` | Extra for a super-outlier from a young channel |
| `wave.cloneEarly`, `wave.cloneEarlyPoints` | `[3, 5]`, `5` | `wave_clone_count` in the early band |
| `wave.cloneCrowded`, `wave.cloneCrowdedPoints` | `21`, `-8` | A crowded wave |
| `wave.structurePoints` | `3` | `wave_structure` is filled |
| `wave.velocityMinDays`, `wave.velocityMaxDays`, `wave.velocityPoints` | `2`, `4`, `4` | Early views already at the super or outlier ratio |
| `wave.risingPoints` | `3` | Typed and `trends: rising` |
| `safetyItems` | five items, see `module.json` | The checklist lines of a new card |
| `safetyKnockouts` | `[0, 1, 2]` | Item indexes whose `[-]` is a knock-out |
| `sourcesItem` | `3` | Index of the "sources exist" item |
| `seeds` | `[]` | Seed phrases of `topic seeds` |
| `questionFrames` | 26 English frames, see `module.json` | Stripped from the phrase to get its remainder, longest first; an apostrophe is optional |
| `variantTemplates` | 7 templates, see `module.json` | `{r}` is the remainder after the frame, `{c}` the content words |
| `candidatePattern` | `^(why\|what\|how\|where\|when\|can\|does\|do\|is\|are)\b` | A seed suggestion must match it |
| `stopWords` | English list, see `module.json` | Dropped to get the content words of a phrase |
| `smallWords` | English list, see `module.json` | Kept lowercase in a generated title |
| `scan.ratio` | `2.0` | Views over the channel's median of the same format |
| `scan.minSample` | `3` | Uploads of a format needed for a median |
| `scan.minAgeDays` | `2` | Younger uploads are still climbing |
| `scan.minViews` | `1000` | View floor |
| `scan.maxAgeDays` | `365` | Older uploads are history |

## Turning it off

`"topic": false` under `modules` in `inkframe.config.json`: the commands answer with the module to enable and the stage gate is not registered. To keep the scorecards but let a video start without one, leave the module on and set `"requireTopic": false`. To keep only outliers and the score, set `searchFirst.required` and `ideaReview.required` to `false`.
