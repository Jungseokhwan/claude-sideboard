# claude-sideboard

**A side pane for Claude Code that you can click.** See your rate limits, context window, to-dos and subagents beside the chat, and switch model or effort without typing a command.

English | [한국어](README.ko.md)

```text
 ▐▛███▜▌   Claude Code v2.1.358
▝▜█████▛▘  Claude Pro
  ▘▘ ▝▝    ~/my-project

 Model Opus 5.6 ▾   Effort medium ▾
╭──────────────────────────────────────╮
│ Rate Limits                          │
│ 5-hour   ━━━━━━━━━━━━━━━━━━━━━   4% │
│          Resets in 3h 50m            │
│ Weekly   ━━━━━━━━━━━━━━━━━━━━━   5% │
│          Resets in 5d 5h             │
╰──────────────────────────────────────╯
╭──────────────────────────────────────╮
│ Context Window                       │
│ Context  ━━━━━━━━━━━━━━━━━━━━━  16% │
╰──────────────────────────────────────╯
╭──────────────────────────────────────╮
│ Todo  1/3 done                       │
│ ✓ Read the existing code             │
│ ▶ Build the login screen             │
│ ○ Run the tests                      │
╰──────────────────────────────────────╯
╭──────────────────────────────────────╮
│ Subagents                            │
│ Running  Explore  2m 15s             │
│   Find the auth code                 │
╰──────────────────────────────────────╯
```

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install status-board --marketplace Jungseokhwan/claude-sideboard
```

Answer `y` to add the marketplace, then choose a scope. Or from a shell:

```
claude plugin install status-board --marketplace Jungseokhwan/claude-sideboard
```

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `Jungseokhwan/claude-sideboard`, then **Add plugin**.

## Use

```
/status-board
```

Run it once to open the board and again to close it. It never opens by itself.

## What it shows

| Section | Details |
| --- | --- |
| **Model, Effort** | Click to open a menu and switch. Works like typing `/model` or `/effort` |
| **Rate Limits** | Percent used of the 5-hour and weekly limits, and the time until each resets |
| **Context Window** | How full the current conversation is |
| **Todo** | Claude's own task list, with the step in progress highlighted |
| **Subagents** | What each subagent is doing, its type and how long it has run |

- Bars turn red at 80%.
- A value that is not known yet is left blank, never guessed.
- Finished to-dos and subagents clear when you send your next request.

## Good to know

- **Switching model or effort also changes your default for new sessions**, just as the commands do. `max` effort applies to the current session only.
- Rate limits come from the latest response in this session. Usage elsewhere shows up after your next request, so `/usage` can be slightly ahead.
- Todo fills in when Claude records its steps. While the board is open, the plugin gives Claude a small tool for that.
- The pane docks at the side from 110 columns. In a narrower terminal it appears above the prompt.

## Privacy

The plugin makes no network requests, runs no programs and reads none of your files or credentials. It hooks model requests only to read their effort level, and prompts only to see whether you or an automatic notice sent them. It passes both on unchanged, and does not read or store their text. It also follows Claude Code's own to-do tools, and reads the plan name from the start screen. To-dos are kept in the session.

## Compatibility

Built and tested on Claude Code 2.1.358 on Windows, with the test suite run from PowerShell, CMD and Git Bash. macOS and Linux are expected to work but have not been tried yet. Reports are welcome in [Issues](https://github.com/Jungseokhwan/claude-sideboard/issues).

## Develop

```
git clone https://github.com/Jungseokhwan/claude-sideboard
claude --plugin-dir ./claude-sideboard
claude plugin test ./claude-sideboard
```

If the board is useful to you, a star helps other people find it.

## License

[MIT](LICENSE). This is an unofficial community plugin, not affiliated with or endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic.
