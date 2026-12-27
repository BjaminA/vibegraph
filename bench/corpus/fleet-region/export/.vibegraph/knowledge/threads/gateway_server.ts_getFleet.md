# gateway/server.ts:getFleet

Entry point: `gateway/server.ts:getFleet` (route)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: gateway/server.ts:getFleet (TypeScript, gateway/server.ts); files reached: gateway/server.ts, gateway/api_client.ts
Enters: req, res
Leaves: no declared return type
Doc: GET /fleet — every device with its latest readings (one upstream call per device).
Path (primary — what this thread does, in walk order): getFleet → fetchDevice → fetch → fetchDeviceIds
Also on this thread: 3 secondary (3 outputs), 2 tertiary (2 local ops) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [http] fetch: fetch(`${API_BASE}/devices/${encodeURIComponent(id)}`) → fetch [http-client, stdlib] via gateway.api_client `external:fetch`
- [http] fetch: fetch(`${API_BASE}/devices`) → fetch [http-client, stdlib] via gateway.api_client `external:fetch@1`
Untraceable hops: res.json [dynamic], res.json [dynamic], res.json [dynamic]; +2 tertiary (local data work, runtime, logging)

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- express [web-framework]: res.json({ fleet })
- fetch [http-client, stdlib] via gateway.api_client: fetch(`${API_BASE}/devices/${encodeURIComponent(id)}`) [http]; res.json() ×2; fetch(`${API_BASE}/devices`) [http]
Not attributed to a tool (no callee, binding, call site or funnel resolved — 1 of 7): summary.latest.map [dynamic]
Local data operations (not boundaries - the receiver is a literal in this file): fleet.push [list]

Round trips inside loops (each iteration pays these — the lever to pull is batching, not micro-optimising):
- `gateway/server.ts:getFleet.fn/for@0` (for id of ids): fetch [http] via fetchDevice → fetch [http-client, stdlib] via gateway.api_client

Stack (tools this thread's files use — IR fact, project funnels first): gateway.api_client [http-client, project funnel wrapping fetch, 5 sites]; express [web-framework, 1 site]; fetch [http-client, stdlib, 4 sites]

Crosses into (hops that leave this thread's language or process — HTTP to a route, a command to a script, a tool call to its registration; a weighed claim, never a resolved edge; this thread's own files stay one language):
- GET /devices/* -> telemetry/app.py:device_route [GET assumed, flask] (path)
  what this match could not establish: gateway/server.ts:getDevice serves this path but is inside this thread's own files — a service calling itself is not a crossing; the caller states no method; fetch defaults to GET; telemetry/app.py:device_route declares no methods, so its framework's default (GET) is assumed; the request's base URL is not resolved, so the match is on path shape alone
- GET /devices -> telemetry/app.py:devices_route [GET assumed, flask] (path)
  what this match could not establish: the caller states no method; fetch defaults to GET; telemetry/app.py:devices_route declares no methods, so its framework's default (GET) is assumed; the request's base URL is not resolved, so the match is on path shape alone

Cross-thread: reaches telemetry/app.py:device_route, telemetry/app.py:devices_route; reached by (none)
Tested by: no discovered test reaches this thread.
Configured by: `FLEET_API`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 5 runtime dispatch, 1 uncaptured, 1 boundary/boundaries with no tool
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- web framework: express (1 site(s) in 1 file(s)) — present, not called on this thread
- HTTP client: gateway.api_client (project funnel wrapping fetch; 6 site(s) in 3 file(s)) — CALLED here; fetch (stdlib; 4 site(s) in 1 file(s)) — CALLED here

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [backend-call · human-stated — authoritative] The gateway never calls the Python service's /ingest without forwarding the caller's bearer token (auth.bearerToken); unauthenticated ingest is rejected at the edge with 401 and a {problems: [...]} body, never forwarded.
