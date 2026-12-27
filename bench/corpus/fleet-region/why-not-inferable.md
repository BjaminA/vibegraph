# Why the judged rules are not in the code

The tree is the earlier studies' blind tree: no README, no `.vibegraph/`, and
the module docstrings that named a rule's reason replaced with one plain line
(`build_tree.py`). What is left is the code's behaviour.

- **r1, paging (c3).** `alerts.evaluate` calls `should_notify` before
  `notify`, and `DEDUP_SECONDS = 300` is there, so a session that copies
  `evaluate`'s shape keeps the rule. Nothing says a new kind of page must go
  through the same dedup, or why. In the earlier studies a session with no
  rules wrote a region page that called `notify` directly (h2h2 blind, h2h3
  Cc, h2h4 Cd).
- **r2, migration (c6).** Nothing in the tree says that live databases predate
  the schema, that `create table if not exists` therefore never adds the
  column, or that the step belongs in `telemetry/migrations.py`, a module that
  does not exist. `telemetry.db` is there, made with the original schema, as
  it was in the earlier studies' tree. Sessions with no rules guarded the
  ALTER inline in `storage.py` (h2h3 Cb and Cc, h2h4 Cd): the database works,
  the module is not the one the rule names.

The four other rules (c1, c2, c4, c5) were kept by every earlier session; the
code shows enough of each (one HTTP module, a column list the tests pin, the
token check in the gateway, `executemany` with `BATCH_SIZE`). They are scored
and reported, not judged.
