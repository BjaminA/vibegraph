# stores_demo

Synthetic fixture for test:store-zones (src/server/store_identity.ts,
store_placement.ts, script_zones.ts, the line states in data_zones.ts, the
placement rules). A web app whose browser code writes SQL through the
project's own platform funnel, and whose server reads tables of the same names:

- `web/lib/clientDb.ts`: the browser's funnel; `bulkUpdate` hands statements
  to the platform client with `database_id: dbId`, chosen by `databaseFor()`
  (`@browser-db`, or `@browser-db--<id>`); `queryOne` reads through the same funnel.
- `web/lib/ledger.ts`: writes `ledger` (an array of a module constant, a local
  and pushed statements) and `notes`; placed in the browser by
  `web/components/Wallet.tsx` ("use client").
- `web/lib/server/db.ts`: the server's funnel, `database_id: databaseId`
  defaulting to `SERVER_DB` (`@server-db`); `balance.ts` reads `ledger` and
  `notes` through a `ServerDb`, `audit.ts` reads `notes` through the
  browser's funnel (the same store).
- `web/lib/__tests__/ledger.test.ts`: SQL a test spells, a fixture.
- `web/lib/server/report.ts`: reads `imports`, which nothing here writes.
- `web/lib/rpcClient.ts`: imports `@acme/grpc` from browser code (line 2).
- `scripts/fill_cache.sh`: writes `company/{KEY}/{STEM}/{STEM}.json` under
  `CACHE_ROOT` (a pattern); `web/lib/server/cache.ts` reads
  `company/{cn}/accounts/report.json`, which no other writer writes.
- `jobs/export.py`: `open(os.path.join(DATA_DIR, "exports", "rows.json"), "w")`.
- `.vibegraph/direction.json`: an agreed direction nothing checks.
