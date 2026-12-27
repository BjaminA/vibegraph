# gateway/server.ts:getHealth

Entry point: `gateway/server.ts:getHealth` (route)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: gateway/server.ts:getHealth (TypeScript, gateway/server.ts); files reached: gateway/server.ts
Enters: req, res
Leaves: no declared return type
Doc: GET /health — gateway liveness.
Path (primary — what this thread does, in walk order): getHealth
Also on this thread: 1 secondary (1 output), 0 tertiary — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls the parser could prove — but 1 boundary/boundaries leave the project (listed below).
Untraceable hops: res.json [dynamic]

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- express [web-framework]: res.json({ gateway: true })

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): gateway.api_client [http-client, project funnel wrapping fetch, 1 site]; express [web-framework, 1 site]

Cross-thread: reaches (none); reached by ops/deploy.sh:main
Tested by: no discovered test reaches this thread.
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 1 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- web framework: express (1 site(s) in 1 file(s)) — present, not called on this thread
- HTTP client: gateway.api_client (project funnel wrapping fetch; 6 site(s) in 3 file(s)) — present, not called on this thread

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [backend-call · human-stated — authoritative] The gateway never calls the Python service's /ingest without forwarding the caller's bearer token (auth.bearerToken); unauthenticated ingest is rejected at the edge with 401 and a {problems: [...]} body, never forwarded.
