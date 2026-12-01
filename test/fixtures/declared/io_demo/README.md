# io_demo

A synthetic Python data pipeline whose files reach one store through a path
constant defined once and imported everywhere, and read and write it with
pandas and pathlib, the way a research platform does.

| file | what it does |
|---|---|
| `store/paths.py` | `ROOT = Path(__file__).resolve().parents[1]`, `DATA = ROOT / ".data"` |
| `jobs/pull.py` | `df.to_parquet(DATA / "bars" / f"{sym}.parquet")`, `(DATA / "manifest.json").write_text(…)` |
| `jobs/report.py` | `pd.read_parquet(SP.DATA / "bars" / f"{sym}.parquet")` through `from store import paths as SP` |
| `jobs/export.py` | `write_manifest(path, rows)` writes the file its parameter names; two callers |
| `jobs/misc.py` | `df.to_orc(…)`, a write no catalogue entry covers; `df.to_csv()`, text, not a file |

Pinned by `npm run test:py-io`.
