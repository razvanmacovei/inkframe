# analytics

Own-outlier flags from a results CSV, and the lessons log. The numbers come from the platform, filed by the assistant; the engine never fetches them and never invents one.

## Commands

| Command | What it does |
|---|---|
| `inkframe analytics [--window N] [--kind long\|short]` | Reads the results CSV, flags the channel's own outliers and writes `OUTLIERS.md` and `outliers.json` next to it. A report: it always exits 0. |
| `inkframe lessons` | Prints the lessons log. |
| `inkframe lessons add "<lesson>" [--video name] [--kind standing\|result]` | Appends a dated row. |

No gates.

## Data files (under the project's data path)

`<dir>/results.csv`, one row per video or Short per window, with the header:

```
date,video,kind,window_days,views,impressions,ctr_pct,avd_seconds,apv_pct,subs_gained,shown_in_feed,viewed_pct,swiped_pct,note
```

`<dir>/OUTLIERS.md` and `<dir>/outliers.json` are generated. The `topic` module reads `outliers.json` for its follow-up bonus (a scorecard with `follow_up_of: <video>`). The lessons log is read before every video or Short.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `dir` | `"analytics"` | Folder of the CSV and the generated files. |
| `results` | `"results.csv"` | The CSV. |
| `window` | `7` | Days after publishing at which videos are compared. |
| `minSample` | `3` | Videos of a kind needed before a median means anything. |
| `viewsX` | `2.0` | Views at least this many times the median. |
| `ctrX`, `ctrMinViewsX` | `1.5`, `1.3` | CTR this many times the median, with views at least the second factor times the median. |
| `apvX`, `apvMinViewsX` | `1.3`, `1.0` | The same for average percentage viewed. |
| `followUpDays` | `7` | How soon a follow-up to a flagged video is planned. |
| `swipeWindowDays`, `swipeMaxPct` | `2`, `50` | A Short swiped away more than this at that window: the next Short changes its first line and first frame. |
| `lessons` | `"lessons.md"` | The lessons log. |

## Turning it off

`"analytics": false` under `modules` (the default).
