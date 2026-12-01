# toolbox

Three small command-line tools for running the service, kept in one repository:

- **core**: the shared pieces (the logger, the clock, argument parsing, the
  command runner) and two commands of its own, `version` and `settings`.
- **admin**: session administration: `list`, `revoke`, `stats`.
- **ops**: operations: `health`, `drain`.

## Running

There is nothing to install. You need Node 20 or later and `tsx` on your path.

    npm run admin -- list --user ana --limit 20
    npm run admin -- revoke s-7f3a
    npm run ops -- health
    npm run core -- settings

Settings come from `TOOLBOX_*` environment variables, read once by each tool's
entry point: `TOOLBOX_LOG_LEVEL`, `TOOLBOX_TARGETS` (comma-separated base URLs
for `health`) and `TOOLBOX_CONTROL_PLANE_URL` (for `drain`).

Output for people goes to stdout, one line per item. Logs go to stderr as one
JSON record per line.

Exit codes: 0 done, 1 failed, 64 wrong usage, 69 a dependency is down.

## Layout

    packages/<tool>/src/bin.ts          the tool's entry point
    packages/<tool>/src/commands/       one module per command, each with its test
    packages/admin/src/sessions/        the session store interface and the in-memory store
    packages/ops/src/services.ts        the probe and the worker pool the ops commands use

The tools import core by relative path; there are no npm dependencies.

## Tests

    npm test

Each test calls a command's handler directly, with core's `testContext`
(`packages/core/src/testing.ts`): a fixed clock, and the output lines and log
records kept for asserting.
