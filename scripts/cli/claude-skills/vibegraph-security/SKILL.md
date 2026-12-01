---
name: vibegraph-security
description: Security review of a project VibeGraph has analysed (a .vibegraph/ folder, or the vibegraph-knowledge hooks are installed): where untrusted input (a request, a model's tool call, a message) reaches a shell, SQL text, eval, an outbound URL, a path or rendered markup, which servers are exposed and unguarded, what leaves the project and through which tool, which configuration is read but never declared, and which trust boundaries a flow crosses. Use for a security review, threat model, or before exposing a route, script or tool.
---

# Security review with VibeGraph

Commands are deterministic and spend no tokens: `vibegraph-knowledge …` (or
`npx --yes @benallott/vibegraph@latest …`). Files are under `.vibegraph/knowledge/`.

1. **Untrusted input → sinks.** `vibegraph-knowledge dataflow` (or
   `security.md`): what an untrusted caller sends (a request, a model's tool
   arguments, a message, argv) followed by name into a shell, SQL text, eval,
   an outbound URL, a file path, rendered markup, a redirect. UNGUARDED =
   nothing in between; review = a condition mentions it (is it an
   allow-list?). Each finding names its caller, path and sink.
2. **Who can reach each server.** `vibegraph-knowledge exposure` (or
   `exposure.md`): where it binds (the code's default vs the deploys'), what
   guards its routes, CORS, what its handlers reach.
3. **What leaves the project.** Each thread contract's "Leaves the project
   through" lists every boundary by tool, with the call text. The attack
   surface is the entry points in `threads/INDEX.md` — routes, CLIs, scripts,
   MCP tools.
4. **Trust and deploy boundaries.** `architecture.md`: which process each
   thread runs in and the groups a person stated (deploy units, trust zones);
   `flows.md` for hops between them. A flow crossing a trust group without an
   auth call on its path is worth a finding.
5. **Configuration.** `configuration.md`: every environment variable read,
   where, whether anything that reaches a host sets it (env templates,
   compose, Dockerfile, systemd, pm2, k8s, deploy workflows), and what an
   unset value does — the "fails silently" ones first. A variable one deploy
   target sets and another does not is listed apart.
6. **Rules.** `constraints.md` and `vibegraph-knowledge check`: stack policies
   (forbidden tools) and invariants the team stated.
7. **Across lenses.** `/vibegraph-cross-check`: stores browser code writes, a
   stated path through a stopped process, gates found by behaviour.

**Limits — say them in the review.** The data flow is name-based: it does not
follow values through containers, callbacks or a database round trip
(second-order input), and "no findings" is not a clean bill. VibeGraph does no
secret scanning and has no CVE data — run the language's audit tool
(`npm audit`, `pip-audit`, `cargo audit`) for dependencies.
