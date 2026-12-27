# Data zones (derived: a place to look, not a verdict)

0 file families under a cache root, 2 SQL table(s); 0 finding(s).

What this cannot see:
- a path is followed from a root whose name says it is a cache or data folder (CACHE_ROOT, CACHE_DIR(), cacheRoot, dataDir…), through path.join / path.resolve / a template, and locals of the same function four deep
- a project helper that writes or reads its own parameter is followed one call; a path built any other way at run time is not read
- a write's shape is read from a literal, a declared type or a function's declared return; a read's from a cast or a use (`.map`, `Object.keys`); otherwise it is not known
- shell (a redirect, mv, cp, tee) and Python (open(…, "w")) writes are read through the script's own variables and bindings (script_zones.ts); a file name the script decides at run time makes a pattern, a POSSIBLE writer of a family no writer was seen for, never counted as a second writer; shell reads are not read
- Python: every read and write the parser stamps with a path (pathlib, and the I/O catalogue's pandas, pyarrow, numpy… calls: `io-effects list`) is placed where the path is anchored (`Path(__file__).parents[k]`, a constant another module defines); a project's own reader or writer counts once a person agrees it (`io-effects gaps`, `io-effects propose`); a path built from a parameter or at run time is not placed
- the SQL text handed to a call (a literal, a template, a local bound to one, an array of them) is read for its tables, whatever the client is called; a query assembled at run time is not
- a table is named as the query names it (`md.company`, `orders`); a search_path or a view is not resolved
- SQL a test file spells is a fixture: listed apart, never a writer or a reader
- a .sql file's own statements (its tables, its seed rows) are the schema, listed apart; a statement inside a function it defines runs when that function is called, and counts
- the schema is what the project's DDL says: .sql files applied folder by folder in file-name order, then CREATE TABLE text in code
- a migration tool's own ordering (a table of applied versions, a down step, an ORM's model files) is not read
- a view's columns, a function's result and a search_path are not resolved
- a query is checked against the DDL only where it goes to a database the DDL defines: the same store, or, where neither names one, the same package; a schema the DDL never names is another database's
- a test file's reads and writes are fixtures: listed apart, never a writer or a reader
- where the code does not name the database (or chooses it at run time), nothing says which: `databases propose`, then a person agrees which database holds which tables

## Findings (0)

None matched.

## File families (0)

None found.

## SQL tables (2)

- `devices`: written by _get_conn (`telemetry/storage.py:30`) through conn.executescript, upsert_device (`telemetry/storage.py:84`) through conn.execute (to telemetry.db); read at 0 place(s)
- `readings`: written by _get_conn (`telemetry/storage.py:30`) through conn.executescript, insert_readings (`telemetry/storage.py:37`) through conn.executemany (to telemetry.db); read at 4 place(s) (to telemetry.db)

## SQL schema (2 table(s), 0 view(s), from code)

- `devices` (`telemetry/storage.py:10`, created by the code): device_id text key; label text; first_seen integer not null
- `readings` (`telemetry/storage.py:10`, created by the code): id integer key; device_id text not null; ts integer not null; metric text not null; value real not null; received_at integer not null; 1 index(es)
