"""The command. Run from anywhere: it puts src/ on the search path itself."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

import shimpkg.compat as compat  # noqa: E402
import shimpkg.patterns as pat  # noqa: E402
from shimpkg.compat import SPAN_RE, stem  # noqa: E402
from shimpkg.legacy import stash, tidy  # noqa: E402
from shimpkg.patterns import CODES  # noqa: E402


def main(names):
    out = []
    for name in names:
        if SPAN_RE.search(name):
            out.append(stem(name))
        out.append(CODES.get(tidy(name)))
        out.append(compat.stem(name).split())
    page = compat.FolderReader("data").read("page")
    compat.FolderReader("data").ping()
    stash("root", "q.md", dry_run=True)
    return out, page, sorted(pat.CODES.items())


if __name__ == "__main__":
    main(sys.argv[1:])
