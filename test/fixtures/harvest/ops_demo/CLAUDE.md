# ops-demo

A small job service: an operator CLI (`bin/run-task`), an access-rule engine,
an in-memory job registry behind pm2, a model client and a credits store.

## Hard rules

- `bin/run-task` must be a root-owned **copy** under `/usr/local/bin`, never a
  symlink into the checkout: the checkout is writable by the deploy user.
- Access rules are evaluated first-match by rowid in `access/rules.py` — a
  DENY below a matching PERMIT is inert. Order the table; do not add a DENY
  under a PERMIT and expect it to bite.
- `pm2 instances: 1` is a correctness setting, not a performance one: the job
  registry in `jobs/registry.ts` is in memory, and a second instance would hold
  a second registry.
- Never send `temperature` or `max_tokens` to the reasoning model family; the
  API rejects the request and the job fails after its retry budget.
- `provisionCreditsDb` must create the credits database with no user grants at
  all — the service reads it through its own role only.

## Layout

- `bin/` — the operator CLI.
- `access/` — rule evaluation.
- `jobs/` — the registry and the worker.
- `model/` — the model client.
- `db/` — provisioning.

## History

- 2026-03-02 — the registry was fixed to survive a restart; `jobs/registry.ts`
  must now be loaded before the worker (it had been loaded after).
- 2026-01-15 — `bin/run-task` was moved to `/usr/local/bin`; until then it only
  ran from the checkout.
