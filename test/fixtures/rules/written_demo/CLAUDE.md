# written_demo

A synthetic project for the rule-sourcing tests (test/rule_ledger.test.mjs).

## Rules

- Only `lib/db/` imports `sqlite3`; every query goes through it.
- `app/report.py` never writes to disk; it returns the report text.
- Prices are always stored in pence, never pounds.
- `format_price` rounds half up, never to even.
- The dashboard in `web/` calls the API only through `web/src/api.ts`.
