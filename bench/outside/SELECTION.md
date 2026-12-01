# Outside repositories: how they are chosen (pre-registered 2026-11-04)

Written and committed before any candidate's code is read and before any
VibeGraph verb is run on one. The filter reads repository metadata only (the
file tree, PR counts, the last push) through the GitHub API.

## Two sets, never overlapping

- **E, the invariant exercise (4 repositories).** Where real invariants are
  written. Later D1 and D4 draw from it.
- **K, verb calibration (3 repositories).** Known-good samples for
  `callers-only`, `import-only`, `calls-through`.

A repository in one set is never used for the other, so a verb is never
calibrated on the repository it is then measured on.

## Excluded, whatever the filter says

Every repository VibeGraph has already been run on: pallets/click and
simonw/sqlite-utils (the pilot), both modelcontextprotocol SDKs (hook timing),
every field-review project, and the public Next.js clone of the setup run.

## Criteria

Both sets:
- public; primary language Python or TypeScript;
- pushed to within the last 90 days;
- at least 300 merged pull requests (a review culture to mine);
- between 100 and 1,000 source files (`.py`, `.ts`, `.tsx`, `.js`, `.mjs`,
  `.cjs`) on the default branch, outside `node_modules`, so `check` stays
  under the measured memory limit (TODO.md, "Scaling limits").

E also needs a contributing guide (`CONTRIBUTING*` at the root, in `.github/`
or in `docs/`). At least two of E's four must have an agent file at the
root (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules/`,
`.github/copilot-instructions.md`), so that category is populated and D1 has
a candidate. At least one of each set is TypeScript.

## Order

Candidates in this fixed order; E takes the first four that pass (with the
agent-file and TypeScript conditions met by taking the next passing one that
satisfies them, if the first four do not), and K the first three that pass
and are not in E:

1. simonw/llm
2. openai/openai-agents-python
3. pydantic/pydantic-ai
4. jlowin/fastmcp
5. honojs/hono
6. Textualize/textual
7. encode/httpx
8. psf/requests
9. pallets/flask
10. fastapi/typer
11. sindresorhus/ky
12. colinhacks/zod
13. marshmallow-code/marshmallow
14. pydantic/pydantic
15. trpc/trpc
16. fastapi/fastapi

## Calibration sample (K)

Per verb: **30 known-good** rule instances (10 per repository) and **10
known-bad**, 90 and 30 in all. Targets are drawn with a fixed seed
(`20261104`) from what an independent parser (Python's `ast` for Python, the
TypeScript compiler API for TypeScript; never VibeGraph's parser) finds:

- `import-only`: a third-party or stdlib module the repository imports; the
  allowed files are every file the independent parser sees importing it.
- `callers-only`: a function defined once; the allowed files are every file
  with a call spelled with its name, aliases included.
- `calls-through`: a target with at least two calling functions and a second
  function every one of them calls.

Known-bad: a known-good instance with one allowed file removed
(`import-only`, `callers-only`), or a target paired with a function one of its
callers does not call (`calls-through`).

## Applied (2026-11-04, metadata only, no code read)

Four candidates passed every criterion: honojs/hono, Textualize/textual,
fastapi/typer, colinhacks/zod. Only zod has an agent file, so E could not
have two with one, and nothing would be left for K. Every candidate with an
agent file failed on size alone (openai-agents-python 1,035 source files,
fastmcp 1,059, pydantic-ai 2,425, pydantic 3,162, trpc 1,291).

**Amendment, before any code is read:** the 1,000-file cap exists only
because `check` runs out of memory above it, and E runs nothing, so E drops
it. K keeps it. If D1 or D4 later uses an E repository over the cap, that is
said when it is chosen. jlowin/fastmcp now lives at PrefectHQ/fastmcp (2,850
merged pull requests; the first query failed on the old name).

| Set | Repository | Commit | Language | Source files | Merged PRs | Agent file |
|---|---|---|---|---|---|---|
| E | openai/openai-agents-python | `23e9996ac146` | Python | 1,035 | 2,134 | AGENTS.md, CLAUDE.md |
| E | pydantic/pydantic-ai | `3c2e48041e2c` | Python | 2,425 | 4,898 | AGENTS.md, CLAUDE.md |
| E | PrefectHQ/fastmcp | `f5607e812a85` | Python | 1,059 | 2,850 | AGENTS.md, CLAUDE.md |
| E | honojs/hono | `8b7f9e97d661` | TypeScript | 432 | 2,153 | none |
| K | Textualize/textual | `5e5b7ef58b8c` | Python | 988 | 2,311 | none |
| K | fastapi/typer | `cffcbc1bb95f` | Python | 640 | 804 | none |
| K | colinhacks/zod | `77e72ec29ed7` | TypeScript | 519 | 1,277 | .cursorrules, AGENTS.md, CLAUDE.md |

simonw/llm failed on merged pull requests (198). The commits are the default
branch's head when the filter ran; every later step reads exactly these.

A `violated` on a known-good instance is read in the source before it is
called a false positive (the independent parser can miss a real import or
call). **One confirmed false positive demotes the verb** to advice until its
predicate is fixed and calibrated again. A known-bad instance not read as
`violated` is a missed violation, reported, and does not demote.

## K2: re-calibrating `calls-through` (pre-registered 2026-11-04)

`calls-through` was demoted on K's three false positives, and its predicate was
then changed with those three in view (h003, `m-verdicts` `709dfbb3`). K can no
longer calibrate it: a clean K would show only that the fix fits the cases it
was written for. K2 is a third set, never overlapping E or K, chosen the same
way: metadata only, before any candidate's code is read and before any verb
runs on one.

- **Criteria:** K's, unchanged (public; Python or TypeScript; pushed within 90
  days; at least 300 merged pull requests; 100 to 1,000 source files). At
  least one TypeScript.
- **Order** (the fixed list above is used up: every candidate in it is in E or
  K, or failed a criterion). K2 takes the first three that pass, with the
  TypeScript condition met by taking the first passing TypeScript one in place
  of the third if the first three are all Python:
  1. Textualize/rich
  2. encode/starlette
  3. pallets/werkzeug
  4. encode/uvicorn
  5. python-attrs/attrs
  6. pre-commit/pre-commit
  7. sqlalchemy/alembic
  8. mkdocs/mkdocs
  9. unjs/h3
  10. elysiajs/elysia
  11. fabian-hiller/valibot
  12. pmndrs/zustand
  13. immerjs/immer
  14. sindresorhus/execa
- **Sample:** `calls-through` only, by K's construction and seed (`20261104`):
  10 known-good per repository (fewer if a repository holds fewer qualifying
  pairs, said), and 4 known-bad per repository.
- **Rule:** K's. One confirmed false positive keeps it demoted. Recall is
  reported, and does not decide the standing.

### K2 applied (2026-11-04, metadata only, no code read)

Passed every criterion, in order: pallets/werkzeug (3rd), pre-commit/pre-commit
(6th), h3js/h3 (9th, the TypeScript one). Failed: rich and mkdocs on activity,
starlette, uvicorn, attrs and zustand on size, alembic and elysia on merged pull
requests, valibot on size, immer and execa on language (JavaScript). Three
repositories had moved (encode/starlette, encode/uvicorn, unjs/h3 is now
h3js/h3); the search for merged pull requests needs the current name, so the
first query read those as unknown. Re-queried by the current name; K's own
skipped candidates were checked the same way and none had moved, so K's
selection stands.

| Set | Repository | Commit | Language | Source files | Merged PRs |
|---|---|---|---|---|---|
| K2 | pallets/werkzeug | `2adaad1ab683` | Python | 143 | 1,340 |
| K2 | pre-commit/pre-commit | `8cb5845c835b` | Python | 134 | 1,061 |
| K2 | h3js/h3 | `f0e17808ac24` | TypeScript | 203 | 812 |
