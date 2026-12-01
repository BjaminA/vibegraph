# roots_demo

A synthetic Python layout whose files find each other through `sys.path`
edits, the way a research platform's scripts do: no package installs, each
script puts the folders it needs on the search path, then imports by bare
name.

| file | how it reaches what it imports |
|---|---|
| `tools/run_report.py` | `Path(__file__).resolve().parents[1] / "lib"`, and a constant from `tools/_paths.py` |
| `jobs/a/job_one.py` | a loop over two paths (`HERE.parent / "shared"`, `HERE.parents[1] / "lib"`) with an `if` inside |
| `jobs/a/job_two.py` | inside a function, `CM.REPO / "lib"`, where `CM` is the sibling `_common` |
| `jobs/b/job_three.py` | `sys.path[:0] = [os.path.join(os.path.dirname(...), "shared")]` |
| `analysis/pairs/backtest.py` | `from pairs import stats`: two roots answer `pairs`, one of them holds the importer |
| `vendor/diag.py` | a folder outside the project, then `from model.core import Engine` |
| `multi.py` | `import pandas as pd, json as js, os` |
| `tests/test_textkit.py` | `pyproject.toml`'s pytest `pythonpath = ["src"]` |
| `checks/check.py` | nothing in the code: `ops/nightly.sh` runs it with `PYTHONPATH=labs` |
| `notebooks/explore.py` | nothing at all: only `etl/` holds `cleaning`, so it is a proposed root |
| `vendor/remote_eval.py` | nothing at all, and no project folder holds `evalkit`: a person says where it lives |

Pinned by `npm run test:py-roots`.
