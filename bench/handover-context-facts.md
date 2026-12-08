# Handover: context-file facts on the field project (vg-readme Phase 0)

For the session on the field machine. Zero tokens: nothing calls a model.
The script reads the project and its git history; it runs none of the
project's code and writes nothing inside the project's checkout (it uses a
scratch git worktree under the system temp folder and removes it).

## What to run

From a VibeGraph checkout at commit `<this commit>` or later, with the
project's own `.vibegraphignore` if it has one:

```
export VG_CACHE_DIR=$(mktemp -d)
node --experimental-strip-types --no-warnings bench/context_facts.mjs --history <project root> --ref HEAD --n 100 \
  [--ignore <project root>/.vibegraphignore] > facts.json
```

About 30 to 90 s a commit on a large project. Run it at low priority
(`nice -n 19`) if the machine is in use.

## What to send back

`facts.json` only. It holds, per fact: item count, characters at HEAD, the
smallest and largest size over the range, and how many commit-to-commit
steps changed it. It holds no file name, symbol or text from the project.
Check that before sending: `grep -c '"fact"' facts.json` gives 8 and nothing
else in the file is a word from the project.

Do NOT run with `--show`: that prints the renderings.
