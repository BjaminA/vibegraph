---
name: vibegraph-cross-check
description: "Cross-examine VibeGraph's lenses against each other, the host and what a person stated: stores browser code writes that the server reads, a stated path through a process the host does not run, gates found by what they do, stores with no seen writer, groups a pending proposal hides, rules about where code runs that nothing checks. Use when reviewing security or architecture, after an upgrade, or when a report says 'no write found' or 'holds nothing now'."
disable-model-invocation: false
user-invocable: true
metadata:
  tools: [Read, Bash, scripts/cross_check.mjs]
  inputs: [the project root holding .vibegraph/]
  outputs: [leads to judge, each with its evidence; rules proposed agent-stated]
  version: 1.0.0
  last-updated: 2026-10-29
---

# Cross-check the lenses

Each question needs facts from two places. The lenses answer each one now; [joins.md](joins.md) says which lens took each join over, and its false leads.

## Run (zero tokens)
1. `vibegraph-knowledge export`, then `vibegraph-knowledge host` (`--from <dir>` away from the host).
2. `vibegraph-knowledge findings`: stores written from the browser, the stated path against the host, unguarded servers.
3. `vibegraph-knowledge data-zones`: each store seen, declared or unseen; fixtures apart; the database each side reaches.
4. `vibegraph-knowledge architecture --drift`: groups a pending proposal hides, groups held by id only, a stated entry gone.
5. `vibegraph-knowledge constraints harvest`: agreed rules about where code runs, with the check each lacks.
6. `node scripts/cross_check.mjs --root .`: joins still staged here. Exit 2: a lens was not read; say so.

## Judge
- **Browser-written store**: the user's own data, or authority (a balance, an entitlement, a price)? "different stores" holds unless a deploy points both variables at one database.
- **Stated path, stopped process**: retired or paused? One host, one time.
- **Gate by behaviour**: does the callee refuse before the privileged work? No gate may be public on purpose: ask.
- **Unseen store**: confirm the writer; declare it so the line reads declared.
- **Hidden groups**: the proposal is decided first.
- **Rule about where code runs**: propose the harvested check (`vibegraph-knowledge constraints add --as agent --cite …`).

## Never decide
Ratify, reject and agree are a person's steps: name them. A lead a lens missed is a VibeGraph gap: report it with its evidence.

## Limits
Run-time SQL is invisible; store identity reads literals and env names, so a deploy can still join two names; a gate is read from text; a run-time file name is a possible writer only. Nothing found is not a clean bill.
