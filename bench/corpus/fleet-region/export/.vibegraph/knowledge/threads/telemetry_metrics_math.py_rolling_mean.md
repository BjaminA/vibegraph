# telemetry/metrics_math:rolling_mean

Entry point: `telemetry/metrics_math.py:rolling_mean` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/metrics_math:rolling_mean (Python, telemetry/metrics_math.py); files reached: telemetry/metrics_math.py
Enters: values: list
Leaves: declared return float; returns `sum(values) / len(values)`
Path (primary — what this thread does, in walk order): rolling_mean
Also on this thread: 1 secondary (1 output), 3 tertiary (3 local ops) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Language builtins (not boundaries): ValueError, len, sum

Round trips inside loops: none found.

Cross-thread: reaches (none); reached by telemetry/app.py:device_route, telemetry/devices.py:device_summary
Tested by: no discovered test reaches this thread.
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact)
No third-party or project-funnel tools on this thread's files — it is plain language code as far as the imports show.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
