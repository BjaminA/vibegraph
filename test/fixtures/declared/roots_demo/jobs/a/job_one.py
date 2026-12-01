#!/usr/bin/env python3
"""Job one: the window, formatted."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
for p in (HERE.parent / "shared", HERE.parents[1] / "lib"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

import helpers  # noqa: E402
import fmt  # noqa: E402


def main():
    days = helpers.window(5)
    print(fmt.pct(len(days) / 10))


if __name__ == "__main__":
    main()
