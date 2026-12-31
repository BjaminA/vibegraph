# Text from other projects in this folder

The bench measured VibeGraph on other people's repositories. It does not ship
their source trees: each task pins a repository and a commit, and the harness
clones it. What this folder does hold of theirs is listed here.

## Quoted, under a licence that allows it

Short passages from each project appear in these files: rule sentences taken
from its documentation and comments, the upstream change a task is built on
(as a diff), and tests of theirs that a task uses as its oracle. Each project's
licence permits redistribution with its notice, which is given below.

| Project | Pinned at | Licence | Copyright | Where its text appears |
|---|---|---|---|---|
| [openai/openai-agents-python](https://github.com/openai/openai-agents-python) | `9da8f496` | MIT | Copyright (c) 2025 OpenAI | `corpus/d1-*` (`all_rules.md`, `claudemd.md`, `claudemd-pointer.md`, `calibration/*.diff`, `hidden_tests/`, `docs_manifest.json`), `outside/invariants/`, `results/h014-calibration/`, `results/h016/`, `results/h017/`, `results/h018/`, `results/h019/`, `results/h022/` |
| [pallets/click](https://github.com/pallets/click) | `2247b35e` | BSD-3-Clause | Copyright 2014 Pallets | `corpus/d2-*`, `corpus/d3-*`, `corpus/pilot-click-cursor` (`calibration/*.diff`, `hidden_tests/`, `claudemd.md`) |
| [honojs/hono](https://github.com/honojs/hono) | `9b4e9c28` | MIT | Copyright (c) 2021 - present, Yusuke Wada and Hono contributors | `corpus/d4-*`, `outside/invariants/`, `results/h014-calibration/`, `results/h016/`, `results/h017/`, `results/h018/`, `results/h019/`, `results/h022/` |
| [simonw/sqlite-utils](https://github.com/simonw/sqlite-utils) | `9c66bafa` | Apache-2.0 | its authors, as in that repository | `corpus/pilot-sqlite-markdown` |
| [PrefectHQ/fastmcp](https://github.com/PrefectHQ/fastmcp) | see `outside/SELECTION.md` | Apache-2.0 | its authors, as in that repository | `outside/invariants/`, `results/h014-calibration/`, `results/h016/`, `results/h017/`, `results/h018/`, `results/h022/` |
| [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) | see `outside/SELECTION.md` | MIT | its authors, as in that repository | `outside/invariants/`, `results/h014-calibration/`, `results/h018/` |
| [redis/redis-py](https://github.com/redis/redis-py) | `22f38fa7^`, `2113f3b3^`, `68b13424` | MIT | Copyright (c) 2022-2023, Redis, inc. | `hypotheses/h038-place-arms.md`, `h038_arms.py` (rule sentences) |

The MIT and BSD-3-Clause terms require their notice to stay with copies. The
full texts are in each repository's `LICENSE` file at the pinned commit; the
copyright lines above are taken from the ones this bench cloned. Where the
table says "its authors, as in that repository", the line was not read from a
local clone: read it there.

## Pointed at, not copied

| Project | Pinned at | Licence | What this folder holds |
|---|---|---|---|
| [mealie-recipes/mealie](https://github.com/mealie-recipes/mealie) | `4b44fc6d` | AGPL-3.0 | Commit ids, counts, and this project's own one-line descriptions of fix commits (`results/h016/test2.json`, `results/h024/step1.json`). No source text. The sampled diffs were kept outside the repository and are not shipped. |
| [lukevella/rallly](https://github.com/lukevella/rallly) | `baff1f07` | AGPL-3.0 | The same. One description names two functions of that project by name. |
| Other repositories named in `outside/SELECTION.md` | | various | Names and selection notes only. |

## Not from a public project

Several hypothesis files report counts from a private project ("the field
project"). No code, names or identifiers from it are in this repository.

## Made here

The `corpus/t3-*` trees are small repositories written for the bench. They are
this project's own work, under this repository's licence.
