# h009-src-layout-root

- **Status**: accepted (2026-11-09, zero-token measurement on the corpus trees; regression task still to build)
- **Runs that showed it**: none failed on it directly. Found diagnosing h008's second cause: on the D3 tree (click at its pinned commit) no thread reaches `src/click/core.py`, and on reading the IR no test reaches ANY file of the package: all 5,142 edges in `tests/` are `contains`, `import click` carries no `resolvedModules`.
- **Category** (`bench/taxonomy.md`): `ir-gap` (a call not linked). It would show as `check-miss` or an `unverifiable` read where a rule's offender is reached through a test or through the package's public name.
- **Layer**: Parse / link / extract, by the routing: the rule and delivery are fine (h008 aside), and the structure is missing. The import resolver has no root for the package folder, so the link never forms; no verb or fact can recover an edge the linker never made.

## Mechanism

`configRoots` (`src/server/py_config_roots.ts`) adds a folder to the Python module search path only where a configuration states it (pytest `pythonpath`, `.pth`, `PYTHONPATH=`), so a project in the standard `src/` layout, whose build backend installs `src/<pkg>` as `<pkg>` (hatch's `packages = ["src/agents"]` says it, flit's `[tool.flit.module]` leaves it to flit's default), has `import <pkg>` resolve to nothing from every file outside the package: its tests, examples and scripts.

## Adjacency

- **Corpus:** three of four repositories are src-layout: click (D2, D3, the pilot; flit, implicit), openai-agents (D1; hatch, explicit). sqlite-utils and hono are not and must not move.
- **Linker edges and threads** gain everything a test or example reaches through the package name. Thread step lists grow, so every ratified thread skill on such a thread goes stale (none exist in the corpus; said for a user's project).
- **Verdicts.** Rules counting callers or importers (`callers-only`, `import-only`, `calls-through`) now see calls from tests that were unresolved. A test that calls a guarded function directly can turn `pass` or `unverifiable` into `violated`. Measured, not assumed: `check --json` on every corpus parent tree before and after; any changed verdict is read and named.
- **Run floor.** `scan_effects.py` reads the same import stamp (M-DECLARED), so a test or script's import-time closure now includes the package's top level: stricter, never looser.
- **Entry roles.** A test thread is still a test thread; pull routing excludes test threads unless asked, so this does not by itself make `src/click/core.py` routable for a non-test query (that is the public-API rule's question, a separate hypothesis if pursued).
- **Envelope cache:** keys on the tool version, so a rebuilt image re-parses.
- **Snapshots:** no committed fixture has a `src/` package beside a manifest that I know of; checked by running the snapshot suites.

## Prediction

- Target: on the click tree, test edges into `src/click/*` go from 0 to most of the test suite's calls on `click.*`, and test threads reach `src/click/core.py`. On D1, the same into `src/agents`.
- Every other category: none rises; a verdict that changes is examined before anything ships.
- False-positive rate: a changed verdict on a parent tree that the oracle says is clean would be a false positive. The parent trees are the corpus's own fp set until one is built.

## Falsifier

After the change `import click` in a test still carries no resolution, or test threads still do not reach `src/click/core.py`: the root is not what the linker reads. Or a parent tree's verdict turns `violated` on a call a test makes legitimately: then a src root needs `allowTests`-style care before it ships.

## Change

`configRoots`: the explicit forms (hatch `packages`, setuptools `packages.find.where` and `package-dir`, poetry `packages[].from`, setup.cfg `package_dir` / `packages.find`) and the build backends' default (a packaged project, `src/` with no `__init__.py`, holding a package). No flag: the parser's flag is two images at two commits.

## Result

Measured 2026-11-09 on each corpus parent tree as a hooks arm prepares it, the
merged `bench-pilot` (before) against the change (after), zero tokens:

| tree | test edges into the package | package files a thread reaches | `check` verdicts |
|---|---|---|---|
| click (D2, D3) | 0 → 315 | 12 → 15 of 17 | 1 and 12 rules, none changed |
| openai-agents (D1) | tests left out by `.vibegraphignore`; other edges 1,742 → 1,974 (`examples/`) | 152 → 166 of 307 | 14 rules, none changed |
| hono (D4), sqlite-utils (pilot) | unchanged | unchanged | none changed |

On click, threads reaching `src/click/core.py`: 0 → 37 (36 test, 1 cli). The
falsifier did not fire: `import click` resolves, the test threads walk core.py,
and no verdict moved on any parent tree. Snapshot and pipeline suites green
(ir, thread, project-ir, polyglot, stack, scan-effects, example-fleet,
webstack, discover, flow), `test:py-roots` 12 (the two new cases red without
the change), typecheck at 44 / 35.

Decision: accepted on the zero-token measurement. No arm's delivery depends on
it yet, so no sweep is owed: a tools-arm run on D3 would now route a core.py
query through the cli thread as well as by scope (h008).

## Regression task

A src-layout repository other than click or openai-agents, with a rule whose offender is reached only from a test or an example through the package name.
