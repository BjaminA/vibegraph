# Installing VibeGraph

You need **Node 20 or newer** (`node --version`) and **Python 3.10 or newer** on
your PATH.

If the old package `vibegraph-knowledge` is installed, remove it first, or the
two will fight over the same command names:

```bash
npm uninstall -g vibegraph-knowledge
```

If you installed `@bjamina/vibegraph` while it was private, your `~/.npmrc` has a
line `@bjamina:registry=https://npm.pkg.github.com`. Delete that line (and the
`_authToken` line under it), or npm will keep asking GitHub for the package.

## Install

```bash
npm install -g @bjamina/vibegraph            # the latest release
vibegraph --version
```

This gives three names for one command: `vibegraph`, `vgk` and
`vibegraph-knowledge`.

To update: `npm install -g @bjamina/vibegraph@latest`.
To remove: `npm uninstall -g @bjamina/vibegraph`.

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
| `401` or `404` from `npm.pkg.github.com` | An old `@bjamina:registry=` line is still in `~/.npmrc`: delete it. |
