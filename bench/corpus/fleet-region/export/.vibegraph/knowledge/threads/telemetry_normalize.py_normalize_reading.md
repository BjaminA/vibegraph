# telemetry/normalize:normalize_reading

Entry point: `telemetry/normalize.py:normalize_reading` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/normalize:normalize_reading (Python, telemetry/normalize.py); files reached: telemetry/normalize.py, telemetry/metrics_math.py
Enters: raw, received_at
Leaves: no declared return type; returns `{
    "device_id": raw["device_id"],
    "ts": raw["ts"],
    "metric": metric,
    "value": value,
    "received_at": received_at,
}`
Doc: Return the stored shape: canonical unit, clamped battery, receipt time.
Path (primary — what this thread does, in walk order): normalize_reading
Also on this thread: 3 secondary (3 helpers), 5 tertiary (4 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Untraceable hops: (none that matter); +1 tertiary (local data work, runtime, logging)
Not attributed to a tool (no callee, binding, call site or funnel resolved — 1 of 4): raw.get [dynamic]
Language builtins (not boundaries): float, max, min

Round trips inside loops: none found.

Cross-thread: reaches telemetry/metrics_math.py:clamp; reached by telemetry/app.py:ingest_route, telemetry/backfill.py:backfill_from_file, telemetry/cli.py:main, telemetry/ingest.py:ingest_batch, telemetry/tests/test_ingest.py:test_fahrenheit_becomes_celsius
Tested by: `telemetry/tests/test_ingest.py:test_fahrenheit_becomes_celsius` (reaches the entry point).
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 1 runtime dispatch, 0 uncaptured, 1 boundary/boundaries with no tool
Note: Unannotated Python params (no type in the source signature — the IR carries every annotation that exists): raw, received_at.

## Stack for this thread (IR fact)
No third-party or project-funnel tools on this thread's files — it is plain language code as far as the imports show.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
