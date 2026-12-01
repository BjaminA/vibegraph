---
name: vibegraph-gaps
description: "Close what VibeGraph cannot read from the code alone: Python import roots added at run time, a project's own file readers and writers, and what runs on a schedule. Run the three zero-token gap reports, read the lines they point at, and propose each answer citing those lines, for a person to agree. Use when imports read unlinked or third-party, data zones are empty, or the map shows no scheduled process."
disable-model-invocation: false
user-invocable: true
metadata:
  tools: [Read, Bash]
  outputs: [import roots, I/O helpers and schedules proposed, each citing its lines; what was left open and why]
  version: 1.0.1
  last-updated: 2026-11-03
---

# Close the gaps the code does not show

Some architecture is declared at run time (`sys.path` edits), in a project's own helpers, or on the host (cron). VibeGraph lists what the code does not spell; you read the lines and propose; a person agrees.

## Run (zero tokens)
1. `vibegraph-knowledge import-roots gaps`: unresolved imports grouped by the folder that would answer them, and the `sys.path` edits it could not compute (an environment variable, a value set at run time).
2. `vibegraph-knowledge io-effects gaps`: I/O-shaped calls no catalogue row covers, and project functions that read or write their own path argument.
3. `vibegraph-knowledge schedule snapshot --dry-run`: the schedules the committed files declare (pm2, CronJob, workflow, timer) and this machine's cron, read-only; jobs working in nothing of the project are left out, counted. The project runs elsewhere: save that host's `crontab -l` as `crontab.txt` in a folder and pass `--from <folder>`.

`import-roots propose` and `io-effects propose` write what the facts alone answer. Run them first; what is left needs reading.

## Read, then propose
- **A root**: open the edit at its line. Which folder does it add, and which files run with it? `import-roots add <dir> --cite <file:line> [--files a,b] --why "…"`. Source outside the repository: `add --outside <path> --modules a,b --cite …` (it is not read, only named).
- **An I/O helper**: open it. Which argument is the path, and does it read or write? `io-effects add <module:function> --op read|write --path N --cite <file:line> --why "…"`.
- **A schedule**: `schedule snapshot` (no `--dry-run`) writes every one found as proposed. A crontab line whose script is not in the repository is said as such: do not invent one.
- Cite the line that decides. Every cited line is hashed, so an edit makes the entry stale.
- A name that matches exactly one project file is a guess, not a root: say so in `--why`, or leave it.

## Never decide
`agree`, `reject` and `remove` on all three are a person's steps (also the inbox): name them. A proposed entry changes nothing until a person agrees it.

## Limits
Never read a `.env` file or a daemon's configuration. A value set only at run time (an environment variable, a path computed from data) stays unresolved: say which, and why.
