#!/usr/bin/env python3
"""Puts analysis/deep/ on the path, so `pairs` is the module here."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import pairs  # noqa: E402


def main():
    print(pairs.pair_ids(3))


if __name__ == "__main__":
    main()
