# gateway/gateway.test.ts:checkRejectsEmptyBatch

Entry point: `gateway/gateway.test.ts:checkRejectsEmptyBatch` (test)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: gateway/gateway.test.ts:checkRejectsEmptyBatch (TypeScript, gateway/gateway.test.ts); files reached: gateway/gateway.test.ts, gateway/schema.ts
Enters: (no parameters)
Leaves: no declared return type
Path (primary — what this thread does, in walk order): checkRejectsEmptyBatch
Also on this thread: 1 secondary (1 helper), 8 tertiary (8 local ops) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Untraceable hops: (none that matter); +6 tertiary (local data work, runtime, logging)
Not attributed to a tool (no callee, binding, call site or funnel resolved — 2 of 8): body.readings.entries [dynamic]; problems.includes [dynamic]
Local data operations (not boundaries - the receiver is a literal in this file): problems.push [list] ×4
Language builtins (not boundaries): Array, Error

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): test [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by (none)
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 6 runtime dispatch, 0 uncaptured, 2 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: test

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [backend-call · human-stated — authoritative] The gateway never calls the Python service's /ingest without forwarding the caller's bearer token (auth.bearerToken); unauthenticated ingest is rejected at the edge with 401 and a {problems: [...]} body, never forwarded.
