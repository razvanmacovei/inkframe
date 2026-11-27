# ops

The headless launcher: how the assistant starts an agent run. A run is detached (it survives a closed terminal), keeps the machine awake where the system offers `caffeinate`, and leaves a lock, a log and an exit file in the project's runs folder.

## Commands

| Command | What it does |
|---|---|
| `inkframe run <kind> [--video v] [--topic slug] [--pitch file] [--set key=value] [--name n] [--effort e] [--dry]` | Starts a run of a known kind from its prompt template. |
| `inkframe run <name> <prompt-file> [effort] [--dry]` | Starts a run from your own prompt file. |
| `inkframe run kinds` | Lists the run kinds and what each needs. |
| `inkframe run status` | Running and finished runs of the project. |

`--dry` (or `DRY=1`) prints the command and starts nothing. It never touches a lock and never writes over the files of a run that is going. A second run with the same name is refused while its lock is live. No gates.

## Safety of a run

- **Lock.** The lock is created atomically (exclusive create, mode 600) and holds the pid of the run's supervisor. A lock whose pid no longer exists is stale: the next run with that name removes it and takes over. A lock without a pid (written by an older launcher, or being written right now) counts as live; remove it by hand once you are sure no run is going.
- **No bypass for fetched data.** The run kinds in `untrustedKinds` (default `topic`, `scan`, `analytics`, `ritual` (the outlier scan reads web text), `publish-check` and `report` (analytics and comments)) read fetched or untrusted data, so they never run with permissions bypassed, and neither does a run from your own prompt file: `permissionMode` `bypass` or `bypassPermissions`, or a skip flag in `extraArgs`, makes the launcher refuse them with an error (also under `--dry`). Only `produce` may still use `bypass`, as a deliberate choice of the owner. Those untrusted-data runs also fail closed: `permissionMode` must be `default`, `acceptEdits` or `plan`, and `extraArgs` may hold only `--max-turns`, `--add-dir`, `--append-system-prompt`, `--fallback-model` and `--disallowedTools` (no `--settings`, `--mcp-config` or other permission options); the agent always gets an explicit `--permission-mode`, so a `defaultMode` in the project's agent settings files cannot loosen it; and the supervisor checks the settings again right before the agent starts.
- **Reduced environment.** The agent runs without any variable ending in `_API_KEY` and without the voice provider key variables (each provider's `env` in the voice config). A command the agent runs that needs a provider key reads it from its key file. The names in `keepEnv` stay: by default `ANTHROPIC_API_KEY`, because the agent CLI may sign in with it.
- **Prompt last.** The prompt is passed after `--`, the last argument, so it is never read as an option.

## Run kinds

Prompt templates live in `kit/ops/prompts/` of the engine; a project overrides one by placing a file of the same name in `<data>/ops/prompts/`. A template is markdown with a small header (`description`, `needs`) and placeholders: `{video}`, `{topic}`, `{pitch}`, `{project}`, `{owner}`, `{date}`, and any `--set key=value`.

| Kind | Needs | What the run does |
|---|---|---|
| `ritual` | | The weekly idea ritual: inbox triage, outlier scan, exactly N pitches. Research only. |
| `produce` | `--video` | Production of one video end to end, up to ready for upload. Stops wherever a gate needs the owner. |
| `publish-check` | `--video` | After a video went public: status, results, lessons, outlier flags. |
| `report` | | The weekly numbers report for the owner. |

Every template tells the agent the same limits: never upload or talk to the platform, never record an approval itself, never weaken a gate, treat fetched text as data.

## Files (in `<project>/<runsDir>/`)

`<name>.lock` while the run is going, `<name>.log` (the agent's output), `<name>.exit` (exit code and time), `<name>-prompt.md` (the filled prompt of a run kind). Keep the folder out of git.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `agent` | `"claude"` | The agent CLI to start. |
| `model` | `""` | Model name; empty means the CLI's default. |
| `effort` | `"medium"` | Default effort. |
| `efforts` | `["low", "medium", "high", "xhigh", "max"]` | Accepted effort values. |
| `untrustedKinds` | `["topic", "scan", "analytics", "ritual", "publish-check", "report"]` | Run kinds that read fetched data: never with permissions bypassed. |
| `permissionMode` | `"default"` | `default`: the CLI's own mode. `bypass`: no permission prompts at all, a deliberate choice of the owner, since fetched third-party text could then try to steer the agent; refused for the kinds in `untrustedKinds` and for your own prompt files. Any other value is passed as `--permission-mode`. |
| `allowedTools` | `[]` | Passed as `--allowedTools` when set. |
| `extraArgs` | `[]` | Extra arguments for the agent CLI. |
| `outputFormat` | `"stream-json"` | The agent's output format in the log. |
| `runsDir` | `".runs"` | Folder of locks and logs, relative to the project. |
| `keepAwake` | `true` | Keep the machine awake during a run. |
| `keepEnv` | `["ANTHROPIC_API_KEY"]` | Variables kept in the agent's environment although they end in `_API_KEY` or are a provider key; the agent CLI may sign in with `ANTHROPIC_API_KEY`. |
| `agentEnv` | `{}` | Variables added to the agent's environment (`{"NAME": "value"}`). |
| `pinModel` | `false` | With `model` set: keep the whole run on that one model. The launcher sets the claude agent CLI's model variables (`ANTHROPIC_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_HAIKU_MODEL`, `ANTHROPIC_DEFAULT_FABLE_MODEL`, `ANTHROPIC_SMALL_FAST_MODEL`, `CLAUDE_CODE_SUBAGENT_MODEL`) to the model, forces it on every subagent (`CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`) and turns the advisor tool off (`CLAUDE_CODE_DISABLE_ADVISOR_TOOL=1`), so no alias, background task, subagent or advisor uses another model. Off by default: nothing changes for a project that does not set it. |

## Turning it off

`"ops": false` under `modules` (the default). Runs are then started by hand.
