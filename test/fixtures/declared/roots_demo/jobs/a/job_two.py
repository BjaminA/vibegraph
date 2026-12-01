#!/usr/bin/env python3
"""Job two: reaches the formatter through a sibling's constant."""
import sys

import _common as CM


def render(x):
    sys.path.insert(0, str(CM.REPO / "lib"))
    import fmt as F

    return F.money(x)


def main():
    print(render(2.5))


if __name__ == "__main__":
    main()
