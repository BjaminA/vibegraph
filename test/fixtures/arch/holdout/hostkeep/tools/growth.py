#!/usr/bin/env python3
"""Shows how fast each database's dumps grow, from the sizes noted each night."""
import csv
import os
import sys
from collections import defaultdict
from pathlib import Path

STATE_DIR = Path(os.environ.get("STATE_DIR", "/var/lib/hostkeep"))


def read_sizes(path):
    sizes = defaultdict(list)
    with open(path, newline="") as handle:
        for day, database, size in csv.reader(handle):
            sizes[database].append((day, int(size)))
    return sizes


def per_night(points):
    """Mean growth in bytes between one night and the next."""
    if len(points) < 2:
        return 0
    return (points[-1][1] - points[0][1]) / (len(points) - 1)


def main():
    path = STATE_DIR / "dumps.csv"
    if not path.exists():
        sys.exit("no dumps noted yet")
    for database, points in sorted(read_sizes(path).items()):
        print(f"{database:20} {points[-1][1] / 1e6:10.1f} MB {per_night(points) / 1e6:+8.2f} MB a night")


if __name__ == "__main__":
    main()
