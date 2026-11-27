# schedule

The publishing slots, defined once. Days, time and timezone are settings; nothing about a place is built in.

## Commands and gates

| Command | What it does |
|---|---|
| `inkframe slots [--weeks N] [--from YYYY-MM-DD]` | The next long-video and Shorts slots, with the same moment in every zone listed under `show`. |
| `inkframe slots shorts-for YYYY-MM-DD` | How many Shorts a long video published that day gets, and their days. |

| Gate | Stage | Severity | What it checks |
|---|---|---|---|
| `schedule.slot` | `publish` | fail | The upload kit's `- Publish: YYYY-MM-DD HH:MM` line falls on a long-video day at the configured time. With the `shorts` module on, the video has the number of Shorts that day calls for. |

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `timezone` | `"UTC"` | An IANA zone name. Daylight saving follows the zone. |
| `time` | `"18:00"` | Publish time, for long videos and Shorts alike. |
| `longDays` | `["Mon", "Fri"]` | Days a long video goes out (`Mon` to `Sun`). |
| `shortDays` | `{Mon: ["Tue", "Wed", "Thu"], Fri: ["Sat", "Sun"]}` | For each long-video day, the days that carry its Shorts. Only the keys listed in `longDays` count. |
| `show` | `[["UTC", "UTC"]]` | `[label, zone]` pairs printed next to every slot. |
| `weeks` | `2` | Default length of the `slots` listing. |
| `kitFile` | `"upload-kit.md"` | Where the Publish line lives. |
| `shortsDir` | `"shorts"` | Where a video's Shorts live (for the count). |

## Turning it off

`"schedule": false` under `modules` (the default). The publish slot is then not checked.
