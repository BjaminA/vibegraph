# telemetry/schema:validate_batch

Entry point: `telemetry/schema.py:validate_batch` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/schema:validate_batch (Python, telemetry/schema.py); files reached: telemetry/schema.py
Enters: payload
Leaves: declared return list; returns `problems`, `problems`
Doc: Batch-level problems: shape, size.
Path (primary — what this thread does, in walk order): validate_batch
Also on this thread: 1 secondary (1 guard), 9 tertiary (8 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Untraceable hops: (none that matter); +4 tertiary (local data work, runtime, logging)
Not attributed to a tool (no callee, binding, call site or funnel resolved — 1 of 8): payload.get [dynamic]
Local data operations (not boundaries - the receiver is a literal in this file): problems.append [list] ×3
Language builtins (not boundaries): isinstance, len

Round trips inside loops: none found.

Cross-thread: reaches (none); reached by telemetry/app.py:ingest_route, telemetry/ingest.py:ingest_batch, telemetry/tests/test_ingest.py:test_batch_shape
Tested by: `telemetry/tests/test_ingest.py:test_batch_shape` (reaches the entry point).
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 4 runtime dispatch, 0 uncaptured, 1 boundary/boundaries with no tool
Note: Unannotated Python params (no type in the source signature — the IR carries every annotation that exists): payload.

## Stack for this thread (IR fact)
No third-party or project-funnel tools on this thread's files — it is plain language code as far as the imports show.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
