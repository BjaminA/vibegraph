# telemetry/tests/test_ingest:IngestContract.test_fahrenheit_becomes_celsius

Entry point: `telemetry/tests/test_ingest.py:test_fahrenheit_becomes_celsius` (test)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/tests/test_ingest:IngestContract.test_fahrenheit_becomes_celsius (Python, telemetry/tests/test_ingest.py); files reached: telemetry/tests/test_ingest.py, telemetry/normalize.py, telemetry/metrics_math.py
Enters: self
Leaves: no declared return type
Path (primary — what this thread does, in walk order): test_fahrenheit_becomes_celsius
Also on this thread: 6 secondary (4 helpers, 2 calls), 4 tertiary (4 local ops) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Untraceable hops: self.assertAlmostEqual [dynamic], self.assertEqual [dynamic]; +1 tertiary (local data work, runtime, logging)
Not attributed to a tool (no callee, binding, call site or funnel resolved — 3 of 6): self.assertAlmostEqual [dynamic]; self.assertEqual [dynamic]; raw.get [dynamic]
Language builtins (not boundaries): float, max, min

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): unittest [test, stdlib, 1 site]

Cross-thread: reaches telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading; reached by (none)
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 3 runtime dispatch, 0 uncaptured, 3 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: unittest

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
