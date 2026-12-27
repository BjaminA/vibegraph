# Data architecture (DERIVED from the code)

What the IR alone says about the data this project declares, names and moves: literal tables, the names its functions build, what its SDK calls do, the capabilities injected into its logic, the stores and zones those imply, the hops between processes that share data, and the decision structures held as tables. Every item cites where it was read. Nothing here came from a model; a project's own topology generator (`topology.md`) outranks it wherever both speak.

## Literal tables

| table | at | shape | rows | fields |
| --- | --- | --- | --- | --- |
| `UNITS` | gateway/format.ts:6 | record | 4 | — |
| `REQUIRED` | gateway/schema.ts:3 | list | 4 | — |
| `THRESHOLDS` | telemetry/alerts.py:9 | record | 3 | — |
| `EXPORT_COLUMNS` | telemetry/export.py:6 | list | 4 | — |
| `CANONICAL_UNITS` | telemetry/normalize.py:5 | record | 4 | — |
| `REQUIRED` | telemetry/schema.py:7 | list | 4 | — |
| `KNOWN_METRICS` | telemetry/schema.py:8 | list | 4 | — |

## SDK calls and what they do

The effect is read from the method's verb (a taxonomy per tool family); payload keys are named, never values.

| call | at | tool | effect | name | how |
| --- | --- | --- | --- | --- | --- |
| `requests.Session` | telemetry/http_client.py:13 | requests | call | — | imported from requests |
| `session.proxies.update` | telemetry/http_client.py:14 | requests | write | — | session = requests.Session(…) on requests |
| `session.headers.update` | telemetry/http_client.py:15 | requests | write | — | session = requests.Session(…) on requests |
| `sqlite3.connect` | telemetry/storage.py:29 | sqlite3 | call | — | imported from sqlite3 |
| `conn.executescript` | telemetry/storage.py:30 | sqlite3 | call | — | conn = sqlite3.connect(…) on sqlite3 |
| `conn.executemany` | telemetry/storage.py:37 | sqlite3 | write | `insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)` | typed sqlite3.Connection from sqlite3 |
| `conn.commit` | telemetry/storage.py:41 | sqlite3 | write | — | typed sqlite3.Connection from sqlite3 |
| `conn.close` | telemetry/storage.py:42 | sqlite3 | call | — | typed sqlite3.Connection from sqlite3 |
| `conn.close` | telemetry/storage.py:53 | sqlite3 | call | — | typed sqlite3.Connection from sqlite3 |
| `conn.close` | telemetry/storage.py:61 | sqlite3 | call | — | typed sqlite3.Connection from sqlite3 |
| `conn.close` | telemetry/storage.py:77 | sqlite3 | call | — | typed sqlite3.Connection from sqlite3 |
| `conn.execute` | telemetry/storage.py:84 | sqlite3 | write | `insert into devices (device_id, label, first_seen) values (?, ?, ?) "
    "on conflict(device_id) do update set label = coalesce(excluded.label, devices.label)` | typed sqlite3.Connection from sqlite3 |
| `conn.commit` | telemetry/storage.py:89 | sqlite3 | write | — | typed sqlite3.Connection from sqlite3 |
| `conn.close` | telemetry/storage.py:90 | sqlite3 | call | — | typed sqlite3.Connection from sqlite3 |

## What could not be reduced

Nothing was found that the derivation tried and failed to reduce.
