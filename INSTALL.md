# Installing VibeGraph

You need **Node 20 or newer** (`node --version`) and **Python 3.10 or newer** on
your PATH.

If an older package is installed, remove it first, or the two will fight over
the same command names:

```bash
npm uninstall -g vibegraph-knowledge
npm uninstall -g @bjamina/vibegraph
```

## Install

```bash
npm install -g @benallott/vibegraph            # the latest release
vibegraph --version
```

This gives three names for one command: `vibegraph`, `vgk` and
`vibegraph-knowledge`.

To update: `npm install -g @benallott/vibegraph@latest`.
To remove: `npm uninstall -g @benallott/vibegraph`.

## Then

```bash
vibegraph view /path/to/your/project          # the map and threads, at the URL it prints
cd /path/to/your/project && vibegraph init --hooks --skill   # with Claude Code
```

The first run installs the Python parser into `~/.cache/vibegraph-knowledge` by
itself. The README says what everything else does, and what was measured about
whether it helps.

## From a clone

```bash
git clone https://github.com/BjaminA/vibegraph.git
cd vibegraph && npm install && npm run build && npm run build:cli
node packages/knowledge/dist/cli.mjs --version
```

## If it fails

| You see | It means |
|---|---|
| `EEXIST` … `vibegraph-knowledge` | An older package is still installed: remove it as above. |
| `this is Node 18 …` | Upgrade Node to 20 or newer. |
| `404 Not Found … @benallott/vibegraph` | The name is mistyped, or the release is not on npm yet: install from a clone. |
