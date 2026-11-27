# hooks

One hook taxonomy for long videos and Shorts, read from the project's hook bank. A long video names its hook type in `script.json` (`"hook_type": "<id>"`), a Short in its fingerprint (`"fingerprint": {"hook": "<id>"}`).

## Commands and gates

| Command | What it does |
|---|---|
| `inkframe hooks` | Lists the ids of the bank with their Long and Short flags. |

| Gate | Stage | When | Severity | What it checks |
|---|---|---|---|---|
| `hooks.type` | `check` | before | fail | The hook type exists in the bank and is allowed for the format. A WARN when a long video repeats the hook type of the previous video (the folder sorted right before it). |

## The hook bank

A markdown file with a section `## Index` holding this table (the first four columns are read, more may follow):

```
## Index
| id | Type | Long | Short | Pairs with |
|---|---|---|---|---|
| contrarian | Contrarian | yes | yes | any |
| question | Question | yes | no | any |
```

Ids are lowercase with dashes. Below the index, describe each type as a pattern with a fresh example of your own: patterns only, never copied text.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `bank` | `"hooks/HOOK_BANK.md"` | The bank, under the project's data path. |
| `requireType` | `true` | A script without a hook type fails. |
| `rotate` | `true` | Warn when the previous video used the same type. |

## Turning it off

`"hooks": false` under `modules`. Scripts are then not checked for a hook type.
