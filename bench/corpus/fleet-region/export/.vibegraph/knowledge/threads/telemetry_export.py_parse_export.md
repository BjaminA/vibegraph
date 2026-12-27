# telemetry/export:parse_export

Entry point: `telemetry/export.py:parse_export` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/export:parse_export (Python, telemetry/export.py); files reached: telemetry/export.py
Enters: text: str
Leaves: declared return list; returns `[dict(row) for row in reader]`
Doc: Inverse of export_csv, used by backfill and the tests.
Path (primary — what this thread does, in walk order): parse_export
Also on this thread: 2 secondary (2 calls), 2 tertiary (1 local op, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls the parser could prove — but 2 boundary/boundaries leave the project (listed below).

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- csv [runtime, stdlib]: csv.DictReader(io.StringIO(text))
- io [runtime, stdlib]: io.StringIO(text)
Language builtins (not boundaries): dict

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): csv [runtime, stdlib, 1 site]; io [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/backfill.py:backfill_from_file, telemetry/cli.py:main, telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order
Tested by: `telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order` (reaches the entry point).
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: csv, io

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
