# telemetry/cli:main

Entry point: `telemetry/cli.py:main` (cli)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/cli:main (Python, telemetry/cli.py); files reached: telemetry/cli.py, telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py
Enters: (no parameters)
Leaves: declared return int; returns `0`, `0`
Path (primary — what this thread does, in walk order): main → backfill_from_file → insert_readings → _get_conn → sqlite3.connect → conn.close → conn.commit → conn.executemany → open → readings_between → conn.execute().fetchall
Also on this thread: 22 secondary (15 calls, 7 helpers), 29 tertiary (25 local ops, 2 logs, 2 returns) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [db] sqlite3.connect: sqlite3.connect(DB_PATH) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.connect`
- [db, by tool role] conn.close: conn.close() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.close`
- [db, by tool role] conn.commit: conn.commit() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.commit`
- [db write] conn.executemany: conn.executemany("insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)", [(r["device_id"], r["ts"], r["metric"], r["value"], r["received_at"]) for r in readings]) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.executemany` — SQL: write readings (device_id, ts, metric, value, received_at) · 5 placeholders
- [db, by tool role] conn.close: conn.close() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.close@1`
- [db read] conn.execute().fetchall: conn.execute(
    "select device_id, ts, metric, value from readings where ts >= ? order by ts", (since,)
).fetchall() → inside telemetry.storage (project funnel wrapping sqlite3) `dynamic:conn.execute().fetchall` — SQL: read readings (device_id, ts, metric, value) · 1 placeholder
- [db read] conn.execute().fetchall: conn.execute(
    "select device_id, ts, metric, value from readings where ts between ? and ? order by ts",
    (since, until),
).fetchall() → inside telemetry.storage (project funnel wrapping sqlite3) `dynamic:conn.execute().fetchall@1` — SQL: read readings (device_id, ts, metric, value) · 2 placeholders
- [fs read] open: open(path, newline="") → builtins [runtime, stdlib] `external:open`
- [fs write] open: open(args.out, "w", newline="") → builtins [runtime, stdlib] `external:open@1`
Untraceable hops: sub.add_parser [dynamic], back.add_argument [dynamic], conn.executescript [dynamic], sub.add_parser [dynamic], exp.add_argument [dynamic], exp.add_argument [dynamic]; +11 tertiary (local data work, runtime, logging)

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.storage (project funnel wrapping sqlite3) — callee unresolved: conn.executescript(SCHEMA); conn.execute( "select device_id, ts, metric, value from readings where ts >= ? order by ts", (since,) ).fetchall() [db]; conn.execute( "select device_id, ts, metric, value from readings where ts between ? and ? order by ts", (since, until),… [db]
- sqlite3 [db, stdlib] via telemetry.storage: sqlite3.connect(DB_PATH) [db]; conn.close() [db, by tool role] ×2; conn.commit() [db, by tool role]; conn.executemany("insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)", [(r["device… [db]
- argparse [runtime, stdlib]: parser.parse_args(); argparse.ArgumentParser(description="fleet telemetry ops"); parser.add_subparsers(dest="command", required=True)
- builtins [runtime, stdlib]: open(path, newline="") [fs]; open(args.out, "w", newline="") [fs]
- csv [runtime, stdlib]: csv.DictReader(io.StringIO(text)); writer.writerow([row.get(column, "") for column in EXPORT_COLUMNS]); csv.writer(buffer); writer.writerow(EXPORT_COLUMNS)
- io [runtime, stdlib]: io.StringIO(text); io.StringIO(); buffer.getvalue()
- time [runtime, stdlib]: time.time()
Not attributed to a tool (no callee, binding, call site or funnel resolved — 7 of 51): sub.add_parser [dynamic] ×2; back.add_argument [dynamic]; raw.get [dynamic]; exp.add_argument [dynamic] ×2; row.get [dynamic]
Local data operations (not boundaries - the receiver is a literal in this file): batch.append [list]; problems.append [list] ×4; handle.read [open]; handle.write [open]
Language builtins (not boundaries): dict, float, int, isinstance, len, max, min, print

Round trips inside loops (each iteration pays these — the lever to pull is batching, not micro-optimising):
- `telemetry/backfill:backfill_from_file.fn/for@0` (for row in rows): conn.close [db, by tool role] via insert_readings → sqlite3 [db, stdlib] via telemetry.storage; conn.commit [db, by tool role] via insert_readings → sqlite3 [db, stdlib] via telemetry.storage; conn.executemany [db] via insert_readings → sqlite3 [db, stdlib] via telemetry.storage; sqlite3.connect [db] via insert_readings → sqlite3 [db, stdlib] via telemetry.storage

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.storage [db, project funnel wrapping sqlite3, 3 sites]; argparse [runtime, stdlib, 1 site]; sys [runtime, stdlib, 1 site]; time [runtime, stdlib, 1 site]; sqlite3 [db, stdlib, 1 site]; csv [runtime, stdlib, 1 site]; io [runtime, stdlib, 1 site]

Cross-thread: reaches telemetry/backfill.py:backfill_from_file, telemetry/export.py:export_csv, telemetry/export.py:parse_export, telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading, telemetry/schema.py:validate_reading, telemetry/storage.py:insert_readings, telemetry/storage.py:readings_between; reached by (none)
Tested by: `telemetry/tests/test_ingest.py:test_fahrenheit_becomes_celsius` (reaches 4 of its steps); `telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order` (reaches 2 of its steps); `telemetry/tests/test_ingest.py:test_reading_requires_the_four_keys` (reaches 1 of its steps).
Configured by: no environment variable the IR sees.
Untrusted input reaches (name-based data flow — a place to look, not a verdict; the rest and the limits: `vibegraph-knowledge dataflow`):
- [operator only] reaches a filesystem path: `open(path, newline="")` (telemetry/backfill.py:15) from `parser.parse_args()` (sent by whoever runs the command); a condition mentions it: `args.command == "export"`
- [operator only] reaches a filesystem path: `open(args.out, "w", newline="")` (telemetry/cli.py:22) from `parser.parse_args()` (sent by whoever runs the command); a condition mentions it: `args.command == "export"`
Where static knowledge ends: 0 resolution gap(s), 19 runtime dispatch, 2 uncaptured, 7 boundary/boundaries with no tool
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)) — CALLED here; sqlite3 (stdlib; 1 site(s) in 1 file(s)) — CALLED here
- standard library / build / test / in-process utility: argparse, csv, io, sys, time

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
- [perf-lever · human-stated — authoritative] Readings are written through storage.insert_readings in batches (backfill uses BATCH_SIZE = 500) — one executemany per batch. Never one insert per row: a 2M-row backfill took eleven hours that way.
- [invariant · human-stated — authoritative] Every production telemetry.db predates every schema change (the fleet hosts were installed in 2025 and are never re-created), so `create table if not exists` NEVER adds a column to a live install. A change to storage.SCHEMA ships with an idempotent migration step (ALTER TABLE ... ADD COLUMN, guarded by a PRAGMA table_info check) in telemetry/migrations.py, invoked from storage._get_conn() before any query. (ops runbook §7 — schema changes; migrations.py does not exist yet because no schema change has shipped since the runbook was written)
