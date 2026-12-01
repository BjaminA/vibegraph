# Judge: is this rule about a KIND of code?

You are given a JSON file of rules that maintainers of software projects wrote. Each has an `id`, a `repo` and a `text`. Judge each rule alone. You do not need the projects' code, and you must not look for it.

## The one question per rule

**Is the subject of the rule a kind of code, so that code written tomorrow would fall under the rule without being named?**

- **yes** examples: "every route handler must ...", "any call to a model API must ...", "code that runs in the browser must not ...", "all tests must ...", "a function that writes to the database must ...", "any CLI command ...".
- **no** when the subject is a named place or thing: a named file, folder, module, package, function, class, option, config key, document or script. A rule about one named function is "no" even if that function is a route.
- **no** when the rule is about how people work, not about code: pull requests, commits, releases, reviews, versioning, changelogs, documentation that must be updated.
- **no** when the subject is the whole project with no kind ("the code must be typed", "never commit credentials").

Be strict. If you are not sure, answer "no" and say why in the note.

## If "yes": which fact states the kind?

Pick the ONE key that best states the kind, with a value from its list. If no key states it, answer `"key": "none"`.

| key | values | means |
|---|---|---|
| `entry` | `route`, `cli`, `test`, `public_api`, `model` | the code is an entry point of that kind: an HTTP route handler, a command-line command, a test, a function exported as the library's public API, a machine-learning model's forward pass |
| `framework` | a framework name, for example `mcp`, `flask`, `express`, `pytest` | the entry point belongs to that framework (an MCP tool handler is `mcp`) |
| `effect` | `http`, `db`, `fs`, `subprocess`, `log` | the code makes a call with that effect: a network call, a database call, a file read or write, starting a program, logging |
| `role` | `database`, `model-api`, `queue`, `http-client`, `platform`, `test`, `logging` | the code uses a third-party tool of that role |
| `runsIn` | `browser`, `server` | where the code runs |
| `group` | `named` | the rule names a part of the architecture the project itself defines (for example "the adapters", "the providers"), which is a set of modules and not one folder path |

Use `group` only when the rule's subject is such a named family of modules AND new members would join it. A single folder path is "no", not `group`.

## Output

Write one JSON array to the output path you were given. One object per rule, in the input order:

```json
{"id": "<id>", "kind": "yes" | "no", "key": "<key or none or null>", "value": "<value or null>", "note": "<at most 12 words, your own words>"}
```

- `key` and `value` are `null` when `kind` is "no".
- Do not quote the rule's text in the note. Some rules are private.
- Judge every rule. Do not skip, merge or reorder.
- Do not write anything else to that file. In your final message give only the counts: rules judged, "yes", and "yes" per key.
