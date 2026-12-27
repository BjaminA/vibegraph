# telemetry/export:export_csv

Entry point: `telemetry/export.py:export_csv` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/export:export_csv (Python, telemetry/export.py); files reached: telemetry/export.py
Enters: rows: list
Leaves: declared return str; returns `buffer.getvalue()`
Doc: Render rows (dicts) as CSV with the export header.
Path (primary — what this thread does, in walk order): export_csv
Also on this thread: 3 secondary (3 calls), 4 tertiary (3 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls the parser could prove — but 5 boundary/boundaries leave the project (listed below).
Untraceable hops: (none that matter); +3 tertiary (local data work, runtime, logging)

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- csv [runtime, stdlib]: writer.writerow([row.get(column, "") for column in EXPORT_COLUMNS]); csv.writer(buffer); writer.writerow(EXPORT_COLUMNS)
- io [runtime, stdlib]: io.StringIO(); buffer.getvalue()
Not attributed to a tool (no callee, binding, call site or funnel resolved — 1 of 6): row.get [dynamic]

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): csv [runtime, stdlib, 1 site]; io [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/app.py:export_route, telemetry/cli.py:main, telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order
Tested by: `telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order` (reaches the entry point).
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 3 runtime dispatch, 0 uncaptured, 1 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: csv, io

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
