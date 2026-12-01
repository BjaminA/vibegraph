#!/usr/bin/env python3
"""Print a report line."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))

import fmt  # noqa: E402
from _paths import REPORTS  # noqa: E402


def main():
    print(REPORTS, fmt.money(1234.5))


if __name__ == "__main__":
    main()
