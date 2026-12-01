# databases_demo

Synthetic fixture for test:database-binding (src/server/database_binding.ts):
which database a table lives in, where the code does not say.

- `web/lib/server/warehouse.ts`: a pg pool whose connection string comes from
  `urlFor(region)`, one of three environment variables
  (`NORTH_DATABASE_URL`, `SOUTH_DATABASE_URL`, `EAST_DATABASE_URL`): the code
  chooses the database at run time.
- `web/lib/server/report.ts`: reads `sales.orders`, `sales.customers` and
  `geo.regions` through that pool, and `audit_log` through an untyped client
  (no database named at all).
- `web/lib/points.ts` (placed in the browser by `web/components/Points.tsx`)
  writes `points_ledger` through `@app-db` (`APP_DB_ALIAS`);
  `web/lib/server/balance.ts` reads `points_ledger` through `@ledger-db`
  (`LEDGER_DB_ID`), from the route `web/app/api/points/route.ts`.

The test copies the fixture to a temporary folder and writes
`.vibegraph/databases.json` there; nothing here is ever written.
