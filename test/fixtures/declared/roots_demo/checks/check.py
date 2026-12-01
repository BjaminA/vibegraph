#!/usr/bin/env python3
"""No sys.path edit here: ops/nightly.sh runs it with PYTHONPATH=labs."""
import lab_core


def main():
    print(lab_core.healthy([1, 2, 3]))


if __name__ == "__main__":
    main()
