## Project stack (IR fact — derived from imports, calls, includes and manifests; a DECISION about a tool is stated separately below)
- web framework: express (1 site(s) in 1 file(s)); flask (1 site(s) in 1 file(s))
- HTTP client: gateway.api_client (project funnel wrapping fetch; 6 site(s) in 3 file(s)); telemetry.http_client (project funnel wrapping requests; 2 site(s) in 2 file(s)); curl (1 site(s) in 1 file(s)); fetch (stdlib; 4 site(s) in 1 file(s)); requests (1 site(s) in 1 file(s))
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)); pg_dump (1 site(s) in 1 file(s)); psql (1 site(s) in 1 file(s)); sqlite3 (stdlib; 1 site(s) in 1 file(s))
- cloud SDK: aws (1 site(s) in 1 file(s))
- remote access: ssh (1 site(s) in 1 file(s))
- standard library / build / test / in-process utility: make, gtest/gtest.h, unittest, argparse, cstdint, cstdio, cstdlib, cstring, csv, io, os, sys, test, time

Stated policies about these tools (NOT IR fact — the source of each is named):
- [c1 · proxy · human-stated] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both)
