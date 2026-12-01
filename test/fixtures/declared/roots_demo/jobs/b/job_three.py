#!/usr/bin/env python3
"""Job three: os.path spelling, a slice assignment."""
import os
import sys

sys.path[:0] = [os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shared")]

import helpers  # noqa: E402


def main():
    print(helpers.window(3))


if __name__ == "__main__":
    main()
