# telemetry/tests/test_alerts:AlertDedup.test_second_page_inside_the_window_is_suppressed

Entry point: `telemetry/tests/test_alerts.py:test_second_page_inside_the_window_is_suppressed` (test)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/tests/test_alerts:AlertDedup.test_second_page_inside_the_window_is_suppressed (Python, telemetry/tests/test_alerts.py); files reached: telemetry/tests/test_alerts.py, telemetry/alerts.py
Enters: self
Leaves: no declared return type
Path (primary — what this thread does, in walk order): test_second_page_inside_the_window_is_suppressed
Also on this thread: 5 secondary (3 calls, 2 helpers), 0 tertiary — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Untraceable hops: self.assertFalse [dynamic], self.assertTrue [dynamic], self.assertTrue [dynamic]
Not attributed to a tool (no callee, binding, call site or funnel resolved — 3 of 3): self.assertFalse [dynamic]; self.assertTrue [dynamic] ×2

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): unittest [test, stdlib, 1 site]; telemetry.http_client [http-client, project funnel wrapping requests, 1 site]; time [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by (none)
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 3 runtime dispatch, 0 uncaptured, 3 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- HTTP client: telemetry.http_client (project funnel wrapping requests; 2 site(s) in 2 file(s)) — present, not called on this thread
- standard library / build / test / in-process utility: unittest, time

Stated policies about these tools (NOT IR fact — the source of each is named):
- [c1 · proxy · human-stated] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both)

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
