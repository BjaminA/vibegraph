# What VibeGraph derived from this codebase

Generated 2026-12-23T10:43:18.985Z by vibegraph 0.55.1; the project was not a git repository, so no commit is recorded. Nothing here was written by a model: every file is DERIVED (a script read it from the code), STATED (a person wrote it, with provenance on each line) or OBSERVED (a consented run saw it). Where the derivation could not follow something it says so (`dynamic` = genuine runtime dispatch, `unresolved` = a resolution gap, `unattributed` = a boundary no rule could join to a tool); none of those is an error in the code.

Project: 32 files across bash, cpp, jsts, python; 46 entry points: 15 start a program, 11 are tests (they feed "Tested by"), 20 are library functions (19 of them a program already walks); 46 threads; 6 stated constraints.

## Read in this order

1. **`constraints.md`** (STATED) — the operators' rules with their reasons. They are not in the code; they are the part of the task you cannot infer. The raw form with scopes and checkable halves is `../constraints.json`.
2. **`plan.md`** (DERIVED) — the task decomposed onto the threads that own it, dependencies first, with each packet's files, its escalation surface and its closing bar (what a review would check). `plan.json` is the raw form.
3. **`threads/INDEX.md`** then **`threads/<entry point>.md`** (DERIVED) — one contract per thread: what enters and leaves, every external call with its literal call text and the tool it leaves through, round trips inside loops, the thread's stack, the hops that cross into another language or process, and the stated rules routed to that thread. This is exactly what a VibeGraph worker is handed before it edits. **`flows.md`** (DERIVED) renders every such hop terminal to terminal — the page, the literal it hands the platform, the script it runs, what that script leaves through — with a reverse index of what runs each script. Each contract's **Tested by** line names the discovered tests that exercise the thread. **`reachability.md`** (DERIVED) — the functions no entry point reaches (8 of 68), each with WHY: never named anywhere, exported but unused here, called only from other unreached code, or a resolution gap / VibeGraph limit that means it IS used. Check it before editing code no thread shows you, and before calling anything dead. **`configuration.md`** (DERIVED) — the 8 environment variable(s) the code reads by name, on which threads, and no declarations to check them against; each contract's **Configured by** line is its thread's share.

**Before claiming anything is absent, unused, untested or unconfigured, check — never infer it from what this folder does not mention.** `reachability.md` says why a function is on no thread (and two of its five reasons mean it IS used); `vibegraph-knowledge coverage <file>…` says, per file, whether it was parsed fully, which threads and tests reach it, which environment variables it reads, whether it changed since this folder was written (`sources.json` holds the hashes), and what to do before trusting it. Nothing recorded against a file is not proof it is fully understood.

4. **`architecture.md`** (DERIVED + STATED) — the whole system on one page: the start-here story, the system in a dozen arrows, where each process runs, what each one calls and hops to (with the protocol and the fact it was read from), what crosses each edge, the deployment boundaries, the subsystems, which threads drive which, and what the map leaves out. Read it before a task that crosses processes. **`system_spec.md`** (DERIVED + STATED) — the tools the project is built on, with roles and evidence, project funnels (a module wrapping a tool, imported by two or more files — edit inside the funnel, not around it), and the policies stated about them.
5. The raw derived forms (per-file IR, the envelope, the stack index, the crossings, the quality profile) are not written by default — the source is the better reference once you start editing. `--with-ir` adds them.

**Untrusted input:** `security.md` — request data, handler and tool parameters and command-line arguments followed by name to shell commands, SQL query text and code evaluation (0 unguarded, 0 to review, 2 operator only). A place to look with its limits stated, never a clean bill.
**Who can reach each server:** `exposure.md`: where each binds, what guards its routes, what its handlers reach (2 server(s); 1 exposed, privileged and unguarded).

**Data architecture:** `data-architecture.md` (DERIVED) — what the code declares as data and names at run time, read from the IR: 7 literal table(s), 0 name builder(s), 6 SDK call(s) with their effect, 0 injected capabilities, 0 zone(s), 0 hop(s) where processes meet in data, 0 decision structure(s); and what it could not reduce (0). A hop's order is not proven by the code.

**Data zones:** `data-zones.md` (DERIVED):0 file families under a cache root and 2 SQL table(s), each with its writers and readers and the shapes they write or expect; 0 finding(s): more than one writing process, writers that disagree on a shape, a reader expecting one no writer produces.

## What is NOT here

- Thread skills: none exist for this project (draft one with `vibegraph-knowledge skills draft <entry id>`, review it, then `skills ratify` — or in VibeGraph itself).
- Runtime observations: none — nothing here was run.
- A brief: the packet tasks, edit scopes and system packets a live VibeGraph run writes come from a model and are not knowledge the codebase yields for free.
- Any judgement. A contract says what the code does; a constraint says what a person requires; neither says whether the code is good.

## Files

- `README.md` (this index)
- `architecture.md`
- `configuration.md`
- `constraints.md`
- `coverage.md`
- `data-architecture.md`
- `data-zones.md`
- `exposure.md`
- `flows.md`
- `plan.json`
- `plan.md`
- `reachability.md`
- `security.md`
- `services.md`
- `sources.json`
- `system_spec.md`
- `threads/INDEX.md`
- `threads/codec_main.cpp_main.md`
- `threads/codec_packet_test.cpp_Codec.ChecksumIsXor.md`
- `threads/codec_packet_test.cpp_Codec.RejectsWrongLength.md`
- `threads/gateway_gateway.test.ts_checkBearerTokenShape.md`
- `threads/gateway_gateway.test.ts_checkCsvParsesByHeader.md`
- `threads/gateway_gateway.test.ts_checkRejectsEmptyBatch.md`
- `threads/gateway_server.ts_getDevice.md`
- `threads/gateway_server.ts_getExport.md`
- `threads/gateway_server.ts_getFleet.md`
- `threads/gateway_server.ts_getHealth.md`
- `threads/gateway_server.ts_postIngestRoute.md`
- `threads/ops_backup.sh_main.md`
- `threads/ops_deploy.sh_main.md`
- `threads/telemetry_alerts.py_evaluate.md`
- `threads/telemetry_alerts.py_recent_events.md`
- `threads/telemetry_app.py_alerts_route.md`
- `threads/telemetry_app.py_device_route.md`
- `threads/telemetry_app.py_devices_route.md`
- `threads/telemetry_app.py_export_route.md`
- `threads/telemetry_app.py_health.md`
- `threads/telemetry_app.py_ingest_route.md`
- `threads/telemetry_auth.py_require_token.md`
- `threads/telemetry_backfill.py_backfill_from_file.md`
- `threads/telemetry_cli.py_main.md`
- `threads/telemetry_devices.py_device_summary.md`
- `threads/telemetry_devices.py_list_device_ids.md`
- `threads/telemetry_export.py_export_csv.md`
- `threads/telemetry_export.py_parse_export.md`
- `threads/telemetry_http_client.py_post_json.md`
- `threads/telemetry_ingest.py_ingest_batch.md`
- `threads/telemetry_metrics_math.py_clamp.md`
- `threads/telemetry_metrics_math.py_rolling_mean.md`
- `threads/telemetry_normalize.py_normalize_reading.md`
- `threads/telemetry_schema.py_validate_batch.md`
- `threads/telemetry_schema.py_validate_reading.md`
- `threads/telemetry_storage.py_insert_readings.md`
- `threads/telemetry_storage.py_latest_for_device.md`
- `threads/telemetry_storage.py_list_devices.md`
- `threads/telemetry_storage.py_readings_between.md`
- `threads/telemetry_storage.py_upsert_device.md`
- `threads/telemetry_tests_test_alerts.py_test_second_page_inside_the_window_is_suppressed.md`
- `threads/telemetry_tests_test_alerts.py_test_windows_are_per_device_and_metric.md`
- `threads/telemetry_tests_test_ingest.py_test_batch_shape.md`
- `threads/telemetry_tests_test_ingest.py_test_export_round_trips_and_keeps_the_column_order.md`
- `threads/telemetry_tests_test_ingest.py_test_fahrenheit_becomes_celsius.md`
- `threads/telemetry_tests_test_ingest.py_test_reading_requires_the_four_keys.md`
