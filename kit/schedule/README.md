# schedule

The publishing slots, defined once. Days, time and timezone are settings; nothing about a place is built in.

## Commands and gates

| Command | What it does |
|---|---|
| `inkframe slots [--weeks N] [--from YYYY-MM-DD]` | The next long-video and Shorts slots, with the same moment in every zone listed under `show`. With a `cadence`, the cadence days and the Shorts of each. |
| `inkframe slots shorts-for YYYY-MM-DD` | How many Shorts a long video published that day gets, and their days. |

| Gate | Stage | Severity | What it checks |
|---|---|---|---|
| `schedule.slot` | `publish` | fail | The upload kit's `- Publish: YYYY-MM-DD HH:MM` line falls on a long-video day at the configured time. With the `shorts` module on, the video has the number of Shorts that day calls for (with a `cadence`: exactly `len(shortOffsets)`). |

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `timezone` | `"UTC"` | An IANA zone name. Daylight saving follows the zone. |
| `time` | `"18:00"` | Publish time, for long videos and Shorts alike. |
| `longDays` | `["Mon", "Fri"]` | Days a long video goes out (`Mon` to `Sun`). |
| `shortDays` | `{Mon: ["Tue", "Wed", "Thu"], Fri: ["Sat", "Sun"]}` | For each long-video day, the days that carry its Shorts. Only the keys listed in `longDays` count. |
| `cadence` | `null` | Opt-in interval schedule: `{"everyDays": N, "anchor": "YYYY-MM-DD"}`. Long-video days are then `anchor + k*N` (k >= 0, so no day before the anchor), and `longDays` and `shortDays` are not used. `null`: the weekday schedule above. |
| `shortOffsets` | `[0, 1]` | With a `cadence`: the day offsets from each long-video day that carry its Shorts (`0` is the release day itself). One Short per offset. |
| `show` | `[["UTC", "UTC"]]` | `[label, zone]` pairs printed next to every slot. |
| `weeks` | `2` | Default length of the `slots` listing. |
| `kitFile` | `"upload-kit.md"` | Where the Publish line lives. |
| `shortsDir` | `"shorts"` | Where a video's Shorts live (for the count). |

## An interval cadence

A long video every two days from Sunday 29 November 2026, at 20:00 Bucharest time, with one Short on
the release day and one the day after:

```jsonc
"modules": {"schedule": {"enabled": true, "timezone": "Europe/Bucharest", "time": "20:00",
                         "cadence": {"everyDays": 2, "anchor": "2026-11-29"}, "shortOffsets": [0, 1]}}
```

Long videos go out on 2026-11-29, 12-01, 12-03 and so on; `inkframe slots shorts-for 2026-12-01` prints
`2 Shorts on 2026-12-01 Tue, 2026-12-02 Wed`. The publish time stays 20:00 local across a daylight
saving change (the date is counted in days, the zone is applied to each day). The gate fails a Publish
line that is not a cadence day, a time that is not `time`, and (with `shorts` on) a Short count other
than `len(shortOffsets)`. A bad `cadence` or `shortOffsets` is named in the error.

## Turning it off

`"schedule": false` under `modules` (the default). The publish slot is then not checked.
