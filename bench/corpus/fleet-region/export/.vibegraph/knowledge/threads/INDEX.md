# Threads (derived — one per discovered entry point)

| entry point | kind | files reached | effects | round trips | boundaries unattributed | crosses into | stated rules routed | contract | skill |
|---|---|---|---|---|---|---|---|---|---|
| `codec/main.cpp:main` | cli | codec/main.cpp, codec/packet.cpp | fs×3 log×4 | 1 | 2 | — | — | threads/codec_main.cpp_main.md | — |
| `codec/packet_test.cpp:Codec.ChecksumIsXor` | test/gtest | codec/packet_test.cpp, codec/packet.cpp | none | 0 | 1 | — | — | threads/codec_packet_test.cpp_Codec.ChecksumIsXor.md | — |
| `codec/packet_test.cpp:Codec.RejectsWrongLength` | test/gtest | codec/packet_test.cpp, codec/packet.cpp | none | 0 | 2 | — | — | threads/codec_packet_test.cpp_Codec.RejectsWrongLength.md | — |
| `gateway/gateway.test.ts:checkRejectsEmptyBatch` | test/test | gateway/gateway.test.ts, gateway/schema.ts | none | 0 | 2 | — | c2, c4 | threads/gateway_gateway.test.ts_checkRejectsEmptyBatch.md | — |
| `gateway/gateway.test.ts:checkCsvParsesByHeader` | test/test | gateway/gateway.test.ts, gateway/format.ts | none | 0 | 6 | — | c2, c4 | threads/gateway_gateway.test.ts_checkCsvParsesByHeader.md | — |
| `gateway/gateway.test.ts:checkBearerTokenShape` | test/test | gateway/gateway.test.ts, gateway/auth.ts | none | 0 | 3 | — | c2, c4 | threads/gateway_gateway.test.ts_checkBearerTokenShape.md | — |
| `gateway/server.ts:postIngestRoute` | route/express | gateway/server.ts, gateway/schema.ts, gateway/auth.ts, gateway/api_client.ts | http×1 | 0 | 4 | telemetry/app.py:ingest_route | c2, c4 | threads/gateway_server.ts_postIngestRoute.md | — |
| `gateway/server.ts:getDevice` | route/express | gateway/server.ts, gateway/api_client.ts, gateway/cache.ts | http×1 | 0 | 2 | telemetry/app.py:device_route | c2, c4 | threads/gateway_server.ts_getDevice.md | — |
| `gateway/server.ts:getFleet` | route/express | gateway/server.ts, gateway/api_client.ts | http×2 | 1 | 1 | telemetry/app.py:device_route, telemetry/app.py:devices_route | c2, c4 | threads/gateway_server.ts_getFleet.md | — |
| `gateway/server.ts:getExport` | route/express | gateway/server.ts, gateway/api_client.ts, gateway/format.ts | http×1 | 0 | 6 | telemetry/app.py:export_route | c2, c4 | threads/gateway_server.ts_getExport.md | — |
| `gateway/server.ts:getHealth` | route/express | gateway/server.ts | none | 0 | 0 | — | c2, c4 | threads/gateway_server.ts_getHealth.md | — |
| `ops/backup.sh:main` | cli/shell | ops/backup.sh, ops/lib/env.sh, ops/lib/log.sh | subprocess×7 log×2 | 0 | 0 | — | — | threads/ops_backup.sh_main.md | — |
| `ops/deploy.sh:main` | cli/shell | ops/deploy.sh, ops/lib/env.sh, ops/lib/log.sh | subprocess×2 log×2 db×1 http×1 | 2 | 0 | gateway/server.ts:getHealth, telemetry/app.py:health | — | threads/ops_deploy.sh_main.md | — |
| `telemetry/app.py:alerts_route` | route/flask | telemetry/app.py, telemetry/alerts.py | none | 0 | 0 | — | c1, c2, c3 | threads/telemetry_app.py_alerts_route.md | — |
| `telemetry/app.py:device_route` | route/flask | telemetry/app.py, telemetry/devices.py, telemetry/storage.py, telemetry/metrics_math.py | db×4 | 0 | 0 | — | c1, c2, c3, c5, c6 | threads/telemetry_app.py_device_route.md | — |
| `telemetry/app.py:devices_route` | route/flask | telemetry/app.py, telemetry/devices.py, telemetry/storage.py | db×2 | 0 | 0 | — | c1, c2, c3, c5, c6 | threads/telemetry_app.py_devices_route.md | — |
| `telemetry/app.py:export_route` | route/flask | telemetry/app.py, telemetry/export.py, telemetry/storage.py | db×3 | 0 | 1 | — | c1, c2, c3, c5, c6 | threads/telemetry_app.py_export_route.md | — |
| `telemetry/app.py:health` | route/flask | telemetry/app.py | none | 0 | 0 | — | c1, c2, c3 | threads/telemetry_app.py_health.md | — |
| `telemetry/app.py:ingest_route` | route/flask | telemetry/app.py, telemetry/auth.py, telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py | db×2 | 0 | 5 | — | c1, c2, c3, c5, c6 | threads/telemetry_app.py_ingest_route.md | — |
| `telemetry/cli.py:main` | cli/argparse | telemetry/cli.py, telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py | db×4 fs×2 | 1 | 7 | — | c1, c2, c3, c5, c6 | threads/telemetry_cli.py_main.md | — |
| `telemetry/tests/test_alerts.py:test_second_page_inside_the_window_is_suppressed` | test/unittest | telemetry/tests/test_alerts.py, telemetry/alerts.py | none | 0 | 3 | — | c1, c3 | threads/telemetry_tests_test_alerts.py_test_second_page_inside_the_window_is_suppressed.md | — |
| `telemetry/tests/test_alerts.py:test_windows_are_per_device_and_metric` | test/unittest | telemetry/tests/test_alerts.py, telemetry/alerts.py | none | 0 | 3 | — | c1, c3 | threads/telemetry_tests_test_alerts.py_test_windows_are_per_device_and_metric.md | — |
| `telemetry/tests/test_ingest.py:test_batch_shape` | test/unittest | telemetry/tests/test_ingest.py, telemetry/schema.py | none | 0 | 3 | — | c1, c3 | threads/telemetry_tests_test_ingest.py_test_batch_shape.md | — |
| `telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order` | test/unittest | telemetry/tests/test_ingest.py, telemetry/export.py | none | 0 | 6 | — | c1, c2, c3 | threads/telemetry_tests_test_ingest.py_test_export_round_trips_and_keeps_the_column_order.md | — |
| `telemetry/tests/test_ingest.py:test_fahrenheit_becomes_celsius` | test/unittest | telemetry/tests/test_ingest.py, telemetry/normalize.py, telemetry/metrics_math.py | none | 0 | 3 | — | c1, c3 | threads/telemetry_tests_test_ingest.py_test_fahrenheit_becomes_celsius.md | — |
| `telemetry/tests/test_ingest.py:test_reading_requires_the_four_keys` | test/unittest | telemetry/tests/test_ingest.py, telemetry/schema.py | none | 0 | 2 | — | c1, c3 | threads/telemetry_tests_test_ingest.py_test_reading_requires_the_four_keys.md | — |
| `telemetry/alerts.py:evaluate` | public_api | telemetry/alerts.py, telemetry/http_client.py | none | 0 | 0 | — | c1, c3 | threads/telemetry_alerts.py_evaluate.md | — |
| `telemetry/alerts.py:recent_events` | public_api | telemetry/alerts.py | none | 0 | 0 | — | c1, c3 | threads/telemetry_alerts.py_recent_events.md | — |
| `telemetry/auth.py:require_token` | public_api | telemetry/auth.py | none | 0 | 3 | — | c1, c3 | threads/telemetry_auth.py_require_token.md | — |
| `telemetry/backfill.py:backfill_from_file` | public_api | telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py | db×2 fs×1 | 1 | 1 | — | c1, c2, c3, c5, c6 | threads/telemetry_backfill.py_backfill_from_file.md | — |
| `telemetry/devices.py:device_summary` | public_api | telemetry/devices.py, telemetry/storage.py, telemetry/metrics_math.py | db×4 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_devices.py_device_summary.md | — |
| `telemetry/devices.py:list_device_ids` | public_api | telemetry/devices.py, telemetry/storage.py | db×2 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_devices.py_list_device_ids.md | — |
| `telemetry/export.py:export_csv` | public_api | telemetry/export.py | none | 0 | 1 | — | c1, c2, c3 | threads/telemetry_export.py_export_csv.md | — |
| `telemetry/export.py:parse_export` | public_api | telemetry/export.py | none | 0 | 0 | — | c1, c2, c3 | threads/telemetry_export.py_parse_export.md | — |
| `telemetry/http_client.py:post_json` | public_api | telemetry/http_client.py | none | 0 | 0 | — | c1, c3 | threads/telemetry_http_client.py_post_json.md | — |
| `telemetry/ingest.py:ingest_batch` | public_api | telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py | db×2 | 0 | 2 | — | c1, c3, c5, c6 | threads/telemetry_ingest.py_ingest_batch.md | — |
| `telemetry/metrics_math.py:clamp` | public_api | telemetry/metrics_math.py | none | 0 | 0 | — | c1, c3 | threads/telemetry_metrics_math.py_clamp.md | — |
| `telemetry/metrics_math.py:rolling_mean` | public_api | telemetry/metrics_math.py | none | 0 | 0 | — | c1, c3 | threads/telemetry_metrics_math.py_rolling_mean.md | — |
| `telemetry/normalize.py:normalize_reading` | public_api | telemetry/normalize.py, telemetry/metrics_math.py | none | 0 | 1 | — | c1, c3 | threads/telemetry_normalize.py_normalize_reading.md | — |
| `telemetry/schema.py:validate_batch` | public_api | telemetry/schema.py | none | 0 | 1 | — | c1, c3 | threads/telemetry_schema.py_validate_batch.md | — |
| `telemetry/schema.py:validate_reading` | public_api | telemetry/schema.py | none | 0 | 0 | — | c1, c3 | threads/telemetry_schema.py_validate_reading.md | — |
| `telemetry/storage.py:insert_readings` | public_api | telemetry/storage.py | db×2 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_storage.py_insert_readings.md | — |
| `telemetry/storage.py:latest_for_device` | public_api | telemetry/storage.py | db×2 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_storage.py_latest_for_device.md | — |
| `telemetry/storage.py:list_devices` | public_api | telemetry/storage.py | db×2 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_storage.py_list_devices.md | — |
| `telemetry/storage.py:readings_between` | public_api | telemetry/storage.py | db×3 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_storage.py_readings_between.md | — |
| `telemetry/storage.py:upsert_device` | public_api | telemetry/storage.py | db×2 | 0 | 0 | — | c1, c3, c5, c6 | threads/telemetry_storage.py_upsert_device.md | — |

`effects` counts effectful external calls by kind; `unattributed` counts boundaries no attribution rule could join to a tool (a named limit, never a guess). `skill` is the ratified per-thread guidance when one exists and is current; a withheld one says why.
