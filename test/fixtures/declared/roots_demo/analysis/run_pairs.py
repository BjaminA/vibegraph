#!/usr/bin/env python3
"""Puts analysis/ on the path, so `pairs` is the package here."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from pairs import backtest  # noqa: E402


def main():
    print(backtest.run([1, 2, 3]))


if __name__ == "__main__":
    main()
