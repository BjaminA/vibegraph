# Untrusted input → dangerous sinks (derived — a place to look, not a verdict)

What untrusted callers send (request data, a tool's arguments a language model writes, a socket's or a queue's messages, the command line; the table is src/shared/caller_trust.ts) followed by name through assignments and calls to where it does harm: a shell command, SQL query text, code evaluation, the URL of an outbound request, a filesystem path, markup a browser renders, a redirect's location (the roles are src/shared/sink_roles.ts). 17 source(s) seen; 24 function(s) carry untrusted values.

What this cannot see:
- name-based and flow-insensitive: statement order is not modelled
- a value stored in an object attribute or a container element and read back is not followed
- dynamic dispatch and unresolved calls are not followed
- an entry point or a callback is a source only when the caller table (src/shared/caller_trust.ts) has a row for it, and a callback only when its file imports the module the row names
- a sink is a call the role table (src/shared/sink_roles.ts) or a ratified software spec names; a spec's operation is matched by its method name in a file that imports the spec's package, not by tracing where the receiver came from
- a value that goes into a database, an API or a file and comes back out is not followed (second-order input)
- a guard is a condition that mentions the value, or a call to a guard-named function that takes it — not proof that it validates
- a command-line argument takes the trust of the least trusted caller that runs its program, up to five command, tool or HTTP hops back; a check made on the way (a dispatcher's allow-list) is not weighed, and with no such caller it is operator only
- no findings is not a clean bill: it means none of these patterns matched

## Unguarded (0)

None matched.

## To review (0) — a condition or a check on the way, or an argument-level sink

None matched.

## Operator only (2): the command line of a program nothing less trusted runs

### `telemetry/backfill.py` (1)

- **reaches a filesystem path** in `backfill_from_file` (line 15): `open(path, newline="")`
  - untrusted: `parser.parse_args()` (telemetry/cli.py:19); sent by whoever runs the command (trusted while only a person runs it)
  - path: main → backfill_from_file
  - a condition mentions it on the way: `args.command == "export"` — verify it actually validates
  - threads: `telemetry/cli.py:main`, `telemetry/backfill.py:backfill_from_file`

### `telemetry/cli.py` (1)

- **reaches a filesystem path** in `main` (line 22): `open(args.out, "w", newline="")`
  - untrusted: `parser.parse_args()` (telemetry/cli.py:19); sent by whoever runs the command (trusted while only a person runs it)
  - path: main
  - a condition mentions it on the way: `args.command == "export"` — verify it actually validates
  - threads: `telemetry/cli.py:main`
